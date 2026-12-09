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
 * Key of the navigation state that tells the chooser a creation ended without a known outcome
 * (`CreationOutcome`), so that it says so above the person's organizations.
 *
 * @type {string}
 */
export const CREATION_OUTCOME_STATE: string = 'creationOutcome';

/**
 * Type CreationOutcome
 *
 * @description
 * Why the creation page sent the person to their organizations: `key-reused` when an earlier
 * submission of the key may already have created the organization, `unknown` when automatic
 * sending stopped without knowing whether it was created.
 *
 * @type {'key-reused' | 'unknown'}
 */
export type CreationOutcome = 'key-reused' | 'unknown';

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
 * The navigation state that tells the chooser a creation ended without a known outcome.
 *
 * @param {CreationOutcome} outcome - Why.
 * @returns {Record<string, unknown>} The state to pass with the navigation.
 */
export function creationOutcomeState(outcome: CreationOutcome): Record<string, unknown> {
  return { [CREATION_OUTCOME_STATE]: outcome };
}

/**
 * Function creationOutcomeOf
 *
 * @description
 * Reads the outcome of a creation from a navigation state, or null when it holds none or an
 * unknown value.
 *
 * @param {unknown} state - The navigation's `extras.state`.
 * @returns {CreationOutcome | null} The outcome, or null.
 */
export function creationOutcomeOf(state: unknown): CreationOutcome | null {
  if (typeof state !== 'object' || state === null) return null;
  const outcome: unknown = (state as Record<string, unknown>)[CREATION_OUTCOME_STATE];
  return outcome === 'key-reused' || outcome === 'unknown' ? outcome : null;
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
 * How long a stored record of a creation (its recovery, its lost logo) is used: 24 hours. An older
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
 * and name. Kept apart from the recovery, so that the notice outlives the recovery row until the
 * chooser has shown it once. Never the logo file.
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
 * Function readStoredLostLogo
 *
 * @description
 * Reads a stored lost logo record for the signed-in account (see `readForAccount`).
 *
 * @param {string} stored - The stored record.
 * @param {string} accountId - The signed-in account.
 * @param {number} now - Current time, in milliseconds since the epoch.
 * @returns {StoredForAccount<LostLogo>} The organization whose logo was lost, `foreign` or `stale`.
 */
export function readStoredLostLogo(
  stored: string,
  accountId: string,
  now: number,
): StoredForAccount<LostLogo> {
  const record: StoredForAccount<Record<string, unknown>> = readForAccount(stored, accountId, now);
  if (typeof record === 'string') return record;
  const organizationId: unknown = record['organizationId'];
  const name: unknown = record['name'];
  return typeof organizationId === 'string' && organizationId !== '' && typeof name === 'string'
    ? { organizationId, name }
    : 'stale';
}

/**
 * Function readForAccount
 *
 * @description
 * Parses a stored record of a creation for the signed-in account. Storage comes back from the
 * browser and is checked like any other input: an unreadable record, or one older than
 * `CREATED_ORGANIZATION_LIFETIME_MS` or dated in the future, is `stale`; a record of another
 * account is `foreign`.
 *
 * @param {string} stored - The stored record.
 * @param {string} accountId - The signed-in account.
 * @param {number} now - Current time, in milliseconds since the epoch.
 * @returns {StoredForAccount<Record<string, unknown>>} The record's fields, `foreign` or `stale`.
 */
function readForAccount(
  stored: string,
  accountId: string,
  now: number,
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
  if (createdAt > now || now - createdAt >= CREATED_ORGANIZATION_LIFETIME_MS) return 'stale';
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
