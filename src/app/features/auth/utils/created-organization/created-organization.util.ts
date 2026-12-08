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
 * The navigation state that hands a created organization to the chooser.
 *
 * @param {OrganizationChoice} organization - The created organization.
 * @param {boolean} logoLost - Whether a chosen logo was not uploaded.
 * @returns {Record<string, unknown>} The state to pass with the navigation.
 */
export function createdOrganizationState(
  organization: OrganizationChoice,
  logoLost: boolean,
): Record<string, unknown> {
  return { [CREATED_ORGANIZATION_STATE]: organization, [CREATED_LOGO_LOST_STATE]: logoLost };
}

/**
 * Function withoutCreatedOrganization
 *
 * @description
 * A history state without the created organization and its logo flag, every other entry (the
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
        key !== CREATED_ORGANIZATION_STATE && key !== CREATED_LOGO_LOST_STATE,
    ),
  );
}

/**
 * Function createdOrganizationOf
 *
 * @description
 * Reads the created organization from a navigation state, or null when the state holds none or
 * holds a value that is not a complete organization choice (history state comes back from the
 * browser and is checked like any other input). The deletion is never taken from the state.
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
  if (organization === null) return null;
  return { organization, logoLost: entries[CREATED_LOGO_LOST_STATE] === true };
}

/**
 * Constant CREATED_ORGANIZATION_LIFETIME_MS
 *
 * @description
 * How long a stored recovery is offered after the creation: 24 hours. An older record is ignored
 * and forgotten; by then the organizations read has long listed the organization, or never will.
 *
 * @type {number}
 */
export const CREATED_ORGANIZATION_LIFETIME_MS: number = 24 * 60 * 60 * 1000;

/**
 * Type StoredCreatedOrganization
 *
 * @description
 * What a stored recovery record says for the signed-in account: its recovery, `foreign` when it
 * belongs to another account (ignored, left for its owner), or `stale` when it is unreadable or
 * expired (to forget).
 *
 * @type {CreatedOrganizationRecovery | 'foreign' | 'stale'}
 */
export type StoredCreatedOrganization = CreatedOrganizationRecovery | 'foreign' | 'stale';

/**
 * Function storedCreatedOrganization
 *
 * @description
 * The record kept in the tab's `sessionStorage` for a creation whose session switch failed, so
 * that a reload or a later visit of the chooser still offers the organization: the account it
 * belongs to, when it was created, whether its logo was lost and the organization's own fields
 * the chooser row needs to show and open it. Never the logo file, never personal data.
 *
 * @param {CreatedOrganizationRecovery} recovery - The created organization and its logo flag.
 * @param {string} accountId - The signed-in account that created it.
 * @param {number} createdAt - Creation time, in milliseconds since the epoch.
 * @returns {string} The record to store.
 */
export function storedCreatedOrganization(
  recovery: CreatedOrganizationRecovery,
  accountId: string,
  createdAt: number,
): string {
  const { id, name, slug, role, memberCount, plan }: OrganizationChoice = recovery.organization;
  return JSON.stringify({
    accountId,
    createdAt,
    logoLost: recovery.logoLost,
    organization: { id, name, slug, role, memberCount, plan },
  });
}

/**
 * Function readStoredCreatedOrganization
 *
 * @description
 * Reads a stored recovery record for the signed-in account. Storage comes back from the browser
 * and is checked like any other input; a record of another account is `foreign`, an unreadable
 * record or one older than `CREATED_ORGANIZATION_LIFETIME_MS` (or dated in the future) is `stale`.
 *
 * @param {string} stored - The stored record.
 * @param {string} accountId - The signed-in account.
 * @param {number} now - Current time, in milliseconds since the epoch.
 * @returns {StoredCreatedOrganization} What the record says for that account.
 */
export function readStoredCreatedOrganization(
  stored: string,
  accountId: string,
  now: number,
): StoredCreatedOrganization {
  let value: unknown;
  try {
    value = JSON.parse(stored);
  } catch {
    return 'stale';
  }
  if (typeof value !== 'object' || value === null) return 'stale';
  const record: Record<string, unknown> = value as Record<string, unknown>;
  const createdAt: unknown = record['createdAt'];
  const organization: OrganizationChoice | null = organizationChoiceOf(record['organization']);
  if (
    typeof record['accountId'] !== 'string' ||
    typeof createdAt !== 'number' ||
    organization === null
  ) {
    return 'stale';
  }
  if (createdAt > now || now - createdAt >= CREATED_ORGANIZATION_LIFETIME_MS) return 'stale';
  if (record['accountId'] !== accountId) return 'foreign';
  return { organization, logoLost: record['logoLost'] === true };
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
