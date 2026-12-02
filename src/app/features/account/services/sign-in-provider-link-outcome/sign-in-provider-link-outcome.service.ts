import { inject, Service, type Signal, signal, type WritableSignal } from '@angular/core';

import { readProblem } from '@core/api';
import { WriteOutcomeUnknownError } from '@features/auth';

import { AccountChangedError } from '../../data-access/services/notification-preferences-api/account-changed.error';
import { SignInProvidersApi } from '../../data-access/services/sign-in-providers-api/sign-in-providers-api.service';
import type {
  LinkFinishOutcome,
  SignInProvider,
} from '../../models/sign-in-provider/sign-in-provider.interface';
import {
  refusalOf,
  refusedProvider,
} from '../../utils/sign-in-provider-refusal/sign-in-provider-refusal.util';

/**
 * Function isLost
 *
 * @description
 * Whether the finish of a link may have linked the provider although its answer tells nothing:
 * no answer (status 0), a timeout (`408`), a gateway failure (`5xx`), or a `2xx` whose body could
 * not be read. The continuation cookie is spent either way, so the card's read tells.
 *
 * @param {number | undefined} status - The HTTP status of the failure, undefined when the
 * request was never sent.
 * @returns {boolean} Whether the outcome is unknown.
 */
function isLost(status: number | undefined): boolean {
  if (status === undefined) return false;
  return status === 0 || status === 408 || status >= 500 || (status >= 200 && status < 300);
}

/**
 * Service SignInProviderLinkOutcome
 *
 * @description
 * Finishes a link continuation for `SignInProviderLinkPage` and carries its outcome to the
 * `Sign-in providers` card of `SecurityPage`, which the page opens next. Provided by the
 * componentless parent of `ACCOUNT_ROUTES`, so both pages share it while the account settings
 * stay open; it holds no secret, only which provider was linked or why it was not. It publishes
 * the outcome as a signal, which `SecurityPage` watches and takes once, even when the person
 * opened the page before the finish answered.
 *
 * `finish` redeems the continuation cookie once per call (the gateway clears it on every
 * outcome). A link made (`201`) is `linked`; a refusal of the contract keeps its reason and the
 * provider `details.provider` names; a lost answer (no status, `408`, `5xx`, a `2xx` whose
 * body could not be read, or no answer within the session lock's bound) is `unconfirmed`,
 * since the link may have been made: the card's own read then tells. A session held by another
 * account sends nothing and keeps no outcome.
 */
@Service({ autoProvided: false })
export class SignInProviderLinkOutcome {
  // #region Properties
  /**
   * Property api
   *
   * @description
   * The sign-in provider operations.
   *
   * @type {SignInProvidersApi}
   * @readonly
   */
  private readonly api: SignInProvidersApi = inject(SignInProvidersApi);

  /**
   * Property pending
   *
   * @description
   * The outcome not yet shown, or null.
   *
   * @type {WritableSignal<LinkFinishOutcome | null>}
   * @readonly
   */
  private readonly pending: WritableSignal<LinkFinishOutcome | null> = signal(null);

  /**
   * Property outcome
   *
   * @description
   * The outcome not yet shown, or null. It is published when the finish answers, so a security
   * page opened while the finish was still on its way (the person left the continuation page)
   * shows it, and reads its card again, once it arrives.
   *
   * @type {Signal<LinkFinishOutcome | null>}
   * @readonly
   */
  public readonly outcome: Signal<LinkFinishOutcome | null> = this.pending.asReadonly();
  // #endregion

  // #region Methods
  /**
   * Method finish
   *
   * @description
   * Finishes the link the provider returned from and keeps its outcome for the card, replacing
   * one not yet shown.
   *
   * @param {string} userId - The account the page shows.
   * @returns {Promise<LinkFinishOutcome | null>} The outcome, or null when another account holds
   * the session.
   */
  public async finish(userId: string): Promise<LinkFinishOutcome | null> {
    let outcome: LinkFinishOutcome;
    try {
      const provider: SignInProvider | null = await this.api.finishLink(userId);
      outcome = provider === null ? { kind: 'unconfirmed' } : { kind: 'linked', provider };
    } catch (error: unknown) {
      if (error instanceof AccountChangedError) return null;
      outcome =
        error instanceof WriteOutcomeUnknownError || isLost(readProblem(error)?.status)
          ? { kind: 'unconfirmed' }
          : { kind: 'refused', reason: refusalOf(error), provider: refusedProvider(error) };
    }
    this.pending.set(outcome);
    return outcome;
  }

  /**
   * Method take
   *
   * @description
   * Returns the outcome not yet shown and forgets it.
   *
   * @returns {LinkFinishOutcome | null} The outcome, or null.
   */
  public take(): LinkFinishOutcome | null {
    const outcome: LinkFinishOutcome | null = this.pending();
    this.pending.set(null);
    return outcome;
  }
  // #endregion
}
