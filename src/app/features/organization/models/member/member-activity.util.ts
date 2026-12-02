import { takesSingular } from './plural-form.util';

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
 * Constant HOUR_MS
 *
 * @description
 * One hour, in milliseconds.
 *
 * @type {number}
 */
const HOUR_MS: number = 60 * MINUTE_MS;

/**
 * Constant DAY_MS
 *
 * @description
 * One day of 24 hours, in milliseconds.
 *
 * @type {number}
 */
const DAY_MS: number = 24 * HOUR_MS;

/**
 * Constant RECENT_MS
 *
 * @description
 * The recording window of the activity (contracts 0.58.0, "Last activity"): a window that
 * started less than this ago reads `Now`.
 *
 * @type {number}
 */
const RECENT_MS: number = 5 * MINUTE_MS;

/**
 * Function startOfDay
 *
 * @description
 * Midnight of a moment's local day, in milliseconds.
 *
 * @param {number} moment - The moment, in milliseconds since the epoch.
 * @returns {number} Its day's start.
 */
function startOfDay(moment: number): number {
  const date: Date = new Date(moment);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/**
 * Function memberActivityLabel
 *
 * @description
 * The `Activity` cell of a member (`Organisation.dc.html` lines 254 and 269, values lines
 * 900-921): `Never` without a recorded activity; `Now` on the reader's own row, for a window that
 * started less than 5 minutes ago and for one a clock places ahead; then `<n> min ago` within the
 * hour, `<n> h ago` the same local day, `Yesterday`, `<n> days ago` within the week,
 * `<n> week(s) ago` within 30 days, and `<n> month(s) ago` of 30 days beyond (the mockup words
 * nothing longer). Days count local calendar days, as Account's sessions list does.
 *
 * @param {number | null} lastActiveAt - Start of the last window, in milliseconds; null for none.
 * @param {boolean} me - Whether the row is the reader's own, who is using Cadenway now.
 * @param {number} now - The present moment, in milliseconds.
 * @returns {string} The cell's text.
 */
export function memberActivityLabel(lastActiveAt: number | null, me: boolean, now: number): string {
  if (me) return $localize`:@@organization.members.activity-now:Now`;
  if (lastActiveAt === null) return $localize`:@@organization.members.activity-never:Never`;
  const elapsed: number = now - lastActiveAt;
  if (elapsed < RECENT_MS) return $localize`:@@organization.members.activity-now:Now`;
  if (elapsed < HOUR_MS) {
    const minutes: number = Math.floor(elapsed / MINUTE_MS);
    return $localize`:@@organization.members.activity-minutes:${minutes}:count: min ago`;
  }
  const today: number = startOfDay(now);
  if (lastActiveAt >= today) {
    const hours: number = Math.floor(elapsed / HOUR_MS);
    return $localize`:@@organization.members.activity-hours:${hours}:count: h ago`;
  }
  const days: number = Math.round((today - startOfDay(lastActiveAt)) / DAY_MS);
  if (days <= 1) return $localize`:@@organization.members.activity-yesterday:Yesterday`;
  if (days < 7) return $localize`:@@organization.members.activity-days:${days}:count: days ago`;
  if (days < 30) {
    const weeks: number = Math.floor(days / 7);
    return takesSingular(weeks)
      ? $localize`:@@organization.members.activity-week:${weeks}:count: week ago`
      : $localize`:@@organization.members.activity-weeks:${weeks}:count: weeks ago`;
  }
  const months: number = Math.floor(days / 30);
  return takesSingular(months)
    ? $localize`:@@organization.members.activity-month:${months}:count: month ago`
    : $localize`:@@organization.members.activity-months:${months}:count: months ago`;
}
