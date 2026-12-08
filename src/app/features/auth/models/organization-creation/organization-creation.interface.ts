import type { AuthProblem } from '../auth-problem/auth-problem.interface';
import type {
  OrganizationChoice,
  PrimaryUse,
  TeamSize,
} from '../organization/organization.interface';

/**
 * Interface OrganizationCreationBody
 *
 * @description
 * The body of `POST /v1/organizations` exactly as it was first sent with its key. Every automatic
 * resend repeats it unchanged, never a body rebuilt from the form, since the gateway replays a key
 * only with an equivalent body.
 */
export interface OrganizationCreationBody {
  // #region Properties
  /**
   * Property name
   *
   * @description
   * Trimmed organization name.
   *
   * @type {string}
   * @readonly
   */
  readonly name: string;

  /**
   * Property teamSize
   *
   * @description
   * Selected team size.
   *
   * @type {TeamSize}
   * @readonly
   */
  readonly teamSize: TeamSize;

  /**
   * Property primaryUse
   *
   * @description
   * Selected main use.
   *
   * @type {PrimaryUse}
   * @readonly
   */
  readonly primaryUse: PrimaryUse;

  /**
   * Property inviteEmails
   *
   * @description
   * Distinct addresses to invite, absent when the person invited nobody.
   *
   * @type {readonly string[] | undefined}
   * @readonly
   */
  readonly inviteEmails?: readonly string[];
  // #endregion
}

/**
 * Interface CreationContext
 *
 * @description
 * What a fresh `GET /v1/me` answer tells a keyed creation: the account the key is scoped to, and
 * whether the gateway that answered lists `organization-creation` in `Idempotency-Key-Support`.
 */
export interface CreationContext {
  // #region Properties
  /**
   * Property accountId
   *
   * @description
   * `id` of the signed-in account.
   *
   * @type {string}
   * @readonly
   */
  readonly accountId: string;

  /**
   * Property keyedCreationSupported
   *
   * @description
   * Whether the answer's `Idempotency-Key-Support` names `organization-creation`.
   *
   * @type {boolean}
   * @readonly
   */
  readonly keyedCreationSupported: boolean;
  // #endregion
}

/**
 * Type CreationAnswer
 *
 * @description
 * One sending of a keyed creation, as the gateway answered it: `created` for a `201`, `refused`
 * for any other status, `no-answer` when nothing came back in time (a dropped connection, a
 * timeout). `keyStatus` is the answer's `Idempotency-Key-Status`, null when absent;
 * `retryAfterSeconds` its `Retry-After` in whole seconds, null when absent or unreadable.
 *
 * @type {{ readonly kind: 'created'; readonly organization: OrganizationChoice; readonly keyStatus: string | null } | { readonly kind: 'refused'; readonly problem: AuthProblem; readonly keyStatus: string | null; readonly retryAfterSeconds: number | null } | { readonly kind: 'no-answer' }}
 */
export type CreationAnswer =
  | {
      readonly kind: 'created';
      readonly organization: OrganizationChoice;
      readonly keyStatus: string | null;
    }
  | {
      readonly kind: 'refused';
      readonly problem: AuthProblem;
      readonly keyStatus: string | null;
      readonly retryAfterSeconds: number | null;
    }
  | { readonly kind: 'no-answer' };

/**
 * Type CreationAdmission
 *
 * @description
 * What the caller decides, under the exclusive session lock and right after the fresh
 * `GET /v1/me`, about the sending it asked for: `send` the key and body now, or `hold` it. `note`
 * is handed back unchanged with the outcome.
 *
 * @template T
 * @type {{ readonly kind: 'send'; readonly key: string; readonly body: OrganizationCreationBody; readonly note: T } | { readonly kind: 'hold'; readonly note: T }}
 */
export type CreationAdmission<T> =
  | {
      readonly kind: 'send';
      readonly key: string;
      readonly body: OrganizationCreationBody;
      readonly note: T;
    }
  | { readonly kind: 'hold'; readonly note: T };

/**
 * Type CheckedCreation
 *
 * @description
 * The outcome of one checked sending: `unread` when the session could not be read (nothing was
 * sent; `error` is the read's failure), `held` when the caller held it back, `sent` with the
 * answer otherwise.
 *
 * @template T
 * @type {{ readonly kind: 'unread'; readonly error: unknown } | { readonly kind: 'held'; readonly note: T } | { readonly kind: 'sent'; readonly note: T; readonly answer: CreationAnswer }}
 */
export type CheckedCreation<T> =
  | { readonly kind: 'unread'; readonly error: unknown }
  | { readonly kind: 'held'; readonly note: T }
  | { readonly kind: 'sent'; readonly note: T; readonly answer: CreationAnswer };

/**
 * Type EnteredCreation
 *
 * @description
 * How moving the session to a just created organization ended: `entered` (with whether a chosen
 * logo was not uploaded), or `other-account` when another account was signed in by then, in
 * which case the session was left as it was.
 *
 * @type {{ readonly kind: 'entered'; readonly logoFailed: boolean } | { readonly kind: 'other-account' }}
 */
export type EnteredCreation =
  { readonly kind: 'entered'; readonly logoFailed: boolean } | { readonly kind: 'other-account' };

/**
 * Interface PendingCreation
 *
 * @description
 * A keyed creation from its first sending until its outcome is known, kept in the tab's
 * `sessionStorage` so that a reload resumes it (`organizations.yaml`, "Pending creation").
 */
export interface PendingCreation {
  // #region Properties
  /**
   * Property key
   *
   * @description
   * The UUIDv7 `Idempotency-Key`, generated at the submission.
   *
   * @type {string}
   * @readonly
   */
  readonly key: string;

  /**
   * Property body
   *
   * @description
   * The body exactly as sent.
   *
   * @type {OrganizationCreationBody}
   * @readonly
   */
  readonly body: OrganizationCreationBody;

  /**
   * Property submittedAt
   *
   * @description
   * Instant of the first submission, in milliseconds since the epoch, on the device clock: the
   * automatic retry deadline counts from it.
   *
   * @type {number}
   * @readonly
   */
  readonly submittedAt: number;

  /**
   * Property accountId
   *
   * @description
   * `id` of the account that submitted it, the account the key is scoped to.
   *
   * @type {string}
   * @readonly
   */
  readonly accountId: string;

  /**
   * Property sendings
   *
   * @description
   * How many times the key was sent, counted before each sending, so that a reload during a
   * request counts it.
   *
   * @type {number}
   * @readonly
   */
  readonly sendings: number;

  /**
   * Property protectedByReplay
   *
   * @description
   * Whether replay protection was proven for the session when it was submitted, or since by an
   * answer carrying `Idempotency-Key-Status`. Without it, nothing is sent again automatically.
   *
   * @type {boolean}
   * @readonly
   */
  readonly protectedByReplay: boolean;

  /**
   * Property notBefore
   *
   * @description
   * Instant before which the key is not sent again (a `Retry-After`, a short delay), in
   * milliseconds since the epoch, or 0.
   *
   * @type {number}
   * @readonly
   */
  readonly notBefore: number;

  /**
   * Property fallbackPauseMs
   *
   * @description
   * The pause the next `429` or `503` without `Retry-After` waits, doubled by each such answer up to
   * 5 minutes, or null before the first one.
   *
   * @type {number | null}
   * @readonly
   */
  readonly fallbackPauseMs: number | null;

  /**
   * Property withLogo
   *
   * @description
   * Whether a logo was chosen. The file itself is never stored: a creation resumed after a reload
   * reports it as not uploaded.
   *
   * @type {boolean}
   * @readonly
   */
  readonly withLogo: boolean;

  /**
   * Property renewed
   *
   * @description
   * Whether this key replaced one refused with `404 user.not-synchronized`; such a refusal is then
   * shown rather than tried once more.
   *
   * @type {boolean}
   * @readonly
   */
  readonly renewed: boolean;
  // #endregion
}

/**
 * Interface CreationProof
 *
 * @description
 * The proof of replay protection of the tab's session, for one account (`organizations.yaml`,
 * "Pending creation"): proven while either flag holds.
 */
export interface CreationProof {
  // #region Properties
  /**
   * Property accountId
   *
   * @description
   * The account whose session the proof belongs to.
   *
   * @type {string}
   * @readonly
   */
  readonly accountId: string;

  /**
   * Property supported
   *
   * @description
   * Whether the latest `GET /v1/me` answer listed `organization-creation` in
   * `Idempotency-Key-Support`.
   *
   * @type {boolean}
   * @readonly
   */
  readonly supported: boolean;

  /**
   * Property keyStatusSeen
   *
   * @description
   * Whether an answer to a keyed creation carried `Idempotency-Key-Status`, with no `201` to a
   * keyed creation without it since.
   *
   * @type {boolean}
   * @readonly
   */
  readonly keyStatusSeen: boolean;
  // #endregion
}
