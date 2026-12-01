/**
 * Constant CHECKOUT_KEY_STORAGE
 *
 * @description
 * `sessionStorage` entry of the checkout keys, one per organization, person and interval. It
 * survives the same-tab round trip to Stripe, which reloads the application, and the tab's other
 * pages, but not the tab.
 *
 * @type {string}
 */
export const CHECKOUT_KEY_STORAGE: string = 'cadenway-billing-checkout-key';

/**
 * Constant CHECKOUT_KEY_LIFETIME_MS
 *
 * @description
 * How long a key is sent again: two hours, the time Billing keeps a Checkout open (its
 * configuration, not yet in the contract). After it, Billing can replace the expired session, so a
 * new key is taken.
 *
 * @type {number}
 */
export const CHECKOUT_KEY_LIFETIME_MS: number = 2 * 60 * 60 * 1000;

/**
 * Interface CheckoutKeyRecord
 *
 * @description
 * The idempotency key of a person's checkout for an organization, and when it was made.
 */
export interface CheckoutKeyRecord {
  // #region Properties
  /**
   * Property organizationId
   *
   * @description
   * Organization the key was made for.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationId: string;

  /**
   * Property slug
   *
   * @description
   * Slug of that organization when the checkout started, to send Stripe's return back to it.
   *
   * @type {string}
   * @readonly
   */
  readonly slug: string;

  /**
   * Property userId
   *
   * @description
   * Person who started the checkout.
   *
   * @type {string}
   * @readonly
   */
  readonly userId: string;

  /**
   * Property key
   *
   * @description
   * The `Idempotency-Key`.
   *
   * @type {string}
   * @readonly
   */
  readonly key: string;

  /**
   * Property createdAt
   *
   * @description
   * When the key was made, in milliseconds since the epoch.
   *
   * @type {number}
   * @readonly
   */
  readonly createdAt: number;

  /**
   * Property interval
   *
   * @description
   * Billing interval the checkout asked for (`month`, `year`), or null for the plan's default.
   * The same key is sent again only with the same interval, since Billing replays a key only
   * with an equivalent body. A record written before intervals existed reads as null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly interval: string | null;
  // #endregion
}

/**
 * Function isRecord
 *
 * @description
 * Whether a stored value has the shape of a key record.
 *
 * @param {unknown} value - Parsed stored value.
 * @returns {boolean} True for a complete record.
 */
function isRecord(value: unknown): value is CheckoutKeyRecord {
  if (typeof value !== 'object' || value === null) return false;
  const record: Record<string, unknown> = value as Record<string, unknown>;
  return (
    typeof record['organizationId'] === 'string' &&
    typeof record['userId'] === 'string' &&
    typeof record['slug'] === 'string' &&
    record['slug'] !== '' &&
    typeof record['key'] === 'string' &&
    record['key'] !== '' &&
    typeof record['createdAt'] === 'number'
  );
}

/**
 * Function isUsable
 *
 * @description
 * Whether a record belongs to the organization and the person and is still within its lifetime.
 *
 * @param {CheckoutKeyRecord | null} record - The record.
 * @param {string} organizationId - Organization shown.
 * @param {string} userId - Person signed in.
 * @param {number} now - Current time, in milliseconds since the epoch.
 * @returns {boolean} True when the key may be sent again.
 */
export function isUsable(
  record: CheckoutKeyRecord | null,
  organizationId: string,
  userId: string,
  now: number,
): record is CheckoutKeyRecord {
  return isRecent(record, userId, now) && record.organizationId === organizationId;
}

/**
 * Function isRecent
 *
 * @description
 * Whether a record is the person's and still within its lifetime, whatever its organization: the
 * return from Stripe is matched against it.
 *
 * @param {CheckoutKeyRecord | null} record - The record.
 * @param {string} userId - Person signed in.
 * @param {number} now - Current time, in milliseconds since the epoch.
 * @returns {boolean} True when the record tells whose checkout came back.
 */
export function isRecent(
  record: CheckoutKeyRecord | null,
  userId: string,
  now: number,
): record is CheckoutKeyRecord {
  return (
    record !== null &&
    record.userId === userId &&
    now >= record.createdAt &&
    now - record.createdAt < CHECKOUT_KEY_LIFETIME_MS
  );
}

/**
 * Function normalized
 *
 * @description
 * A stored record with its interval, null for a record written before intervals existed.
 *
 * @param {CheckoutKeyRecord} record - Parsed record.
 * @returns {CheckoutKeyRecord} The record.
 */
function normalized(record: CheckoutKeyRecord): CheckoutKeyRecord {
  const interval: unknown = (record as unknown as Record<string, unknown>)['interval'];
  return { ...record, interval: typeof interval === 'string' ? interval : null };
}

/**
 * Function sameCheckout
 *
 * @description
 * Whether two records stand for the same checkout: the same organization, person and interval.
 * Each such checkout keeps its own key.
 *
 * @param {CheckoutKeyRecord} first - A record.
 * @param {CheckoutKeyRecord} second - Another record.
 * @returns {boolean} True for the same checkout.
 */
export function sameCheckout(first: CheckoutKeyRecord, second: CheckoutKeyRecord): boolean {
  return (
    first.organizationId === second.organizationId &&
    first.userId === second.userId &&
    first.interval === second.interval
  );
}

/**
 * Function readCheckoutKeys
 *
 * @description
 * Reads the stored records, one per organization, person and interval. A single record stored
 * before intervals existed reads as a list of one; a missing, unreadable or malformed entry, or a
 * storage the browser refuses, reads as none, and malformed items are left out.
 *
 * @param {Storage | null} storage - The tab's `sessionStorage`, or null.
 * @returns {CheckoutKeyRecord[]} The records.
 */
export function readCheckoutKeys(storage: Storage | null): CheckoutKeyRecord[] {
  try {
    const text: string | null = storage?.getItem(CHECKOUT_KEY_STORAGE) ?? null;
    if (text === null) return [];
    const value: unknown = JSON.parse(text);
    const items: unknown[] = Array.isArray(value) ? (value as unknown[]) : [value];
    return items.filter(isRecord).map(normalized);
  } catch {
    return [];
  }
}

/**
 * Function readCheckoutKey
 *
 * @description
 * The most recent stored record, the one Stripe's return most likely reports, or null.
 *
 * @param {Storage | null} storage - The tab's `sessionStorage`, or null.
 * @returns {CheckoutKeyRecord | null} The record, or null.
 */
export function readCheckoutKey(storage: Storage | null): CheckoutKeyRecord | null {
  return readCheckoutKeys(storage).reduce<CheckoutKeyRecord | null>(
    (latest: CheckoutKeyRecord | null, record: CheckoutKeyRecord): CheckoutKeyRecord | null =>
      latest === null || record.createdAt >= latest.createdAt ? record : latest,
    null,
  );
}

/**
 * Function storeRecords
 *
 * @description
 * Writes the records, or removes the entry once none is left; a storage the browser refuses keeps
 * nothing, and the store's own copy then lasts as long as the page.
 *
 * @param {Storage | null} storage - The tab's `sessionStorage`, or null.
 * @param {readonly CheckoutKeyRecord[]} records - The records to keep.
 */
function storeRecords(storage: Storage | null, records: readonly CheckoutKeyRecord[]): void {
  try {
    if (records.length === 0) storage?.removeItem(CHECKOUT_KEY_STORAGE);
    else storage?.setItem(CHECKOUT_KEY_STORAGE, JSON.stringify(records));
  } catch {
    // A full or refused storage keeps nothing; the page's copy still serves its retries.
  }
}

/**
 * Function writeCheckoutKey
 *
 * @description
 * Stores a record in place of the one of the same checkout (organization, person and interval),
 * keeping the records of the other checkouts and dropping those past their lifetime.
 *
 * @param {Storage | null} storage - The tab's `sessionStorage`, or null.
 * @param {CheckoutKeyRecord} record - The record.
 * @param {number} [now] - Current time, in milliseconds since the epoch.
 */
export function writeCheckoutKey(
  storage: Storage | null,
  record: CheckoutKeyRecord,
  now: number = Date.now(),
): void {
  const kept: CheckoutKeyRecord[] = readCheckoutKeys(storage).filter(
    (stored: CheckoutKeyRecord): boolean =>
      !sameCheckout(stored, record) && now - stored.createdAt < CHECKOUT_KEY_LIFETIME_MS,
  );
  storeRecords(storage, [...kept, record]);
}

/**
 * Function clearCheckoutKey
 *
 * @description
 * Removes one key's record, or every record when no key is named.
 *
 * @param {Storage | null} storage - The tab's `sessionStorage`, or null.
 * @param {string} [key] - The key whose record goes, or none for all.
 */
export function clearCheckoutKey(storage: Storage | null, key?: string): void {
  storeRecords(
    storage,
    key === undefined
      ? []
      : readCheckoutKeys(storage).filter(
          (record: CheckoutKeyRecord): boolean => record.key !== key,
        ),
  );
}

/**
 * Function sessionStorageOf
 *
 * @description
 * The tab's `sessionStorage`, or null when the browser refuses it.
 *
 * @param {Document} document - The document.
 * @returns {Storage | null} The storage, or null.
 */
export function sessionStorageOf(document: Document): Storage | null {
  try {
    return document.defaultView?.sessionStorage ?? null;
  } catch {
    return null;
  }
}
