import { inject, Service } from '@angular/core';
import { AuthService } from '@cadenway/api-client';
import { firstValueFrom } from 'rxjs';

import type {
  ReauthenticationAnswer,
  ReauthenticationEmailDelivery,
} from '../../../models/reauthentication/reauthentication.interface';

/**
 * Service ReauthenticationApi
 *
 * @description
 * Requests the email proof for the current session and confirms the proof through the generated
 * auth client. A gateway refusal reaches the reauthentication service as an `HttpErrorResponse`.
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
  public requestEmailCode(): Promise<ReauthenticationEmailDelivery> {
    return firstValueFrom(this.auth.requestReauthenticationEmailCode());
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
  // #endregion
}
