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
 * Function createdOrganizationState
 *
 * @description
 * The navigation state that hands a created organization to the chooser.
 *
 * @param {OrganizationChoice} organization - The created organization.
 * @returns {Record<string, OrganizationChoice>} The state to pass with the navigation.
 */
export function createdOrganizationState(
  organization: OrganizationChoice,
): Record<string, OrganizationChoice> {
  return { [CREATED_ORGANIZATION_STATE]: organization };
}

/**
 * Function createdOrganizationOf
 *
 * @description
 * Reads the created organization from a navigation state, or null when the state holds none or
 * holds a value that is not a complete organization choice (history state comes back from the
 * browser and is checked like any other input).
 *
 * @param {unknown} state - The navigation's `extras.state`.
 * @returns {OrganizationChoice | null} The created organization, or null.
 */
export function createdOrganizationOf(state: unknown): OrganizationChoice | null {
  if (typeof state !== 'object' || state === null) return null;
  const value: unknown = (state as Record<string, unknown>)[CREATED_ORGANIZATION_STATE];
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
  return valid ? { ...(candidate as unknown as OrganizationChoice), deletion: null } : null;
}
