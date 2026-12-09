import { describe, expect, it } from 'vitest';

import type { PendingCreation } from '../../models/organization-creation/organization-creation.interface';
import {
  evictedPendingCreations,
  isReplayProtected,
  keptPendingCreations,
  OTHER_PENDING_CREATIONS_MAX,
  PENDING_CREATION_KEEP_MS,
  currentPendingCreations,
  pendingCreationText,
  readCreationProof,
  readPendingCreation,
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
  it('reads back what it stores under the entry key, and the list of the previous version', () => {
    expect(readPendingCreation(pendingCreationText(entry))).toEqual(entry);
    expect(readPendingCreation(null)).toBeNull();
    expect(readPendingCreation('{')).toBeNull();
    expect(readPendingCreation(JSON.stringify({ ...entry, key: '' }))).toBeNull();
    expect(readPendingCreations(JSON.stringify([entry]))).toEqual([entry]);
  });

  it('reads one entry per account, the most recently submitted', () => {
    const renewed: PendingCreation = {
      ...entry,
      key: '019afb2c-4d1e-7a3b-8c5d-6e7f8a9b0c2e',
      submittedAt: entry.submittedAt + 1,
    };
    const other: PendingCreation = { ...entry, key: 'key-noah', accountId: 'user-noah' };
    expect(currentPendingCreations([renewed, entry, other])).toEqual([renewed, other]);
    expect(currentPendingCreations([entry, { ...entry, key: `${entry.key}0` }])).toEqual([
      { ...entry, key: `${entry.key}0` },
    ]);
  });

  it('keeps a body without invitations as it was sent', () => {
    const body: PendingCreation['body'] = {
      name: 'Atelier Nord',
      teamSize: '1-5',
      primaryUse: 'other',
    };
    expect(readPendingCreations(JSON.stringify([{ ...entry, body }]))).toEqual([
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

  it('keeps the entries of other accounts, bounded in number and age', () => {
    const now: number = entry.submittedAt;
    const others: PendingCreation[] = Array.from(
      { length: OTHER_PENDING_CREATIONS_MAX + 1 },
      (_: unknown, index: number): PendingCreation => ({
        ...entry,
        key: `019afb2c-4d1e-7a3b-8c5d-6e7f8a9b0c${String(index).padStart(2, '0')}`,
        accountId: `user-${String(index)}`,
        submittedAt: now - (index + 1) * 60 * 60 * 1000,
      }),
    );
    const stale: PendingCreation = {
      ...entry,
      key: '019afb2c-4d1e-7a3b-8c5d-6e7f8a9b0cff',
      accountId: 'user-stale',
      submittedAt: now - PENDING_CREATION_KEEP_MS,
    };
    const replaced: PendingCreation = { ...entry, sendings: 0 };

    const kept: PendingCreation[] = keptPendingCreations([replaced, stale, ...others], entry, now);

    expect(kept).toHaveLength(OTHER_PENDING_CREATIONS_MAX + 1);
    expect(kept.at(-1)).toEqual(entry);
    expect(kept.map((stored: PendingCreation) => stored.accountId)).not.toContain('user-stale');
    expect(kept.map((stored: PendingCreation) => stored.accountId)).not.toContain(
      `user-${String(OTHER_PENDING_CREATIONS_MAX)}`,
    );
    expect(kept.slice(0, -1)).toEqual(others.slice(0, OTHER_PENDING_CREATIONS_MAX));
    expect(evictedPendingCreations([replaced, stale, ...others], kept, entry)).toEqual([
      stale,
      others[OTHER_PENDING_CREATIONS_MAX],
    ]);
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
