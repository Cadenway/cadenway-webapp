/**
 * Type ReauthenticationMethod
 *
 * @description
 * The proof required by Identity: a password, an authenticator code, an email code, or both
 * codes when two-step verification is enabled on a passwordless account.
 *
 * @type {'password' | 'code' | 'email-code' | 'email-code-and-authenticator-app'}
 */
export type ReauthenticationMethod =
  'password' | 'code' | 'email-code' | 'email-code-and-authenticator-app';

/**
 * Type ReauthenticationAnswer
 *
 * @description
 * The proof sent to Identity. The two codes are verified together when both are required.
 *
 * @type {{ readonly password: string } | { readonly code: string } | { readonly emailCode: string } | { readonly emailCode: string; readonly code: string }}
 */
export type ReauthenticationAnswer =
  | { readonly password: string }
  | { readonly code: string }
  | { readonly emailCode: string }
  | { readonly emailCode: string; readonly code: string };

/**
 * Type ReauthenticationFailure
 *
 * @description
 * Why the gateway refused the proof or the request to send another email code. An
 * `email-code-unconfirmed` request got no answer telling whether a code left, so a new one may
 * have replaced the code the person holds.
 *
 * @type {'password-incorrect' | 'code-incorrect' | 'email-code-incorrect' | 'email-code-expired' | 'email-code-unconfirmed' | 'email-code-throttled' | 'locked' | 'unavailable'}
 */
export type ReauthenticationFailure =
  | 'password-incorrect'
  | 'code-incorrect'
  | 'email-code-incorrect'
  | 'email-code-expired'
  | 'email-code-unconfirmed'
  | 'email-code-throttled'
  | 'locked'
  | 'unavailable';

/**
 * Interface ReauthenticationEmailDelivery
 *
 * @description
 * The receipt for a request to send a reauthentication code. Identity selects the recipient.
 */
export interface ReauthenticationEmailDelivery {
  // #region Properties
  /**
   * Property email
   *
   * @description
   * The verified account address where the code is sent.
   *
   * @type {string}
   * @readonly
   */
  readonly email: string;

  /**
   * Property expiresAt
   *
   * @description
   * When the current code stops being valid, in milliseconds since the epoch.
   *
   * @type {number}
   * @readonly
   */
  readonly expiresAt: number;

  /**
   * Property resendAvailableAt
   *
   * @description
   * When the person can request another code, in milliseconds since the epoch.
   *
   * @type {number}
   * @readonly
   */
  readonly resendAvailableAt: number;
  // #endregion
}

/**
 * Interface ReauthenticationPrompt
 *
 * @description
 * The question the reauthentication dialog shows while an operation waits for a recent
 * authentication.
 */
export interface ReauthenticationPrompt {
  // #region Properties
  /**
   * Property method
   *
   * @description
   * What the dialog asks for.
   *
   * @type {ReauthenticationMethod}
   * @readonly
   */
  readonly method: ReauthenticationMethod;

  /**
   * Property pending
   *
   * @description
   * Whether a code is being requested or the answer is being checked.
   *
   * @type {boolean}
   * @readonly
   */
  readonly pending: boolean;

  /**
   * Property failure
   *
   * @description
   * Why the last request or answer was refused, or null before any refusal.
   *
   * @type {ReauthenticationFailure | null}
   * @readonly
   */
  readonly failure: ReauthenticationFailure | null;

  /**
   * Property remainingAttempts
   *
   * @description
   * Attempts left before the lockout, when the gateway says so.
   *
   * @type {number | null}
   * @readonly
   */
  readonly remainingAttempts: number | null;

  /**
   * Property emailDelivery
   *
   * @description
   * The receipt for the last requested code of this prompt, when available.
   *
   * @type {ReauthenticationEmailDelivery | null}
   * @readonly
   */
  readonly emailDelivery: ReauthenticationEmailDelivery | null;

  /**
   * Property resendAvailableAt
   *
   * @description
   * When another code can be requested, in milliseconds since the epoch: from the last receipt,
   * or from the wait the gateway gave when it throttled a request. Null when there is none: a
   * throttled request that gave no wait leaves the throttling failure with a null
   * deadline, the throttling whose wait is unknown.
   *
   * @type {number | null}
   * @readonly
   */
  readonly resendAvailableAt: number | null;

  /**
   * Property emailExpired
   *
   * @description
   * Whether Identity refused the email code as expired. It stays true until a new receipt
   * arrives or Identity changes the method, so a later refusal (a throttled resend) does not make
   * the dialog forget it.
   *
   * @type {boolean}
   * @readonly
   */
  readonly emailExpired: boolean;

  /**
   * Property deliveryUncertain
   *
   * @description
   * Whether the last request for a code got no answer telling whether a code left, so one may
   * have reached the inbox without a receipt. The dialog then shows the code field and lets the
   * person submit a code that may have arrived (Identity decides), and the expiry of an earlier
   * receipt no longer speaks for the code that may have replaced it. It stays true until a new
   * receipt arrives or Identity changes the method.
   *
   * @type {boolean}
   * @readonly
   */
  readonly deliveryUncertain: boolean;
  // #endregion
}
