import { inject, Service, type Signal, signal, type WritableSignal } from '@angular/core';
import { Router } from '@angular/router';

import { type ApiProblem, readProblem } from '@core/api';

import { ReauthenticationApi } from '../data-access/services/reauthentication-api/reauthentication-api.service';
import type {
  ReauthenticationAnswer,
  ReauthenticationEmailDelivery,
  ReauthenticationFailure,
  ReauthenticationMethod,
  ReauthenticationPrompt,
  SsoReauthenticationMethod,
} from '../models/reauthentication/reauthentication.interface';
import {
  type SsoReauthenticationPopup,
  SsoReauthenticationWindows,
} from '../services/sso-reauthentication-window/sso-reauthentication-window.service';
import { ReauthenticationCancelledError } from './reauthentication-cancelled.error';

/**
 * Constant REQUIRED_CODE
 *
 * @description
 * Problem code of a guarded operation outside the 10-minute window of recent authentication.
 *
 * @type {string}
 */
const REQUIRED_CODE: string = 'auth.reauthentication-required';

/**
 * Constant SSO_FLOW_LIFETIME
 *
 * @description
 * How long a confirmation at the company SSO waits for the provider's return, in milliseconds:
 * the 10 minutes after which the gateway no longer finishes the flow.
 *
 * @type {number}
 */
const SSO_FLOW_LIFETIME: number = 10 * 60 * 1000;

/**
 * Constant CAUSE_DEPTH
 *
 * @description
 * How many `cause` links to follow to find the gateway's response inside a wrapped error (a
 * resource error wraps its loader's rejection).
 *
 * @type {number}
 */
const CAUSE_DEPTH: number = 3;

/**
 * Interface Waiting
 *
 * @description
 * The confirmation every operation refused at the same time waits for.
 */
interface Waiting {
  // #region Properties
  /**
   * Property promise
   *
   * @description
   * Settles when the person confirms or cancels.
   *
   * @type {Promise<void>}
   * @readonly
   */
  readonly promise: Promise<void>;

  /**
   * Property resolve
   *
   * @description
   * Settles the promise once the window is open.
   *
   * @type {() => void}
   * @readonly
   */
  readonly resolve: () => void;

  /**
   * Property reject
   *
   * @description
   * Settles the promise when the person cancels.
   *
   * @type {(error: Error) => void}
   * @readonly
   */
  readonly reject: (error: Error) => void;
  // #endregion
}

/**
 * Function problemOf
 *
 * @description
 * Reads the gateway problem of an error, following its `cause` chain.
 *
 * @param {unknown} error - What an operation rejected with.
 * @returns {ApiProblem | null} The problem, or null for an error without an HTTP response.
 */
function problemOf(error: unknown): ApiProblem | null {
  let current: unknown = error;
  for (let depth: number = 0; depth <= CAUSE_DEPTH && current !== undefined; depth++) {
    const problem: ApiProblem | null = readProblem(current);
    if (problem !== null) return problem;
    current = current instanceof Error ? current.cause : undefined;
  }
  return null;
}

/**
 * Function methodFrom
 *
 * @description
 * The proof required by Identity, with a combined challenge taking priority when two codes are
 * required; an account of the company SSO only confirms there, with the authenticator code when
 * it has two-step verification. Unknown methods are ignored so that their refusal reaches the
 * operation's caller.
 *
 * @param {ApiProblem | null} problem - The gateway problem.
 * @returns {ReauthenticationMethod | null} The method, or null when this is no such refusal.
 */
function methodFrom(problem: ApiProblem | null): ReauthenticationMethod | null {
  if (problem?.status !== 403 || problem.code !== REQUIRED_CODE) return null;
  const methods: unknown = problem.details?.['methods'];
  if (!Array.isArray(methods)) return null;
  if (methods.includes('email-code-and-authenticator-app'))
    return 'email-code-and-authenticator-app';
  if (methods.includes('authenticator-app')) return 'code';
  if (methods.includes('email-code')) return 'email-code';
  if (methods.includes('password')) return 'password';
  if (methods.includes('sso-and-authenticator-app')) return 'sso-and-authenticator-app';
  return methods.includes('sso') ? 'sso' : null;
}

/**
 * Function isSsoMethod
 *
 * @description
 * Whether a method confirms at the company SSO.
 *
 * @param {ReauthenticationMethod} method - The method.
 * @returns {boolean} True for `sso` and `sso-and-authenticator-app`.
 */
function isSsoMethod(method: ReauthenticationMethod): method is SsoReauthenticationMethod {
  return method === 'sso' || method === 'sso-and-authenticator-app';
}

/**
 * Function ssoFailureFrom
 *
 * @description
 * Why the start or the finish of a confirmation at the company SSO opened no window, by problem
 * `code`. A finish spends the receipt whatever its outcome, so a missing or expired receipt, a
 * reauthentication still required for the same method and an account that no longer has
 * two-step verification all mean starting again (`sso-expired`).
 *
 * @param {ApiProblem | null} problem - The gateway problem, null without an HTTP answer.
 * @returns {ReauthenticationFailure} The failure to show.
 */
function ssoFailureFrom(problem: ApiProblem | null): ReauthenticationFailure {
  switch (problem?.code) {
    case 'auth.sso-reauthentication-expired':
    case 'auth.reauthentication-required':
    case 'auth.two-step-not-enabled':
      return 'sso-expired';
    case 'auth.sso-reauthentication-failed':
      return 'sso-failed';
    case 'auth.two-step-code-invalid':
      return 'sso-code-incorrect';
    case 'auth.two-step-locked':
      return 'locked';
    default:
      return 'unavailable';
  }
}

/**
 * Function initialPrompt
 *
 * @description
 * Starts a challenge without retaining a receipt or error from a previous method.
 *
 * @param {ReauthenticationMethod} method - The proof Identity requires.
 * @returns {ReauthenticationPrompt} The empty prompt for that method.
 */
function initialPrompt(method: ReauthenticationMethod): ReauthenticationPrompt {
  return {
    method,
    pending: false,
    failure: null,
    remainingAttempts: null,
    emailDelivery: null,
    resendAvailableAt: null,
    emailExpired: false,
    deliveryUncertain: false,
    ssoStage: 'start',
  };
}

/**
 * Function failureFrom
 *
 * @description
 * Why `reauthenticate` refused the answer.
 *
 * @param {ApiProblem | null} problem - The gateway problem.
 * @returns {ReauthenticationFailure} The failure to show.
 */
function failureFrom(problem: ApiProblem | null): ReauthenticationFailure {
  switch (problem?.code) {
    case 'auth.password-incorrect':
      return 'password-incorrect';
    case 'auth.two-step-code-invalid':
      return 'code-incorrect';
    case 'auth.code-invalid':
      return 'email-code-incorrect';
    case 'auth.code-expired':
      return 'email-code-expired';
    case 'auth.code-throttled':
      return 'email-code-throttled';
    case 'auth.account-locked':
    case 'auth.two-step-locked':
      return 'locked';
    default:
      return 'unavailable';
  }
}

/**
 * Function isUnknownOutcome
 *
 * @description
 * Whether a request ended without telling whether the gateway acted on it: no HTTP answer, a
 * timeout (`408`) or a server failure (`5xx`). A code may then have been sent.
 *
 * @param {ApiProblem | null} problem - The gateway problem, null without an HTTP answer.
 * @returns {boolean} True when the outcome is unknown.
 */
function isUnknownOutcome(problem: ApiProblem | null): boolean {
  return (
    problem === null || problem.status === 0 || problem.status === 408 || problem.status >= 500
  );
}

/**
 * Function remainingAttemptsFrom
 *
 * @description
 * Attempts left before the lockout, from `details.remainingAttempts`.
 *
 * @param {ApiProblem | null} problem - The gateway problem.
 * @returns {number | null} The count, or null when the gateway gives none.
 */
function remainingAttemptsFrom(problem: ApiProblem | null): number | null {
  const remaining: unknown = problem?.details?.['remainingAttempts'];
  return typeof remaining === 'number' && Number.isFinite(remaining) ? remaining : null;
}

/**
 * Service ReauthenticationService
 *
 * @description
 * Repeats an operation the gateway refused for want of a recent authentication. `run(operation)`
 * calls it; when it rejects with `403 auth.reauthentication-required`, the service shows the
 * reauthentication dialog with the proof in `details.methods`. Email challenges let the person
 * request a code at the address Identity has verified. Once `reauthenticate` accepts the proof,
 * the service calls the operation once more and returns or rejects with that second result. Any
 * other rejection passes through untouched. Closing the dialog rejects with
 * `ReauthenticationCancelledError`. Operations refused while the dialog is open wait for the same
 * confirmation. A refused request or answer keeps the dialog open with the reason. A new
 * method from Identity replaces the active challenge, and a legacy
 * `409 auth.two-step-not-enabled` on an authenticator-only challenge falls back to the password. A `401`
 * (the session ended) closes the dialog, rejects the waiting operations with
 * `ReauthenticationCancelledError` and opens `/login?next=<current address>`.
 *
 * An account of the company SSO (`sso`, `sso-and-authenticator-app`) confirms at its identity
 * provider in a window of its own (`SsoReauthenticationWindows`), so this page never unloads and
 * the waiting operations, their arguments and the drafts they send stay in memory.
 * `continueWithSso`, called from the click, opens the window at once (a blocked one keeps the
 * dialog open asking to allow pop-ups), starts the flow and sends the window to the provider. The
 * gateway returns that window to `/auth/reauthentication/continue`, whose page only signals, on a
 * same-origin channel, the return of the attempt the `cw_sso_reauth_attempt` cookie names, and
 * closes. Each attempt has its own id and the gateway lets only the latest start finish, so the
 * dialog takes only the return of its own attempt, and an attempt started elsewhere (another tab,
 * or this tab's `reopenSso`) supersedes it: a superseded dialog stays cancellable, never finishes
 * and offers to start again. On its return the service finishes with the receipt cookie: at once
 * for `sso`, after `confirmSsoCode` for `sso-and-authenticator-app`. A confirmed finish repeats
 * the waiting operations once, as for any other proof. The window's `closed` is never read, since
 * identity providers that isolate their pages make it read true while the person signs in: the
 * dialog waits until the return, `Cancel`, `reopenSso`, another attempt or the 10-minute flow
 * lifetime, which brings it back to `Continue with SSO` as expired. A refused start or finish
 * keeps the dialog open with the reason by problem `code`, and since every finish spends the
 * receipt, the person starts again. It is not provided automatically: `provideReauthentication()`
 * gives it to a settings route together with the dialog contribution of its shell's `overlays`.
 */
@Service({ autoProvided: false })
export class ReauthenticationService {
  // #region Properties
  /**
   * Property api
   *
   * @description
   * Data access for requesting and verifying the proof.
   *
   * @type {ReauthenticationApi}
   * @readonly
   */
  private readonly api: ReauthenticationApi = inject(ReauthenticationApi);

  /**
   * Property router
   *
   * @description
   * Router sending an expired session to sign-in.
   *
   * @type {Router}
   * @readonly
   */
  private readonly router: Router = inject(Router);

  /**
   * Property windows
   *
   * @description
   * Opens the window in which the person confirms at the company SSO.
   *
   * @type {SsoReauthenticationWindows}
   * @readonly
   */
  private readonly windows: SsoReauthenticationWindows = inject(SsoReauthenticationWindows);

  /**
   * Property popup
   *
   * @description
   * The window of the confirmation at the company SSO in progress, or null.
   *
   * @type {SsoReauthenticationPopup | null}
   */
  private popup: SsoReauthenticationPopup | null = null;

  /**
   * Property expiry
   *
   * @description
   * The end of the wait for the provider's return, or null when nothing waits.
   *
   * @type {ReturnType<typeof setTimeout> | null}
   */
  private expiry: ReturnType<typeof setTimeout> | null = null;

  /**
   * Property question
   *
   * @description
   * The question the dialog shows, or null while it is closed.
   *
   * @type {WritableSignal<ReauthenticationPrompt | null>}
   * @readonly
   */
  private readonly question: WritableSignal<ReauthenticationPrompt | null> = signal(null);

  /**
   * Property waiting
   *
   * @description
   * The confirmation the refused operations wait for, or null while none is asked.
   *
   * @type {WritableSignal<Waiting | null>}
   * @readonly
   */
  private readonly waiting: WritableSignal<Waiting | null> = signal(null);

  /**
   * Property prompt
   *
   * @description
   * The question the reauthentication dialog shows, or null while it is closed.
   *
   * @type {Signal<ReauthenticationPrompt | null>}
   * @readonly
   */
  public readonly prompt: Signal<ReauthenticationPrompt | null> = this.question.asReadonly();
  // #endregion

  // #region Methods
  /**
   * Method run
   *
   * @description
   * Calls the operation, and once more after a confirmed reauthentication when the gateway asked
   * for one.
   *
   * @template T
   * @param {() => Promise<T>} operation - The guarded request, safe to send twice.
   * @returns {Promise<T>} The operation's result.
   * @throws {ReauthenticationCancelledError} When the person closes the dialog.
   */
  public async run<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error: unknown) {
      const method: ReauthenticationMethod | null = methodFrom(problemOf(error));
      if (method === null) throw error;
      await this.confirmIdentity(method);
      return operation();
    }
  }

  /**
   * Method requestEmailCode
   *
   * @description
   * Requests a code for the active email challenge. The gateway chooses the address and limits
   * how often this session can request another code.
   *
   * @returns {Promise<void>} Resolves when the receipt or failure is shown.
   */
  public async requestEmailCode(): Promise<void> {
    const prompt: ReauthenticationPrompt | null = this.question();
    const waiting: Waiting | null = this.waiting();
    if (
      prompt === null ||
      waiting === null ||
      prompt.pending ||
      (prompt.method !== 'email-code' && prompt.method !== 'email-code-and-authenticator-app')
    ) {
      return;
    }

    this.question.set({ ...prompt, pending: true, failure: null, remainingAttempts: null });
    try {
      const emailDelivery: ReauthenticationEmailDelivery = await this.api.requestEmailCode();
      this.question.set({
        ...prompt,
        pending: false,
        failure: null,
        remainingAttempts: null,
        emailDelivery,
        resendAvailableAt: emailDelivery.resendAvailableAt,
        emailExpired: false,
        deliveryUncertain: false,
      });
    } catch (error: unknown) {
      const problem: ApiProblem | null = readProblem(error);
      this.showRefusal(problem, prompt, waiting, isUnknownOutcome(problem));
    }
  }

  /**
   * Method answer
   *
   * @description
   * Sends what the person typed. On success the dialog closes and the waiting operations run
   * again; on a refusal the dialog stays open with the reason, or asks for the other method; on a
   * `401` the waiting operations are cancelled and the person goes to sign-in.
   *
   * @param {ReauthenticationAnswer} answer - The password or required codes.
   * @returns {Promise<void>} Resolves once the gateway answered.
   */
  public async answer(answer: ReauthenticationAnswer): Promise<void> {
    const prompt: ReauthenticationPrompt | null = this.question();
    const waiting: Waiting | null = this.waiting();
    if (prompt === null || waiting === null || prompt.pending) return;
    this.question.set({ ...prompt, pending: true });
    try {
      await this.api.reauthenticate(answer);
    } catch (error: unknown) {
      this.showRefusal(readProblem(error), prompt, waiting);
      return;
    }
    this.question.set(null);
    this.waiting.set(null);
    waiting.resolve();
  }

  /**
   * Method continueWithSso
   *
   * @description
   * Starts the confirmation at the company SSO for the active `sso` or
   * `sso-and-authenticator-app` challenge (see `openSso`), first or again after an attempt of
   * another window superseded it.
   *
   * @returns {Promise<void>} Resolves once the window is at the provider or the refusal is shown.
   */
  public async continueWithSso(): Promise<void> {
    const prompt: ReauthenticationPrompt | null = this.question();
    const waiting: Waiting | null = this.waiting();
    if (prompt === null || waiting === null) return;
    if (prompt.ssoStage !== 'start' && prompt.ssoStage !== 'superseded') return;
    await this.openSso({ ...prompt, ssoStage: 'start' }, waiting);
  }

  /**
   * Method reopenSso
   *
   * @description
   * Starts a new confirmation while one waits, when the person asks to open the window again: the
   * earlier window is closed if its reference still works, and its flow no longer counts.
   *
   * @returns {Promise<void>} Resolves once the new window is at the provider or the refusal is
   * shown.
   */
  public async reopenSso(): Promise<void> {
    const prompt: ReauthenticationPrompt | null = this.question();
    const waiting: Waiting | null = this.waiting();
    if (prompt === null || waiting === null || prompt.ssoStage !== 'waiting') return;
    await this.openSso({ ...prompt, ssoStage: 'start' }, waiting);
  }

  /**
   * Method confirmSsoCode
   *
   * @description
   * Finishes a `sso-and-authenticator-app` confirmation the provider returned from, with the
   * authenticator code. On success the dialog closes and the waiting operations run again; on a
   * refusal the receipt is spent, so the dialog goes back to `Continue with SSO` with the reason.
   *
   * @param {string} code - The 6 digits of the authenticator app.
   * @returns {Promise<void>} Resolves once the gateway answered.
   */
  public async confirmSsoCode(code: string): Promise<void> {
    const prompt: ReauthenticationPrompt | null = this.question();
    const waiting: Waiting | null = this.waiting();
    if (
      prompt === null ||
      waiting === null ||
      prompt.pending ||
      prompt.method !== 'sso-and-authenticator-app' ||
      prompt.ssoStage !== 'returned'
    ) {
      return;
    }
    await this.finishSso(prompt, waiting, code);
  }

  /**
   * Method cancel
   *
   * @description
   * Closes the dialog and, when its reference still works, the window of a confirmation at the
   * company SSO; the waiting operations reject with `ReauthenticationCancelledError`. Ignored
   * while an email code is being requested, a confirmation at the company SSO is starting or an
   * answer is being checked.
   */
  public cancel(): void {
    const waiting: Waiting | null = this.waiting();
    if (waiting === null || this.question()?.pending === true) return;
    this.closePopup();
    this.question.set(null);
    this.waiting.set(null);
    waiting.reject(new ReauthenticationCancelledError());
  }

  /**
   * Method openSso
   *
   * @description
   * Opens the window before awaiting anything, so the browser does not block it when the call
   * comes from a click. A blocked window keeps the dialog open with `sso-popup-blocked`, ready for
   * another try. Otherwise the attempt begins (its id in the attempt cookie, announced to the
   * others), the dialog is pending while the start runs, then the window goes to the
   * identity provider and the dialog waits (`ssoStage: 'waiting'`, cancellable) for a return, at
   * most `SSO_FLOW_LIFETIME`. Whether the window looks closed is never read: a provider that sends
   * `Cross-Origin-Opener-Policy` makes it look so while the person signs in. A refused start closes
   * the window and keeps the dialog open with its reason, a new method from Identity replaces the
   * challenge, and a `401` sends the person to sign-in. A start that answers once its attempt is
   * no longer current (superseded, retried, cancelled) is dropped, whatever it answered.
   *
   * @param {ReauthenticationPrompt} prompt - The challenge, at its `start` stage.
   * @param {Waiting} waiting - The operations awaiting confirmation.
   * @returns {Promise<void>} Resolves once the window is at the provider or the refusal is shown.
   */
  private async openSso(prompt: ReauthenticationPrompt, waiting: Waiting): Promise<void> {
    if (prompt.pending || !isSsoMethod(prompt.method)) return;
    this.closePopup();
    const popup: SsoReauthenticationPopup | null = this.windows.open();
    if (popup === null) {
      this.question.set({ ...prompt, failure: 'sso-popup-blocked', remainingAttempts: null });
      return;
    }
    this.popup = popup;
    this.question.set({ ...prompt, pending: true, failure: null, remainingAttempts: null });
    popup.begin({
      returned: (): void => {
        void this.ssoReturned(popup);
      },
      superseded: (): void => {
        this.ssoSuperseded(popup);
      },
    });
    let url: string;
    try {
      url = await this.api.startSso();
    } catch (error: unknown) {
      if (this.isCurrent(popup, waiting)) this.showRefusal(readProblem(error), prompt, waiting);
      return;
    }
    if (!this.isCurrent(popup, waiting)) return;
    popup.navigate(url);
    this.expiry = setTimeout((): void => {
      this.ssoExpired(popup);
    }, SSO_FLOW_LIFETIME);
    this.question.set({
      ...prompt,
      pending: false,
      failure: null,
      remainingAttempts: null,
      ssoStage: 'waiting',
    });
  }

  /**
   * Method ssoReturned
   *
   * @description
   * A continuation page of this origin signalled the return of this attempt while it waits: the
   * attempt ends (its cookie cleared, the window closed if it still can), then the finish runs at
   * once for `sso` or the dialog asks for the authenticator code. The signal carries no proof; the
   * gateway checks the receipt cookie. Ignored outside `waiting`.
   *
   * @param {SsoReauthenticationPopup} popup - The window of the attempt that heard the return.
   * @returns {Promise<void>} Resolves once the finish answered or the code is asked.
   */
  private async ssoReturned(popup: SsoReauthenticationPopup): Promise<void> {
    const prompt: ReauthenticationPrompt | null = this.question();
    const waiting: Waiting | null = this.waiting();
    if (this.popup !== popup || prompt === null || waiting === null || prompt.pending) return;
    if (!isSsoMethod(prompt.method) || prompt.ssoStage !== 'waiting') return;
    this.closePopup();
    if (prompt.method === 'sso') {
      await this.finishSso(prompt, waiting, null);
      return;
    }
    this.question.set({ ...prompt, failure: null, remainingAttempts: null, ssoStage: 'returned' });
  }

  /**
   * Method ssoSuperseded
   *
   * @description
   * Another attempt started, in another tab or window of this browser: the gateway lets only the
   * latest start finish, so this one no longer can. The window closes if it still can and the
   * dialog shows `superseded`, cancellable and ready to start again here; it never finishes.
   * Ignored once this attempt is over.
   *
   * @param {SsoReauthenticationPopup} popup - The attempt another one replaced.
   */
  private ssoSuperseded(popup: SsoReauthenticationPopup): void {
    const prompt: ReauthenticationPrompt | null = this.question();
    if (this.popup !== popup || prompt === null) return;
    this.closePopup();
    this.question.set({
      ...prompt,
      pending: false,
      failure: null,
      remainingAttempts: null,
      ssoStage: 'superseded',
    });
  }

  /**
   * Method ssoExpired
   *
   * @description
   * No return came within `SSO_FLOW_LIFETIME`, after which the gateway no longer finishes the
   * flow: the window closes if it still can and the dialog goes back to `Continue with SSO` with
   * `sso-expired`.
   *
   * @param {SsoReauthenticationPopup} popup - The window of the attempt that expired.
   */
  private ssoExpired(popup: SsoReauthenticationPopup): void {
    const prompt: ReauthenticationPrompt | null = this.question();
    if (this.popup !== popup || prompt?.ssoStage !== 'waiting' || prompt.pending) return;
    this.closePopup();
    this.question.set({ ...prompt, failure: 'sso-expired', ssoStage: 'start' });
  }

  /**
   * Method finishSso
   *
   * @description
   * Finishes the confirmation with the receipt of the HttpOnly continuation cookie the gateway set
   * in the window. Success closes the dialog and repeats the waiting operations once. The gateway
   * spends the receipt on every outcome, so a refusal brings the dialog back to `Continue with SSO`
   * with its reason; a new method from Identity replaces the challenge and a `401` sends the
   * person to sign-in.
   *
   * @param {ReauthenticationPrompt} prompt - The challenge before the finish.
   * @param {Waiting} waiting - The operations awaiting confirmation.
   * @param {string | null} code - The authenticator code for `sso-and-authenticator-app`, or null.
   * @returns {Promise<void>} Resolves once the gateway answered.
   */
  private async finishSso(
    prompt: ReauthenticationPrompt,
    waiting: Waiting,
    code: string | null,
  ): Promise<void> {
    this.question.set({ ...prompt, pending: true, failure: null, remainingAttempts: null });
    try {
      await this.api.finishSso(code);
    } catch (error: unknown) {
      this.showRefusal(readProblem(error), { ...prompt, ssoStage: 'start' }, waiting);
      return;
    }
    this.question.set(null);
    this.waiting.set(null);
    waiting.resolve();
  }

  /**
   * Method isCurrent
   *
   * @description
   * Whether an attempt is still the one in progress for the confirmation still asked. A start
   * that answers after its attempt was superseded, replaced by a retry or cancelled is dropped,
   * success or failure (a late `401` included), so it never touches the current window, prompt or
   * address.
   *
   * @param {SsoReauthenticationPopup} popup - The attempt whose start answered.
   * @param {Waiting} waiting - The confirmation it was started for.
   * @returns {boolean} True while both are current.
   */
  private isCurrent(popup: SsoReauthenticationPopup, waiting: Waiting): boolean {
    return this.popup === popup && this.waiting() === waiting;
  }

  /**
   * Method closePopup
   *
   * @description
   * Ends the attempt at the company SSO in progress: stops its expiry, stops listening for its
   * return, clears the attempt cookie when it still names this attempt and closes its window if
   * the reference still works.
   */
  private closePopup(): void {
    if (this.expiry !== null) clearTimeout(this.expiry);
    this.expiry = null;
    const popup: SsoReauthenticationPopup | null = this.popup;
    this.popup = null;
    popup?.close();
  }

  /**
   * Method showRefusal
   *
   * @description
   * Keeps the receipt for the active challenge on a retryable failure, takes the wait of a throttled
   * request from the problem (none when it gives none and the known one has elapsed), remembers
   * that Identity refused the email code as expired until a new receipt arrives, clears all of it
   * if Identity changes the method and cancels all waiting operations when the session has ended.
   * Any window of a confirmation at the company SSO closes, and its refusals read as SSO ones.
   *
   * @param {ApiProblem | null} problem - The gateway refusal, if one was received.
   * @param {ReauthenticationPrompt} prompt - The challenge before the request.
   * @param {Waiting} waiting - The operations awaiting confirmation.
   * @param {boolean} unconfirmed - Whether a request for a code got no answer telling whether it
   * left; the failure is then `email-code-unconfirmed` rather than `unavailable`, the delivery is
   * uncertain until a receipt arrives, and the expiry of the previous code no longer applies.
   */
  private showRefusal(
    problem: ApiProblem | null,
    prompt: ReauthenticationPrompt,
    waiting: Waiting,
    unconfirmed: boolean = false,
  ): void {
    this.closePopup();
    if (problem?.status === 401) {
      this.question.set(null);
      this.waiting.set(null);
      waiting.reject(new ReauthenticationCancelledError());
      void this.router.navigate(['/login'], { queryParams: { next: this.router.url } });
      return;
    }

    const switched: ReauthenticationMethod | null =
      problem?.code === 'auth.two-step-not-enabled' && prompt.method === 'code'
        ? 'password'
        : methodFrom(problem);
    this.question.set(
      switched !== null && switched !== prompt.method
        ? initialPrompt(switched)
        : {
            ...prompt,
            pending: false,
            failure: unconfirmed
              ? 'email-code-unconfirmed'
              : isSsoMethod(prompt.method)
                ? ssoFailureFrom(problem)
                : failureFrom(problem),
            remainingAttempts: remainingAttemptsFrom(problem),
            resendAvailableAt:
              problem?.code === 'auth.code-throttled'
                ? this.resendDeadline(problem.details, prompt)
                : prompt.resendAvailableAt,
            emailExpired:
              !unconfirmed && (prompt.emailExpired || problem?.code === 'auth.code-expired'),
            deliveryUncertain: prompt.deliveryUncertain || unconfirmed,
          },
    );
  }

  /**
   * Method resendDeadline
   *
   * @description
   * The deadline after a throttled request: the wait the gateway gave, else the deadline already
   * known if it still lies ahead, else none. An elapsed deadline is dropped so that the dialog
   * shows a throttling whose wait is unknown instead of hiding it.
   *
   * @param {Readonly<Record<string, unknown>> | null} details - The problem's `details`.
   * @param {ReauthenticationPrompt} prompt - The challenge before the request.
   * @returns {number | null} Milliseconds since the epoch, or null when the wait is unknown.
   */
  private resendDeadline(
    details: Readonly<Record<string, unknown>> | null,
    prompt: ReauthenticationPrompt,
  ): number | null {
    const given: number | null = this.api.throttledUntil(details);
    if (given !== null) return given;
    const known: number | null = prompt.resendAvailableAt;
    return known !== null && known > Date.now() ? known : null;
  }

  /**
   * Method confirmIdentity
   *
   * @description
   * Opens the dialog, or joins the question already open.
   *
   * @param {ReauthenticationMethod} method - What to ask for.
   * @returns {Promise<void>} Settles when the person confirms or cancels.
   */
  private confirmIdentity(method: ReauthenticationMethod): Promise<void> {
    const open: Waiting | null = this.waiting();
    if (open !== null) return open.promise;
    let resolve: () => void = (): void => undefined;
    let reject: (error: Error) => void = (): void => undefined;
    const promise: Promise<void> = new Promise<void>(
      (done: () => void, fail: (error: Error) => void): void => {
        resolve = done;
        reject = fail;
      },
    );
    this.waiting.set({ promise, resolve, reject });
    this.question.set(initialPrompt(method));
    return promise;
  }
  // #endregion
}
