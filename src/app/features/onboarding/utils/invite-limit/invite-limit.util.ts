import { hasProblemCode, readProblem } from '@core/api';
import { type RetryMoment, retryMomentOf, type TimeParts } from '@core/locale';

/**
 * Function keyedBatchLimitText
 *
 * @description
 * The line of a batch refused with `429 invitation.keyed-batch-limit-reached` (the organization
 * holds too many recent keyed batches, so the batch was not run): when the same batch may be sent
 * again, from the problem's `details.nextAvailableAt` (today or tomorrow, at the application's
 * time format), or later when it gives no moment that can be said. Null for any other failure.
 * Both onboarding senders, the setup assistant and the `Getting started` invite dialog, say it.
 *
 * @param {unknown} error - The failure of the batch.
 * @param {Date} now - The current moment.
 * @param {string} locale - The application locale (`LOCALE_ID`).
 * @returns {string | null} The line, or null when the failure is not this refusal.
 */
export function keyedBatchLimitText(error: unknown, now: Date, locale: string): string | null {
  if (!hasProblemCode(error, 'invitation.keyed-batch-limit-reached')) return null;
  const moment: RetryMoment | null = retryMomentOf(
    readProblem(error)?.details?.['nextAvailableAt'],
    now,
    locale,
  );
  if (moment === null) {
    return $localize`:@@onboarding.invite-limit.keyed:Your organization sent many invitations recently: try again later.`;
  }
  const { hour, minute, period }: TimeParts = moment.time;
  const time: string = moment.onTheHour
    ? $localize`:@@onboarding.invite-limit.hour:${hour}:hour::00${period}:period:`
    : $localize`:@@onboarding.invite-limit.time:${hour}:hour::${minute}:minute:${period}:period:`;
  return moment.day === 'today'
    ? $localize`:@@onboarding.invite-limit.keyed-today:Your organization sent many invitations recently: try again at ${time}:time:.`
    : $localize`:@@onboarding.invite-limit.keyed-tomorrow:Your organization sent many invitations recently: try again tomorrow at ${time}:time:.`;
}
