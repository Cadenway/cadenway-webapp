import { describe, expect, it } from 'vitest';

import type { MonthlyCounter } from './billing-usage.interface';
import {
  type CycleBounds,
  cycleBounds,
  daysUntilReset,
  limitReachedAt,
  utcDayMonth,
} from './monthly-usage.util';

/**
 * Constant NOVEMBER
 *
 * @description
 * The mockup's cycle, November 2026 in UTC, as epoch milliseconds.
 *
 * @type {{ start: number; end: number }}
 */
const NOVEMBER: { start: number; end: number } = {
  start: Date.parse('2026-11-01T00:00:00Z'),
  end: Date.parse('2026-12-01T00:00:00Z'),
};

/**
 * Function counter
 *
 * @description
 * A limited counter measured since the start of November.
 *
 * @param {number} used - Units counted.
 * @param {number} limit - Monthly limit.
 * @returns {MonthlyCounter} The counter.
 */
function counter(used: number, limit: number): MonthlyCounter {
  return { used, allowance: { kind: 'limited', limit }, measuredSince: NOVEMBER.start };
}

describe('limitReachedAt', () => {
  it('projects the pace of the month to the limit (the mockup automation runs)', () => {
    const reached: number | null = limitReachedAt(
      counter(8214, 10_000),
      NOVEMBER.start,
      NOVEMBER.end,
      Date.parse('2026-11-21T18:00:00Z'),
    );

    expect(reached).not.toBeNull();
    expect(new Date(reached ?? 0).toISOString().slice(0, 10)).toBe('2026-11-26');
  });

  it('measures the pace from measuredSince when counting started within the month', () => {
    const reached: number | null = limitReachedAt(
      { ...counter(5000, 10_000), measuredSince: Date.parse('2026-11-11T00:00:00Z') },
      NOVEMBER.start,
      NOVEMBER.end,
      Date.parse('2026-11-16T00:00:00Z'),
    );

    expect(reached).toBe(Date.parse('2026-11-21T00:00:00Z'));
  });

  it('projects nothing past the period, nor without a limit, a count or a day of pace', () => {
    const now: number = Date.parse('2026-11-21T18:00:00Z');
    expect(limitReachedAt(counter(1000, 10_000), NOVEMBER.start, NOVEMBER.end, now)).toBeNull();
    expect(limitReachedAt(counter(0, 10_000), NOVEMBER.start, NOVEMBER.end, now)).toBeNull();
    expect(limitReachedAt(counter(10_000, 10_000), NOVEMBER.start, NOVEMBER.end, now)).toBeNull();
    expect(
      limitReachedAt(
        { used: 5, allowance: { kind: 'unlimited' }, measuredSince: NOVEMBER.start },
        NOVEMBER.start,
        NOVEMBER.end,
        now,
      ),
    ).toBeNull();
    expect(
      limitReachedAt(
        counter(9000, 10_000),
        NOVEMBER.start,
        NOVEMBER.end,
        Date.parse('2026-11-01T20:00:00Z'),
      ),
    ).toBeNull();
  });
});

describe('daysUntilReset', () => {
  it('rounds up the days left, and stops at zero', () => {
    expect(daysUntilReset(NOVEMBER.end, Date.parse('2026-11-08T12:00:00Z'))).toBe(23);
    expect(daysUntilReset(NOVEMBER.end, Date.parse('2026-11-30T23:00:00Z'))).toBe(1);
    expect(daysUntilReset(NOVEMBER.end, Date.parse('2026-12-01T01:00:00Z'))).toBe(0);
  });
});

describe('UTC dates', () => {
  it('writes the day in UTC whatever the local time zone', () => {
    expect(utcDayMonth(Date.parse('2026-11-26T23:30:00Z'), 'en')).toBe('November 26');
    expect(utcDayMonth(Date.parse('2026-12-01T09:30:00Z'), 'en')).toBe('December 1');
  });

  it('writes the first day of a month as French does', () => {
    expect(utcDayMonth(Date.parse('2026-12-01T09:30:00Z'), 'fr')).toBe('1er décembre');
    expect(utcDayMonth(Date.parse('2026-12-14T09:30:00Z'), 'fr')).toBe('14 décembre');
  });
});

describe('cycleBounds', () => {
  it('writes the shared month and year once, as the mockup cycle line does', () => {
    expect(cycleBounds(NOVEMBER.start, NOVEMBER.end - 1, 'fr')).toEqual({
      start: '1er',
      end: '30 novembre 2026',
    });
    expect(cycleBounds(NOVEMBER.start, NOVEMBER.end - 1, 'en')).toEqual({
      start: 'November 1',
      end: '30, 2026',
    });
  });

  it('writes each month when the ends do not share it', () => {
    const { start, end }: CycleBounds = cycleBounds(
      Date.parse('2026-12-15T00:00:00Z'),
      Date.parse('2027-01-14T00:00:00Z'),
      'fr',
    );

    expect(start).toContain('15 décembre');
    expect(end).toContain('14 janvier 2027');
  });
});
