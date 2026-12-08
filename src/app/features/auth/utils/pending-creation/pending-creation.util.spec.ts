import { describe, expect, it } from 'vitest';

import type { PendingCreation } from '../../models/organization-creation/organization-creation.interface';
import {
  isReplayProtected,
  pendingCreationsText,
  readCreationProof,
  readPendingCreations,
} from './pending-creation.util';

/**
 * Constant entry
 *
 * @description
 * A pending creation of Atelier Nord.
 *
 * @type {PendingCreation}
 */
const entry: PendingCreation = {
  key: '019afb2c-4d1e-7a3b-8c5d-6e7f8a9b0c1d',
  body: {
    name: 'Atelier Nord',
    teamSize: '6-20',
    primaryUse: 'product-engineering',
    inviteEmails: ['ines.robert@ateliernord.fr'],
  },
  submittedAt: 1_765_000_000_000,
  accountId: 'user-camille',
  sendings: 1,
  protectedByReplay: true,
  notBefore: 0,
  fallbackPauseMs: null,
  withLogo: false,
  renewed: false,
};

describe('pending creation storage', () => {
  it('reads back what it stores, and removes the record once empty', () => {
    expect(readPendingCreations(pendingCreationsText([entry]))).toEqual([entry]);
    expect(pendingCreationsText([])).toBeNull();
  });

  it('keeps a body without invitations as it was sent', () => {
    const body: PendingCreation['body'] = {
      name: 'Atelier Nord',
      teamSize: '1-5',
      primaryUse: 'other',
    };
    expect(readPendingCreations(pendingCreationsText([{ ...entry, body }]))).toEqual([
      { ...entry, body },
    ]);
  });

  it('leaves out unreadable records and incomplete entries', () => {
    expect(readPendingCreations(null)).toEqual([]);
    expect(readPendingCreations('{')).toEqual([]);
    expect(readPendingCreations(JSON.stringify(entry))).toEqual([]);
    expect(
      readPendingCreations(
        JSON.stringify([
          { ...entry, key: '' },
          { ...entry, body: { ...entry.body, teamSize: '7' } },
          { ...entry, body: { ...entry.body, inviteEmails: [3] } },
          { ...entry, submittedAt: -1 },
          { ...entry, fallbackPauseMs: 'soon' },
          entry,
        ]),
      ),
    ).toEqual([entry]);
  });

  it('proves replay protection for the account of the proof only', () => {
    const proof: ReturnType<typeof readCreationProof> = readCreationProof(
      JSON.stringify({ accountId: 'user-camille', supported: false, keyStatusSeen: true }),
    );

    expect(isReplayProtected(proof, 'user-camille')).toBe(true);
    expect(isReplayProtected(proof, 'user-hugo')).toBe(false);
    expect(
      isReplayProtected(
        { accountId: 'user-camille', supported: false, keyStatusSeen: false },
        'user-camille',
      ),
    ).toBe(false);
    expect(isReplayProtected(readCreationProof('{"accountId":1}'), 'user-camille')).toBe(false);
  });
});
