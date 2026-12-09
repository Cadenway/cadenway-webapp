import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { AuthApi } from '../../data-access/services/auth-api/auth-api.service';
import type { PendingCreation } from '../../models/organization-creation/organization-creation.interface';
import { AuthStorageService } from '../auth-storage/auth-storage.service';
import { SignOut } from './sign-out.service';

/**
 * Function pending
 *
 * @description
 * A pending creation of an account, as the tab keeps it.
 *
 * @param {string} accountId - The account.
 * @param {string} key - Its `Idempotency-Key`.
 * @returns {PendingCreation} The entry.
 */
function pending(accountId: string, key: string): PendingCreation {
  return {
    key,
    body: { name: 'Atelier Nord', teamSize: '6-20', primaryUse: 'other' },
    submittedAt: Date.now() - 60_000,
    accountId,
    sendings: 1,
    protectedByReplay: true,
    notBefore: 0,
    fallbackPauseMs: null,
    withLogo: false,
    renewed: false,
  };
}

describe('SignOut', () => {
  let signOut: Mock<() => Promise<string | null>>;
  let navigateByUrl: Mock<(url: string) => Promise<boolean>>;

  beforeEach(() => {
    signOut = vi.fn(() => Promise.resolve('user-hugo'));
    navigateByUrl = vi.fn(() => Promise.resolve(true));
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthApi, useValue: { signOut } },
        { provide: Router, useValue: { navigateByUrl } },
      ],
    });
  });

  it('closes the session, forgets the recent tasks, then opens the signed-out screen', async () => {
    localStorage.setItem('cadenway-recent-tasks:u1:o1', '[]');
    localStorage.setItem('cadenway-remembered-accounts', '[]');

    await expect(TestBed.inject(SignOut).run()).resolves.toBe(true);

    expect(localStorage.getItem('cadenway-recent-tasks:u1:o1')).toBeNull();
    expect(localStorage.getItem('cadenway-remembered-accounts')).toBe('[]');
    localStorage.clear();

    expect(signOut).toHaveBeenCalledOnce();
    expect(navigateByUrl).toHaveBeenCalledWith('/logged-out?reason=signed-out', {
      replaceUrl: true,
    });
  });

  it('settles the creation of the account whose session closed as unknown, and touches no other account', async () => {
    const storage: AuthStorageService = TestBed.inject(AuthStorageService);
    const camille: PendingCreation = pending(
      'user-camille',
      '019afb2c-4d1e-7a3b-8c5d-6e7f8a9b0c1d',
    );
    storage.keepPendingCreation(camille);
    storage.keepPendingCreation(pending('user-hugo', '019afb2c-4d1e-7a3b-8c5d-6e7f8a9b0c2e'));
    storage.keepCreationProof({ accountId: 'user-hugo', supported: true, keyStatusSeen: false });
    for (const accountId of ['user-camille', 'user-hugo']) {
      const record: string = JSON.stringify({ accountId, createdAt: Date.now() });
      storage.keepCreatedOrganization(accountId, record);
      storage.keepLostLogo(
        accountId,
        'org-studio',
        JSON.stringify({
          accountId,
          createdAt: Date.now(),
          organizationId: 'org-studio',
          name: 'Studio',
        }),
      );
    }
    sessionStorage.setItem('cadenway-sign-in-return', '/atelier-nord');

    await expect(TestBed.inject(SignOut).run()).resolves.toBe(true);

    expect(storage.pendingCreations()).toEqual([camille]);
    expect(storage.creationProof()).toBeNull();
    expect(storage.creationOutcomes('user-hugo')).toMatchObject([
      { key: '019afb2c-4d1e-7a3b-8c5d-6e7f8a9b0c2e', name: 'Atelier Nord', outcome: 'unknown' },
    ]);
    expect(storage.creationOutcomes('user-camille')).toEqual([]);
    for (const accountId of ['user-camille', 'user-hugo']) {
      expect(storage.createdOrganization(accountId)).not.toBeNull();
      expect(storage.lostLogos(accountId)).toHaveLength(1);
    }
    expect(sessionStorage.getItem('cadenway-sign-in-return')).toBe('/atelier-nord');
    sessionStorage.clear();
  });

  it('settles the creation of no account when the closed session could not be read', async () => {
    signOut.mockResolvedValueOnce(null);
    const storage: AuthStorageService = TestBed.inject(AuthStorageService);
    storage.keepPendingCreation(pending('user-camille', '019afb2c-4d1e-7a3b-8c5d-6e7f8a9b0c1d'));

    await expect(TestBed.inject(SignOut).run()).resolves.toBe(true);

    expect(storage.pendingCreations()).toHaveLength(1);
    sessionStorage.clear();
  });

  it('stays on the page when the gateway refuses', async () => {
    signOut.mockRejectedValueOnce(new Error('unavailable'));
    localStorage.setItem('cadenway-recent-tasks:u1:o1', '[]');
    sessionStorage.setItem('cadenway-created-organization:user-hugo', '{}');

    await expect(TestBed.inject(SignOut).run()).resolves.toBe(false);
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(localStorage.getItem('cadenway-recent-tasks:u1:o1')).toBe('[]');
    expect(sessionStorage.getItem('cadenway-created-organization:user-hugo')).toBe('{}');
    localStorage.clear();
    sessionStorage.clear();
  });

  it('leaves locally without asking the gateway: forgets the recent tasks and opens the signed-out screen', async () => {
    localStorage.setItem('cadenway-recent-tasks:u1:o1', '[]');
    localStorage.setItem('cadenway-remembered-accounts', '[]');
    sessionStorage.setItem('cadenway-created-organization:user-camille', '{}');

    await TestBed.inject(SignOut).leaveLocally('user-camille');

    expect(sessionStorage.getItem('cadenway-created-organization:user-camille')).toBe('{}');
    expect(localStorage.getItem('cadenway-recent-tasks:u1:o1')).toBeNull();
    expect(localStorage.getItem('cadenway-remembered-accounts')).toBe('[]');
    localStorage.clear();
    expect(signOut).not.toHaveBeenCalled();
    expect(navigateByUrl).toHaveBeenCalledWith('/logged-out?reason=signed-out', {
      replaceUrl: true,
    });
  });
});
