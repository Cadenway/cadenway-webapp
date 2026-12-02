import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { AuthService, type CurrentUser } from '@cadenway/api-client';
import { NEVER, Observable, of, throwError, TimeoutError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { underLock, WriteOutcomeUnknownError } from '@features/auth';

import { AccountChangedError } from '../notification-preferences-api/account-changed.error';
import { WriteNotSentError } from '../notification-preferences-api/write-not-sent.error';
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

  describe('write', () => {
    let request: Mock;

    beforeEach(() => {
      request = vi.fn(
        (_name: string, _options: LockOptions, run: () => Promise<void>): Promise<void> => run(),
      );
      vi.stubGlobal('navigator', { locks: { request } });
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it('sends the write under the exclusive lock once the account is checked', async () => {
      const send: Mock = vi.fn((signal: AbortSignal) => underLock(of('saved'), signal));

      await expect(account.write('u-camille', send)).resolves.toBe('saved');
      expect(request.mock.calls[0]?.[1]).toMatchObject({ mode: 'exclusive' });
      expect(send).toHaveBeenCalledTimes(1);
    });

    it('sends nothing for another account', async () => {
      const send: Mock = vi.fn();

      await expect(account.write('u-nora', send)).rejects.toBeInstanceOf(AccountChangedError);
      expect(send).not.toHaveBeenCalled();
    });

    it('cancels a write the gateway never answers at the lock bound, as an unknown outcome', async () => {
      vi.useFakeTimers();
      const cancelled: Mock = vi.fn();
      const writing: Promise<unknown> = account
        .write('u-camille', (signal: AbortSignal) =>
          underLock(new Observable<string>(() => cancelled), signal),
        )
        .catch((error: unknown) => error);

      await vi.advanceTimersByTimeAsync(19_999);
      expect(cancelled).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);

      const error: unknown = await writing;
      expect(error).toBeInstanceOf(WriteOutcomeUnknownError);
      expect(error).not.toBeInstanceOf(WriteNotSentError);
      expect(cancelled).toHaveBeenCalledTimes(1);
      await expect(request.mock.results[0]?.value).rejects.toBe(error);
    });
  });
});
