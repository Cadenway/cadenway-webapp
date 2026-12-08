import { describe, expect, it } from 'vitest';

import type { CreationAnswer } from '../../models/organization-creation/organization-creation.interface';
import type { OrganizationChoice } from '../../models/organization/organization.interface';
import { type CreationSending, resolveCreationAnswer } from './creation-resolution.util';

/**
 * Constant atelierNord
 *
 * @description
 * The created organization.
 *
 * @type {OrganizationChoice}
 */
const atelierNord: OrganizationChoice = {
  id: 'org-atelier-nord',
  name: 'Atelier Nord',
  slug: 'atelier-nord',
  role: 'owner',
  memberCount: 1,
  plan: 'free',
  deletion: null,
};

/**
 * Constant first
 *
 * @description
 * The first sending of a key, replay protection proven.
 *
 * @type {CreationSending}
 */
const first: CreationSending = { first: true, protectedByReplay: true, fallbackPauseMs: null };

/**
 * Constant resend
 *
 * @description
 * A later sending of a key, replay protection proven.
 *
 * @type {CreationSending}
 */
const resend: CreationSending = { first: false, protectedByReplay: true, fallbackPauseMs: null };

/**
 * Function refusal
 *
 * @description
 * A refusal of the creation.
 *
 * @param {number} status - HTTP status.
 * @param {string | null} code - Problem code.
 * @param {string | null} keyStatus - `Idempotency-Key-Status`, or null.
 * @param {number | null} [retryAfterSeconds] - `Retry-After`, or null.
 * @returns {CreationAnswer} The answer.
 */
function refusal(
  status: number,
  code: string | null,
  keyStatus: string | null,
  retryAfterSeconds: number | null = null,
): CreationAnswer {
  return {
    kind: 'refused',
    problem: { status, code, remainingAttempts: null },
    keyStatus,
    retryAfterSeconds,
  };
}

describe('resolveCreationAnswer', () => {
  it('resolves a 201 as created, recorded, replayed or without the header', () => {
    for (const keyStatus of ['recorded', 'replayed', null]) {
      expect(
        resolveCreationAnswer({ kind: 'created', organization: atelierNord, keyStatus }, resend),
      ).toEqual({ kind: 'created', organization: atelierNord });
    }
  });

  it('pauses on 409 idempotency.request-in-progress, after Retry-After or 5 seconds', () => {
    expect(
      resolveCreationAnswer(refusal(409, 'idempotency.request-in-progress', 'refused', 3), resend),
    ).toEqual({ kind: 'pause', delayMs: 3_000, fallbackPauseMs: null });
    expect(
      resolveCreationAnswer(refusal(409, 'idempotency.request-in-progress', 'refused'), first),
    ).toEqual({ kind: 'pause', delayMs: 5_000, fallbackPauseMs: null });
  });

  it('treats 422 idempotency.key-expired as a refusal on a first sending and unknown on a resend', () => {
    const expired: CreationAnswer = refusal(422, 'idempotency.key-expired', 'refused');

    expect(resolveCreationAnswer(expired, first)).toMatchObject({
      kind: 'refused',
      problem: { code: 'idempotency.key-expired' },
    });
    expect(resolveCreationAnswer(expired, resend)).toEqual({ kind: 'unknown' });
  });

  it('handles a replayed refusal as the same refusal sent the first time', () => {
    for (const [status, code] of [
      [404, 'user.not-synchronized'],
      [409, 'organization.slug-taken'],
      [422, 'organization.slug-reserved'],
      [429, 'invitation.daily-limit-reached'],
    ] as const) {
      expect(resolveCreationAnswer(refusal(status, code, 'replayed', 10), resend)).toEqual({
        kind: 'refused',
        problem: { status, code, remainingAttempts: null },
      });
    }
  });

  it('treats 429 organization.keyed-creation-limit-reached as final on a first sending and temporary on a resend', () => {
    const limit: CreationAnswer = refusal(
      429,
      'organization.keyed-creation-limit-reached',
      'refused',
      120,
    );

    expect(resolveCreationAnswer(limit, first)).toMatchObject({ kind: 'refused' });
    expect(resolveCreationAnswer(limit, resend)).toEqual({
      kind: 'pause',
      delayMs: 120_000,
      fallbackPauseMs: null,
    });
    expect(
      resolveCreationAnswer(
        refusal(429, 'organization.keyed-creation-limit-reached', 'refused'),
        resend,
      ),
    ).toEqual({ kind: 'pause', delayMs: 30_000, fallbackPauseMs: 60_000 });
  });

  it('stops on 422 idempotency.key-reused: an organization may already exist', () => {
    expect(
      resolveCreationAnswer(refusal(422, 'idempotency.key-reused', 'refused'), resend),
    ).toEqual({ kind: 'key-reused' });
  });

  it('handles the other keyed refusals as the final answer of the creation', () => {
    for (const [status, code] of [
      [404, 'user.not-synchronized'],
      [409, 'organization.slug-taken'],
      [422, 'organization.slug-invalid'],
      [429, 'invitation.daily-limit-reached'],
    ] as const) {
      expect(resolveCreationAnswer(refusal(status, code, 'refused'), resend)).toMatchObject({
        kind: 'refused',
        problem: { status, code },
      });
    }
  });

  it('stops with an unknown outcome on a key status it does not know', () => {
    expect(
      resolveCreationAnswer(refusal(409, 'organization.slug-taken', 'deferred'), first),
    ).toEqual({ kind: 'unknown' });
  });

  it('pauses briefly after no answer, and stops without proven protection', () => {
    expect(resolveCreationAnswer({ kind: 'no-answer' }, first)).toEqual({
      kind: 'pause',
      delayMs: 2_000,
      fallbackPauseMs: null,
    });
    expect(
      resolveCreationAnswer({ kind: 'no-answer' }, { ...first, protectedByReplay: false }),
    ).toEqual({ kind: 'unknown' });
  });

  it('waits for the same account to sign in again after a 401 without the header', () => {
    expect(resolveCreationAnswer(refusal(401, 'auth.unauthenticated', null), resend)).toEqual({
      kind: 'sign-in',
    });
    expect(
      resolveCreationAnswer(refusal(401, 'auth.unauthenticated', null), {
        ...first,
        protectedByReplay: false,
      }),
    ).toMatchObject({ kind: 'refused', problem: { status: 401 } });
  });

  it('pauses until Retry-After after a 429 or a 503 without the header', () => {
    expect(resolveCreationAnswer(refusal(503, 'upstream.unavailable', null, 7), resend)).toEqual({
      kind: 'pause',
      delayMs: 7_000,
      fallbackPauseMs: null,
    });
    expect(resolveCreationAnswer(refusal(429, 'rate-limit.exceeded', null, 4), first)).toEqual({
      kind: 'pause',
      delayMs: 4_000,
      fallbackPauseMs: null,
    });
  });

  it('waits 30 seconds when Retry-After is absent, doubling up to 5 minutes', () => {
    const delays: number[] = [];
    let fallbackPauseMs: number | null = null;
    for (let answer: number = 0; answer < 6; answer += 1) {
      const resolution: ReturnType<typeof resolveCreationAnswer> = resolveCreationAnswer(
        refusal(503, 'upstream.unavailable', null),
        { ...resend, fallbackPauseMs },
      );
      if (resolution.kind !== 'pause') throw new Error('Expected a pause.');
      delays.push(resolution.delayMs);
      fallbackPauseMs = resolution.fallbackPauseMs;
    }
    expect(delays).toEqual([30_000, 60_000, 120_000, 240_000, 300_000, 300_000]);
  });

  it('stops with an unknown outcome on a 503 without proven protection', () => {
    expect(
      resolveCreationAnswer(refusal(503, 'upstream.unavailable', null, 5), {
        ...first,
        protectedByReplay: false,
      }),
    ).toEqual({ kind: 'unknown' });
  });

  it('stops on a 400, a 403 or another status without the header: shown on a first sending, unknown after', () => {
    for (const [status, code] of [
      [400, 'request.invalid'],
      [403, 'auth.csrf-failed'],
      [500, null],
    ] as const) {
      expect(resolveCreationAnswer(refusal(status, code, null), first)).toMatchObject({
        kind: 'refused',
        problem: { status },
      });
      expect(resolveCreationAnswer(refusal(status, code, null), resend)).toEqual({
        kind: 'unknown',
      });
    }
  });
});
