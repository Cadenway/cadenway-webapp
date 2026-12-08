import { describe, expect, it } from 'vitest';

import type { OrganizationChoice } from '../../models/organization/organization.interface';
import { createdOrganizationOf, createdOrganizationState } from './created-organization.util';

/**
 * Constant studioNord
 *
 * @description
 * An organization the person has just created.
 *
 * @type {OrganizationChoice}
 */
const studioNord: OrganizationChoice = {
  id: 'org-studio-nord',
  name: 'Studio Nord',
  slug: 'studio-nord',
  role: 'owner',
  memberCount: 1,
  plan: 'free',
  deletion: null,
};

describe('createdOrganizationOf', () => {
  it('reads back the organization handed over in the navigation state', () => {
    expect(createdOrganizationOf(createdOrganizationState(studioNord))).toEqual(studioNord);
  });

  it('ignores a missing or incomplete state', () => {
    expect(createdOrganizationOf(undefined)).toBeNull();
    expect(createdOrganizationOf({ navigationId: 3 })).toBeNull();
    expect(createdOrganizationOf({ createdOrganization: { id: 'org-studio-nord' } })).toBeNull();
    expect(
      createdOrganizationOf({ createdOrganization: { ...studioNord, role: 'superuser' } }),
    ).toBeNull();
  });
});
