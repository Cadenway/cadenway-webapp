import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import {
  approvalMethodsOf,
  desktopProblem,
  desktopRedemptionFailure,
  toDesktopApproval,
  toDesktopEmailDelivery,
} from './desktop-handoff.adapter';

/**
 * Function problem
 *
 * @description
 * A gateway refusal as the generated client rejects it.
 *
 * @param {number} status - HTTP status.
 * @param {Record<string, unknown>} body - Problem body.
 * @param {Record<string, string>} [headers] - Response headers.
 * @returns {HttpErrorResponse} The failure.
 */
function problem(
  status: number,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: body, headers: new HttpHeaders(headers) });
}

describe('desktop handoff adapter', () => {
  it('maps an approval, an unreadable end reading as expired', () => {
    expect(
      toDesktopApproval({ approvalId: 'approval-1', expiresAt: '2026-12-12T10:05:00Z' }),
    ).toEqual({ approvalId: 'approval-1', expiresAt: Date.parse('2026-12-12T10:05:00Z') });
    expect(toDesktopApproval({ approvalId: 'approval-1', expiresAt: 'soon' }).expiresAt).toBe(0);
  });

  it('keeps only the address of an e-mail code receipt', () => {
    expect(
      toDesktopEmailDelivery({
        email: 'camille.martin@ateliernord.fr',
        expiresAt: '2026-12-12T10:10:00Z',
        resendAvailableAt: '2026-12-12T10:01:00Z',
      }),
    ).toEqual({ email: 'camille.martin@ateliernord.fr' });
  });

  it('orders the known methods and ignores unknown ones', () => {
    expect(
      approvalMethodsOf({
        methods: ['password', 'security-key', 'authenticator-app', 'sso'],
      }),
    ).toEqual(['code', 'password', 'sso']);
    expect(approvalMethodsOf({ methods: 'password' })).toEqual([]);
    expect(approvalMethodsOf(null)).toEqual([]);
  });

  it('reads the methods of a confirmation still required', () => {
    expect(
      desktopProblem(
        problem(403, {
          code: 'auth.reauthentication-required',
          details: { methods: ['email-code-and-authenticator-app', 'password'] },
        }),
      ),
    ).toEqual({
      status: 403,
      code: 'auth.reauthentication-required',
      remainingAttempts: null,
      retryAt: null,
      methods: ['email-code-and-authenticator-app', 'password'],
    });
  });

  it('reads the attempts left, a lockout end and a rate limit wait', () => {
    expect(
      desktopProblem(
        problem(422, { code: 'auth.password-incorrect', details: { remainingAttempts: 2 } }),
      ).remainingAttempts,
    ).toBe(2);
    expect(
      desktopProblem(
        problem(422, { code: 'auth.password-incorrect', details: { remainingAttempts: 0 } }),
      ).remainingAttempts,
    ).toBeNull();
    expect(
      desktopProblem(
        problem(429, {
          code: 'auth.account-locked',
          details: { lockedUntil: '2026-12-12T10:15:00Z' },
        }),
      ).retryAt,
    ).toBe(Date.parse('2026-12-12T10:15:00Z'));
    expect(
      desktopProblem(problem(429, { code: 'rate-limit.exceeded' }, { 'Retry-After': '30' }), 1_000)
        .retryAt,
    ).toBe(31_000);
    expect(desktopProblem(new Error('offline'))).toEqual({
      status: 0,
      code: null,
      remainingAttempts: null,
      retryAt: null,
      methods: null,
    });
  });

  it('lets only a rate limit or a cross-site refusal send a redemption again', () => {
    expect(
      desktopRedemptionFailure(problem(422, { code: 'auth.desktop-handoff-refused' })),
    ).toEqual({ kind: 'refused' });
    expect(
      desktopRedemptionFailure(
        problem(429, { code: 'rate-limit.exceeded' }, { 'Retry-After': '5' }),
      ),
    ).toEqual({ kind: 'rate-limited', retryAfterMs: 5_000 });
    expect(desktopRedemptionFailure(problem(429, { code: 'rate-limit.exceeded' }))).toEqual({
      kind: 'rate-limited',
      retryAfterMs: null,
    });
    expect(desktopRedemptionFailure(problem(403, { code: 'auth.csrf-rejected' }))).toEqual({
      kind: 'cross-site-refused',
    });
    expect(desktopRedemptionFailure(problem(503, { code: 'upstream.timeout' }))).toEqual({
      kind: 'failed',
    });
    expect(desktopRedemptionFailure(problem(429, { code: 'auth.account-locked' }))).toEqual({
      kind: 'failed',
    });
    expect(desktopRedemptionFailure(new Error('offline'))).toEqual({ kind: 'failed' });
  });
});
