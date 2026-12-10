import { inject, Service } from '@angular/core';
import { AuthService } from '@cadenway/api-client';
import { firstValueFrom } from 'rxjs';

import { underLock } from '@features/auth';

import {
  throttledUntilOf,
  toEmailDelivery,
} from '../../adapters/reauthentication/reauthentication.adapter';
import type {
  ReauthenticationAnswer,
  ReauthenticationEmailDelivery,
} from '../../../models/reauthentication/reauthentication.interface';

/**
 * Service ReauthenticationApi
 *
 * @description
 * Requests the email proof for the current session and confirms the proof through the generated
 * auth client, and starts and finishes the confirmation at the company SSO. A gateway refusal
 * reaches the reauthentication service as an `HttpErrorResponse`.
 */
@Service()
export class ReauthenticationApi {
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
  // #endregion

  // #region Methods
  /**
   * Method requestEmailCode
   *
   * @description
   * Requests a code at the address Identity has verified for the signed-in person.
   *
   * @returns {Promise<ReauthenticationEmailDelivery>} The delivery receipt.
   */
  public async requestEmailCode(): Promise<ReauthenticationEmailDelivery> {
    return toEmailDelivery(await firstValueFrom(this.auth.requestReauthenticationEmailCode()));
  }

  /**
   * Method throttledUntil
   *
   * @description
   * Reads when another code can be requested from the details of a throttled request.
   *
   * @param {Readonly<Record<string, unknown>> | null} details - The `details` of the
   * `429 auth.code-throttled` problem.
   * @returns {number | null} Milliseconds since the epoch, or null when the gateway gives none.
   */
  public throttledUntil(details: Readonly<Record<string, unknown>> | null): number | null {
    return throttledUntilOf(details);
  }

  /**
   * Method reauthenticate
   *
   * @description
   * Sends the password or codes Identity requires for the account.
   *
   * @param {ReauthenticationAnswer} answer - The active confirmation proof.
   * @returns {Promise<void>} Resolves once the window is open.
   */
  public async reauthenticate(answer: ReauthenticationAnswer): Promise<void> {
    await firstValueFrom(this.auth.reauthenticate(answer));
  }

  /**
   * Method startSso
   *
   * @description
   * Starts the confirmation of this session at the company SSO of the account. Under Auth's
   * session lock, the request goes through the lock's signal (`underLock`), so a start the lock's
   * bound cuts short is cancelled and none outlives the lock. The start carries its
   * `attemptSequence`, so that the gateway refuses it as `409 auth.sso-reauthentication-superseded`
   * should it arrive after a newer start of the session.
   *
   * @param {AbortSignal} signal - The signal of the session lock the start runs under.
   * @param {number} attemptSequence - The place of this start among the starts of this browser.
   * @returns {Promise<string>} The address of the identity provider the browser goes to.
   */
  public async startSso(signal: AbortSignal, attemptSequence: number): Promise<string> {
    return (await underLock(this.auth.startSsoReauthentication({ attemptSequence }), signal))
      .authorizationUrl;
  }

  /**
   * Method finishSso
   *
   * @description
   * Finishes the confirmation at the company SSO with the receipt the HttpOnly continuation
   * cookie carries, and the authenticator code when the account's method requires it.
   *
   * @param {string | null} code - The 6 digits of the authenticator app, or null for `sso`.
   * @returns {Promise<void>} Resolves once the window is open.
   */
  public async finishSso(code: string | null): Promise<void> {
    await firstValueFrom(this.auth.finishSsoReauthentication(code === null ? {} : { code }));
  }
  // #endregion
}
