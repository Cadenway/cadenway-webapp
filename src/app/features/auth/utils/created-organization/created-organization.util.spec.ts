import { describe, expect, it } from 'vitest';

import type { OrganizationChoice } from '../../models/organization/organization.interface';
import {
  createdOrganizationOf,
  createdOrganizationState,
  withoutCreatedOrganization,
} from './created-organization.util';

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
  it('reads back the organization and the logo flag handed over in the navigation state', () => {
    expect(createdOrganizationOf(createdOrganizationState(studioNord, true))).toEqual({
      organization: studioNord,
      logoLost: true,
    });
    expect(createdOrganizationOf(createdOrganizationState(studioNord, false))?.logoLost).toBe(
      false,
    );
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

describe('withoutCreatedOrganization', () => {
  it('drops the handed-over organization and keeps the rest of the history state', () => {
    expect(
      withoutCreatedOrganization({
        navigationId: 4,
        ...createdOrganizationState(studioNord, true),
      }),
    ).toEqual({ navigationId: 4 });
    expect(withoutCreatedOrganization(null)).toEqual({});
  });
});
