import type { HttpResponse } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { AuthService } from '@cadenway/api-client';
import { defer, firstValueFrom, timeout } from 'rxjs';

import { underLock, withSessionLock } from '@features/auth';

import type {
  StatusMessageInput,
  StatusMessageSnapshot,
} from '../../../models/status-message/status-message.interface';
import {
  ifMatch,
  toStatusMessageInputDto,
  toStatusMessageSnapshot,
  versionOfEtag,
} from '../../adapters/status-message/status-message.adapter';
import { SessionAccount } from '../session-account/session-account.service';

/**
 * Constant WRITE_TIMEOUT
 *
 * @description
 * How long a save or a clear waits for the gateway's answer, in milliseconds; past it the outcome
 * is unknown and the message is read again rather than sent again.
 *
 * @type {number}
 */
const WRITE_TIMEOUT: number = 10_000;

/**
 * Service StatusMessageApi
 *
 * @description
 * The person's status message through `AuthService` (`GET`, `PUT` and `DELETE
 * /v1/me/status-message`, session only). Each call first checks, under Auth's session lock
 * (shared for the read, exclusive for the writes), that the session still holds the account the
 * caller shows (`AccountChangedError` otherwise, a `401` included), so nothing reaches another
 * account signed in from another tab. The account check is bounded by `SessionAccount` (8 s), so
 * a stalled check releases the lock. A write that fails before it was sent (the lock, a stalled or
 * failed account check) throws `WriteNotSentError`; a write sent but not answered within
 * `WRITE_TIMEOUT` throws rxjs's `TimeoutError`, and one cut short by the session lock's own bound
 * throws `WriteOutcomeUnknownError`: both are unknown outcomes.
 */
@Service()
export class StatusMessageApi {
  // #region Properties
  /**
   * Property auth
   *
   * @description
   * The generated client of the account and its status message.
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
   * Reads the current message and its version.
   *
   * @param {string} userId - The account the caller shows.
   * @returns {Promise<StatusMessageSnapshot>} The message, null when there is none or it expired.
   */
  public async read(userId: string): Promise<StatusMessageSnapshot> {
    return firstValueFrom(
      withSessionLock(
        () =>
          defer(async (): Promise<StatusMessageSnapshot> => {
            await this.sessionAccount.check(userId);
            return toStatusMessageSnapshot(await firstValueFrom(this.auth.getStatusMessage()));
          }),
        'shared',
      ),
    );
  }

  /**
   * Method save
   *
   * @description
   * Replaces the message, with `If-Match` on the version it was made from when one is known.
   *
   * @param {StatusMessageInput} input - The message, its text trimmed and not empty.
   * @param {number | null} version - The version the change was made from.
   * @param {string} userId - The account the caller shows.
   * @returns {Promise<StatusMessageSnapshot>} The stored message and its new version.
   */
  public async save(
    input: StatusMessageInput,
    version: number | null,
    userId: string,
  ): Promise<StatusMessageSnapshot> {
    return this.sessionAccount.write(
      userId,
      async (signal: AbortSignal): Promise<StatusMessageSnapshot> =>
        toStatusMessageSnapshot(
          await underLock(
            this.auth
              .setStatusMessage(toStatusMessageInputDto(input), {
                headers: ifMatch(version),
              })
              .pipe(timeout({ first: WRITE_TIMEOUT })),
            signal,
          ),
        ),
    );
  }

  /**
   * Method clear
   *
   * @description
   * Removes the message, with `If-Match` on the version it was made from when one is known.
   *
   * @param {number | null} version - The version the clear was made from.
   * @param {string} userId - The account the caller shows.
   * @returns {Promise<StatusMessageSnapshot>} No message, and the version its `ETag` names, or
   * null when the header is absent or not exposed to the browser.
   */
  public async clear(version: number | null, userId: string): Promise<StatusMessageSnapshot> {
    return this.sessionAccount.write(
      userId,
      async (signal: AbortSignal): Promise<StatusMessageSnapshot> => {
        const response: HttpResponse<void> = await underLock(
          this.auth
            .clearStatusMessage({ headers: ifMatch(version), observe: 'response' })
            .pipe(timeout({ first: WRITE_TIMEOUT })),
          signal,
        );
        return { message: null, version: versionOfEtag(response.headers.get('ETag')) };
      },
    );
  }
  // #endregion
}
