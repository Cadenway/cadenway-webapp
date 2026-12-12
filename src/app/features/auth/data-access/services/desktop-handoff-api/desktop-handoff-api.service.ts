import { inject, Service } from '@angular/core';
import { AuthService } from '@cadenway/api-client';
import { firstValueFrom } from 'rxjs';

import type {
  DesktopApproval,
  DesktopApprovalProof,
  DesktopEmailDelivery,
  DesktopHandoffProblem,
} from '../../../models/desktop-handoff/desktop-handoff.interface';
import {
  desktopProblem,
  toDesktopApproval,
  toDesktopEmailDelivery,
} from '../../adapters/desktop-handoff/desktop-handoff.adapter';
import { providerDestination } from '../../adapters/session/session.adapter';

/**
 * Service DesktopHandoffApi
 *
 * @description
 * The browser side of the desktop sign-in ("Desktop application sign-in" in `auth.yaml`): it
 * confirms the signed-in person for one challenge (by proof or at the company SSO), requests the
 * e-mail code such a proof may need, and issues the single-use handoff code. Each call sends the
 * challenge with `codeChallengeMethod: 'S256'`. Rejections carry the client's
 * `HttpErrorResponse`, read with `desktopProblem`. None of these calls is ever repeated on its
 * own: the gateway never retries an issue either.
 */
@Service()
export class DesktopHandoffApi {
  // #region Properties
  /**
   * Property auth
   *
   * @description
   * Generated auth operations.
   *
   * @type {AuthService}
   * @readonly
   */
  private readonly auth: AuthService = inject(AuthService);
  // #endregion

  // #region Methods
  /**
   * Method problemOf
   *
   * @description
   * Reads what the browser page shows of a rejection of these calls (`desktopProblem`).
   *
   * @param {unknown} error - The rejection.
   * @returns {DesktopHandoffProblem} The problem; status zero without an HTTP answer.
   */
  public problemOf(error: unknown): DesktopHandoffProblem {
    return desktopProblem(error);
  }

  /**
   * Method issue
   *
   * @description
   * Issues a handoff code for the challenge. Without `approvalId` the gateway answers
   * `403 auth.reauthentication-required` with the methods to confirm with, which is how the page
   * learns them.
   *
   * @param {string} challenge - The `S256` challenge of the desktop window.
   * @param {string | null} approvalId - The unused approval of this session for the challenge, or
   * null to learn the methods.
   * @returns {Promise<string>} The handoff code, valid 120 seconds and single-use.
   */
  public async issue(challenge: string, approvalId: string | null): Promise<string> {
    return (
      await firstValueFrom(
        this.auth.issueDesktopHandoff({
          codeChallenge: challenge,
          codeChallengeMethod: 'S256',
          ...(approvalId === null ? {} : { approvalId }),
        }),
      )
    ).code;
  }

  /**
   * Method approve
   *
   * @description
   * Confirms the person for the challenge with the proof of `details.methods`.
   *
   * @param {string} challenge - The `S256` challenge of the desktop window.
   * @param {DesktopApprovalProof} proof - The password or codes.
   * @returns {Promise<DesktopApproval>} The approval, valid 5 minutes.
   */
  public async approve(challenge: string, proof: DesktopApprovalProof): Promise<DesktopApproval> {
    return toDesktopApproval(
      await firstValueFrom(
        this.auth.approveDesktopHandoff({
          codeChallenge: challenge,
          codeChallengeMethod: 'S256',
          ...proof,
        }),
      ),
    );
  }

  /**
   * Method requestEmailCode
   *
   * @description
   * Requests a code at the address Identity has verified for the signed-in person, the e-mail
   * proof the approval accepts as `POST /v1/auth/reauthentication` does.
   *
   * @returns {Promise<DesktopEmailDelivery>} The receipt.
   */
  public async requestEmailCode(): Promise<DesktopEmailDelivery> {
    return toDesktopEmailDelivery(
      await firstValueFrom(this.auth.requestReauthenticationEmailCode()),
    );
  }

  /**
   * Method startSso
   *
   * @description
   * Starts the confirmation at the company SSO for the challenge, ordered among this session's
   * desktop approval flows by `attemptSequence`.
   *
   * @param {string} challenge - The `S256` challenge of the desktop window.
   * @param {number} attemptSequence - The place of this start among the starts of this tab.
   * @returns {Promise<string>} The checked HTTPS address of the identity provider.
   */
  public async startSso(challenge: string, attemptSequence: number): Promise<string> {
    return providerDestination(
      await firstValueFrom(
        this.auth.startDesktopHandoffSsoApproval({
          codeChallenge: challenge,
          codeChallengeMethod: 'S256',
          attemptSequence,
        }),
      ),
    );
  }

  /**
   * Method finishSso
   *
   * @description
   * Finishes the confirmation at the company SSO with the receipt of the HttpOnly continuation
   * cookie, which every outcome consumes.
   *
   * @param {string | null} code - The authenticator code for `sso-and-authenticator-app`, or null.
   * @returns {Promise<DesktopApproval>} The approval of the flow's challenge.
   */
  public async finishSso(code: string | null): Promise<DesktopApproval> {
    return toDesktopApproval(
      await firstValueFrom(
        this.auth.finishDesktopHandoffSsoApproval(code === null ? {} : { code }),
      ),
    );
  }
  // #endregion
}
