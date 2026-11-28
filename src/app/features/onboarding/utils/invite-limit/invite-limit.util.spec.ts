import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import { keyedBatchLimitText } from './invite-limit.util';

/**
 * Constant NOW
 *
 * @description
 * Sunday 8 November 2026 at 8:40, local time.
 *
 * @type {Date}
 */
const NOW: Date = new Date(2026, 10, 8, 8, 40);

/**
 * Function keyedLimit
 *
 * @description
 * `429 invitation.keyed-batch-limit-reached`, as the generated client rejects it.
 *
 * @param {Record<string, unknown>} [details] - The problem's `details`.
 * @returns {HttpErrorResponse} The refusal.
 */
function keyedLimit(details?: Record<string, unknown>): HttpErrorResponse {
  return new HttpErrorResponse({
    status: 429,
    error: { code: 'invitation.keyed-batch-limit-reached', ...(details ? { details } : {}) },
  });
}

describe('keyedBatchLimitText', () => {
  it('says when to try again later today', () => {
    const error: HttpErrorResponse = keyedLimit({
      nextAvailableAt: new Date(2026, 10, 8, 9, 15).toISOString(),
    });

    expect(keyedBatchLimitText(error, NOW, 'en')).toBe(
      'Your organization sent many invitations recently: try again at 9:15 AM.',
    );
  });

  it('says when to try again tomorrow, at a whole hour', () => {
    const error: HttpErrorResponse = keyedLimit({
      nextAvailableAt: new Date(2026, 10, 9, 8, 0).toISOString(),
    });

    expect(keyedBatchLimitText(error, NOW, 'en')).toBe(
      'Your organization sent many invitations recently: try again tomorrow at 8:00 AM.',
    );
  });

  it('says to try again later without a moment', () => {
    expect(keyedBatchLimitText(keyedLimit(), NOW, 'en')).toBe(
      'Your organization sent many invitations recently: try again later.',
    );
    expect(keyedBatchLimitText(keyedLimit({ nextAvailableAt: 'soon' }), NOW, 'en')).toBe(
      'Your organization sent many invitations recently: try again later.',
    );
  });

  it('says nothing for another failure', () => {
    const daily: HttpErrorResponse = new HttpErrorResponse({
      status: 429,
      error: { code: 'invitation.daily-limit-reached', details: { remaining: 0 } },
    });

    expect(keyedBatchLimitText(daily, NOW, 'en')).toBeNull();
    expect(keyedBatchLimitText(new Error('offline'), NOW, 'en')).toBeNull();
  });
});
