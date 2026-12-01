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
const HOUR_MS: number = 3_600_000;

/**
 * Function activityTime
 *
 * @description
 * The time of an activity entry as the mockup writes it (`App.dc.html` line 7713): `Just now`
 * within the minute (an entry stamped slightly ahead of the device's clock included), `N min ago`
 * within the hour, otherwise the time of day in the locale (`9:42 AM`, `09:42`).
 *
 * @param {Date} at - When it happened.
 * @param {Date} now - The current instant.
 * @param {string} locale - Application locale.
 * @returns {string} The time.
 */
export function activityTime(at: Date, now: Date, locale: string): string {
  const elapsed: number = now.getTime() - at.getTime();
  if (elapsed < MINUTE_MS) return $localize`:@@spaces.activity.just-now:Just now`;
  if (elapsed < HOUR_MS) {
    const minutes: number = Math.floor(elapsed / MINUTE_MS);
    return $localize`:@@spaces.activity.minutes-ago:${minutes}:count: min ago`;
  }
  return new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(at);
}
