import type { HttpResponse } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import {
  AuthService,
  type EnabledSignInProvider,
  type EnabledSignInProviders,
  type PasswordResetCompleted,
  type PasswordResetLink as PasswordResetLinkDto,
  type SecurityKeyAssertion,
  type SecurityKeyAssertionOptions,
  type SignedIn,
  type SignInChallenge,
  type SignInMethods,
  SignInProvidersService,
} from '@cadenway/api-client';
import type { PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { defer, firstValueFrom, fromEvent, map, type Observable, takeUntil, timeout } from 'rxjs';

import { readProblem } from '@core/api';
import { LocaleService } from '@core/locale';

import type { DesktopRedemption } from '../../../models/desktop-handoff/desktop-handoff.interface';
import type {
  FederatedProvider,
  PasswordResetLink,
  PasswordResetResult,
  SignedInAccount,
  SignInOutcome,
  SignUpAccount,
  TwoStepChallenge,
} from '../../../models/session/session.interface';
import { SecurityKeyService } from '../../../services/security-key/security-key.service';
import {
  SESSION_READ_BOUND_MS,
  underLock,
} from '../../../services/session-lock/session-lock.service';
import { SessionUnconfirmedError } from '../../../services/session-lock/session-unconfirmed.error';
import { WriteOutcomeUnknownError } from '../../../services/session-lock/write-outcome-unknown.error';
import { desktopRedemptionFailure } from '../../adapters/desktop-handoff/desktop-handoff.adapter';
import {
  openedSession,
  providerDestination,
  signInOutcome,
  twoStepChallenge,
} from '../../adapters/session/session.adapter';
import { SessionMutation } from '../session-mutation/session-mutation.service';

/**
 * Constant FEDERATED_PROVIDERS
 *
 * @description
 * The social providers this version can draw a button for.
 *
 * @type {ReadonlySet<string>}
 */
const FEDERATED_PROVIDERS: ReadonlySet<string> = new Set<FederatedProvider>([
  'google',
  'github',
  'microsoft',
  'gitlab',
]);

/**
 * Type Opening
 *
 * @description
 * How a sign-in step ended: its answer, or, when it got none within the session lock's bound, the
 * session it is proven to have opened (`AuthApi.opening`).
 *
 * @template T
 * @type {{ readonly answer: T } | { readonly recovered: SignedInAccount }}
 */
type Opening<T> = { readonly answer: T } | { readonly recovered: SignedInAccount };

/**
 * Function sameAddress
 *
 * @description
 * Whether two e-mail addresses are the same, case aside.
 *
 * @param {string} first - An address.
 * @param {string} second - Another address.
 * @returns {boolean} Whether they match.
 */
function sameAddress(first: string, second: string): boolean {
  return first.toLowerCase() === second.toLowerCase();
}

/**
 * Function signInResult
 *
 * @description
 * The outcome of a first sign-in step: the gateway's answer, or the proven session.
 *
 * @param {Opening<HttpResponse<SignedIn | SignInChallenge>>} opening - How the step ended.
 * @returns {SignInOutcome} The opened session or the two-step challenge.
 */
function signInResult(opening: Opening<HttpResponse<SignedIn | SignInChallenge>>): SignInOutcome {
  return 'answer' in opening
    ? signInOutcome(opening.answer)
    : { kind: 'signed-in', account: opening.recovered };
}

/**
 * Function openedAccount
 *
 * @description
 * The account of a step that only opens a session: the gateway's answer, or the proven session.
 *
 * @param {Opening<HttpResponse<SignedIn>>} opening - How the step ended.
 * @returns {SignedInAccount} The account of the opened session.
 */
function openedAccount(opening: Opening<HttpResponse<SignedIn>>): SignedInAccount {
  return 'answer' in opening ? openedSession(opening.answer) : opening.recovered;
}

/**
 * Service AuthApi
 *
 * @description
 * The auth screens' access to the gateway's auth operations, mapped to display models. Every
 * operation that may set or clear the session cookie (sign-in, its second step, a verified
 * sign-up, the federated continuation, sign-out) runs under the exclusive session lock and its
 * uncertainty fence (`SessionMutation`); reads and code or link requests do not. Rejections carry
 * the client's `HttpErrorResponse`, read with `authProblem`.
 */
@Service()
export class AuthApi {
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

  /**
   * Property signInProviders
   *
   * @description
   * Generated sign-in provider operations, for the providers the deployment configures.
   *
   * @type {SignInProvidersService}
   * @readonly
   */
  private readonly signInProviders: SignInProvidersService = inject(SignInProvidersService);

  /**
   * Property securityKey
   *
   * @description
   * Browser WebAuthn ceremony.
   *
   * @type {SecurityKeyService}
   * @readonly
   */
  private readonly securityKey: SecurityKeyService = inject(SecurityKeyService);

  /**
   * Property locale
   *
   * @description
   * The locale of this build (`en`, or `fr` under `/fr/`), sent as the language of a new account.
   *
   * @type {LocaleService}
   * @readonly
   */
  private readonly locale: LocaleService = inject(LocaleService);

  /**
   * Property mutations
   *
   * @description
   * The exclusive session lock and its uncertainty fence, for the requests that change the
   * session cookie.
   *
   * @type {SessionMutation}
   * @readonly
   */
  private readonly mutations: SessionMutation = inject(SessionMutation);
  // #endregion

  // #region Methods
  /**
   * Method discoverSignInMethods
   *
   * @description
   * Lists the method types the gateway offers for an address (`password`, `email-code`, later
   * `saml`...). The address travels in the body.
   *
   * @param {string} email - Address typed by the person.
   * @returns {Promise<readonly string[]>} The method types.
   */
  public async discoverSignInMethods(email: string): Promise<readonly string[]> {
    const { methods }: SignInMethods = await firstValueFrom(
      this.auth.discoverSignInMethods({ email }),
    );
    return methods.map((method: { type: string }): string => method.type);
  }

  /**
   * Method signInWithPassword
   *
   * @description
   * Checks an address and its password.
   *
   * @param {string} email - Account address.
   * @param {string} password - Password, sent once and never kept.
   * @param {boolean} rememberMe - Whether the session cookie lasts 30 days.
   * @returns {Promise<SignInOutcome>} The opened session or the two-step challenge.
   */
  public async signInWithPassword(
    email: string,
    password: string,
    rememberMe: boolean,
  ): Promise<SignInOutcome> {
    return signInResult(
      await this.opening(
        () =>
          this.auth.signInWithPassword({ email, password, rememberMe }, { observe: 'response' }),
        email,
      ),
    );
  }

  /**
   * Method enabledProviders
   *
   * @description
   * Lists the social providers the deployment configures (`listEnabledSignInProviders`), in the
   * order the sign-in screen shows them. A provider this version does not know is left out. No
   * session needed.
   *
   * @param {AbortSignal} [signal] - Cancels the request: it is unsubscribed and the promise
   * rejects with the signal's reason.
   * @returns {Promise<readonly FederatedProvider[]>} The providers, possibly none.
   */
  public async enabledProviders(signal?: AbortSignal): Promise<readonly FederatedProvider[]> {
    signal?.throwIfAborted();
    const request: Observable<EnabledSignInProviders> =
      this.signInProviders.listEnabledSignInProviders();
    const { providers }: EnabledSignInProviders = await firstValueFrom(
      signal === undefined
        ? request
        : request.pipe(
            takeUntil(
              fromEvent(signal, 'abort').pipe(
                map((): never => {
                  throw signal.reason;
                }),
              ),
            ),
          ),
    );
    return [
      ...new Set(
        providers
          .map(({ provider }: EnabledSignInProvider): string => provider)
          .filter((provider: string): provider is FederatedProvider =>
            FEDERATED_PROVIDERS.has(provider),
          ),
      ),
    ];
  }

  /**
   * Method enabledSignUpProviders
   *
   * @description
   * Lists providers that can create a new account. Only GitHub is supported here.
   *
   * @param {AbortSignal} [signal] - Cancels the provider discovery request.
   * @returns {Promise<readonly FederatedProvider[]>} The available sign-up providers.
   */
  public async enabledSignUpProviders(signal?: AbortSignal): Promise<readonly FederatedProvider[]> {
    signal?.throwIfAborted();
    const request: Observable<EnabledSignInProviders> = this.auth.listEnabledSignUpProviders();
    const { providers }: EnabledSignInProviders = await firstValueFrom(
      signal === undefined
        ? request
        : request.pipe(
            takeUntil(
              fromEvent(signal, 'abort').pipe(
                map((): never => {
                  throw signal.reason;
                }),
              ),
            ),
          ),
    );
    return providers.some(({ provider }: EnabledSignInProvider): boolean => provider === 'github')
      ? ['github']
      : [];
  }

  /**
   * Method startFederatedSignUp
   *
   * @description
   * Starts the GitHub sign-up flow after the person accepts the terms. The contract only takes an
   * acceptance, so the caller passes the consent it read from the form, never a constant.
   *
   * @param {true} acceptTerms - The person's acceptance of the terms of use and privacy policy.
   * @returns {Promise<string>} The checked HTTPS authorization URL.
   */
  public async startFederatedSignUp(acceptTerms: true): Promise<string> {
    return providerDestination(
      await firstValueFrom(
        this.auth.startFederatedSignUp({
          provider: 'github',
          acceptTerms,
          language: this.locale.current,
        }),
      ),
    );
  }

  /**
   * Method startFederatedSignIn
   *
   * @description
   * Binds a provider flow to this browser and returns where to send it. Opens no session.
   *
   * @param {FederatedProvider | { readonly email: string }} provider - A social provider, or the
   * work address that selects a SAML connection.
   * @param {boolean} rememberMe - Whether the eventual session cookie lasts 30 days.
   * @returns {Promise<string>} The checked HTTPS authorization URL.
   */
  public async startFederatedSignIn(
    provider: FederatedProvider | { readonly email: string },
    rememberMe: boolean,
  ): Promise<string> {
    return providerDestination(
      await firstValueFrom(
        this.auth.startFederatedSignIn(
          typeof provider === 'string'
            ? { provider, rememberMe }
            : { provider: 'saml', email: provider.email, rememberMe },
        ),
      ),
    );
  }

  /**
   * Method finishFederatedSignIn
   *
   * @description
   * Redeems the HttpOnly continuation cookie with an empty body. The gateway clears the cookie on
   * every outcome, so a second call is refused.
   *
   * @returns {Promise<SignInOutcome>} The opened session or the two-step challenge.
   */
  public async finishFederatedSignIn(): Promise<SignInOutcome> {
    return signInResult(
      await this.opening(() => this.auth.finishFederatedSignIn({}, { observe: 'response' }), null),
    );
  }

  /**
   * Method redeemDesktopHandoff
   *
   * @description
   * Redeems a desktop handoff code with its verifier, in the desktop window, under the exclusive
   * session lock like any sign-in step. Without an answer within the lock's bound, the session
   * read again counts as the answer only when it shows a session the redemption opened; the code
   * is never sent again by this method.
   *
   * @param {string} code - The single-use handoff code.
   * @param {string} codeVerifier - The PKCE verifier the desktop shell handed over.
   * @returns {Promise<DesktopRedemption>} The opened session, or how the redemption failed.
   */
  public async redeemDesktopHandoff(
    code: string,
    codeVerifier: string,
  ): Promise<DesktopRedemption> {
    try {
      return {
        kind: 'signed-in',
        account: openedAccount(
          await this.opening(
            () => this.auth.redeemDesktopHandoff({ code, codeVerifier }, { observe: 'response' }),
            null,
          ),
        ),
      };
    } catch (error: unknown) {
      return desktopRedemptionFailure(error);
    }
  }

  /**
   * Method requestSignInCode
   *
   * @description
   * Sends a 6-digit sign-in code to the address when an account uses it; always accepted.
   *
   * @param {string} email - Account address.
   * @returns {Promise<void>} Resolves once the gateway accepted the request.
   */
  public async requestSignInCode(email: string): Promise<void> {
    await firstValueFrom(this.auth.requestSignInCode({ email }));
  }

  /**
   * Method signInWithCode
   *
   * @description
   * Checks a sign-in code.
   *
   * @param {string} email - Account address.
   * @param {string} code - The 6 digits of the e-mail.
   * @param {boolean} rememberMe - Whether the session cookie lasts 30 days.
   * @returns {Promise<SignInOutcome>} The opened session or the two-step challenge.
   */
  public async signInWithCode(
    email: string,
    code: string,
    rememberMe: boolean,
  ): Promise<SignInOutcome> {
    return signInResult(
      await this.opening(
        () => this.auth.signInWithCode({ email, code, rememberMe }, { observe: 'response' }),
        email,
      ),
    );
  }

  /**
   * Method inspectChallenge
   *
   * @description
   * Reads a pending challenge again from its token, without answering it.
   *
   * @param {string} token - Challenge token kept for the tab.
   * @returns {Promise<TwoStepChallenge>} The challenge; `auth.challenge-expired` rejects.
   */
  public async inspectChallenge(token: string): Promise<TwoStepChallenge> {
    const challenge: SignInChallenge = await firstValueFrom(
      this.auth.inspectSignInChallenge({ token }),
    );
    return twoStepChallenge(challenge);
  }

  /**
   * Method answerWithAuthenticatorApp
   *
   * @description
   * Answers a challenge with the 6 digits of the authenticator app.
   *
   * @param {string} token - Challenge token.
   * @param {string} code - The 6 digits.
   * @param {boolean} trustDevice - Whether to trust this device for 30 days.
   * @param {string | null} [email] - The challenge's address, which an answer of unknown outcome
   * must have signed in.
   * @returns {Promise<SignedInAccount>} The account of the opened session.
   */
  public async answerWithAuthenticatorApp(
    token: string,
    code: string,
    trustDevice: boolean,
    email: string | null = null,
  ): Promise<SignedInAccount> {
    return openedAccount(
      await this.opening(
        () =>
          this.auth.answerSignInChallengeWithAuthenticatorApp(
            { token, code, trustDevice },
            { observe: 'response' },
          ),
        email,
      ),
    );
  }

  /**
   * Method answerWithBackupCode
   *
   * @description
   * Answers a challenge with a single-use backup code (`XXXX-XXXX`).
   *
   * @param {string} token - Challenge token.
   * @param {string} code - The backup code.
   * @param {boolean} trustDevice - Whether to trust this device for 30 days.
   * @param {string | null} [email] - The challenge's address, which an answer of unknown outcome
   * must have signed in.
   * @returns {Promise<SignedInAccount>} The account of the opened session.
   */
  public async answerWithBackupCode(
    token: string,
    code: string,
    trustDevice: boolean,
    email: string | null = null,
  ): Promise<SignedInAccount> {
    return openedAccount(
      await this.opening(
        () =>
          this.auth.answerSignInChallengeWithBackupCode(
            { token, code, trustDevice },
            { observe: 'response' },
          ),
        email,
      ),
    );
  }

  /**
   * Method answerWithSecurityKey
   *
   * @description
   * Asks the gateway for WebAuthn options, runs the browser ceremony, then sends the key's answer.
   * Only the answer runs under the session lock, so a slow ceremony does not hold other tabs.
   *
   * @param {string} token - Challenge token.
   * @param {boolean} trustDevice - Whether to trust this device for 30 days.
   * @param {string | null} [email] - The challenge's address, which an answer of unknown outcome
   * must have signed in.
   * @returns {Promise<SignedInAccount>} The account of the opened session.
   */
  public async answerWithSecurityKey(
    token: string,
    trustDevice: boolean,
    email: string | null = null,
  ): Promise<SignedInAccount> {
    const { options }: SecurityKeyAssertionOptions = await firstValueFrom(
      this.auth.getSignInChallengeSecurityKeyOptions({ token }),
    );
    const credential: SecurityKeyAssertion = (await this.securityKey.assert(
      options as unknown as PublicKeyCredentialRequestOptionsJSON,
    )) as unknown as SecurityKeyAssertion;
    return openedAccount(
      await this.opening(
        () =>
          this.auth.answerSignInChallengeWithSecurityKey(
            { token, credential, trustDevice },
            { observe: 'response' },
          ),
        email,
      ),
    );
  }

  /**
   * Method signUp
   *
   * @description
   * Creates an unverified account and sends a 6-digit code to its address. Opens no session.
   * Sends the locale of this build as `language`: it becomes the language of the account and of
   * the email that carries the code. Sends the form's consent as `acceptTerms`: a refusal
   * answers `auth.terms-not-accepted`.
   *
   * @param {SignUpAccount} account - The sign-up form values, the acceptance of the terms
   * included.
   * @returns {Promise<void>} Resolves once the code is sent; `auth.email-taken` rejects.
   */
  public async signUp(account: SignUpAccount): Promise<void> {
    await firstValueFrom(this.auth.signUp({ ...account, language: this.locale.current }));
  }

  /**
   * Method resendSignUpCode
   *
   * @description
   * Sends a new sign-up code; the previous one stops working.
   *
   * @param {string} email - Address being verified.
   * @returns {Promise<void>} Resolves once accepted.
   */
  public async resendSignUpCode(email: string): Promise<void> {
    await firstValueFrom(this.auth.resendSignUpCode({ email }));
  }

  /**
   * Method verifySignUp
   *
   * @description
   * Checks the sign-up code with the password of the sign-up and opens the first session.
   *
   * @param {string} email - Address being verified.
   * @param {string} code - The 6 digits of the e-mail.
   * @param {string} password - Password typed in the sign-up form.
   * @returns {Promise<SignedInAccount>} The account of the opened session.
   */
  public async verifySignUp(
    email: string,
    code: string,
    password: string,
  ): Promise<SignedInAccount> {
    return openedAccount(
      await this.opening(
        () => this.auth.verifySignUp({ email, code, password }, { observe: 'response' }),
        email,
      ),
    );
  }

  /**
   * Method requestPasswordReset
   *
   * @description
   * Sends a reset link when an account uses the address; always answers the same way.
   *
   * @param {string} email - Account address.
   * @returns {Promise<void>} Resolves once accepted; `auth.reset-throttled` rejects.
   */
  public async requestPasswordReset(email: string): Promise<void> {
    await firstValueFrom(this.auth.requestPasswordReset({ email }));
  }

  /**
   * Method inspectPasswordReset
   *
   * @description
   * Reads the account of a reset link without using it.
   *
   * @param {string} token - Token from the link's fragment, sent in the body only.
   * @returns {Promise<PasswordResetLink>} The account; `auth.reset-link-expired` rejects.
   */
  public async inspectPasswordReset(token: string): Promise<PasswordResetLink> {
    const link: PasswordResetLinkDto = await firstValueFrom(
      this.auth.inspectPasswordResetLink({ token }),
    );
    return { email: link.email, sessionCount: link.sessionCount };
  }

  /**
   * Method confirmPasswordReset
   *
   * @description
   * Sets the new password and uses the link up. Never signs in.
   *
   * @param {string} token - Token from the link's fragment.
   * @param {string} newPassword - The new password.
   * @param {boolean} closeOtherSessions - Whether every open session of the account closes.
   * @returns {Promise<PasswordResetResult>} The confirmation address and the closed sessions.
   */
  public async confirmPasswordReset(
    token: string,
    newPassword: string,
    closeOtherSessions: boolean,
  ): Promise<PasswordResetResult> {
    const result: PasswordResetCompleted = await firstValueFrom(
      this.auth.confirmPasswordReset({ token, newPassword, closeOtherSessions }),
    );
    return { email: result.email, closedSessionCount: result.closedSessionCount };
  }

  /**
   * Method currentAccount
   *
   * @description
   * Reads the account of the session cookie; `401` rejects without a session.
   *
   * @returns {Promise<SignedInAccount>} The signed-in account.
   */
  public async currentAccount(): Promise<SignedInAccount> {
    const user: SignedIn['user'] = await firstValueFrom(
      this.auth.getCurrentUser({ cache: 'no-store' }),
    );
    return { id: user.id, name: user.name, email: user.email };
  }

  /**
   * Method checkSession
   *
   * @description
   * Reads the account of the session after a request whose outcome is unknown, within
   * `SESSION_READ_BOUND_MS`: past it the read is cancelled. It leaves the cross-tab uncertainty
   * marker as it is: a snapshot cannot prove the request will not commit later.
   *
   * @returns {Promise<SignedInAccount | null>} The signed-in account, or null without a session.
   * @throws {unknown} The read's failure when it tells nothing (no answer in time, another error).
   */
  public async checkSession(): Promise<SignedInAccount | null> {
    let user: SignedIn['user'];
    try {
      user = await firstValueFrom(
        this.auth
          .getCurrentUser({ cache: 'no-store' })
          .pipe(timeout({ first: SESSION_READ_BOUND_MS })),
      );
    } catch (error: unknown) {
      if (readProblem(error)?.status !== 401) throw error;
      return null;
    }
    return { id: user.id, name: user.name, email: user.email };
  }

  /**
   * Method signOut
   *
   * @description
   * Closes the session of this browser; signing out twice is not an error, and a sign-out the
   * uncertainty fence finds already signed out sends nothing and resolves. Under the same
   * exclusive lock and right before the sign-out is sent, it reads which account the session holds
   * (`sessionBefore`), so the caller forgets that account's data only. A sign-out not answered
   * within the session lock's bound is cancelled and the session read again (`checkSession`): a
   * `401` shows the gateway closed it.
   *
   * @returns {Promise<string | null>} The id of the account whose session closed, or null when it
   * could not be read; resolves once the gateway cleared the cookie, or once the session reads as
   * closed.
   * @throws {WriteOutcomeUnknownError} When an unanswered sign-out left a session that still
   * reads, or that could not be read in time.
   * @throws {SessionUnconfirmedError} When the fence could not read the session.
   */
  public async signOut(): Promise<string | null> {
    const before: { account: SignedInAccount | null | undefined } = { account: undefined };
    try {
      await firstValueFrom(
        this.mutations.run(
          (signal: AbortSignal) =>
            defer(async (): Promise<HttpResponse<void>> => {
              before.account = await this.sessionBefore(signal);
              return underLock(this.auth.signOut({}, { observe: 'response' }), signal);
            }),
          'signed-in',
        ),
      );
    } catch (error: unknown) {
      if (error instanceof SessionUnconfirmedError && error.state === 'signed-out') return null;
      if (!(error instanceof WriteOutcomeUnknownError)) throw error;
      let account: SignedInAccount | null;
      try {
        account = await this.checkSession();
      } catch {
        throw error;
      }
      if (account !== null) throw error;
    }
    return before.account?.id ?? null;
  }

  /**
   * Method opening
   *
   * @description
   * Runs a sign-in step under the exclusive session lock (`SessionMutation`, belief `any`). Under
   * the same lock and right before the step is sent, it reads which account the session holds
   * (`sessionBefore`). When the step is not answered within the lock's bound, the session read
   * again (`provenOpening`) counts as its answer only when it shows a session that the step must
   * have opened: one of the expected address, and not the account the session already held
   * before, since a session that was already there proves nothing.
   *
   * @template T
   * @param {() => Observable<T>} operation - The generated client call.
   * @param {string | null} expectedEmail - The address the step signs in, or null when it cannot
   * be known (the federated continuation).
   * @returns {Promise<Opening<T>>} The step's answer, or the session it is proven to have opened.
   * @throws {WriteOutcomeUnknownError} When the step was not answered and nothing proves it opened
   * a session.
   */
  private async opening<T>(
    operation: () => Observable<T>,
    expectedEmail: string | null,
  ): Promise<Opening<T>> {
    const before: { account: SignedInAccount | null | undefined } = { account: undefined };
    try {
      const answer: T = await firstValueFrom(
        this.mutations.run(
          (signal: AbortSignal) =>
            defer(async (): Promise<T> => {
              before.account = await this.sessionBefore(signal);
              return underLock(operation(), signal);
            }),
          'any',
        ),
      );
      return { answer };
    } catch (error: unknown) {
      if (!(error instanceof WriteOutcomeUnknownError)) throw error;
      const account: SignedInAccount | null = await this.provenOpening(
        before.account,
        expectedEmail,
      );
      if (account === null) throw error;
      return { recovered: account };
    }
  }

  /**
   * Method sessionBefore
   *
   * @description
   * Reads, under the lock and within `SESSION_READ_BOUND_MS`, which account the session holds
   * before a sign-in step or a sign-out is sent.
   *
   * @param {AbortSignal} signal - The lock's signal.
   * @returns {Promise<SignedInAccount | null | undefined>} The account, null without a session
   * (`401`), or undefined when the read told nothing.
   */
  private async sessionBefore(signal: AbortSignal): Promise<SignedInAccount | null | undefined> {
    try {
      const user: SignedIn['user'] = await underLock(
        this.auth
          .getCurrentUser({ cache: 'no-store' })
          .pipe(timeout({ first: SESSION_READ_BOUND_MS })),
        signal,
      );
      return { id: user.id, name: user.name, email: user.email };
    } catch (error: unknown) {
      signal.throwIfAborted();
      return readProblem(error)?.status === 401 ? null : undefined;
    }
  }

  /**
   * Method provenOpening
   *
   * @description
   * The session a sign-in step without an answer is proven to have opened: the session read
   * again (`checkSession`) holds an account of the expected address (any, when unknown) that is
   * not the account held before the step. An unread state before or after proves nothing.
   *
   * @param {SignedInAccount | null | undefined} before - The account before the step, null
   * without a session, undefined when unread.
   * @param {string | null} expectedEmail - The address the step signs in, or null.
   * @returns {Promise<SignedInAccount | null>} The account the step opened, or null when unproven.
   */
  private async provenOpening(
    before: SignedInAccount | null | undefined,
    expectedEmail: string | null,
  ): Promise<SignedInAccount | null> {
    if (before === undefined) return null;
    let after: SignedInAccount | null;
    try {
      after = await this.checkSession();
    } catch {
      return null;
    }
    if (after === null) return null;
    if (expectedEmail !== null && !sameAddress(after.email, expectedEmail)) return null;
    if (before !== null && sameAddress(before.email, after.email)) return null;
    return after;
  }
  // #endregion
}
