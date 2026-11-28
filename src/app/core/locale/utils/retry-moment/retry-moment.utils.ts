import { timeParts, type TimeParts } from '../time-parts/time-parts.utils';

/**
 * Constant MINUTE_MS
 *
 * @description
 * One minute, in milliseconds.
 *
 * @type {number}
 */
const MINUTE_MS: number = 60_000;

/**
 * Interface RetryMoment
 *
 * @description
 * When a refused request may be sent again, as a message says it: today or tomorrow, at a clock
 * time cut into the parts the message places itself.
 */
export interface RetryMoment {
  // #region Properties
  /**
   * Property day
   *
   * @description
   * The calendar day of the moment, in the browser's time zone.
   *
   * @type {'today' | 'tomorrow'}
   * @readonly
   */
  readonly day: 'today' | 'tomorrow';

  /**
   * Property time
   *
   * @description
   * The clock time, in the application's one time format for the locale (`timeParts`).
   *
   * @type {TimeParts}
   * @readonly
   */
  readonly time: TimeParts;

  /**
   * Property onTheHour
   *
   * @description
   * Whether the minutes are `00`, which a translation may leave out (the French `15 h`).
   *
   * @type {boolean}
   * @readonly
   */
  readonly onTheHour: boolean;
  // #endregion
}

/**
 * Function startOfDay
 *
 * @description
 * Local midnight of a moment's day.
 *
 * @param {Date} moment - Any moment.
 * @returns {number} Midnight of its day, in milliseconds since the epoch.
 */
function startOfDay(moment: Date): number {
  return new Date(moment.getFullYear(), moment.getMonth(), moment.getDate()).getTime();
}

/**
 * Function retryMomentOf
 *
 * @description
 * Reads the instant a problem gives for sending again (a `details.nextAvailableAt`, unvalidated)
 * as the moment a message names, rounded up to the minute so the time said is never before it.
 * Null when the value is not an ISO 8601 instant, is not after `now`, or falls after tomorrow:
 * the message then says to try again later.
 *
 * @param {unknown} value - The instant, as the response body holds it.
 * @param {Date} now - The current moment.
 * @param {string} locale - The application locale (`LOCALE_ID`).
 * @returns {RetryMoment | null} The moment, or null when the message cannot name one.
 */
export function retryMomentOf(value: unknown, now: Date, locale: string): RetryMoment | null {
  if (typeof value !== 'string') return null;
  const at: number = Date.parse(value);
  if (Number.isNaN(at) || at <= now.getTime()) return null;
  const moment: Date = new Date(Math.ceil(at / MINUTE_MS) * MINUTE_MS);
  const days: number = Math.round((startOfDay(moment) - startOfDay(now)) / (24 * 60 * MINUTE_MS));
  if (days > 1) return null;
  return {
    day: days === 0 ? 'today' : 'tomorrow',
    time: timeParts(moment, locale),
    onTheHour: moment.getMinutes() === 0,
  };
}
