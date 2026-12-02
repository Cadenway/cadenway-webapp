import { inject, Service } from '@angular/core';
import { AuthService, type CurrentUser } from '@cadenway/api-client';
import { defer, firstValueFrom, type Observable, timeout } from 'rxjs';

import { readProblem } from '@core/api';
import { underLock, withSessionLock } from '@features/auth';

import { AccountChangedError } from '../notification-preferences-api/account-changed.error';
import { WriteNotSentError } from '../notification-preferences-api/write-not-sent.error';

/**
 * Constant ACCOUNT_CHECK_TIMEOUT_MS
 *
 * @description
 * How long the account check of the session (`getCurrentUser`) may take, in milliseconds, as long
 * as Auth bounds a shared session lock (`withSessionLock`). The check runs while the cross-tab
 * session lock is held, exclusive before a write, so a check that never answers must not keep the
 * lock and block sign-in, sign-out and the other tabs' requests: past it the check rejects inside
 * the lock callback, which releases the lock, and nothing has been sent.
 *
 * @type {number}
 */
export const ACCOUNT_CHECK_TIMEOUT_MS: number = 8_000;

/**
 * Service SessionAccount
 *
 * @description
 * The account check every account data-access service runs under Auth's session lock before a
 * read or a write, so nothing reaches another account signed in from another tab: it reads the
 * session's account (`AuthService.getCurrentUser`) within `ACCOUNT_CHECK_TIMEOUT_MS`. A `401`
 * means the session holds no account (`AccountChangedError`); a check that does not answer in
 * time rejects with rxjs's `TimeoutError`, which a write's caller classifies as not sent
 * (`WriteNotSentError`), since the check runs before the write leaves. `write` runs that check and
 * a write under the exclusive session lock for every account data-access service.
 */
@Service()
export class SessionAccount {
  // #region Properties
  /**
   * Property auth
   *
   * @description
   * The generated client of the session's account.
   *
   * @type {AuthService}
   * @readonly
   */
  private readonly auth: AuthService = inject(AuthService);
  // #endregion

  // #region Methods
  /**
   * Method current
   *
   * @description
   * Reads the session's account, within `ACCOUNT_CHECK_TIMEOUT_MS`. A signal, such as the session
   * lock's, cancels the read once it aborts.
   *
   * @param {AbortSignal} [signal] - Cancels the read; the promise then rejects with its reason.
   * @returns {Promise<CurrentUser>} The account.
   * @throws {AccountChangedError} When the session holds no account (`401`).
   * @throws {TimeoutError} When the check does not answer in time.
   */
  public async current(signal?: AbortSignal): Promise<CurrentUser> {
    const read: Observable<CurrentUser> = this.auth
      .getCurrentUser()
      .pipe(timeout({ first: ACCOUNT_CHECK_TIMEOUT_MS }));
    try {
      return await (signal === undefined ? firstValueFrom(read) : underLock(read, signal));
    } catch (error: unknown) {
      if (readProblem(error)?.status === 401) throw new AccountChangedError(error);
      throw error;
    }
  }

  /**
   * Method check
   *
   * @description
   * Checks that the session still holds the account the caller shows, within
   * `ACCOUNT_CHECK_TIMEOUT_MS`.
   *
   * @param {string} userId - The account the caller shows.
   * @param {AbortSignal} [signal] - Cancels the check; the promise then rejects with its reason.
   * @returns {Promise<CurrentUser>} The session's account.
   * @throws {AccountChangedError} When another account, or none, holds the session.
   * @throws {TimeoutError} When the check does not answer in time.
   */
  public async check(userId: string, signal?: AbortSignal): Promise<CurrentUser> {
    const user: CurrentUser = await this.current(signal);
    if (user.id !== userId) throw new AccountChangedError();
    return user;
  }

  /**
   * Method write
   *
   * @description
   * Runs a write under Auth's exclusive session lock once `check` confirmed the account, so it
   * never reaches another account. The lock bounds the check and the write together
   * (`withSessionLock`): the write receives the lock's signal and sends its requests through
   * `underLock`, so a write the bound cuts short is cancelled and nothing is sent once the lock
   * is released. A failure before the write was sent (the lock, a stalled or failed check, a bound
   * that expired during the check) rejects with `WriteNotSentError`; a write sent but not settled
   * within the bound rejects with `WriteOutcomeUnknownError`, an unknown outcome.
   *
   * @template T
   * @param {string} userId - The account the caller shows.
   * @param {(signal: AbortSignal) => Promise<T>} send - Sends the write, given the lock's signal.
   * @returns {Promise<T>} The write's answer.
   * @throws {AccountChangedError} When another account, or none, holds the session.
   * @throws {WriteNotSentError} When the write could not be sent.
   * @throws {WriteOutcomeUnknownError} When the write did not settle within the lock's bound.
   */
  public async write<T>(userId: string, send: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const progress: { sent: boolean } = { sent: false };
    try {
      return await firstValueFrom(
        withSessionLock((signal: AbortSignal) =>
          defer(async (): Promise<T> => {
            await this.check(userId, signal);
            signal.throwIfAborted();
            progress.sent = true;
            return send(signal);
          }),
        ),
      );
    } catch (error: unknown) {
      if (progress.sent || error instanceof AccountChangedError) throw error;
      throw new WriteNotSentError(error);
    }
  }

  /**
   * Method read
   *
   * @description
   * Runs a read under Auth's shared session lock once `check` confirmed the account, so nothing
   * is read from another account. The lock bounds the check and the read together (8 s,
   * `withSessionLock`): the check and every request of the read go through the lock's signal
   * (`underLock`), so all of them are cancelled once the lock is released, on its bound or on the
   * caller's abort, and nothing is read outside it.
   *
   * @template T
   * @param {string} userId - The account the caller shows.
   * @param {(user: CurrentUser, signal: AbortSignal) => Promise<T>} read - The read, given the
   * session's account and the lock's signal.
   * @param {AbortSignal} [signal] - The caller's abort: a read waiting for the lock never runs,
   * one under way is cancelled, and the promise rejects with its reason.
   * @returns {Promise<T>} The read's answer.
   * @throws {AccountChangedError} When another account, or none, holds the session.
   * @throws {TimeoutError} When the check or the read does not end within its bound.
   */
  public async read<T>(
    userId: string,
    read: (user: CurrentUser, signal: AbortSignal) => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    signal?.throwIfAborted();
    const locked: Observable<T> = withSessionLock(
      (lockSignal: AbortSignal) =>
        defer(async (): Promise<T> => {
          const user: CurrentUser = await this.check(userId, lockSignal);
          lockSignal.throwIfAborted();
          return read(user, lockSignal);
        }),
      'shared',
    );
    return signal === undefined ? firstValueFrom(locked) : underLock(locked, signal);
  }
  // #endregion
}
