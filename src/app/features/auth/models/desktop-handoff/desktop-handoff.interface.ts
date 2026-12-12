import type { SignedInAccount } from '../session/session.interface';

/**
 * Type DesktopApprovalMethod
 *
 * @description
 * How the person confirms who they are for one desktop sign-in, read from the `details.methods`
 * of `403 auth.reauthentication-required` (`authenticator-app` reads as `code`). The SSO methods
 * confirm at the company SSO; the others send their proof to
 * `POST /v1/auth/desktop/handoffs/approvals`.
 *
 * @type {'password' | 'code' | 'email-code' | 'email-code-and-authenticator-app' | 'sso' | 'sso-and-authenticator-app'}
 */
export type DesktopApprovalMethod =
  | 'password'
  | 'code'
  | 'email-code'
  | 'email-code-and-authenticator-app'
  | 'sso'
  | 'sso-and-authenticator-app';

/**
 * Type DesktopApprovalProof
 *
 * @description
 * The proof a confirmation sends: the password, the authenticator code, the e-mail code, or both
 * codes for `email-code-and-authenticator-app`.
 *
 * @type {{ readonly password: string } | { readonly code: string } | { readonly emailCode: string } | { readonly emailCode: string; readonly code: string }}
 */
export type DesktopApprovalProof =
  | { readonly password: string }
  | { readonly code: string }
  | { readonly emailCode: string }
  | { readonly emailCode: string; readonly code: string };

/**
 * Interface DesktopApproval
 *
 * @description
 * An approval of this browser session for one challenge, which one issue of a handoff code
 * consumes. Kept in page memory only, never stored.
 */
export interface DesktopApproval {
  // #region Properties
  /**
   * Property approvalId
   *
   * @description
   * The id the issue names.
   *
   * @type {string}
   * @readonly
   */
  readonly approvalId: string;

  /**
   * Property expiresAt
   *
   * @description
   * When the approval ends unused, in milliseconds since the epoch (5 minutes after it was
   * recorded); zero when the gateway's instant could not be read, so it counts as expired.
   *
   * @type {number}
   * @readonly
   */
  readonly expiresAt: number;
  // #endregion
}

/**
 * Interface DesktopEmailDelivery
 *
 * @description
 * The receipt of an e-mail code requested to confirm the person.
 */
export interface DesktopEmailDelivery {
  // #region Properties
  /**
   * Property email
   *
   * @description
   * The verified address the code went to.
   *
   * @type {string}
   * @readonly
   */
  readonly email: string;
  // #endregion
}

/**
 * Interface DesktopHandoffProblem
 *
 * @description
 * The part of a refusal of the desktop handoff routes the browser page uses: never the gateway's
 * own title or detail.
 */
export interface DesktopHandoffProblem {
  // #region Properties
  /**
   * Property status
   *
   * @description
   * HTTP status, or zero without an answer.
   *
   * @type {number}
   * @readonly
   */
  readonly status: number;

  /**
   * Property code
   *
   * @description
   * Stable problem code, or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly code: string | null;

  /**
   * Property remainingAttempts
   *
   * @description
   * A positive whole `details.remainingAttempts`, or null.
   *
   * @type {number | null}
   * @readonly
   */
  readonly remainingAttempts: number | null;

  /**
   * Property retryAt
   *
   * @description
   * When a lockout or a rate limit ends, in milliseconds since the epoch, from
   * `details.lockedUntil` or `Retry-After`; null when neither is given.
   *
   * @type {number | null}
   * @readonly
   */
  readonly retryAt: number | null;

  /**
   * Property methods
   *
   * @description
   * The methods of `details.methods` this version knows, in the order they are preferred, for a
   * `403 auth.reauthentication-required`; null otherwise.
   *
   * @type {readonly DesktopApprovalMethod[] | null}
   * @readonly
   */
  readonly methods: readonly DesktopApprovalMethod[] | null;
  // #endregion
}

/**
 * Interface DesktopSsoReturn
 *
 * @description
 * What the browser page keeps in the tab's `sessionStorage` before it leaves for the company SSO,
 * so the continuation page can finish: the challenge and state of the desktop window, the methods
 * the confirmation was asked with and the start, which is also the `attemptSequence` it sent.
 * Never a handoff code nor an approval id.
 */
export interface DesktopSsoReturn {
  // #region Properties
  /**
   * Property challenge
   *
   * @description
   * The `S256` challenge of the desktop window.
   *
   * @type {string}
   * @readonly
   */
  readonly challenge: string;

  /**
   * Property state
   *
   * @description
   * The state the desktop window expects back.
   *
   * @type {string}
   * @readonly
   */
  readonly state: string;

  /**
   * Property methods
   *
   * @description
   * The SSO methods the confirmation was asked with.
   *
   * @type {readonly DesktopApprovalMethod[]}
   * @readonly
   */
  readonly methods: readonly DesktopApprovalMethod[];

  /**
   * Property startedAt
   *
   * @description
   * When the start was sent, in milliseconds since the epoch.
   *
   * @type {number}
   * @readonly
   */
  readonly startedAt: number;
  // #endregion
}

/**
 * Type DesktopRedemption
 *
 * @description
 * How a redemption in the desktop window ended: the session it opened, a refused code
 * (`422 auth.desktop-handoff-refused`), an answer given before the code reached identity-service
 * (`429 rate-limit.exceeded`, with its wait in milliseconds when given, or
 * `403 auth.csrf-rejected`), after which the same code may be sent again, or any other outcome,
 * after which it never is.
 *
 * @type {{ readonly kind: 'signed-in'; readonly account: SignedInAccount } | { readonly kind: 'refused' } | { readonly kind: 'rate-limited'; readonly retryAfterMs: number | null } | { readonly kind: 'cross-site-refused' } | { readonly kind: 'failed' }}
 */
export type DesktopRedemption =
  | { readonly kind: 'signed-in'; readonly account: SignedInAccount }
  | { readonly kind: 'refused' }
  | { readonly kind: 'rate-limited'; readonly retryAfterMs: number | null }
  | { readonly kind: 'cross-site-refused' }
  | { readonly kind: 'failed' };

/**
 * Type DesktopHandoffStep
 *
 * @description
 * Where the confirmation of a desktop sign-in stands. On the sign-in page: `invalid` (a link
 * without a well-formed challenge or state), `code` (comparing the confirmation codes),
 * `refused` (the codes differ), `checking` (reading the methods), `identity` (confirming who the
 * person is), `unavailable` (no code was issued, `Retry` asks again) and `done`. On the
 * continuation page after the company SSO: `expired` (no usable record), `sso-code` (the
 * authenticator code of `sso-and-authenticator-app`), `finishing` and `sso-refused` (the
 * confirmation must start again).
 *
 * @type {'invalid' | 'code' | 'refused' | 'checking' | 'identity' | 'unavailable' | 'done' | 'expired' | 'sso-code' | 'finishing' | 'sso-refused'}
 */
export type DesktopHandoffStep =
  | 'invalid'
  | 'code'
  | 'refused'
  | 'checking'
  | 'identity'
  | 'unavailable'
  | 'done'
  | 'expired'
  | 'sso-code'
  | 'finishing'
  | 'sso-refused';

/**
 * Type DesktopHandoffFailure
 *
 * @description
 * Why the last confirmation or issue did not hand a code to the desktop window.
 *
 * @type {'password-incorrect' | 'code-incorrect' | 'email-code-incorrect' | 'email-code-expired' | 'email-code-throttled' | 'email-code-unconfirmed' | 'locked' | 'approval-expired' | 'confirm-again' | 'sso-failed' | 'sso-expired' | 'sso-superseded' | 'sso-code-incorrect' | 'storage-unavailable' | 'unavailable'}
 */
export type DesktopHandoffFailure =
  | 'password-incorrect'
  | 'code-incorrect'
  | 'email-code-incorrect'
  | 'email-code-expired'
  | 'email-code-throttled'
  | 'email-code-unconfirmed'
  | 'locked'
  | 'approval-expired'
  | 'confirm-again'
  | 'sso-failed'
  | 'sso-expired'
  | 'sso-superseded'
  | 'sso-code-incorrect'
  | 'storage-unavailable'
  | 'unavailable';
