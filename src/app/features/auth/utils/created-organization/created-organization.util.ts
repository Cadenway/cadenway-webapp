import type { OrganizationChoice } from '../../models/organization/organization.interface';

/**
 * Constant CREATED_ORGANIZATION_STATE
 *
 * @description
 * Key of the router navigation state that carries an organization the person has just created
 * while the session could not move to it, from the creation page to the chooser. The state stays
 * out of the address.
 *
 * @type {string}
 */
export const CREATED_ORGANIZATION_STATE: string = 'createdOrganization';

/**
 * Constant CREATED_LOGO_LOST_STATE
 *
 * @description
 * Key of the navigation state flag saying that a logo was chosen for that organization and could
 * not be uploaded, since the upload needs the session in the organization. The file itself never
 * travels.
 *
 * @type {string}
 */
export const CREATED_LOGO_LOST_STATE: string = 'createdLogoLost';

/**
 * Constant CREATED_ACCOUNT_STATE
 *
 * @description
 * Key of the navigation state that names the account which created that organization. The chooser
 * takes the handover only once the session it confirmed is that account: a handover without it is
 * ignored.
 *
 * @type {string}
 */
export const CREATED_ACCOUNT_STATE: string = 'createdAccountId';

/**
 * Constant CREATION_OUTCOME_STATE
 *
 * @description
 * Key of the navigation state that tells the chooser a creation ended with an unresolved outcome
 * (`UnresolvedCreation`), so that it says so above the person's organizations even when the tab
 * could not keep its record.
 *
 * @type {string}
 */
export const CREATION_OUTCOME_STATE: string = 'creationOutcome';

/**
 * Type CreationOutcome
 *
 * @description
 * Why a creation's outcome stays unresolved: `key-reused` when an earlier submission of the key
 * may already have created the organization, `unknown` when automatic sending stopped without
 * knowing whether it was created, `duplicate` when it was created by a resend whose key the
 * gateway did not honour, so an earlier unanswered sending may have created it too.
 *
 * @type {'key-reused' | 'unknown' | 'duplicate'}
 */
export type CreationOutcome = 'key-reused' | 'unknown' | 'duplicate';

/**
 * Interface UnresolvedCreation
 *
 * @description
 * A creation whose outcome the chooser tells its account about until it is dismissed.
 */
export interface UnresolvedCreation {
  // #region Properties
  /**
   * Property key
   *
   * @description
   * The creation's `Idempotency-Key`, which identifies its record: an account can have several.
   *
   * @type {string}
   * @readonly
   */
  readonly key: string;

  /**
   * Property accountId
   *
   * @description
   * The account that submitted it, the only one it is shown to.
   *
   * @type {string}
   * @readonly
   */
  readonly accountId: string;

  /**
   * Property name
   *
   * @description
   * The organization name it submitted.
   *
   * @type {string}
   * @readonly
   */
  readonly name: string;

  /**
   * Property outcome
   *
   * @description
   * Why the outcome stays unresolved.
   *
   * @type {CreationOutcome}
   * @readonly
   */
  readonly outcome: CreationOutcome;

  /**
   * Property organization
   *
   * @description
   * For a `duplicate` outcome, the organization the creation answered (its id, slug and the
   * chooser row's fields), so that the record alone lets the chooser offer it; absent otherwise.
   *
   * @type {OrganizationChoice | undefined}
   * @readonly
   */
  readonly organization?: OrganizationChoice;
  // #endregion
}

/**
 * Function creationOutcomeSettles
 *
 * @description
 * Whether an outcome record ends the pending entry of its key for good: every outcome does, but a
 * `duplicate` one only when it carries the created organization, since the entry may otherwise
 * hold the only evidence of it.
 *
 * @param {UnresolvedCreation} record - The record.
 * @returns {boolean} Whether the entry of its key is settled.
 */
export function creationOutcomeSettles(record: UnresolvedCreation): boolean {
  return record.outcome !== 'duplicate' || record.organization !== undefined;
}

/**
 * Interface CreatedOrganizationRecovery
 *
 * @description
 * What the chooser receives from a creation whose session switch failed.
 */
export interface CreatedOrganizationRecovery {
  // #region Properties
  /**
   * Property organization
   *
   * @description
   * The created organization, as the creation answered it.
   *
   * @type {OrganizationChoice}
   * @readonly
   */
  readonly organization: OrganizationChoice;

  /**
   * Property accountId
   *
   * @description
   * The account that created it, the only one the chooser shows it to.
   *
   * @type {string}
   * @readonly
   */
  readonly accountId: string;

  /**
   * Property logoLost
   *
   * @description
   * Whether a chosen logo was not uploaded.
   *
   * @type {boolean}
   * @readonly
   */
  readonly logoLost: boolean;
  // #endregion
}

/**
 * Function createdOrganizationState
 *
 * @description
 * The navigation state that hands a created organization to the chooser, bound to the account
 * that created it.
 *
 * @param {OrganizationChoice} organization - The created organization.
 * @param {string} accountId - The account that created it.
 * @param {boolean} logoLost - Whether a chosen logo was not uploaded.
 * @returns {Record<string, unknown>} The state to pass with the navigation.
 */
export function createdOrganizationState(
  organization: OrganizationChoice,
  accountId: string,
  logoLost: boolean,
): Record<string, unknown> {
  return {
    [CREATED_ORGANIZATION_STATE]: organization,
    [CREATED_ACCOUNT_STATE]: accountId,
    [CREATED_LOGO_LOST_STATE]: logoLost,
  };
}

/**
 * Function creationOutcomeState
 *
 * @description
 * The navigation state that tells the chooser a creation's outcome stays unresolved, bound to the
 * account that submitted it.
 *
 * @param {UnresolvedCreation} unresolved - The creation.
 * @returns {Record<string, unknown>} The state to pass with the navigation.
 */
export function creationOutcomeState(unresolved: UnresolvedCreation): Record<string, unknown> {
  return {
    [CREATION_OUTCOME_STATE]: outcomeFields(unresolved),
  };
}

/**
 * Function creationOutcomeOf
 *
 * @description
 * Reads an unresolved creation from a navigation state, or null when it holds none or an
 * incomplete one (history state is checked like any other input).
 *
 * @param {unknown} state - The navigation's `extras.state`.
 * @returns {UnresolvedCreation | null} The creation, or null.
 */
export function creationOutcomeOf(state: unknown): UnresolvedCreation | null {
  if (typeof state !== 'object' || state === null) return null;
  return unresolvedCreationOf((state as Record<string, unknown>)[CREATION_OUTCOME_STATE]);
}

/**
 * Function withoutCreatedOrganization
 *
 * @description
 * A history state without the created organization, its logo flag and a creation's outcome,
 * every other entry (the
 * router's `navigationId` included) kept, so that back, forward or a reload cannot hand it over
 * again.
 *
 * @param {unknown} state - The current history state.
 * @returns {Record<string, unknown>} The state to put back.
 */
export function withoutCreatedOrganization(state: unknown): Record<string, unknown> {
  if (typeof state !== 'object' || state === null) return {};
  return Object.fromEntries(
    Object.entries(state).filter(
      ([key]: [string, unknown]): boolean =>
        key !== CREATED_ORGANIZATION_STATE &&
        key !== CREATED_ACCOUNT_STATE &&
        key !== CREATED_LOGO_LOST_STATE &&
        key !== CREATION_OUTCOME_STATE,
    ),
  );
}

/**
 * Function createdOrganizationOf
 *
 * @description
 * Reads the created organization from a navigation state, or null when the state holds none,
 * holds a value that is not a complete organization choice or does not name the account that
 * created it (history state comes back from the browser and is checked like any other input). The
 * deletion is never taken from the state.
 *
 * @param {unknown} state - The navigation's `extras.state`.
 * @returns {CreatedOrganizationRecovery | null} The recovery, or null.
 */
export function createdOrganizationOf(state: unknown): CreatedOrganizationRecovery | null {
  if (typeof state !== 'object' || state === null) return null;
  const entries: Record<string, unknown> = state as Record<string, unknown>;
  const organization: OrganizationChoice | null = organizationChoiceOf(
    entries[CREATED_ORGANIZATION_STATE],
  );
  const accountId: unknown = entries[CREATED_ACCOUNT_STATE];
  if (organization === null || typeof accountId !== 'string' || accountId === '') return null;
  return { organization, accountId, logoLost: entries[CREATED_LOGO_LOST_STATE] === true };
}

/**
 * Constant CREATED_ORGANIZATION_LIFETIME_MS
 *
 * @description
 * How long a stored recovery record of a creation is used: 24 hours. An older
 * record is ignored and forgotten; by then the organizations read has long listed the
 * organization, or never will.
 *
 * @type {number}
 */
export const CREATED_ORGANIZATION_LIFETIME_MS: number = 24 * 60 * 60 * 1000;

/**
 * Type StoredForAccount
 *
 * @description
 * What a stored record of a creation says for the signed-in account: its content, `foreign` when
 * it belongs to another account (ignored, left for its owner), or `stale` when it is unreadable or
 * expired (to forget).
 *
 * @type {T | 'foreign' | 'stale'}
 */
export type StoredForAccount<T> = T | 'foreign' | 'stale';

/**
 * Interface LostLogo
 *
 * @description
 * An organization created with a chosen logo that could not be uploaded, as the chooser names it.
 */
export interface LostLogo {
  // #region Properties
  /**
   * Property organizationId
   *
   * @description
   * The created organization.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationId: string;

  /**
   * Property name
   *
   * @description
   * Its name.
   *
   * @type {string}
   * @readonly
   */
  readonly name: string;
  // #endregion
}

/**
 * Function storedCreatedOrganization
 *
 * @description
 * The record kept in the tab's `sessionStorage` for a creation whose session switch failed, so
 * that a reload or a later visit of the chooser still offers the organization: the account it
 * belongs to, when it was created and the organization's own fields the chooser row needs to show
 * and open it. Never personal data.
 *
 * @param {OrganizationChoice} organization - The created organization.
 * @param {string} accountId - The signed-in account that created it.
 * @param {number} createdAt - Creation time, in milliseconds since the epoch.
 * @returns {string} The record to store.
 */
export function storedCreatedOrganization(
  organization: OrganizationChoice,
  accountId: string,
  createdAt: number,
): string {
  const { id, name, slug, role, memberCount, plan }: OrganizationChoice = organization;
  return JSON.stringify({
    accountId,
    createdAt,
    organization: { id, name, slug, role, memberCount, plan },
  });
}

/**
 * Function readStoredCreatedOrganization
 *
 * @description
 * Reads a stored recovery record for the signed-in account (see `readForAccount`).
 *
 * @param {string} stored - The stored record.
 * @param {string} accountId - The signed-in account.
 * @param {number} now - Current time, in milliseconds since the epoch.
 * @returns {StoredForAccount<OrganizationChoice>} The organization, `foreign` or `stale`.
 */
export function readStoredCreatedOrganization(
  stored: string,
  accountId: string,
  now: number,
): StoredForAccount<OrganizationChoice> {
  const record: StoredForAccount<Record<string, unknown>> = readForAccount(stored, accountId, now);
  if (typeof record === 'string') return record;
  return organizationChoiceOf(record['organization']) ?? 'stale';
}

/**
 * Function storedLostLogo
 *
 * @description
 * The record kept in the tab's `sessionStorage` when a logo chosen for a created organization
 * could not be uploaded: the account it belongs to, when it was created and the organization's id
 * and name. Kept apart from the recovery, so that the notice outlives the recovery row, and the
 * opened workspace, until the person dismisses it on the chooser; one per created organization
 * (keptLostLogosText). Never the logo file.
 *
 * @param {OrganizationChoice} organization - The created organization.
 * @param {string} accountId - The signed-in account that created it.
 * @param {number} createdAt - Creation time, in milliseconds since the epoch.
 * @returns {string} The record to store.
 */
export function storedLostLogo(
  organization: OrganizationChoice,
  accountId: string,
  createdAt: number,
): string {
  return JSON.stringify({
    accountId,
    createdAt,
    organizationId: organization.id,
    name: organization.name,
  });
}

/**
 * Constant LOST_LOGOS_MAX
 *
 * @description
 * How many lost logo notices the tab keeps for one account: the most recent ones (by `createdAt`).
 * Each lasts until the person dismisses it; this bound only keeps the record from growing without
 * end.
 *
 * @type {number}
 */
export const LOST_LOGOS_MAX: number = 20;

/**
 * Interface StoredLostLogo
 *
 * @description
 * A lost logo record as the tab keeps it: the notice, bound to its account and creation time.
 */
interface StoredLostLogo extends LostLogo {
  // #region Properties
  /**
   * Property accountId
   *
   * @description
   * The account that created the organization.
   *
   * @type {string}
   * @readonly
   */
  readonly accountId: string;

  /**
   * Property createdAt
   *
   * @description
   * When the organization was created, in milliseconds since the epoch.
   *
   * @type {number}
   * @readonly
   */
  readonly createdAt: number;
  // #endregion
}

/**
 * Function storedLostLogoOf
 *
 * @description
 * Reads one lost logo record of an account, or null when it is incomplete or belongs to another
 * account.
 *
 * @param {unknown} value - The parsed record.
 * @param {string} accountId - The account.
 * @returns {StoredLostLogo | null} The record, or null.
 */
function storedLostLogoOf(value: unknown, accountId: string): StoredLostLogo | null {
  if (typeof value !== 'object' || value === null) return null;
  const record: Record<string, unknown> = value as Record<string, unknown>;
  const { organizationId, name, createdAt }: Record<string, unknown> = record;
  return record['accountId'] === accountId &&
    typeof organizationId === 'string' &&
    organizationId !== '' &&
    typeof name === 'string' &&
    typeof createdAt === 'number'
    ? { accountId, createdAt, organizationId, name }
    : null;
}

/**
 * Function readStoredLostLogos
 *
 * @description
 * Reads the lost logo records an account keeps, oldest first: a list, one per created
 * organization, or the single record an earlier version kept (one per account, or the unsuffixed
 * key of `main`), read as a list of one. Incomplete records, and records of another account, are
 * left out; they do not expire with time.
 *
 * @param {string | null} stored - The stored records, or null.
 * @param {string} accountId - The account.
 * @returns {StoredLostLogo[]} The records.
 */
function readStoredLostLogos(stored: string | null, accountId: string): StoredLostLogo[] {
  if (stored === null) return [];
  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch {
    return [];
  }
  const items: readonly unknown[] = Array.isArray(value) ? value : [value];
  return items
    .map((item: unknown): StoredLostLogo | null => storedLostLogoOf(item, accountId))
    .filter((item: StoredLostLogo | null): item is StoredLostLogo => item !== null)
    .sort(
      (first: StoredLostLogo, second: StoredLostLogo): number => first.createdAt - second.createdAt,
    );
}

/**
 * Function lostLogosOf
 *
 * @description
 * The lost logo notices an account keeps, oldest first (see `readStoredLostLogos`).
 *
 * @param {string | null} stored - The stored records, or null.
 * @param {string} accountId - The account.
 * @returns {LostLogo[]} The notices.
 */
export function lostLogosOf(stored: string | null, accountId: string): LostLogo[] {
  return readStoredLostLogos(stored, accountId).map(
    ({ organizationId, name }: StoredLostLogo): LostLogo => ({ organizationId, name }),
  );
}

/**
 * Function keptLostLogosText
 *
 * @description
 * The records of an account once one creation's notice is kept or forgotten: the notice of
 * `organizationId` is replaced by `record` (a `storedLostLogo`), or removed when it is null; every
 * other creation's notice stays as it is. At most `LOST_LOGOS_MAX`, the oldest going first.
 *
 * @param {string | null} stored - The stored records, or null.
 * @param {string} accountId - The account.
 * @param {string} organizationId - The created organization the notice is about.
 * @param {string | null} record - Its record, or null to forget it.
 * @returns {string | null} The text to store, or null when none is left.
 */
export function keptLostLogosText(
  stored: string | null,
  accountId: string,
  organizationId: string,
  record: string | null,
): string | null {
  const kept: StoredLostLogo[] = readStoredLostLogos(stored, accountId).filter(
    (item: StoredLostLogo) => item.organizationId !== organizationId,
  );
  if (record !== null) {
    const added: StoredLostLogo | null = readStoredLostLogos(record, accountId).at(0) ?? null;
    if (added?.organizationId === organizationId) kept.push(added);
  }
  const bounded: StoredLostLogo[] = kept
    .sort(
      (first: StoredLostLogo, second: StoredLostLogo): number => first.createdAt - second.createdAt,
    )
    .slice(-LOST_LOGOS_MAX);
  return bounded.length === 0 ? null : JSON.stringify(bounded);
}
/**
 * Constant CREATION_OUTCOMES_MAX
 *
 * @description
 * How many unresolved creation records the tab keeps, every account together: the most recent
 * ones (by `createdAt`). A record is small and lasts until dismissed; this bound only
 * keeps a tab shared by many accounts from growing without end.
 *
 * @type {number}
 */
export const CREATION_OUTCOMES_MAX: number = 20;

/**
 * Interface StoredCreationOutcome
 *
 * @description
 * An unresolved creation as the tab keeps it, with when it was recorded.
 */
export interface StoredCreationOutcome extends UnresolvedCreation {
  // #region Properties
  /**
   * Property createdAt
   *
   * @description
   * When it was recorded, in milliseconds since the epoch.
   *
   * @type {number}
   * @readonly
   */
  readonly createdAt: number;
  // #endregion
}

/**
 * Function readCreationOutcomes
 *
 * @description
 * The unresolved creations the tab keeps (`cadenway-creation-outcomes`), every account together;
 * an unreadable record reads as none and an incomplete one is dropped. They do not expire with
 * time.
 *
 * @param {string | null} text - The stored record.
 * @returns {StoredCreationOutcome[]} The records.
 */
export function readCreationOutcomes(text: string | null): StoredCreationOutcome[] {
  if (text === null) return [];
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  return value.flatMap((item: unknown): StoredCreationOutcome[] => {
    const unresolved: UnresolvedCreation | null = unresolvedCreationOf(item);
    const createdAt: unknown = (item as Record<string, unknown> | null)?.['createdAt'];
    return unresolved === null || typeof createdAt !== 'number' || !Number.isFinite(createdAt)
      ? []
      : [{ ...unresolved, createdAt }];
  });
}

/**
 * Function creationOutcomesText
 *
 * @description
 * The stored form of the unresolved creations, or null when there is none (the key is removed).
 *
 * @param {readonly StoredCreationOutcome[]} records - The records.
 * @returns {string | null} The text to store, or null.
 */
export function creationOutcomesText(records: readonly StoredCreationOutcome[]): string | null {
  return records.length === 0
    ? null
    : JSON.stringify(
        records.map((record: StoredCreationOutcome) => ({
          ...outcomeFields(record),
          createdAt: record.createdAt,
        })),
      );
}

/**
 * Function keptCreationOutcomes
 *
 * @description
 * The records to store once `record` replaces the one of its key: the `CREATION_OUTCOMES_MAX` most
 * recent, oldest first.
 *
 * @param {readonly StoredCreationOutcome[]} stored - The stored records.
 * @param {StoredCreationOutcome} record - The record written.
 * @returns {StoredCreationOutcome[]} The records to store.
 */
export function keptCreationOutcomes(
  stored: readonly StoredCreationOutcome[],
  record: StoredCreationOutcome,
): StoredCreationOutcome[] {
  return [...stored.filter((other: StoredCreationOutcome) => other.key !== record.key), record]
    .sort(
      (first: StoredCreationOutcome, second: StoredCreationOutcome): number =>
        first.createdAt - second.createdAt,
    )
    .slice(-CREATION_OUTCOMES_MAX);
}

/**
 * Function unresolvedCreationOf
 *
 * @description
 * A complete unresolved creation read from an untrusted value, or null.
 *
 * @param {unknown} value - The value to check.
 * @returns {UnresolvedCreation | null} The creation, or null.
 */
function unresolvedCreationOf(value: unknown): UnresolvedCreation | null {
  if (typeof value !== 'object' || value === null) return null;
  const candidate: Record<string, unknown> = value as Record<string, unknown>;
  const key: unknown = candidate['key'];
  const accountId: unknown = candidate['accountId'];
  const name: unknown = candidate['name'];
  const outcome: unknown = candidate['outcome'];
  if (typeof key !== 'string' || key === '') return null;
  if (typeof accountId !== 'string' || accountId === '' || typeof name !== 'string') return null;
  if (outcome !== 'key-reused' && outcome !== 'unknown' && outcome !== 'duplicate') return null;
  const organization: OrganizationChoice | null =
    outcome === 'duplicate' ? organizationChoiceOf(candidate['organization']) : null;
  return organization === null
    ? { key, accountId, name, outcome }
    : { key, accountId, name, outcome, organization };
}

/**
 * Function unresolvedCreation
 *
 * @description
 * An unresolved creation's own fields, without how the tab keeps it (its recording time).
 *
 * @param {UnresolvedCreation} record - The record.
 * @returns {UnresolvedCreation} The creation.
 */
export function unresolvedCreation(record: UnresolvedCreation): UnresolvedCreation {
  const { key, accountId, name, outcome, organization }: UnresolvedCreation = record;
  return organization === undefined
    ? { key, accountId, name, outcome }
    : { key, accountId, name, outcome, organization };
}

/**
 * Function outcomeFields
 *
 * @description
 * The fields of an unresolved creation to store or hand over, its organization reduced to the
 * chooser row's own fields (never a deletion).
 *
 * @param {UnresolvedCreation} unresolved - The creation.
 * @returns {Record<string, unknown>} The fields.
 */
function outcomeFields(unresolved: UnresolvedCreation): Record<string, unknown> {
  const fields: Record<string, unknown> = {
    key: unresolved.key,
    accountId: unresolved.accountId,
    name: unresolved.name,
    outcome: unresolved.outcome,
  };
  if (unresolved.organization === undefined) return fields;
  const { id, name, slug, role, memberCount, plan }: OrganizationChoice = unresolved.organization;
  return { ...fields, organization: { id, name, slug, role, memberCount, plan } };
}

/**
 * Function readForAccount
 *
 * @description
 * Parses a stored record of a creation for the signed-in account. Storage comes back from the
 * browser and is checked like any other input: an unreadable record, or one older than its
 * lifetime or dated in the future, is `stale`; a record of another account is `foreign`.
 *
 * @param {string} stored - The stored record.
 * @param {string} accountId - The signed-in account.
 * @param {number} now - Current time, in milliseconds since the epoch.
 * @param {number} [lifetimeMs] - How long the record is used, `CREATED_ORGANIZATION_LIFETIME_MS`
 * by default.
 * @returns {StoredForAccount<Record<string, unknown>>} The record's fields, `foreign` or `stale`.
 */
function readForAccount(
  stored: string,
  accountId: string,
  now: number,
  lifetimeMs: number = CREATED_ORGANIZATION_LIFETIME_MS,
): StoredForAccount<Record<string, unknown>> {
  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch {
    return 'stale';
  }
  if (typeof value !== 'object' || value === null) return 'stale';
  const record: Record<string, unknown> = value as Record<string, unknown>;
  const createdAt: unknown = record['createdAt'];
  if (typeof record['accountId'] !== 'string' || typeof createdAt !== 'number') return 'stale';
  if (createdAt > now || now - createdAt >= lifetimeMs) return 'stale';
  return record['accountId'] === accountId ? record : 'foreign';
}

/**
 * Function organizationChoiceOf
 *
 * @description
 * A complete organization choice read from an untrusted value, without any deletion, or null.
 *
 * @param {unknown} value - The value to check.
 * @returns {OrganizationChoice | null} The organization, or null.
 */
function organizationChoiceOf(value: unknown): OrganizationChoice | null {
  if (typeof value !== 'object' || value === null) return null;
  const candidate: Record<string, unknown> = value as Record<string, unknown>;
  const valid: boolean =
    typeof candidate['id'] === 'string' &&
    candidate['id'] !== '' &&
    typeof candidate['name'] === 'string' &&
    typeof candidate['slug'] === 'string' &&
    ['owner', 'admin', 'member', 'guest'].includes(candidate['role'] as string) &&
    typeof candidate['memberCount'] === 'number' &&
    typeof candidate['plan'] === 'string';
  if (!valid) return null;
  return {
    id: candidate['id'] as string,
    name: candidate['name'] as string,
    slug: candidate['slug'] as string,
    role: candidate['role'] as OrganizationChoice['role'],
    memberCount: candidate['memberCount'] as number,
    plan: candidate['plan'] as string,
    deletion: null,
  };
}
