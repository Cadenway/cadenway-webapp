import { inject, Service } from '@angular/core';
import {
  type EnabledSignInProviders,
  type LinkedSignInProvider,
  type LinkedSignInProviders,
  SignInProvidersService,
} from '@cadenway/api-client';
import { defer, firstValueFrom, fromEvent, map, type Observable, takeUntil } from 'rxjs';

import { withSessionLock } from '@features/auth';

import { isSignInProvider } from '../../../constants/sign-in-providers/sign-in-providers.constants';
import type {
  SignInProvider,
  SignInProvidersOverview,
} from '../../../models/sign-in-provider/sign-in-provider.interface';
import {
  providerDestination,
  toSignInProvidersOverview,
} from '../../adapters/sign-in-provider/sign-in-provider.adapter';
import { AccountChangedError } from '../notification-preferences-api/account-changed.error';
import { WriteNotSentError } from '../notification-preferences-api/write-not-sent.error';
import { SessionAccount } from '../session-account/session-account.service';

/**
 * Function underLock
 *
 * @description
 * Runs a single-answer observable until a signal aborts: it is then unsubscribed and the promise
 * rejects with the signal's reason. Used for the reads held by the session lock (the signal
 * `withSessionLock` aborts when it releases the lock) and for the lock request itself (the
 * caller's signal, whose abort withdraws it).
 *
 * @template T
 * @param {Observable<T>} request - The observable.
 * @param {AbortSignal} lockSignal - The signal that cancels it.
 * @returns {Promise<T>} The answer.
 * @throws {unknown} The signal's reason once it aborted.
 */
function underLock<T>(request: Observable<T>, lockSignal: AbortSignal): Promise<T> {
  lockSignal.throwIfAborted();
  return firstValueFrom(
    request.pipe(
      takeUntil(
        fromEvent(lockSignal, 'abort').pipe(
          map((): never => {
            throw lockSignal.reason;
          }),
        ),
      ),
    ),
  );
}

/**
 * Service SignInProvidersApi
 *
 * @description
 * The account feature's access to the `sign-in-providers` operations of `auth.yaml`
 * (`SignInProvidersService`), mapped to display models. Like `SecurityApi`, every call is bound
 * to the account the page shows: it first checks the session's account (`getCurrentUser`) under
 * Auth's session lock (shared for the read, exclusive for a write) and rejects with
 * `AccountChangedError` when another account, or none, holds the session. A failure before a
 * write left rejects with `WriteNotSentError`. The start and the removal of a link reject with
 * `403 auth.reauthentication-required` when the session needs a recent authentication, which the
 * caller handles.
 */
@Service()
export class SignInProvidersApi {
  // #region Properties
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

  /**
   * Property providers
   *
   * @description
   * Generated sign-in provider operations.
   *
   * @type {SignInProvidersService}
   * @readonly
   */
  private readonly providers: SignInProvidersService = inject(SignInProvidersService);
  // #endregion

  // #region Methods
  /**
   * Method overview
   *
   * @description
   * Reads the card: the providers the deployment configures and the links of the account, at
   * once, under the shared session lock. Nothing is read once the lock ended (its 8 s bound
   * passed during the account check), and reads under way are cancelled when it ends, so the
   * card never shows the links of an account another tab signed in meanwhile.
   *
   * @param {string} userId - The account the page shows.
   * @param {AbortSignal} [signal] - Aborts the read when the page no longer needs it: a read
   * still waiting for the lock never runs, and one under way is cancelled.
   * @returns {Promise<SignInProvidersOverview>} The card.
   * @throws {AccountChangedError} When another account holds the session.
   */
  public async overview(userId: string, signal?: AbortSignal): Promise<SignInProvidersOverview> {
    signal?.throwIfAborted();
    const read: Observable<SignInProvidersOverview> = withSessionLock(
      (lockSignal: AbortSignal) =>
        defer(async (): Promise<SignInProvidersOverview> => {
          await this.sessionAccount.check(userId);
          // The shared lock is released after 8 s: an account check that answers later runs
          // outside it, where another tab may have changed the session, so nothing more is
          // read then, and the reads under way are cancelled when the lock ends.
          lockSignal.throwIfAborted();
          const [enabled, linked]: [EnabledSignInProviders, LinkedSignInProviders] =
            await Promise.all([
              underLock(this.providers.listEnabledSignInProviders(), lockSignal),
              underLock(this.providers.listLinkedSignInProviders(), lockSignal),
            ]);
          lockSignal.throwIfAborted();
          return toSignInProvidersOverview(enabled, linked);
        }),
      'shared',
    );
    // The caller's abort unsubscribes the lock request, which withdraws it while it waits and
    // ends the lock (cancelling the reads) once held.
    return signal === undefined ? firstValueFrom(read) : underLock(read, signal);
  }

  /**
   * Method startLink
   *
   * @description
   * Starts the link flow of a provider, bound to this session, and returns the checked HTTPS
   * address to send the browser to. Nothing is linked until the continuation finishes it.
   *
   * @param {string} userId - The account the page shows.
   * @param {SignInProvider} provider - The provider.
   * @returns {Promise<string>} The provider's authorization address.
   */
  public async startLink(userId: string, provider: SignInProvider): Promise<string> {
    return providerDestination(
      await this.locked(userId, () =>
        firstValueFrom(this.providers.startSignInProviderLink({ provider })),
      ),
    );
  }

  /**
   * Method finishLink
   *
   * @description
   * Redeems the HttpOnly continuation cookie of a link flow with an empty body. The gateway
   * clears the cookie on every outcome, so a second call is refused (`422
   * auth.provider-link-expired`).
   *
   * @param {string} userId - The account the page shows.
   * @returns {Promise<SignInProvider | null>} The linked provider, or null when this version
   * does not know it.
   */
  public async finishLink(userId: string): Promise<SignInProvider | null> {
    const link: LinkedSignInProvider = await this.locked(userId, () =>
      firstValueFrom(this.providers.finishSignInProviderLink({})),
    );
    return isSignInProvider(link.provider) ? link.provider : null;
  }

  /**
   * Method unlink
   *
   * @description
   * Removes the link of a provider.
   *
   * @param {string} userId - The account the page shows.
   * @param {SignInProvider} provider - The provider.
   * @returns {Promise<void>} Resolves once it is removed.
   */
  public async unlink(userId: string, provider: SignInProvider): Promise<void> {
    await this.locked(userId, () => firstValueFrom(this.providers.unlinkSignInProvider(provider)));
  }

  /**
   * Method locked
   *
   * @description
   * Runs a write under the exclusive session lock, once the session's account is checked. A
   * failure before the write itself was sent (the lock, the account check) rejects with
   * `WriteNotSentError`, so a caller never takes it for a lost answer of the write.
   *
   * @param {string} userId - The account the page shows.
   * @param {() => Promise<T>} send - The write.
   * @returns {Promise<T>} The write's answer.
   * @throws {AccountChangedError} When another account, or none, holds the session.
   * @throws {WriteNotSentError} When the write could not be sent.
   */
  private async locked<T>(userId: string, send: () => Promise<T>): Promise<T> {
    const progress: { sent: boolean } = { sent: false };
    try {
      return await firstValueFrom(
        withSessionLock(() =>
          defer(async (): Promise<T> => {
            await this.sessionAccount.check(userId);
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
  // #endregion
}
