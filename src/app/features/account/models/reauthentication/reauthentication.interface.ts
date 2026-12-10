/**
 * Type ReauthenticationMethod
 *
 * @description
 * The proof required by Identity: a password, an authenticator code, an email code, or both
 * codes when two-step verification is enabled on a passwordless account. An account that signs in
 * only through its company SSO confirms there (`sso`), followed by the authenticator code when it
 * has two-step verification (`sso-and-authenticator-app`).
 *
 * @type {'password' | 'code' | 'email-code' | 'email-code-and-authenticator-app' | 'sso' | 'sso-and-authenticator-app'}
 */
export type ReauthenticationMethod =
  | 'password'
  | 'code'
  | 'email-code'
  | 'email-code-and-authenticator-app'
  | 'sso'
  | 'sso-and-authenticator-app';

/**
 * Type SsoReauthenticationMethod
 *
 * @description
 * The methods that confirm at the company SSO.
 *
 * @type {'sso' | 'sso-and-authenticator-app'}
 */
export type SsoReauthenticationMethod = Extract<
  ReauthenticationMethod,
  'sso' | 'sso-and-authenticator-app'
>;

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
 * have replaced the code the person holds. For the company SSO: the browser blocked its window
 * (`sso-popup-blocked`), Identity refused the start or the finish without saying why
 * (`sso-failed`), the receipt was missing or expired or no return came within the flow's 10
 * minutes (`sso-expired`), or the authenticator code given at the finish was wrong or used
 * (`sso-code-incorrect`). Every finish spends the receipt, so each finish refusal asks the person
 * to start again.
 *
 * @type {'password-incorrect' | 'code-incorrect' | 'email-code-incorrect' | 'email-code-expired' | 'email-code-unconfirmed' | 'email-code-throttled' | 'sso-popup-blocked' | 'sso-failed' | 'sso-expired' | 'sso-code-incorrect' | 'locked' | 'unavailable'}
 */
export type ReauthenticationFailure =
  | 'password-incorrect'
  | 'code-incorrect'
  | 'email-code-incorrect'
  | 'email-code-expired'
  | 'email-code-unconfirmed'
  | 'email-code-throttled'
  | 'sso-popup-blocked'
  | 'sso-failed'
  | 'sso-expired'
  | 'sso-code-incorrect'
  | 'locked'
  | 'unavailable';

/**
 * Type SsoReauthenticationStage
 *
 * @description
 * Where a confirmation at the company SSO stands: not started or to start again (`start`), the
 * provider's window was opened and its return is awaited (`waiting`), an attempt started in
 * another window replaced it and only that one can finish (`superseded`, to start again here), or
 * the provider returned and the authenticator code is asked before the finish (`returned`,
 * `sso-and-authenticator-app` only). Other methods stay at `start`.
 *
 * @type {'start' | 'waiting' | 'superseded' | 'returned'}
 */
export type SsoReauthenticationStage = 'start' | 'waiting' | 'superseded' | 'returned';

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

  /**
   * Property ssoStage
   *
   * @description
   * Where the confirmation at the company SSO stands; always `start` for the other methods.
   *
   * @type {SsoReauthenticationStage}
   * @readonly
   */
  readonly ssoStage: SsoReauthenticationStage;
  // #endregion
}
