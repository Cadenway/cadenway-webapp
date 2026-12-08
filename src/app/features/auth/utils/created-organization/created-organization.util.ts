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
  const value: unknown = entries[CREATED_ORGANIZATION_STATE];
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
    organization: { ...(candidate as unknown as OrganizationChoice), deletion: null },
    logoLost: entries[CREATED_LOGO_LOST_STATE] === true,
  };
}
