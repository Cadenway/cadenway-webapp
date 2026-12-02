import type { MonthlyCounter } from './billing-usage.interface';

/**
 * Constant DAY
 *
 * @description
 * A day in milliseconds.
 *
 * @type {number}
 */
const DAY: number = 86_400_000;

/**
 * Function limitReachedAt
 *
 * @description
 * When a limited counter reaches its limit at the pace measured so far this month: the units
 * counted since the later of the period's start and `measuredSince`, spread evenly over the time
 * elapsed since then. Null when the allowance is not limited, nothing was counted yet, the limit
 * is already reached, less than a day was measured (too short a pace to project), or the pace
 * would not reach the limit before the period ends.
 *
 * @param {MonthlyCounter} counter - The counter.
 * @param {number} periodStart - Start of the month, in epoch milliseconds.
 * @param {number} periodEnd - End of the month, excluded, in epoch milliseconds.
 * @param {number} now - Current instant, in epoch milliseconds.
 * @returns {number | null} The instant, in epoch milliseconds, or null.
 */
export function limitReachedAt(
  counter: MonthlyCounter,
  periodStart: number,
  periodEnd: number,
  now: number,
): number | null {
  if (counter.allowance.kind !== 'limited') return null;
  const limit: number = counter.allowance.limit;
  if (counter.used <= 0 || counter.used >= limit) return null;
  const from: number = Math.max(periodStart, counter.measuredSince);
  const elapsed: number = now - from;
  if (elapsed < DAY) return null;
  const reached: number = from + (elapsed * limit) / counter.used;
  return reached < periodEnd ? reached : null;
}

/**
 * Function daysUntilReset
 *
 * @description
 * Whole days, rounded up, until the monthly counters start again at the period's end; zero once
 * it has passed.
 *
 * @param {number} periodEnd - End of the month, excluded, in epoch milliseconds.
 * @param {number} now - Current instant, in epoch milliseconds.
 * @returns {number} The days.
 */
export function daysUntilReset(periodEnd: number, now: number): number {
  return Math.max(0, Math.ceil((periodEnd - now) / DAY));
}

/**
 * Function utcDayMonth
 *
 * @description
 * A day and month in UTC, the time zone of Billing's monthly period (`November 26`).
 *
 * @param {number} instant - The instant, in epoch milliseconds.
 * @param {string} locale - Locale of the page.
 * @returns {string} The date.
 */
export function utcDayMonth(instant: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    instant,
  );
}

/**
 * Function utcDayMonthYear
 *
 * @description
 * A day, month and year in UTC (`November 30, 2026`).
 *
 * @param {number} instant - The instant, in epoch milliseconds.
 * @param {string} locale - Locale of the page.
 * @returns {string} The date.
 */
export function utcDayMonthYear(instant: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(instant);
}
