/**
 * Constant CHECKOUT_KEY_STORAGE
 *
 * @description
 * `sessionStorage` entry of the checkout key. It survives the same-tab round trip to Stripe,
 * which reloads the application, and the tab's other pages, but not the tab.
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
 * Function readCheckoutKey
 *
 * @description
 * Reads the stored record. A missing, unreadable or malformed entry, or a storage the browser
 * refuses, reads as none.
 *
 * @param {Storage | null} storage - The tab's `sessionStorage`, or null.
 * @returns {CheckoutKeyRecord | null} The record, or null.
 */
export function readCheckoutKey(storage: Storage | null): CheckoutKeyRecord | null {
  try {
    const text: string | null = storage?.getItem(CHECKOUT_KEY_STORAGE) ?? null;
    if (text === null) return null;
    const value: unknown = JSON.parse(text);
    if (!isRecord(value)) return null;
    const interval: unknown = (value as unknown as Record<string, unknown>)['interval'];
    return { ...value, interval: typeof interval === 'string' ? interval : null };
  } catch {
    return null;
  }
}

/**
 * Function writeCheckoutKey
 *
 * @description
 * Stores the record; a storage the browser refuses keeps nothing, and the store's own copy then
 * lasts as long as the page.
 *
 * @param {Storage | null} storage - The tab's `sessionStorage`, or null.
 * @param {CheckoutKeyRecord} record - The record.
 */
export function writeCheckoutKey(storage: Storage | null, record: CheckoutKeyRecord): void {
  try {
    storage?.setItem(CHECKOUT_KEY_STORAGE, JSON.stringify(record));
  } catch {
    // A full or refused storage keeps nothing; the page's copy still serves its retries.
  }
}

/**
 * Function clearCheckoutKey
 *
 * @description
 * Removes the stored record.
 *
 * @param {Storage | null} storage - The tab's `sessionStorage`, or null.
 */
export function clearCheckoutKey(storage: Storage | null): void {
  try {
    storage?.removeItem(CHECKOUT_KEY_STORAGE);
  } catch {
    // A refused storage holds nothing to remove.
  }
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
