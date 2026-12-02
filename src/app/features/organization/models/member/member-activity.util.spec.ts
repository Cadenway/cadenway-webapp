import { describe, expect, it } from 'vitest';

import { memberActivityLabel } from './member-activity.util';

/**
 * Constant NOW
 *
 * @description
 * The present moment of the specs: Wednesday 2 December 2026, 10:00 local time.
 *
 * @type {number}
 */
const NOW: number = new Date(2026, 11, 2, 10, 0).getTime();

/**
 * Function at
 *
 * @description
 * A local moment of December 2026 (or November for a day at or below 0).
 *
 * @param {number} day - Day of December 2026.
 * @param {number} hour - Local hour.
 * @param {number} [minute] - Minute.
 * @returns {number} The moment, in milliseconds.
 */
function at(day: number, hour: number, minute: number = 0): number {
  return new Date(2026, 11, day, hour, minute).getTime();
}

describe('memberActivityLabel', () => {
  it('reads Never without a recorded activity, and Now on the reader own row', () => {
    expect(memberActivityLabel(null, false, NOW)).toBe('Never');
    expect(memberActivityLabel(null, true, NOW)).toBe('Now');
    expect(memberActivityLabel(at(-30, 9), true, NOW)).toBe('Now');
  });

  it('reads Now for a window under 5 minutes old or ahead of the clock', () => {
    expect(memberActivityLabel(at(2, 9, 55) + 1, false, NOW)).toBe('Now');
    expect(memberActivityLabel(at(2, 10, 5), false, NOW)).toBe('Now');
  });

  it('words the windows of the day in minutes, then hours', () => {
    expect(memberActivityLabel(at(2, 9, 55), false, NOW)).toBe('5 min ago');
    expect(memberActivityLabel(at(2, 9, 0) + 60_000, false, NOW)).toBe('59 min ago');
    expect(memberActivityLabel(at(2, 9, 0), false, NOW)).toBe('1 h ago');
    expect(memberActivityLabel(at(2, 0, 5), false, NOW)).toBe('9 h ago');
  });

  it('words the earlier days as the mockup does', () => {
    expect(memberActivityLabel(at(1, 23, 50), false, NOW)).toBe('Yesterday');
    expect(memberActivityLabel(at(1, 8, 0), false, NOW)).toBe('Yesterday');
    expect(memberActivityLabel(at(-1, 12, 0), false, NOW)).toBe('3 days ago');
    expect(memberActivityLabel(at(-4, 12, 0), false, NOW)).toBe('6 days ago');
    expect(memberActivityLabel(at(-5, 12, 0), false, NOW)).toBe('1 week ago');
    expect(memberActivityLabel(at(-12, 12, 0), false, NOW)).toBe('2 weeks ago');
    expect(memberActivityLabel(at(-27, 12, 0), false, NOW)).toBe('4 weeks ago');
    expect(memberActivityLabel(at(-28, 12, 0), false, NOW)).toBe('1 month ago');
    expect(memberActivityLabel(at(-89, 12, 0), false, NOW)).toBe('3 months ago');
  });

  it('counts minutes across midnight before calendar days', () => {
    const justAfterMidnight: number = at(2, 0, 20);

    expect(memberActivityLabel(at(1, 23, 50), false, justAfterMidnight)).toBe('30 min ago');
    expect(memberActivityLabel(at(1, 23, 0), false, justAfterMidnight)).toBe('Yesterday');
  });
});
