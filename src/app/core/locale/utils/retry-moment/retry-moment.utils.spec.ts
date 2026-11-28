import { describe, expect, it } from 'vitest';

import { type RetryMoment, retryMomentOf } from './retry-moment.utils';

/**
 * Constant NOW
 *
 * @description
 * Sunday 8 November 2026 at 8:40, local time.
 *
 * @type {Date}
 */
const NOW: Date = new Date(2026, 10, 8, 8, 40);

describe('retryMomentOf', () => {
  it('names a moment later today, with its time parts', () => {
    const moment: RetryMoment | null = retryMomentOf(
      new Date(2026, 10, 8, 15, 15).toISOString(),
      NOW,
      'en',
    );

    expect(moment).toEqual({
      day: 'today',
      time: { hour: '3', minute: '15', period: ' PM' },
      onTheHour: false,
    });
  });

  it('names a moment tomorrow and tells a whole hour', () => {
    const moment: RetryMoment | null = retryMomentOf(
      new Date(2026, 10, 9, 14, 0).toISOString(),
      NOW,
      'fr',
    );

    expect(moment).toEqual({
      day: 'tomorrow',
      time: { hour: '14', minute: '00', period: '' },
      onTheHour: true,
    });
  });

  it('rounds the instant up to the minute', () => {
    const moment: RetryMoment | null = retryMomentOf(
      new Date(2026, 10, 8, 8, 59, 1).toISOString(),
      NOW,
      'en',
    );

    expect(moment?.time).toEqual({ hour: '9', minute: '00', period: ' AM' });
    expect(moment?.onTheHour).toBe(true);
  });

  it.each([
    ['a missing value', undefined],
    ['a number', NOW.getTime() + 60_000],
    ['an unreadable text', 'soon'],
    ['an instant already past', new Date(2026, 10, 8, 8, 39).toISOString()],
    ['an instant after tomorrow', new Date(2026, 10, 10, 9, 0).toISOString()],
  ])('names no moment for %s', (_: string, value: unknown) => {
    expect(retryMomentOf(value, NOW, 'en')).toBeNull();
  });
});
