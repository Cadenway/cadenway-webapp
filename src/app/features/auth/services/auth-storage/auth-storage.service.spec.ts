import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it } from 'vitest';

import { AuthStorageService } from './auth-storage.service';

describe('AuthStorageService', () => {
  afterEach(() => {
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

  it('keeps one creation record per account, the five most recent of other accounts, and drops unreadable ones', () => {
    const storage: AuthStorageService = TestBed.inject(AuthStorageService);
    const record: (accountId: string, createdAt: number) => string = (
      accountId: string,
      createdAt: number,
    ): string => JSON.stringify({ accountId, createdAt });
    for (let index: number = 1; index <= 6; index += 1) {
      storage.keepCreationOutcome(`user-${String(index)}`, record(`user-${String(index)}`, index));
    }
    sessionStorage.setItem('cadenway-creation-outcome:user-broken', 'not json');

    expect(storage.keepCreationOutcome('user-camille', record('user-camille', 100))).toBe(true);

    expect(storage.creationOutcome('user-camille')).toBe(record('user-camille', 100));
    expect(storage.creationOutcome('user-1')).toBeNull();
    expect(sessionStorage.getItem('cadenway-creation-outcome:user-broken')).toBeNull();
    for (let index: number = 2; index <= 6; index += 1) {
      expect(storage.creationOutcome(`user-${String(index)}`)).not.toBeNull();
    }
    expect(storage.createdOrganization('user-camille')).toBeNull();
  });
});
