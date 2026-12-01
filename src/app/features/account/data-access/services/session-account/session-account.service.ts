import { inject, Service } from '@angular/core';
import { AuthService, type CurrentUser } from '@cadenway/api-client';
import { firstValueFrom, timeout } from 'rxjs';

import { readProblem } from '@core/api';

import { AccountChangedError } from '../notification-preferences-api/account-changed.error';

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
 * (`WriteNotSentError`), since the check runs before the write leaves.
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
   * Reads the session's account, within `ACCOUNT_CHECK_TIMEOUT_MS`.
   *
   * @returns {Promise<CurrentUser>} The account.
   * @throws {AccountChangedError} When the session holds no account (`401`).
   * @throws {TimeoutError} When the check does not answer in time.
   */
  public async current(): Promise<CurrentUser> {
    try {
      return await firstValueFrom(
        this.auth.getCurrentUser().pipe(timeout({ first: ACCOUNT_CHECK_TIMEOUT_MS })),
      );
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
   * @returns {Promise<CurrentUser>} The session's account.
   * @throws {AccountChangedError} When another account, or none, holds the session.
   * @throws {TimeoutError} When the check does not answer in time.
   */
  public async check(userId: string): Promise<CurrentUser> {
    const user: CurrentUser = await this.current();
    if (user.id !== userId) throw new AccountChangedError();
    return user;
  }
  // #endregion
}
