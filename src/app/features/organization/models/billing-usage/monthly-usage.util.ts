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
 * Constant FIRST_DAY
 *
 * @description
 * How a language writes the first day of a month where `Intl` writes `1`: French says `1er`
 * (`le 1er décembre`, the mockup's `Cycle du 1er au 30 novembre 2026`).
 *
 * @type {Readonly<Record<string, string>>}
 */
const FIRST_DAY: Readonly<Record<string, string>> = { fr: '1er' };

/**
 * Interface CycleBounds
 *
 * @description
 * The two ends of a cycle as a sentence joins them (`from <start> to <end>`), the month and year
 * written once when both ends share them.
 */
export interface CycleBounds {
  // #region Properties
  /**
   * Property start
   *
   * @description
   * First day (`November 1` in English, `1er` in French).
   *
   * @type {string}
   * @readonly
   */
  readonly start: string;

  /**
   * Property end
   *
   * @description
   * Last day (`30, 2026` in English, `30 novembre 2026` in French).
   *
   * @type {string}
   * @readonly
   */
  readonly end: string;
  // #endregion
}

/**
 * Function utcFormat
 *
 * @description
 * A long date format in UTC, the time zone of Billing's monthly period.
 *
 * @param {string} locale - Locale of the page.
 * @param {boolean} withYear - Whether the year is written.
 * @returns {Intl.DateTimeFormat} The format.
 */
function utcFormat(locale: string, withYear: boolean): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });
}

/**
 * Function partText
 *
 * @description
 * The text of a date part, the first day of the month written as the language does.
 *
 * @param {Intl.DateTimeFormatPart} part - The part.
 * @param {string} locale - Locale of the page.
 * @returns {string} The text.
 */
function partText(part: Intl.DateTimeFormatPart, locale: string): string {
  if (part.type !== 'day' || Number(part.value) !== 1) return part.value;
  return FIRST_DAY[new Intl.Locale(locale).language] ?? part.value;
}

/**
 * Function utcDayMonth
 *
 * @description
 * A day and month in UTC (`November 26`, `1er décembre`).
 *
 * @param {number} instant - The instant, in epoch milliseconds.
 * @param {string} locale - Locale of the page.
 * @returns {string} The date.
 */
export function utcDayMonth(instant: number, locale: string): string {
  return utcFormat(locale, false)
    .formatToParts(instant)
    .map((part: Intl.DateTimeFormatPart): string => partText(part, locale))
    .join('');
}

/**
 * Function cycleBounds
 *
 * @description
 * The first and last day of a period in UTC, as `from <start> to <end>` joins them: the locale's
 * own range (`formatRangeToParts`) gives the order and writes the shared month and year once
 * (`November 1` to `30, 2026`; `1er` au `30 novembre 2026`); the range's separator is left to the
 * sentence. Two dates written in full when the locale has no range parts.
 *
 * @param {number} first - First instant of the period, in epoch milliseconds.
 * @param {number} last - Any instant of its last day, in epoch milliseconds.
 * @param {string} locale - Locale of the page.
 * @returns {CycleBounds} The two ends.
 */
export function cycleBounds(first: number, last: number, locale: string): CycleBounds {
  const format: Intl.DateTimeFormat = utcFormat(locale, true);
  const text: (parts: readonly Intl.DateTimeFormatPart[]) => string = (
    parts: readonly Intl.DateTimeFormatPart[],
  ): string =>
    parts
      .map((part: Intl.DateTimeFormatPart): string => partText(part, locale))
      .join('')
      .trim();
  if (typeof format.formatRangeToParts !== 'function') {
    return { start: text(format.formatToParts(first)), end: text(format.formatToParts(last)) };
  }
  const parts: Intl.DateTimeRangeFormatPart[] = format.formatRangeToParts(first, last);
  const lastStart: number = parts.reduce(
    (found: number, part: Intl.DateTimeRangeFormatPart, index: number): number =>
      part.source === 'startRange' ? index : found,
    -1,
  );
  const firstEnd: number = parts.findIndex(
    (part: Intl.DateTimeRangeFormatPart): boolean => part.source === 'endRange',
  );
  if (lastStart < 0 || firstEnd <= lastStart) {
    return { start: text(format.formatToParts(first)), end: text(format.formatToParts(last)) };
  }
  return { start: text(parts.slice(0, lastStart + 1)), end: text(parts.slice(firstEnd)) };
}
