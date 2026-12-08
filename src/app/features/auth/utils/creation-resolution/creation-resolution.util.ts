import type { AuthProblem } from '../../models/auth-problem/auth-problem.interface';
import type { CreationAnswer } from '../../models/organization-creation/organization-creation.interface';
import type { OrganizationChoice } from '../../models/organization/organization.interface';

/**
 * Constant CREATION_RETRY_DEADLINE_MS
 *
 * @description
 * How long after the first submission of a key it is still sent automatically, on the device
 * clock: 1 hour. A courtesy of the client, not the safety bound, which is the retry window of
 * organization-service (`organizations.yaml`, "Automatic retry deadline").
 *
 * @type {number}
 */
export const CREATION_RETRY_DEADLINE_MS: number = 60 * 60 * 1000;

/**
 * Constant NO_ANSWER_DELAY_MS
 *
 * @description
 * The short delay before the same request is sent again after no answer at all, in milliseconds.
 *
 * @type {number}
 */
export const NO_ANSWER_DELAY_MS: number = 2_000;

/**
 * Constant IN_PROGRESS_DELAY_MS
 *
 * @description
 * The pause after `409 idempotency.request-in-progress` without `Retry-After`, in milliseconds:
 * the original request is still running.
 *
 * @type {number}
 */
export const IN_PROGRESS_DELAY_MS: number = 5_000;

/**
 * Constant FALLBACK_PAUSE_MS
 *
 * @description
 * The pause after the first `429` or `503` without `Retry-After`, in milliseconds.
 *
 * @type {number}
 */
export const FALLBACK_PAUSE_MS: number = 30_000;

/**
 * Constant FALLBACK_PAUSE_MAX_MS
 *
 * @description
 * The longest pause after a `429` or `503` without `Retry-After`, in milliseconds: the pause
 * doubles on each such answer up to it.
 *
 * @type {number}
 */
export const FALLBACK_PAUSE_MAX_MS: number = 5 * 60 * 1000;

/**
 * Interface CreationSending
 *
 * @description
 * What the resolution of an answer depends on beyond the answer itself.
 */
export interface CreationSending {
  // #region Properties
  /**
   * Property first
   *
   * @description
   * Whether the answer is to the first sending of the key, with no earlier sending.
   *
   * @type {boolean}
   * @readonly
   */
  readonly first: boolean;

  /**
   * Property protectedByReplay
   *
   * @description
   * Whether replay protection is proven for the entry, so that the key may be sent again.
   *
   * @type {boolean}
   * @readonly
   */
  readonly protectedByReplay: boolean;

  /**
   * Property fallbackPauseMs
   *
   * @description
   * The pause the next `429` or `503` without `Retry-After` waits, or null before the first one.
   *
   * @type {number | null}
   * @readonly
   */
  readonly fallbackPauseMs: number | null;
  // #endregion
}

/**
 * Type CreationResolution
 *
 * @description
 * What an answer does to a pending creation (`organizations.yaml`, "What resolves a pending
 * creation"):
 * - `created`: the organization exists; terminal, outcome known;
 * - `refused`: nothing was created with this key, now or later; terminal, handled as a first
 *   answer would be;
 * - `key-reused`: an earlier submission of the key may have created the organization; terminal;
 * - `unknown`: automatic sending stops and the outcome stays unknown; terminal;
 * - `pause`: temporary, the same key and body go again after `delayMs`; `fallbackPauseMs` is the
 *   entry's next fallback pause;
 * - `sign-in`: temporary, sending waits until the same account signs in again.
 *
 * @type {{ readonly kind: 'created'; readonly organization: OrganizationChoice } | { readonly kind: 'refused'; readonly problem: AuthProblem } | { readonly kind: 'key-reused' } | { readonly kind: 'unknown' } | { readonly kind: 'pause'; readonly delayMs: number; readonly fallbackPauseMs: number | null } | { readonly kind: 'sign-in' }}
 */
export type CreationResolution =
  | { readonly kind: 'created'; readonly organization: OrganizationChoice }
  | { readonly kind: 'refused'; readonly problem: AuthProblem }
  | { readonly kind: 'key-reused' }
  | { readonly kind: 'unknown' }
  | { readonly kind: 'pause'; readonly delayMs: number; readonly fallbackPauseMs: number | null }
  | { readonly kind: 'sign-in' };

/**
 * Function pause
 *
 * @description
 * A pause of the given seconds, or of the entry's fallback pause when the answer named none, which
 * then doubles up to `FALLBACK_PAUSE_MAX_MS`.
 *
 * @param {number | null} retryAfterSeconds - The answer's `Retry-After`, or null.
 * @param {number | null} fallbackPauseMs - The entry's fallback pause, or null.
 * @returns {CreationResolution} The pause.
 */
function pause(
  retryAfterSeconds: number | null,
  fallbackPauseMs: number | null,
): CreationResolution {
  if (retryAfterSeconds !== null) {
    return { kind: 'pause', delayMs: retryAfterSeconds * 1000, fallbackPauseMs };
  }
  const delayMs: number = fallbackPauseMs ?? FALLBACK_PAUSE_MS;
  return {
    kind: 'pause',
    delayMs,
    fallbackPauseMs: Math.min(delayMs * 2, FALLBACK_PAUSE_MAX_MS),
  };
}

/**
 * Function resolveKeyedRefusal
 *
 * @description
 * Resolves a refusal that carries `Idempotency-Key-Status`, an answer of the creation itself.
 *
 * @param {Extract<CreationAnswer, { kind: 'refused' }>} answer - The refusal.
 * @param {CreationSending} sending - The sending it answers.
 * @returns {CreationResolution} The resolution.
 */
function resolveKeyedRefusal(
  answer: Extract<CreationAnswer, { kind: 'refused' }>,
  sending: CreationSending,
): CreationResolution {
  const status: number = answer.problem.status;
  const code: string | null = answer.problem.code;
  if (answer.keyStatus === 'replayed') return { kind: 'refused', problem: answer.problem };
  if (answer.keyStatus !== 'refused') return { kind: 'unknown' };
  if (status === 409 && code === 'idempotency.request-in-progress') {
    return {
      kind: 'pause',
      delayMs:
        answer.retryAfterSeconds === null ? IN_PROGRESS_DELAY_MS : answer.retryAfterSeconds * 1000,
      fallbackPauseMs: sending.fallbackPauseMs,
    };
  }
  if (status === 422 && code === 'idempotency.key-reused') return { kind: 'key-reused' };
  if (status === 422 && code === 'idempotency.key-expired') {
    return sending.first ? { kind: 'refused', problem: answer.problem } : { kind: 'unknown' };
  }
  if (status === 429 && code === 'organization.keyed-creation-limit-reached') {
    return sending.first
      ? { kind: 'refused', problem: answer.problem }
      : pause(answer.retryAfterSeconds, sending.fallbackPauseMs);
  }
  return { kind: 'refused', problem: answer.problem };
}

/**
 * Function resolveCreationAnswer
 *
 * @description
 * Applies the client rules of `POST /v1/organizations` to one answer. Only an answer carrying
 * `Idempotency-Key-Status` resolves the creation; one without it never does, except a `201`,
 * whose organization exists. An answer without the header to the first sending of a key, with no
 * earlier sending, comes from the gateway before the creation ran, so a definite refusal there
 * (`400`, `403`, a `429` while protection is not proven, any other status but `503`) is handled as
 * a first answer: no other sending of the key exists that could have created anything. Without
 * proven replay protection nothing is sent again automatically: what would pause becomes
 * `unknown`.
 *
 * @param {CreationAnswer} answer - The answer.
 * @param {CreationSending} sending - The sending it answers.
 * @returns {CreationResolution} The resolution.
 */
export function resolveCreationAnswer(
  answer: CreationAnswer,
  sending: CreationSending,
): CreationResolution {
  if (answer.kind === 'created') return { kind: 'created', organization: answer.organization };
  if (answer.kind === 'no-answer') {
    return sending.protectedByReplay
      ? { kind: 'pause', delayMs: NO_ANSWER_DELAY_MS, fallbackPauseMs: sending.fallbackPauseMs }
      : { kind: 'unknown' };
  }
  if (answer.keyStatus !== null) return resolveKeyedRefusal(answer, sending);
  const status: number = answer.problem.status;
  if (status === 503) {
    return sending.protectedByReplay
      ? pause(answer.retryAfterSeconds, sending.fallbackPauseMs)
      : { kind: 'unknown' };
  }
  if (sending.protectedByReplay && status === 401) return { kind: 'sign-in' };
  if (sending.protectedByReplay && status === 429) {
    return pause(answer.retryAfterSeconds, sending.fallbackPauseMs);
  }
  return sending.first ? { kind: 'refused', problem: answer.problem } : { kind: 'unknown' };
}
