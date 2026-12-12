import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import type { PendingCreation } from '../../models/organization-creation/organization-creation.interface';
import type { OrganizationChoice } from '../../models/organization/organization.interface';
import { CREATION_OUTCOMES_MAX } from '../../utils/created-organization/created-organization.util';
import { AuthStorageService } from './auth-storage.service';

/**
 * Function pending
 *
 * @description
 * A pending creation of an account, submitted some time ago.
 *
 * @param {string} accountId - The account.
 * @param {number} sendings - How many times it was sent.
 * @param {number} [age] - How long ago it was submitted, in milliseconds.
 * @returns {PendingCreation} The entry.
 */
function pending(accountId: string, sendings: number, age: number = 60_000): PendingCreation {
  return {
    key: `019afb2c-4d1e-7a3b-8c5d-${accountId.padStart(12, '0').slice(-12)}`,
    body: { name: `Studio ${accountId}`, teamSize: '6-20', primaryUse: 'other' },
    submittedAt: Date.now() - age,
    accountId,
    sendings,
    protectedByReplay: true,
    notBefore: 0,
    fallbackPauseMs: null,
    withLogo: false,
    renewed: false,
  };
}

/**
 * Function refuse
 *
 * @description
 * Makes the tab's storage refuse every write of a key, as a full or blocked storage would.
 *
 * @param {string} refused - The key whose writes fail.
 */
function refuse(refused: string): void {
  const write: (key: string, value: string) => void =
    Storage.prototype.setItem.bind(sessionStorage);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key: string, value: string): void => {
    if (key === refused) {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    }
    write(key, value);
  });
}
/**
 * Function lostLogo
 *
 * @description
 * A lost logo record (`storedLostLogo`) of an account's created organization.
 *
 * @param {string} accountId - The account.
 * @param {string} organizationId - The created organization.
 * @param {number} createdAt - When it was created.
 * @returns {string} The record.
 */
function lostLogo(accountId: string, organizationId: string, createdAt: number): string {
  return JSON.stringify({ accountId, createdAt, organizationId, name: `Studio ${organizationId}` });
}
describe('AuthStorageService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('keeps the challenge token and the return path in this tab until cleared', () => {
    const storage: AuthStorageService = TestBed.inject(AuthStorageService);

    storage.keepChallengeToken('fixture-challenge-token');
    storage.keepReturnUrl('/invite/invitation-lumen');
    expect(storage.challengeToken()).toBe('fixture-challenge-token');
    expect(storage.returnUrl()).toBe('/invite/invitation-lumen');
    expect(localStorage.length).toBe(0);

    storage.keepChallengeToken(null);
    storage.keepReturnUrl(null);
    expect(storage.challengeToken()).toBeNull();
    expect(storage.returnUrl()).toBeNull();
  });

  it('keeps the desktop SSO record in this tab, reads it back and reports a refused write', () => {
    const storage: AuthStorageService = TestBed.inject(AuthStorageService);

    expect(storage.keepDesktopSsoReturn('{"challenge":"c"}')).toBe(true);
    expect(storage.desktopSsoReturn()).toBe('{"challenge":"c"}');
    expect(sessionStorage.getItem('cadenway-desktop-sso-return')).toBe('{"challenge":"c"}');
    expect(storage.keepDesktopSsoReturn(null)).toBe(true);
    expect(storage.desktopSsoReturn()).toBeNull();

    refuse('cadenway-desktop-sso-return');
    expect(storage.keepDesktopSsoReturn('{"challenge":"c"}')).toBe(false);
  });

  it('keeps the lost logo records of the five most recent other accounts, and drops unreadable ones', () => {
    const storage: AuthStorageService = TestBed.inject(AuthStorageService);
    for (let index: number = 1; index <= 6; index += 1) {
      const accountId: string = `user-${String(index)}`;
      storage.keepLostLogo(accountId, 'org-studio', lostLogo(accountId, 'org-studio', index));
    }
    sessionStorage.setItem('cadenway-created-logo-lost:user-broken', 'not json');

    storage.keepLostLogo('user-camille', 'org-studio', lostLogo('user-camille', 'org-studio', 100));

    expect(storage.lostLogos('user-camille')).toEqual([
      { organizationId: 'org-studio', name: 'Studio org-studio' },
    ]);
    expect(storage.lostLogos('user-1')).toEqual([]);
    expect(sessionStorage.getItem('cadenway-created-logo-lost:user-broken')).toBeNull();
    for (let index: number = 2; index <= 6; index += 1) {
      expect(storage.lostLogos(`user-${String(index)}`)).toHaveLength(1);
    }
  });

  it('keeps one lost logo notice per creation: a new creation, or a successful upload, touches only its own', () => {
    const storage: AuthStorageService = TestBed.inject(AuthStorageService);
    sessionStorage.setItem(
      'cadenway-created-logo-lost:user-camille',
      lostLogo('user-camille', 'org-nord', 1),
    );

    storage.keepLostLogo('user-camille', 'org-studio', lostLogo('user-camille', 'org-studio', 2));
    expect(storage.lostLogos('user-camille')).toEqual([
      { organizationId: 'org-nord', name: 'Studio org-nord' },
      { organizationId: 'org-studio', name: 'Studio org-studio' },
    ]);

    storage.keepLostLogo('user-camille', 'org-pivot', null);
    storage.keepLostLogo('user-camille', 'org-nord', null);
    expect(storage.lostLogos('user-camille')).toEqual([
      { organizationId: 'org-studio', name: 'Studio org-studio' },
    ]);
    expect(storage.lostLogos('user-noah')).toEqual([]);
  });

  it('keeps several unresolved creations per account, read back, the most recent of the tab only', () => {
    const storage: AuthStorageService = TestBed.inject(AuthStorageService);
    for (let index: number = 0; index <= CREATION_OUTCOMES_MAX; index += 1) {
      vi.setSystemTime(1_000 + index);
      expect(
        storage.keepCreationOutcome({
          key: `key-${String(index)}`,
          accountId: index % 2 === 0 ? 'user-camille' : 'user-noah',
          name: `Studio ${String(index)}`,
          outcome: 'unknown',
        }),
      ).toBe(true);
    }
    vi.useRealTimers();

    const camille: string[] = storage
      .creationOutcomes('user-camille')
      .map((record: { key: string }) => record.key);
    expect(camille).not.toContain('key-0');
    expect(camille).toContain('key-20');
    expect([
      ...camille,
      ...storage.creationOutcomes('user-noah').map((record: { key: string }) => record.key),
    ]).toHaveLength(CREATION_OUTCOMES_MAX);

    storage.forgetCreationOutcome('key-20');
    expect(
      storage.creationOutcomes('user-camille').map((record: { key: string }) => record.key),
    ).not.toContain('key-20');

    refuse('cadenway-creation-outcomes');
    expect(
      storage.keepCreationOutcome({
        key: 'key-x',
        accountId: 'user-camille',
        name: 'X',
        outcome: 'unknown',
      }),
    ).toBe(false);
  });

  it('moves the records the previous version kept under one key to the key of their account', () => {
    const storage: AuthStorageService = TestBed.inject(AuthStorageService);
    const created: string = JSON.stringify({
      accountId: 'user-camille',
      createdAt: Date.now(),
      organization: { id: 'org-atelier-nord' },
    });
    const logo: string = JSON.stringify({
      accountId: 'user-noah',
      createdAt: Date.now(),
      organizationId: 'org-studio',
      name: 'Studio',
    });
    sessionStorage.setItem('cadenway-created-organization', created);
    sessionStorage.setItem('cadenway-created-logo-lost', logo);

    expect(storage.createdOrganization('user-noah')).toBeNull();
    expect(storage.createdOrganization('user-camille')).toBe(created);
    expect(sessionStorage.getItem('cadenway-created-organization')).toBeNull();
    expect(storage.lostLogos('user-noah')).toEqual([
      { organizationId: 'org-studio', name: 'Studio' },
    ]);
    expect(sessionStorage.getItem('cadenway-created-logo-lost')).toBeNull();

    const newer: string = JSON.stringify({ accountId: 'user-camille', createdAt: Date.now() + 1 });
    storage.keepCreatedOrganization('user-camille', newer);
    sessionStorage.setItem('cadenway-created-organization', created);
    expect(storage.createdOrganization('user-camille')).toBe(newer);
    expect(sessionStorage.getItem('cadenway-created-organization')).toBeNull();
  });

  it('drops a record of the previous version that names no account, and keeps one whose move fails', () => {
    const storage: AuthStorageService = TestBed.inject(AuthStorageService);
    sessionStorage.setItem('cadenway-created-logo-lost', JSON.stringify({ createdAt: 1 }));
    expect(storage.lostLogos('user-camille')).toEqual([]);
    expect(sessionStorage.getItem('cadenway-created-logo-lost')).toBeNull();

    const created: string = JSON.stringify({ accountId: 'user-camille', createdAt: Date.now() });
    sessionStorage.setItem('cadenway-created-organization', created);
    refuse('cadenway-created-organization:user-camille');
    expect(storage.createdOrganization('user-camille')).toBeNull();
    expect(sessionStorage.getItem('cadenway-created-organization')).toBe(created);
  });

  it('settles a sent creation never proven honoured for the chooser, its unknown outcome first', () => {
    const storage: AuthStorageService = TestBed.inject(AuthStorageService);
    storage.keepPendingCreation({ ...pending('user-camille', 2), protectedByReplay: false });
    storage.keepPendingCreation(pending('user-noah', 1));

    expect(storage.settleUnresolvedCreation('user-noah')).toBeNull();
    expect(storage.settleUnresolvedCreation('user-camille')).toMatchObject({ outcome: 'unknown' });
    expect(storage.pendingCreations().map((entry: PendingCreation) => entry.accountId)).toEqual([
      'user-noah',
    ]);
    expect(storage.creationOutcomes('user-camille')).toHaveLength(1);
  });

  it('keeps the sent creation when its outcome cannot be recorded, and drops it once dismissed', () => {
    const storage: AuthStorageService = TestBed.inject(AuthStorageService);
    const entry: PendingCreation = { ...pending('user-camille', 2), protectedByReplay: false };
    storage.keepPendingCreation(entry);
    refuse('cadenway-creation-outcomes');

    expect(storage.settleUnresolvedCreation('user-camille')).toMatchObject({ key: entry.key });
    expect(storage.pendingCreations()).toEqual([entry]);

    storage.forgetUnresolvedCreation(entry.key);
    expect(storage.pendingCreations()).toEqual([]);
  });

  describe('a sign-out', () => {
    it('records the creation of the signed-out account sent at least once as unknown before dropping it, and keeps its records', () => {
      const storage: AuthStorageService = TestBed.inject(AuthStorageService);
      const other: PendingCreation = pending('user-noah', 1);
      storage.keepPendingCreation(other);
      storage.keepPendingCreation(pending('user-camille', 2));
      storage.keepCreationProof({
        accountId: 'user-camille',
        supported: true,
        keyStatusSeen: true,
      });
      const record: string = JSON.stringify({ accountId: 'user-camille', createdAt: Date.now() });
      storage.keepCreatedOrganization('user-camille', record);
      const logo: string = lostLogo('user-camille', 'org-studio', Date.now());
      storage.keepLostLogo('user-camille', 'org-studio', logo);

      storage.settleSignedOutCreations('user-camille');

      expect(storage.pendingCreations()).toEqual([other]);
      expect(storage.creationOutcomes('user-camille')).toMatchObject([
        { key: pending('user-camille', 2).key, name: 'Studio user-camille', outcome: 'unknown' },
      ]);
      expect(storage.creationProof()).toBeNull();
      expect(storage.createdOrganization('user-camille')).toBe(record);
      expect(storage.lostLogos('user-camille')).toHaveLength(1);
      expect(storage.creationOutcomes('user-noah')).toEqual([]);
    });

    it('drops a creation never sent without a record', () => {
      const storage: AuthStorageService = TestBed.inject(AuthStorageService);
      storage.keepPendingCreation(pending('user-camille', 0));

      storage.settleSignedOutCreations('user-camille');

      expect(storage.pendingCreations()).toEqual([]);
      expect(storage.creationOutcomes('user-camille')).toEqual([]);
    });

    it('keeps the creation when its unknown outcome cannot be recorded', () => {
      const storage: AuthStorageService = TestBed.inject(AuthStorageService);
      const entry: PendingCreation = pending('user-camille', 1);
      storage.keepPendingCreation(entry);
      refuse('cadenway-creation-outcomes');

      storage.settleSignedOutCreations('user-camille');

      expect(storage.pendingCreations()).toEqual([entry]);
    });
  });

  describe('the bound of the pending creations', () => {
    it('records an evicted creation sent at least once as unknown for its account, and drops one never sent', () => {
      const storage: AuthStorageService = TestBed.inject(AuthStorageService);
      storage.keepPendingCreation(pending('user-old', 1, 23 * 3_600_000));
      for (let index: number = 1; index <= 5; index += 1) {
        storage.keepPendingCreation(
          pending(`user-${String(index)}`, index === 1 ? 0 : 1, 60_000 - index),
        );
      }
      storage.keepPendingCreation(pending('user-expired', 2, 25 * 3_600_000));

      expect(storage.keepPendingCreation(pending('user-camille', 0))).toBe(true);

      const accounts: string[] = storage
        .pendingCreations()
        .map((entry: PendingCreation) => entry.accountId);
      expect(accounts).not.toContain('user-old');
      expect(accounts).not.toContain('user-expired');
      expect(accounts).toHaveLength(6);
      expect(storage.creationOutcomes('user-old')).toMatchObject([
        { outcome: 'unknown', name: 'Studio user-old' },
      ]);
      expect(storage.creationOutcomes('user-expired')).toMatchObject([{ outcome: 'unknown' }]);
    });

    it('keeps an evicted creation sent at least once when its outcome cannot be recorded', () => {
      const storage: AuthStorageService = TestBed.inject(AuthStorageService);
      const expired: PendingCreation = pending('user-expired', 1, 25 * 3_600_000);
      sessionStorage.setItem(`cadenway-pending-creation:${expired.key}`, JSON.stringify(expired));
      refuse('cadenway-creation-outcomes');

      expect(storage.keepPendingCreation(pending('user-camille', 0))).toBe(true);

      expect(
        storage
          .pendingCreations()
          .map((entry: PendingCreation) => entry.key)
          .sort(),
      ).toEqual([expired.key, pending('user-camille', 0).key].sort());
    });

    it('reports an update of an entry that the tab did not keep, its pause included', () => {
      const storage: AuthStorageService = TestBed.inject(AuthStorageService);
      const entry: PendingCreation = pending('user-camille', 1);
      expect(storage.keepPendingCreation(entry)).toBe(true);
      refuse(`cadenway-pending-creation:${entry.key}`);

      expect(storage.keepPendingCreation({ ...entry, notBefore: Date.now() + 30_000 })).toBe(false);
      expect(storage.pendingCreations()).toEqual([entry]);
    });
  });

  describe('the pending creations, one key each', () => {
    it('removes an entry without any write, even when the storage refuses every write', () => {
      const storage: AuthStorageService = TestBed.inject(AuthStorageService);
      const other: PendingCreation = pending('user-noah', 1);
      const entry: PendingCreation = pending('user-camille', 1);
      storage.keepPendingCreation(other);
      storage.keepPendingCreation(entry);
      const write: Mock = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((): void => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      }) as Mock;

      expect(storage.forgetPendingCreation(entry.key)).toBe(true);
      expect(write).not.toHaveBeenCalled();
      expect(storage.pendingCreations()).toEqual([other]);
    });

    it('leaves another account entry as it was through every failure of an entry update or removal', () => {
      const storage: AuthStorageService = TestBed.inject(AuthStorageService);
      const other: PendingCreation = pending('user-noah', 1);
      const entry: PendingCreation = pending('user-camille', 1);
      storage.keepPendingCreation(other);
      storage.keepPendingCreation(entry);
      const kept: string | null = sessionStorage.getItem(`cadenway-pending-creation:${other.key}`);
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation((): void => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      });
      vi.spyOn(Storage.prototype, 'removeItem').mockImplementation((): void => {
        throw new DOMException('The storage is unavailable.', 'SecurityError');
      });

      expect(storage.keepPendingCreation({ ...entry, notBefore: Date.now() + 600_000 })).toBe(
        false,
      );
      expect(storage.forgetPendingCreation(entry.key)).toBe(false);
      vi.restoreAllMocks();

      expect(sessionStorage.getItem(`cadenway-pending-creation:${other.key}`)).toBe(kept);
      expect(
        storage
          .pendingCreations()
          .map((stored: PendingCreation) => stored.key)
          .sort(),
      ).toEqual([entry.key, other.key].sort());
    });

    it('replaces the entry of the same account under a renewed key', () => {
      const storage: AuthStorageService = TestBed.inject(AuthStorageService);
      const refused: PendingCreation = pending('user-camille', 1);
      const renewed: PendingCreation = {
        ...refused,
        key: '019afb2c-4d1e-7a3b-8c5d-00000000beef',
        submittedAt: refused.submittedAt + 1,
        sendings: 0,
        renewed: true,
      };
      storage.keepPendingCreation(refused);

      expect(storage.keepPendingCreation(renewed)).toBe(true);
      expect(storage.pendingCreations()).toEqual([renewed]);
      expect(sessionStorage.getItem(`cadenway-pending-creation:${refused.key}`)).toBeNull();
    });

    it('settles an entry whose key has an outcome record for its account: it reads as gone', () => {
      const storage: AuthStorageService = TestBed.inject(AuthStorageService);
      const entry: PendingCreation = pending('user-camille', 1);
      storage.keepPendingCreation(entry);
      storage.keepCreationOutcome({
        key: entry.key,
        accountId: 'user-camille',
        name: 'Studio user-camille',
        outcome: 'unknown',
      });

      expect(storage.pendingCreations()).toEqual([]);
      expect(sessionStorage.getItem(`cadenway-pending-creation:${entry.key}`)).toBeNull();
    });

    it('removes, unread, the shared list of an unreleased development build', () => {
      const storage: AuthStorageService = TestBed.inject(AuthStorageService);
      sessionStorage.setItem(
        'cadenway-organization-creations',
        JSON.stringify([pending('user-camille', 1)]),
      );

      expect(storage.pendingCreations()).toEqual([]);
      expect(sessionStorage.getItem('cadenway-organization-creations')).toBeNull();
    });

    it('settles an entry beside a duplicate record only when that record carries the organization', () => {
      const storage: AuthStorageService = TestBed.inject(AuthStorageService);
      const entry: PendingCreation = pending('user-camille', 2);
      storage.keepPendingCreation(entry);
      sessionStorage.setItem(
        'cadenway-creation-outcomes',
        JSON.stringify([
          {
            key: entry.key,
            accountId: 'user-camille',
            name: 'Studio user-camille',
            outcome: 'duplicate',
            createdAt: Date.now(),
          },
        ]),
      );
      expect(storage.pendingCreations()).toEqual([entry]);

      const organization: OrganizationChoice = {
        id: 'org-studio',
        name: 'Studio user-camille',
        slug: 'studio',
        role: 'owner',
        memberCount: 1,
        plan: 'free',
        deletion: null,
      };
      expect(
        storage.keepCreationOutcome({
          key: entry.key,
          accountId: 'user-camille',
          name: 'Studio user-camille',
          outcome: 'duplicate',
          organization,
        }),
      ).toBe(true);
      expect(storage.creationOutcomes('user-camille')).toMatchObject([{ organization }]);
      expect(storage.pendingCreations()).toEqual([]);
    });
  });
});
