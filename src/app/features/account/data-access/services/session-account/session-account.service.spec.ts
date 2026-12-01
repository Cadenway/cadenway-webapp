import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { AuthService, type CurrentUser } from '@cadenway/api-client';
import { NEVER, of, throwError, TimeoutError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { AccountChangedError } from '../notification-preferences-api/account-changed.error';
import { SessionAccount } from './session-account.service';

describe('SessionAccount', () => {
  let getCurrentUser: Mock;
  let account: SessionAccount;

  beforeEach(() => {
    getCurrentUser = vi.fn(() => of({ id: 'u-camille', name: 'Camille Martin' }));
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { getCurrentUser } }],
    });
    account = TestBed.inject(SessionAccount);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns the session account when it is the one shown', async () => {
    const user: CurrentUser = await account.check('u-camille');

    expect(user.id).toBe('u-camille');
  });

  it('refuses another account, or none', async () => {
    await expect(account.check('u-nora')).rejects.toBeInstanceOf(AccountChangedError);
    getCurrentUser.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    await expect(account.current()).rejects.toBeInstanceOf(AccountChangedError);
  });

  it('passes on another failure of the check', async () => {
    const failure: HttpErrorResponse = new HttpErrorResponse({ status: 503 });
    getCurrentUser.mockReturnValue(throwError(() => failure));

    await expect(account.check('u-camille')).rejects.toBe(failure);
  });

  it('gives up a check that never answers after 8 seconds', async () => {
    vi.useFakeTimers();
    getCurrentUser.mockReturnValue(NEVER);

    const checking: Promise<void> = expect(account.check('u-camille')).rejects.toBeInstanceOf(
      TimeoutError,
    );
    await vi.advanceTimersByTimeAsync(8_000);

    await checking;
  });
});
