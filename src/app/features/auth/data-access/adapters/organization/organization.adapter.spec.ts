import { describe, expect, it } from 'vitest';

import {
  organizationChoice,
  ownedOrganizationDeletion,
  receivedInvitation,
} from './organization.adapter';

describe('organization adapters', () => {
  it('keeps the chooser fields of an organization', () => {
    expect(
      organizationChoice({
        id: 'org-atelier-nord',
        name: 'Atelier Nord',
        slug: 'atelier-nord',
        role: 'owner',
        memberCount: 18,
        plan: 'team',
        joinedAt: '2026-11-01T10:00:00Z',
      }),
    ).toEqual({
      id: 'org-atelier-nord',
      name: 'Atelier Nord',
      slug: 'atelier-nord',
      role: 'owner',
      memberCount: 18,
      plan: 'team',
      deletion: null,
    });
  });

  it('keeps the pending deletion of an owned organization', () => {
    expect(
      organizationChoice({
        id: 'org-atelier-nord',
        name: 'Atelier Nord',
        slug: 'atelier-nord',
        role: 'owner',
        memberCount: 18,
        plan: 'team',
        joinedAt: '2026-11-01T10:00:00Z',
        deletion: { id: 'deletion-nord', deleteAt: '2027-01-01T10:00:00Z' },
      }).deletion,
    ).toEqual({ id: 'deletion-nord', deleteAt: '2027-01-01T10:00:00Z' });
  });

  it('names the organization of a listed deletion', () => {
    expect(
      ownedOrganizationDeletion({
        id: 'deletion-nord',
        organizationId: 'org-atelier-nord',
        name: 'Atelier Nord',
        slug: 'atelier-nord',
        deleteAt: '2027-01-01T10:00:00Z',
      }),
    ).toEqual({
      id: 'deletion-nord',
      organizationId: 'org-atelier-nord',
      organizationName: 'Atelier Nord',
      deleteAt: '2027-01-01T10:00:00Z',
    });
  });

  it('flattens the inviting organization and the inviter of an invitation', () => {
    expect(
      receivedInvitation({
        id: 'invitation-lumen',
        organization: {
          id: 'org-lumen',
          name: 'Lumen Cooperative',
          slug: 'lumen',
          description: null,
          memberCount: 41,
        },
        role: 'member',
        invitedBy: { userId: 'user-ines', name: 'Inès Robert' },
        expiresAt: '2026-11-15T10:00:00Z',
      }),
    ).toEqual({
      id: 'invitation-lumen',
      organizationName: 'Lumen Cooperative',
      role: 'member',
      inviterName: 'Inès Robert',
      expiresAt: '2026-11-15T10:00:00Z',
    });
  });
});
