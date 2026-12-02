/**
 * Function waitText
 *
 * @description
 * When to try again after Billing's `429` or `503`: in the seconds `Retry-After` named, or in a
 * moment.
 *
 * @param {number | null} seconds - Seconds to wait, or null.
 * @returns {string} The sentence.
 */
export function waitText(seconds: number | null): string {
  if (seconds === null) {
    return $localize`:@@organization.billing.try-again-moment:Try again in a moment.`;
  }
  return seconds === 1
    ? $localize`:@@organization.billing.try-again-second:Try again in 1 second.`
    : $localize`:@@organization.billing.try-again-seconds:Try again in ${seconds}:count: seconds.`;
}
