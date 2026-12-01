import { inject, Service } from '@angular/core';
import { AuthService, type CurrentUser, type ProfilePatch } from '@cadenway/api-client';
import { defer, firstValueFrom, timeout } from 'rxjs';

import { withSessionLock } from '@features/auth';

import type {
  AccountPreferenceChange,
  AccountPreferencesSettings,
  AccountPreferencesWrite,
} from '../../../models/account-preferences/account-preferences.interface';
import {
  holdsPreference,
  toAccountPreferencesSettings,
} from '../../adapters/account-preferences/account-preferences.adapter';
import { AccountChangedError } from '../notification-preferences-api/account-changed.error';
import { WriteNotSentError } from '../notification-preferences-api/write-not-sent.error';
import { SessionAccount } from '../session-account/session-account.service';

/**
 * Constant WRITE_TIMEOUT
 *
 * @description
 * How long a preference change waits for the gateway's answer, in milliseconds, as the status
 * message's writes do. The patch runs under the exclusive session lock, so a stalled answer
 * would otherwise hold sign-in, sign-out, organization switches and the next writes; past it the
 * lock is released and the outcome is unknown (rxjs's `TimeoutError`), settled by reading the
 * account again rather than sending the change again.
 *
 * @type {number}
 */
export const WRITE_TIMEOUT: number = 10_000;

/**
 * Function abortable
 *
 * @description
 * Rejects with an `AbortError` as soon as the signal aborts, so a superseded read stops being
 * awaited; the request itself runs to its end under the session lock.
 *
 * @param {Promise<T>} read - The read under way.
 * @param {AbortSignal | undefined} signal - Cancels a superseded read.
 * @returns {Promise<T>} The read, or its cancellation.
 */
function abortable<T>(read: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return read;
  return Promise.race([
    read,
    new Promise<never>((_resolve: (value: never) => void, reject: (reason: unknown) => void) => {
      signal.addEventListener(
        'abort',
        (): void => {
          reject(new DOMException('The read was cancelled.', 'AbortError'));
        },
        { once: true },
      );
    }),
  ]);
}

/**
 * Service AccountPreferencesApi
 *
 * @description
 * The preferences of Account › Preferences (date format, week start, list density, reduced motion
 * and single-key shortcuts) through `AuthService` (`GET` and `PATCH /v1/me`, session only). They
 * belong to whoever holds the browser session, so, as for the language, every request first
 * checks with `SessionAccount` (bounded to 8 s) that the session still belongs to the account it
 * is made for, under the cross-tab session lock sign-in and sign-out take. A request for an
 * account that is no longer signed in rejects with `AccountChangedError` and sends nothing; a
 * write stopped before its patch left rejects with `WriteNotSentError`; a patch not answered
 * within `WRITE_TIMEOUT` rejects with rxjs's `TimeoutError`, an unknown outcome, and releases the
 * lock; other failures reject with the gateway's `HttpErrorResponse`.
 */
@Service()
export class AccountPreferencesApi {
  // #region Properties
  /**
   * Property auth
   *
   * @description
   * Generated account operations.
   *
   * @type {AuthService}
   * @readonly
   */
  private readonly auth: AuthService = inject(AuthService);

  /**
   * Property sessionAccount
   *
   * @description
   * The bounded account check run under the session lock before each request.
   *
   * @type {SessionAccount}
   * @readonly
   */
  private readonly sessionAccount: SessionAccount = inject(SessionAccount);
  // #endregion

  // #region Methods
  /**
   * Method read
   *
   * @description
   * Reads the preferences of an account, under the shared session lock: the read of the current
   * user is also the account check.
   *
   * @param {string} userId - The account it is read for.
   * @param {AbortSignal | undefined} signal - Cancels a superseded read.
   * @returns {Promise<AccountPreferencesSettings>} The preferences, or null when the server does not serve them, and the version.
   */
  public async read(userId: string, signal?: AbortSignal): Promise<AccountPreferencesSettings> {
    signal?.throwIfAborted();
    return abortable(
      firstValueFrom(
        withSessionLock(
          () =>
            defer(async (): Promise<AccountPreferencesSettings> =>
              toAccountPreferencesSettings(await this.sessionAccount.check(userId)),
            ),
          'shared',
        ),
      ),
      signal,
    );
  }

  /**
   * Method write
   *
   * @description
   * Saves one preference of an account against the version it was changed from (`If-Match`),
   * under the exclusive session lock, as a merge patch holding that preference alone. A stale
   * version is refused with `412 request.version-mismatch`. A `200` saves it only when the answer
   * carries it with the value sent (`saved`): an older server drops the preferences from the patch
   * and still answers `200`.
   *
   * @param {AccountPreferenceChange} change - The preference and its picked value.
   * @param {number} version - Account version it was changed from.
   * @param {string} userId - The account it is saved for.
   * @returns {Promise<AccountPreferencesWrite>} The account answered and whether it holds the change.
   */
  public async write(
    change: AccountPreferenceChange,
    version: number,
    userId: string,
  ): Promise<AccountPreferencesWrite> {
    const progress: { sent: boolean } = { sent: false };
    const patch: ProfilePatch = { [change.key]: change.value };
    try {
      return await firstValueFrom(
        withSessionLock(() =>
          defer(async (): Promise<AccountPreferencesWrite> => {
            await this.sessionAccount.check(userId);
            progress.sent = true;
            const answer: CurrentUser = await firstValueFrom(
              this.auth
                .updateCurrentUser(patch, {
                  headers: { 'If-Match': `"${String(version)}"` },
                })
                .pipe(timeout({ first: WRITE_TIMEOUT })),
            );
            return {
              settings: toAccountPreferencesSettings(answer),
              saved: holdsPreference(answer, change),
            };
          }),
        ),
      );
    } catch (error: unknown) {
      if (progress.sent || error instanceof AccountChangedError) throw error;
      throw new WriteNotSentError(error);
    }
  }
  // #endregion
}
