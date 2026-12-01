import type { Member } from '@cadenway/api-client';
import { describe, expect, it } from 'vitest';

import { toShareDirectoryEntry } from './list-access.adapter';

/**
 * Constant LEA
 *
 * @description
 * Léa Petit, a member of Atelier Nord, as the gateway answers her.
 *
 * @type {Member}
 */
const LEA: Member = {
  id: 'm-lea',
  userId: 'u-lea',
  name: 'Léa Petit',
  email: 'lea.petit@ateliernord.fr',
  role: 'member',
  joinedAt: '2026-03-01T09:00:00Z',
  version: 2,
};

describe('toShareDirectoryEntry', () => {
  it('keeps the membership and the status message with its version', () => {
    expect(
      toShareDirectoryEntry({
        ...LEA,
        statusMessage: {
          icon: 'users',
          text: 'In a meeting',
          clearAfter: '1-hour',
          clearsAt: '2026-11-24T10:00:00Z',
        },
        statusMessageVersion: 4,
      }),
    ).toEqual({
      userId: 'u-lea',
      name: 'Léa Petit',
      email: 'lea.petit@ateliernord.fr',
      guest: false,
      memberId: 'm-lea',
      status: {
        memberId: 'm-lea',
        status: {
          message: {
            icon: 'users',
            text: 'In a meeting',
            clearsAt: Date.parse('2026-11-24T10:00:00Z'),
          },
          version: 4,
        },
      },
    });
  });

  it('tells no message at a version apart from an answer without the fields', () => {
    expect(
      toShareDirectoryEntry({ ...LEA, statusMessage: null, statusMessageVersion: 0 }).status,
    ).toEqual({ memberId: 'm-lea', status: { message: null, version: 0 } });
    expect(toShareDirectoryEntry(LEA).status).toEqual({ memberId: 'm-lea', status: null });
  });
});
