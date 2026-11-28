import type { HttpResponse } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { AuthService, type CurrentUser } from '@cadenway/api-client';
import { defer, firstValueFrom, timeout } from 'rxjs';

import { readProblem } from '@core/api';
import { withSessionLock } from '@features/auth';

import type {
  StatusMessageInput,
  StatusMessageSnapshot,
} from '../../../models/status-message/status-message.interface';
import type { CurrentStatusMessageDto } from '../../adapters/status-message/status-message-dto.interface';
import {
  ifMatch,
  toStatusMessageInputDto,
  toStatusMessageSnapshot,
  versionOfEtag,
} from '../../adapters/status-message/status-message.adapter';
import { AccountChangedError } from '../notification-preferences-api/account-changed.error';
import { WriteNotSentError } from '../notification-preferences-api/write-not-sent.error';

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
 * Constant ACCOUNT_CHECK_TIMEOUT
 *
 * @description
 * How long the account check (`getCurrentUser`) before a read or a write may take, in
 * milliseconds, as long as Auth bounds a shared session lock. It runs while the cross-tab session
 * lock is held (exclusive for a write), so an account check that never answers must not keep the
 * lock and block sign-in, sign-out or the other tabs' writes; past it, nothing was sent.
 *
 * @type {number}
 */
const ACCOUNT_CHECK_TIMEOUT: number = 8_000;

/**
 * Service StatusMessageApi
 *
 * @description
 * The person's status message through `AuthService` (`GET`, `PUT` and `DELETE
 * /v1/me/status-message`, session only). Each call first checks, under Auth's session lock
 * (shared for the read, exclusive for the writes), that the session still holds the account the
 * caller shows (`AccountChangedError` otherwise, a `401` included), so nothing reaches another
 * account signed in from another tab. The account check is bounded by `ACCOUNT_CHECK_TIMEOUT`, so
 * a stalled check releases the lock. A write that fails before it was sent (the lock, a stalled or
 * failed account check) throws `WriteNotSentError`; a write sent but not answered within
 * `WRITE_TIMEOUT` throws rxjs's `TimeoutError`, an unknown outcome.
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
            await this.assertAccount(userId);
            return toStatusMessageSnapshot(
              await firstValueFrom(this.auth.getStatusMessage<CurrentStatusMessageDto>()),
            );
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
    return this.write(userId, async (): Promise<StatusMessageSnapshot> =>
      toStatusMessageSnapshot(
        await firstValueFrom(
          this.auth
            .setStatusMessage<CurrentStatusMessageDto>(toStatusMessageInputDto(input), {
              headers: ifMatch(version),
            })
            .pipe(timeout({ first: WRITE_TIMEOUT })),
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
    return this.write(userId, async (): Promise<StatusMessageSnapshot> => {
      const response: HttpResponse<void> = await firstValueFrom(
        this.auth
          .clearStatusMessage({ headers: ifMatch(version), observe: 'response' })
          .pipe(timeout({ first: WRITE_TIMEOUT })),
      );
      return { message: null, version: versionOfEtag(response.headers.get('ETag')) };
    });
  }

  /**
   * Method write
   *
   * @description
   * Runs a write under the exclusive session lock once the session's account is checked.
   *
   * @param {string} userId - The account the caller shows.
   * @param {() => Promise<StatusMessageSnapshot>} send - Sends the write.
   * @returns {Promise<StatusMessageSnapshot>} Its answer.
   * @throws {WriteNotSentError} When it failed before it was sent.
   */
  private async write(
    userId: string,
    send: () => Promise<StatusMessageSnapshot>,
  ): Promise<StatusMessageSnapshot> {
    const progress: { sent: boolean } = { sent: false };
    try {
      return await firstValueFrom(
        withSessionLock(() =>
          defer(async (): Promise<StatusMessageSnapshot> => {
            await this.assertAccount(userId);
            progress.sent = true;
            return send();
          }),
        ),
      );
    } catch (error: unknown) {
      if (progress.sent || error instanceof AccountChangedError) throw error;
      throw new WriteNotSentError(error);
    }
  }

  /**
   * Method assertAccount
   *
   * @description
   * Checks that the session still holds the account the caller shows, within
   * `ACCOUNT_CHECK_TIMEOUT`.
   *
   * @param {string} userId - The account the caller shows.
   * @returns {Promise<void>} Resolves once checked.
   * @throws {AccountChangedError} When another account or none (`401`) holds the session.
   * @throws {TimeoutError} When the check does not answer in time; nothing was sent.
   */
  private async assertAccount(userId: string): Promise<void> {
    let user: CurrentUser;
    try {
      user = await firstValueFrom(
        this.auth.getCurrentUser().pipe(timeout({ first: ACCOUNT_CHECK_TIMEOUT })),
      );
    } catch (error: unknown) {
      if (readProblem(error)?.status === 401) throw new AccountChangedError(error);
      throw error;
    }
    if (user.id !== userId) throw new AccountChangedError();
  }
  // #endregion
}
