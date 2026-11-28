import {
  STATUS_MESSAGE_CLEAR_AFTER,
  type StatusMessageClearAfterOption,
} from '../../constants/status-message/status-message.constants';
import type {
  StatusMessage,
  StatusMessageClearAfter,
} from '../../models/status-message/status-message.interface';

/**
 * Function clearingOf
 *
 * @description
 * When a message is cleared, inside a sentence: `cleared after 1 h` for a known choice other than
 * `never`; `cleared on <date>` from `clearsAt` for a choice this version does not know, as the
 * contract asks; nothing for `never` or an unknown choice never cleared.
 *
 * @param {StatusMessageClearAfter | null} clearAfter - The choice, or null when unknown.
 * @param {number | null} clearsAt - The expiry instant, in milliseconds since the epoch.
 * @param {string} locale - The locale the date is written in.
 * @returns {string | null} The words, or null.
 */
export function clearingOf(
  clearAfter: StatusMessageClearAfter | null,
  clearsAt: number | null,
  locale: string,
): string | null {
  if (clearAfter === null) {
    if (clearsAt === null) return null;
    const date: string = new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(clearsAt);
    return $localize`:@@account.status-message.cleared-on:cleared on ${date}:date:`;
  }
  const option: StatusMessageClearAfterOption | undefined = STATUS_MESSAGE_CLEAR_AFTER.find(
    (candidate: StatusMessageClearAfterOption) => candidate.value === clearAfter,
  );
  const delay: string | null = option?.inline ?? null;
  return delay === null
    ? null
    : $localize`:@@account.status-message.cleared-after:cleared after ${delay}:delay:`;
}

/**
 * Function statusMessageSummary
 *
 * @description
 * A message as the toast of a save and `Shown:` of the profile write it (mockup
 * `Compte.dc.html` lines 1381 and 1408): its text, then when it is cleared.
 *
 * @param {StatusMessage} message - The message.
 * @param {string} locale - The locale a date is written in.
 * @returns {string} The summary (`In a meeting · cleared after 1 h`).
 */
export function statusMessageSummary(message: StatusMessage, locale: string): string {
  const clearing: string | null = clearingOf(message.clearAfter, message.clearsAt, locale);
  const text: string = message.text;
  return clearing === null
    ? text
    : $localize`:@@account.status-message.summary:${text}:text: · ${clearing}:clearing:`;
}
