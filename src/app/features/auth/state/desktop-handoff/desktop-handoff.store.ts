import { DestroyRef, inject, type Signal, type Type } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import { DEFAULT_DESKTOP_SCHEME, type DesktopScheme, RuntimeConfigStore } from '@core/config';

import { DesktopHandoffApi } from '../../data-access/services/desktop-handoff-api/desktop-handoff-api.service';
import type {
  DesktopApproval,
  DesktopApprovalMethod,
  DesktopApprovalProof,
  DesktopEmailDelivery,
  DesktopHandoffFailure,
  DesktopHandoffProblem,
  DesktopHandoffStep,
  DesktopSsoReturn,
} from '../../models/desktop-handoff/desktop-handoff.interface';
import { AuthStorageService } from '../../services/auth-storage/auth-storage.service';
import {
  confirmationCodeOf,
  desktopCallbackUrl,
  desktopSignInPath,
  isCodeChallenge,
  isHandoffCode,
  isHandoffState,
  readSsoReturn,
  ssoReturnRecord,
} from '../../utils/desktop-handoff/desktop-handoff.util';

/**
 * Type DesktopHandoffExit
 *
 * @description
 * Where the page must go next: the sign-in screen (the session ended), the desktop window
 * (`cadenway://auth/callback`, the only address that carries the code) or the company SSO.
 *
 * @type {{ readonly kind: 'sign-in' } | { readonly kind: 'callback'; readonly url: string } | { readonly kind: 'provider'; readonly url: string }}
 */
export type DesktopHandoffExit =
  | { readonly kind: 'sign-in' }
  | { readonly kind: 'callback'; readonly url: string }
  | { readonly kind: 'provider'; readonly url: string };

/**
 * Constant ISSUED_NOTHING_CODES
 *
 * @description
 * The `503` codes of an issue that failed before identity-service ran it: the approval is unused
 * and the same issue may be asked again (`DesktopHandoffIssuanceUnavailable`).
 *
 * @type {ReadonlySet<string>}
 */
const ISSUED_NOTHING_CODES: ReadonlySet<string> = new Set([
  'organization.unavailable',
  'upstream.unavailable',
  'upstream.unreachable',
  'upstream.circuit-open',
  'upstream.unauthorized',
]);

/**
 * Interface DesktopHandoffState
 *
 * @description
 * State of one confirmation of a desktop sign-in.
 */
interface DesktopHandoffState {
  // #region Properties
  /**
   * Property step
   *
   * @description
   * Where the confirmation stands.
   *
   * @type {DesktopHandoffStep}
   * @readonly
   */
  readonly step: DesktopHandoffStep;

  /**
   * Property confirmationCode
   *
   * @description
   * The 6-character code of the challenge, null while it is computed.
   *
   * @type {string | null}
   * @readonly
   */
  readonly confirmationCode: string | null;

  /**
   * Property method
   *
   * @description
   * The method the person confirms with, the first known one of `details.methods`.
   *
   * @type {DesktopApprovalMethod | null}
   * @readonly
   */
  readonly method: DesktopApprovalMethod | null;

  /**
   * Property pending
   *
   * @description
   * Whether a request runs.
   *
   * @type {boolean}
   * @readonly
   */
  readonly pending: boolean;

  /**
   * Property failure
   *
   * @description
   * Why the last request handed no code, or null.
   *
   * @type {DesktopHandoffFailure | null}
   * @readonly
   */
  readonly failure: DesktopHandoffFailure | null;

  /**
   * Property remainingAttempts
   *
   * @description
   * Failures left before a lockout, when the gateway gives them.
   *
   * @type {number | null}
   * @readonly
   */
  readonly remainingAttempts: number | null;

  /**
   * Property retryAt
   *
   * @description
   * When a lockout ends, in milliseconds since the epoch, when known.
   *
   * @type {number | null}
   * @readonly
   */
  readonly retryAt: number | null;

  /**
   * Property emailRequested
   *
   * @description
   * Whether an e-mail code was requested (or may have been), which shows its field.
   *
   * @type {boolean}
   * @readonly
   */
  readonly emailRequested: boolean;

  /**
   * Property emailDelivery
   *
   * @description
   * The receipt of the last e-mail code, or null.
   *
   * @type {DesktopEmailDelivery | null}
   * @readonly
   */
  readonly emailDelivery: DesktopEmailDelivery | null;

  /**
   * Property _challenge
   *
   * @description
   * The `S256` challenge of the desktop window.
   *
   * @type {string | null}
   * @readonly
   */
  readonly _challenge: string | null;

  /**
   * Property _handoffState
   *
   * @description
   * The state the desktop window expects back.
   *
   * @type {string | null}
   * @readonly
   */
  readonly _handoffState: string | null;

  /**
   * Property _methods
   *
   * @description
   * The known methods of the last `details.methods`.
   *
   * @type {readonly DesktopApprovalMethod[]}
   * @readonly
   */
  readonly _methods: readonly DesktopApprovalMethod[];

  /**
   * Property _approval
   *
   * @description
   * The approval not used by an issue yet, in memory only.
   *
   * @type {DesktopApproval | null}
   * @readonly
   */
  readonly _approval: DesktopApproval | null;

  /**
   * Property _lastSequence
   *
   * @description
   * The last `attemptSequence` this page sent.
   *
   * @type {number}
   * @readonly
   */
  readonly _lastSequence: number;

  /**
   * Property _returned
   *
   * @description
   * Whether this is the continuation page after the company SSO.
   *
   * @type {boolean}
   * @readonly
   */
  readonly _returned: boolean;

  /**
   * Property _finishing
   *
   * @description
   * Whether the finish of the company SSO was sent for this return, so it never is twice.
   *
   * @type {boolean}
   * @readonly
   */
  readonly _finishing: boolean;
  // #endregion
}

/**
 * Interface DesktopHandoffStoreInstance
 *
 * @description
 * What the desktop sign-in and continuation pages read and call.
 */
export interface DesktopHandoffStoreInstance {
  // #region Properties
  /**
   * Property step
   *
   * @description
   * Where the confirmation stands.
   *
   * @type {Signal<DesktopHandoffStep>}
   * @readonly
   */
  readonly step: Signal<DesktopHandoffStep>;

  /**
   * Property confirmationCode
   *
   * @description
   * The 6-character code of the challenge, null while it is computed.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  readonly confirmationCode: Signal<string | null>;

  /**
   * Property method
   *
   * @description
   * The method the person confirms with.
   *
   * @type {Signal<DesktopApprovalMethod | null>}
   * @readonly
   */
  readonly method: Signal<DesktopApprovalMethod | null>;

  /**
   * Property pending
   *
   * @description
   * Whether a request runs.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly pending: Signal<boolean>;

  /**
   * Property failure
   *
   * @description
   * Why the last request handed no code.
   *
   * @type {Signal<DesktopHandoffFailure | null>}
   * @readonly
   */
  readonly failure: Signal<DesktopHandoffFailure | null>;

  /**
   * Property remainingAttempts
   *
   * @description
   * Failures left before a lockout.
   *
   * @type {Signal<number | null>}
   * @readonly
   */
  readonly remainingAttempts: Signal<number | null>;

  /**
   * Property retryAt
   *
   * @description
   * When a lockout ends, when known.
   *
   * @type {Signal<number | null>}
   * @readonly
   */
  readonly retryAt: Signal<number | null>;

  /**
   * Property emailRequested
   *
   * @description
   * Whether the e-mail code field shows.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly emailRequested: Signal<boolean>;

  /**
   * Property emailDelivery
   *
   * @description
   * The receipt of the last e-mail code.
   *
   * @type {Signal<DesktopEmailDelivery | null>}
   * @readonly
   */
  readonly emailDelivery: Signal<DesktopEmailDelivery | null>;

  /**
   * Property restartPath
   *
   * @description
   * The sign-in page of the same challenge and state, to confirm again from the continuation
   * page; null without them.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  readonly restartPath: Signal<string | null>;
  // #endregion

  // #region Methods
  /**
   * Method open
   *
   * @description
   * Checks the link's challenge and state, then computes the confirmation code. A malformed link
   * shows `invalid` and sends nothing.
   *
   * @param {unknown} challenge - The `challenge` query parameter.
   * @param {unknown} state - The `state` query parameter.
   * @returns {Promise<void>} Resolves once the code is shown.
   */
  open(challenge: unknown, state: unknown): Promise<void>;

  /**
   * Method refuse
   *
   * @description
   * The codes differ: nothing is sent and the request is refused.
   */
  refuse(): void;

  /**
   * Method confirmCode
   *
   * @description
   * The codes match: asks the issue without an approval, whose refusal lists the methods to
   * confirm with, then shows the identity step.
   *
   * @returns {Promise<DesktopHandoffExit | null>} The sign-in screen when signed out, else null.
   */
  confirmCode(): Promise<DesktopHandoffExit | null>;

  /**
   * Method approve
   *
   * @description
   * Confirms the person with the proof, then issues the code with that approval.
   *
   * @param {DesktopApprovalProof} proof - The password or codes.
   * @returns {Promise<DesktopHandoffExit | null>} The desktop window's address once issued, the
   * sign-in screen when signed out, else null.
   */
  approve(proof: DesktopApprovalProof): Promise<DesktopHandoffExit | null>;

  /**
   * Method requestEmailCode
   *
   * @description
   * Sends a code to the verified address of the account.
   *
   * @returns {Promise<DesktopHandoffExit | null>} The sign-in screen when signed out, else null.
   */
  requestEmailCode(): Promise<DesktopHandoffExit | null>;

  /**
   * Method startSso
   *
   * @description
   * Starts the confirmation at the company SSO and keeps what the continuation page needs.
   *
   * @returns {Promise<DesktopHandoffExit | null>} The identity provider, the sign-in screen when
   * signed out, else null.
   */
  startSso(): Promise<DesktopHandoffExit | null>;

  /**
   * Method retry
   *
   * @description
   * After `unavailable`: asks the same issue again with the unused approval while it has not
   * expired, else asks the person to confirm again (or reads the methods again without one).
   *
   * @returns {Promise<DesktopHandoffExit | null>} As `approve`.
   */
  retry(): Promise<DesktopHandoffExit | null>;

  /**
   * Method resume
   *
   * @description
   * On the continuation page: reads the record kept before the company SSO, then finishes (or
   * asks the authenticator code first). No record, or one too old, shows `expired`.
   *
   * @returns {Promise<DesktopHandoffExit | null>} As `approve`.
   */
  resume(): Promise<DesktopHandoffExit | null>;

  /**
   * Method finishSso
   *
   * @description
   * Finishes the confirmation at the company SSO once per return, then issues the code. The kept
   * record is removed first; when the tab's storage keeps it, nothing is sent and the page shows
   * `storage-unavailable`, from which `resume()` may try again.
   *
   * @param {string | null} code - The authenticator code, or null for `sso`.
   * @returns {Promise<DesktopHandoffExit | null>} As `approve`.
   */
  finishSso(code: string | null): Promise<DesktopHandoffExit | null>;
  // #endregion
}

/**
 * Constant SIGN_IN
 *
 * @description
 * The exit to the sign-in screen.
 *
 * @type {DesktopHandoffExit}
 */
const SIGN_IN: DesktopHandoffExit = { kind: 'sign-in' };

/**
 * Function approvalFailureOf
 *
 * @description
 * Why a confirmation by proof was refused, as the re-authentication dialog reads it.
 *
 * @param {DesktopHandoffProblem} problem - The refusal.
 * @returns {DesktopHandoffFailure} The failure to show.
 */
function approvalFailureOf(problem: DesktopHandoffProblem): DesktopHandoffFailure {
  switch (problem.code) {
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
      return problem.status === 429 ? 'locked' : 'unavailable';
  }
}

/**
 * Function ssoFailureOf
 *
 * @description
 * Why the start or finish of a confirmation at the company SSO handed no approval. A finish
 * consumes the receipt whatever its outcome, so an expired receipt, a confirmation still
 * required and an account that no longer has two-step verification all mean starting again.
 *
 * @param {DesktopHandoffProblem} problem - The refusal.
 * @returns {DesktopHandoffFailure} The failure to show.
 */
function ssoFailureOf(problem: DesktopHandoffProblem): DesktopHandoffFailure {
  switch (problem.code) {
    case 'auth.sso-reauthentication-expired':
    case 'auth.reauthentication-required':
    case 'auth.two-step-not-enabled':
      return 'sso-expired';
    case 'auth.sso-reauthentication-failed':
      return 'sso-failed';
    case 'auth.sso-reauthentication-superseded':
      return 'sso-superseded';
    case 'auth.two-step-code-invalid':
      return 'sso-code-incorrect';
    case 'auth.two-step-locked':
      return 'locked';
    default:
      return 'unavailable';
  }
}

/**
 * Function isSsoMethod
 *
 * @description
 * Whether a method confirms at the company SSO.
 *
 * @param {DesktopApprovalMethod | null} method - The method.
 * @returns {boolean} True for `sso` and `sso-and-authenticator-app`.
 */
function isSsoMethod(method: DesktopApprovalMethod | null): boolean {
  return method === 'sso' || method === 'sso-and-authenticator-app';
}

/**
 * Function createDesktopHandoffStore
 *
 * @description
 * Builds the store of one confirmation of a desktop sign-in. The handoff code exists only in the
 * address it returns for the desktop window; the approval stays in memory, the confirmation code
 * and the challenge in state. Requests answered once the page is gone change nothing.
 *
 * @returns {Type<DesktopHandoffStoreInstance>} The store class.
 */
function createDesktopHandoffStore(): Type<DesktopHandoffStoreInstance> {
  return signalStore(
    withState<DesktopHandoffState>({
      step: 'code',
      confirmationCode: null,
      method: null,
      pending: false,
      failure: null,
      remainingAttempts: null,
      retryAt: null,
      emailRequested: false,
      emailDelivery: null,
      _challenge: null,
      _handoffState: null,
      _methods: [],
      _approval: null,
      _lastSequence: 0,
      _returned: false,
      _finishing: false,
    }),
    withComputed((store) => ({
      restartPath: (): string | null => {
        const challenge: string | null = store._challenge();
        const state: string | null = store._handoffState();
        return challenge === null || state === null ? null : desktopSignInPath(challenge, state);
      },
    })),
    withMethods(
      (
        store,
        api: DesktopHandoffApi = inject(DesktopHandoffApi),
        storage: AuthStorageService = inject(AuthStorageService),
        destroyRef: DestroyRef = inject(DestroyRef),
        runtimeConfig: InstanceType<typeof RuntimeConfigStore> = inject(RuntimeConfigStore),
      ) => {
        const left: () => boolean = (): boolean => destroyRef.destroyed;

        // Back to the proof after a refused or lost issue; the continuation page cannot ask
        // again by itself and offers to confirm again from the sign-in page.
        const confirmAgain: (
          failure: DesktopHandoffFailure,
          methods: readonly DesktopApprovalMethod[] | null,
        ) => void = (
          failure: DesktopHandoffFailure,
          methods: readonly DesktopApprovalMethod[] | null,
        ): void => {
          const known: readonly DesktopApprovalMethod[] =
            methods !== null && methods.length > 0 ? methods : store._methods();
          patchState(store, {
            step: store._returned() ? 'sso-refused' : 'identity',
            pending: false,
            failure,
            remainingAttempts: null,
            retryAt: null,
            _approval: null,
            _methods: known,
            method: known.at(0) ?? store.method(),
          });
        };

        const switchMethod: (methods: readonly DesktopApprovalMethod[]) => void = (
          methods: readonly DesktopApprovalMethod[],
        ): void => {
          patchState(store, {
            step: 'identity',
            pending: false,
            failure: null,
            remainingAttempts: null,
            retryAt: null,
            emailRequested: false,
            emailDelivery: null,
            _methods: methods,
            method: methods[0] ?? null,
          });
        };

        const readMethods: () => Promise<DesktopHandoffExit | null> =
          async (): Promise<DesktopHandoffExit | null> => {
            const challenge: string | null = store._challenge();
            if (challenge === null) return null;
            patchState(store, { step: 'checking', pending: true, failure: null });
            try {
              await api.issue(challenge, null);
            } catch (error: unknown) {
              if (left()) return null;
              const problem: DesktopHandoffProblem = api.problemOf(error);
              if (problem.status === 401) return SIGN_IN;
              if (problem.methods !== null && problem.methods.length > 0) {
                switchMethod(problem.methods);
                return null;
              }
            }
            // A code issued without a confirmation is never handed over: the contract forbids it.
            if (!left()) patchState(store, { step: 'unavailable', pending: false });
            return null;
          };

        const issue: () => Promise<DesktopHandoffExit | null> =
          async (): Promise<DesktopHandoffExit | null> => {
            const challenge: string | null = store._challenge();
            const state: string | null = store._handoffState();
            const approval: DesktopApproval | null = store._approval();
            if (challenge === null || state === null || approval === null) return null;
            patchState(store, { pending: true, failure: null });
            let code: string;
            try {
              code = await api.issue(challenge, approval.approvalId);
            } catch (error: unknown) {
              if (left()) return null;
              const problem: DesktopHandoffProblem = api.problemOf(error);
              if (problem.status === 401) return SIGN_IN;
              if (problem.status === 403 && problem.code === 'auth.reauthentication-required') {
                confirmAgain('approval-expired', problem.methods);
              } else if (
                problem.status === 429 ||
                (problem.status === 503 &&
                  problem.code !== null &&
                  ISSUED_NOTHING_CODES.has(problem.code))
              ) {
                patchState(store, { step: 'unavailable', pending: false });
              } else {
                // The outcome is unknown: the approval may be spent. A new confirmation replaces it.
                confirmAgain('confirm-again', null);
              }
              return null;
            }
            if (left()) return null;
            if (!isHandoffCode(code)) {
              // Never hand the desktop window something that is not a handoff code; the approval
              // is spent, so the person confirms again.
              confirmAgain('confirm-again', null);
              return null;
            }
            patchState(store, { step: 'done', pending: false, failure: null, _approval: null });
            const scheme: DesktopScheme =
              runtimeConfig.config().desktopScheme ?? DEFAULT_DESKTOP_SCHEME;
            return { kind: 'callback', url: desktopCallbackUrl(scheme, code, state) };
          };

        const finishSso: (code: string | null) => Promise<DesktopHandoffExit | null> = async (
          code: string | null,
        ): Promise<DesktopHandoffExit | null> => {
          if (store._finishing() || store._challenge() === null) return null;
          // Every outcome consumes the receipt, so this return is never finished twice, and a
          // reload from now on reads no record. A record that stays sends nothing: the person may
          // try again once the tab's storage works.
          if (!storage.keepDesktopSsoReturn(null)) {
            patchState(store, {
              step: 'sso-refused',
              pending: false,
              failure: 'storage-unavailable',
            });
            return null;
          }
          patchState(store, {
            _finishing: true,
            step: 'finishing',
            pending: true,
            failure: null,
          });
          let approval: DesktopApproval;
          try {
            approval = await api.finishSso(code);
          } catch (error: unknown) {
            if (left()) return null;
            const problem: DesktopHandoffProblem = api.problemOf(error);
            if (problem.status === 401) return SIGN_IN;
            patchState(store, {
              step: 'sso-refused',
              pending: false,
              failure: ssoFailureOf(problem),
              remainingAttempts: problem.remainingAttempts,
              retryAt: problem.retryAt,
            });
            return null;
          }
          if (left()) return null;
          patchState(store, { _approval: approval });
          return issue();
        };

        return {
          async open(challenge: unknown, state: unknown): Promise<void> {
            if (!isCodeChallenge(challenge) || !isHandoffState(state)) {
              patchState(store, { step: 'invalid' });
              return;
            }
            patchState(store, {
              step: 'code',
              confirmationCode: null,
              _challenge: challenge,
              _handoffState: state,
            });
            let code: string;
            try {
              code = await confirmationCodeOf(challenge);
            } catch {
              if (!left()) patchState(store, { step: 'invalid' });
              return;
            }
            if (!left() && store._challenge() === challenge) {
              patchState(store, { confirmationCode: code });
            }
          },

          refuse(): void {
            if (store.step() === 'code') patchState(store, { step: 'refused' });
          },

          confirmCode(): Promise<DesktopHandoffExit | null> {
            if (store.step() !== 'code' || store.confirmationCode() === null) {
              return Promise.resolve(null);
            }
            return readMethods();
          },

          async approve(proof: DesktopApprovalProof): Promise<DesktopHandoffExit | null> {
            const challenge: string | null = store._challenge();
            if (challenge === null || store.pending() || store.step() !== 'identity') return null;
            patchState(store, { pending: true, failure: null });
            let approval: DesktopApproval;
            try {
              approval = await api.approve(challenge, proof);
            } catch (error: unknown) {
              if (left()) return null;
              const problem: DesktopHandoffProblem = api.problemOf(error);
              if (problem.status === 401) return SIGN_IN;
              if (problem.status === 409 && problem.code === 'auth.two-step-not-enabled') {
                return readMethods();
              }
              if (
                problem.methods !== null &&
                problem.methods.length > 0 &&
                problem.methods[0] !== store.method()
              ) {
                switchMethod(problem.methods);
                return null;
              }
              patchState(store, {
                pending: false,
                failure: approvalFailureOf(problem),
                remainingAttempts: problem.remainingAttempts,
                retryAt: problem.retryAt,
              });
              return null;
            }
            if (left()) return null;
            patchState(store, { _approval: approval });
            return issue();
          },

          async requestEmailCode(): Promise<DesktopHandoffExit | null> {
            if (store.pending() || store.step() !== 'identity') return null;
            patchState(store, { pending: true, failure: null });
            try {
              const delivery: DesktopEmailDelivery = await api.requestEmailCode();
              if (!left()) {
                patchState(store, {
                  pending: false,
                  emailRequested: true,
                  emailDelivery: delivery,
                });
              }
              return null;
            } catch (error: unknown) {
              if (left()) return null;
              const problem: DesktopHandoffProblem = api.problemOf(error);
              if (problem.status === 401) return SIGN_IN;
              if (problem.methods !== null && problem.methods.length > 0) {
                switchMethod(problem.methods);
                return null;
              }
              const unknown: boolean = problem.status === 0 || problem.status >= 500;
              patchState(store, {
                pending: false,
                emailRequested: store.emailRequested() || unknown,
                failure:
                  problem.code === 'auth.code-throttled'
                    ? 'email-code-throttled'
                    : unknown
                      ? 'email-code-unconfirmed'
                      : 'unavailable',
              });
              return null;
            }
          },

          async startSso(): Promise<DesktopHandoffExit | null> {
            const challenge: string | null = store._challenge();
            const state: string | null = store._handoffState();
            if (challenge === null || state === null || store.pending()) return null;
            if (store.step() !== 'identity' || !isSsoMethod(store.method())) return null;
            // Raised above the last start of this tab, should the clock have gone back.
            const kept: DesktopSsoReturn | null = readSsoReturn(
              storage.desktopSsoReturn(),
              Date.now(),
            );
            const sequence: number = Math.max(
              Date.now(),
              store._lastSequence() + 1,
              (kept?.startedAt ?? 0) + 1,
            );
            patchState(store, { pending: true, failure: null, _lastSequence: sequence });
            let url: string;
            try {
              url = await api.startSso(challenge, sequence);
            } catch (error: unknown) {
              if (left()) return null;
              const problem: DesktopHandoffProblem = api.problemOf(error);
              if (problem.status === 401) return SIGN_IN;
              if (problem.methods !== null && problem.methods.length > 0) {
                if (problem.methods[0] !== store.method()) {
                  switchMethod(problem.methods);
                  return null;
                }
              }
              patchState(store, { pending: false, failure: ssoFailureOf(problem) });
              return null;
            }
            if (left()) return null;
            const record: string = ssoReturnRecord({
              challenge,
              state,
              methods: store._methods().filter(isSsoMethod),
              startedAt: sequence,
            });
            if (!storage.keepDesktopSsoReturn(record)) {
              patchState(store, { pending: false, failure: 'storage-unavailable' });
              return null;
            }
            // Ready again should the page come back from the history: a new start supersedes it.
            patchState(store, { pending: false });
            return { kind: 'provider', url };
          },

          retry(): Promise<DesktopHandoffExit | null> {
            if (store.step() !== 'unavailable' || store.pending()) return Promise.resolve(null);
            const approval: DesktopApproval | null = store._approval();
            if (approval === null) return readMethods();
            if (Date.now() >= approval.expiresAt) {
              if (store.method() === null) {
                patchState(store, { _approval: null });
                return readMethods();
              }
              confirmAgain('approval-expired', null);
              return Promise.resolve(null);
            }
            return issue();
          },

          resume(): Promise<DesktopHandoffExit | null> {
            patchState(store, { _returned: true });
            const entry: DesktopSsoReturn | null = readSsoReturn(
              storage.desktopSsoReturn(),
              Date.now(),
            );
            if (entry === null) {
              storage.keepDesktopSsoReturn(null);
              patchState(store, { step: 'expired' });
              return Promise.resolve(null);
            }
            const method: DesktopApprovalMethod | null = entry.methods.at(0) ?? null;
            patchState(store, {
              _challenge: entry.challenge,
              _handoffState: entry.state,
              _methods: entry.methods,
              method,
            });
            if (method === 'sso-and-authenticator-app') {
              patchState(store, { step: 'sso-code' });
              return Promise.resolve(null);
            }
            return finishSso(null);
          },

          finishSso,
        };
      },
    ),
  );
}

/**
 * Constant DesktopHandoffStore
 *
 * @description
 * State of one confirmation of a desktop sign-in, provided by the sign-in page and by the
 * continuation page after the company SSO.
 *
 * @type {Type<DesktopHandoffStoreInstance>}
 */
export const DesktopHandoffStore: Type<DesktopHandoffStoreInstance> = createDesktopHandoffStore();

/**
 * Type DesktopHandoffStore
 *
 * @description
 * An instance of the store.
 *
 * @type {DesktopHandoffStoreInstance}
 */
export type DesktopHandoffStore = DesktopHandoffStoreInstance;
