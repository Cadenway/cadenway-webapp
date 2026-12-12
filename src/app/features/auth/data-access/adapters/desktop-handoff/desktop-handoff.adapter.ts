import { HttpErrorResponse } from '@angular/common/http';
import type { DesktopHandoffApproval, ReauthenticationEmailCodeSent } from '@cadenway/api-client';

import { type ApiProblem, readProblem } from '@core/api';

import type {
  DesktopApproval,
  DesktopApprovalMethod,
  DesktopEmailDelivery,
  DesktopHandoffProblem,
  DesktopRedemption,
} from '../../../models/desktop-handoff/desktop-handoff.interface';
import { retryAfterSeconds } from '../organization-creation/organization-creation.adapter';

/**
 * Constant APPROVAL_METHODS
 *
 * @description
 * The contract's method names this version knows, in the order a confirmation prefers them (the
 * re-authentication dialog's order): a combined challenge first, then the authenticator, the
 * e-mail code, the password and the company SSO. `authenticator-app` reads as `code`.
 *
 * @type {readonly (readonly [string, DesktopApprovalMethod])[]}
 */
const APPROVAL_METHODS: readonly (readonly [string, DesktopApprovalMethod])[] = [
  ['email-code-and-authenticator-app', 'email-code-and-authenticator-app'],
  ['authenticator-app', 'code'],
  ['email-code', 'email-code'],
  ['password', 'password'],
  ['sso-and-authenticator-app', 'sso-and-authenticator-app'],
  ['sso', 'sso'],
];

/**
 * Function toDesktopApproval
 *
 * @description
 * Maps an approval to the page's model; an unreadable `expiresAt` reads as already expired.
 *
 * @param {DesktopHandoffApproval} dto - The gateway's answer.
 * @returns {DesktopApproval} The approval.
 */
export function toDesktopApproval(dto: DesktopHandoffApproval): DesktopApproval {
  const expiresAt: number = Date.parse(dto.expiresAt);
  return { approvalId: dto.approvalId, expiresAt: Number.isNaN(expiresAt) ? 0 : expiresAt };
}

/**
 * Function toDesktopEmailDelivery
 *
 * @description
 * Maps the receipt of an e-mail code to the address it went to.
 *
 * @param {ReauthenticationEmailCodeSent} dto - The gateway's answer.
 * @returns {DesktopEmailDelivery} The receipt.
 */
export function toDesktopEmailDelivery(dto: ReauthenticationEmailCodeSent): DesktopEmailDelivery {
  return { email: dto.email };
}

/**
 * Function approvalMethodsOf
 *
 * @description
 * The methods of `details.methods` this version knows, in the order they are preferred; unknown
 * values are ignored, as the contract asks.
 *
 * @param {Readonly<Record<string, unknown>> | null} details - The problem's `details`.
 * @returns {readonly DesktopApprovalMethod[]} The known methods, possibly none.
 */
export function approvalMethodsOf(
  details: Readonly<Record<string, unknown>> | null,
): readonly DesktopApprovalMethod[] {
  const listed: unknown = details?.['methods'];
  if (!Array.isArray(listed)) return [];
  return APPROVAL_METHODS.filter(([name]: readonly [string, DesktopApprovalMethod]) =>
    listed.includes(name),
  ).map(([, method]: readonly [string, DesktopApprovalMethod]) => method);
}

/**
 * Function retryAtOf
 *
 * @description
 * When a lockout or a rate limit ends: `details.lockedUntil`, else `Retry-After` from now.
 *
 * @param {unknown} error - The failure.
 * @param {ApiProblem | null} problem - The problem read from it.
 * @param {number} now - The current instant, in milliseconds since the epoch.
 * @returns {number | null} The instant, or null when neither is given.
 */
function retryAtOf(error: unknown, problem: ApiProblem | null, now: number): number | null {
  const lockedUntil: unknown = problem?.details?.['lockedUntil'];
  if (typeof lockedUntil === 'string') {
    const at: number = Date.parse(lockedUntil);
    if (!Number.isNaN(at)) return at;
  }
  if (!(error instanceof HttpErrorResponse) || error.status === 0) return null;
  const seconds: number | null = retryAfterSeconds(error.headers.get('Retry-After'));
  return seconds === null ? null : now + seconds * 1_000;
}

/**
 * Function desktopProblem
 *
 * @description
 * Keeps what the browser page shows of a refusal of the desktop handoff routes: the status, the
 * code, a positive whole `details.remainingAttempts`, the end of a lockout or rate limit and the
 * known methods of a `403 auth.reauthentication-required`.
 *
 * @param {unknown} error - The failure of a data-access call.
 * @param {number} [now] - The current instant, in milliseconds since the epoch.
 * @returns {DesktopHandoffProblem} The problem; status zero without an HTTP answer.
 */
export function desktopProblem(error: unknown, now: number = Date.now()): DesktopHandoffProblem {
  const problem: ApiProblem | null = readProblem(error);
  if (problem === null) {
    return { status: 0, code: null, remainingAttempts: null, retryAt: null, methods: null };
  }
  const attempts: unknown = problem.details?.['remainingAttempts'];
  return {
    status: problem.status,
    code: problem.code,
    remainingAttempts:
      typeof attempts === 'number' && Number.isSafeInteger(attempts) && attempts > 0
        ? attempts
        : null,
    retryAt: retryAtOf(error, problem, now),
    methods:
      problem.status === 403 && problem.code === 'auth.reauthentication-required'
        ? approvalMethodsOf(problem.details)
        : null,
  };
}

/**
 * Function desktopRedemptionFailure
 *
 * @description
 * Reads a failed redemption: `422 auth.desktop-handoff-refused` is a refused code; only
 * `429 rate-limit.exceeded` (with `Retry-After` in milliseconds when given) and
 * `403 auth.csrf-rejected` answer before the code reaches identity-service, so only they let the
 * page send it again; every other answer, or none, is a failure after which it never is.
 *
 * @param {unknown} error - The failure.
 * @returns {DesktopRedemption} The outcome, never `signed-in`.
 */
export function desktopRedemptionFailure(error: unknown): DesktopRedemption {
  const problem: ApiProblem | null = readProblem(error);
  if (problem?.status === 422 && problem.code === 'auth.desktop-handoff-refused') {
    return { kind: 'refused' };
  }
  if (problem?.status === 429 && problem.code === 'rate-limit.exceeded') {
    const seconds: number | null =
      error instanceof HttpErrorResponse
        ? retryAfterSeconds(error.headers.get('Retry-After'))
        : null;
    return { kind: 'rate-limited', retryAfterMs: seconds === null ? null : seconds * 1_000 };
  }
  if (problem?.status === 403 && problem.code === 'auth.csrf-rejected') {
    return { kind: 'cross-site-refused' };
  }
  return { kind: 'failed' };
}
