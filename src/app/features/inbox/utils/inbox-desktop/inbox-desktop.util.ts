import type { DesktopNotification } from '@core/desktop';

import { notificationVerb } from '../../constants/notification-kinds/notification-kinds.constants';
import type { InboxNotification } from '../../models/inbox-notification/inbox-notification.interface';

/**
 * Constant TITLE_MAX
 *
 * @description
 * The longest system notification title, in characters (the bridge refuses a longer one).
 *
 * @type {number}
 */
const TITLE_MAX: number = 256;

/**
 * Constant BODY_MAX
 *
 * @description
 * The longest system notification body, in characters (the bridge refuses a longer one).
 *
 * @type {number}
 */
const BODY_MAX: number = 1_024;

/**
 * Constant BREAKS
 *
 * @description
 * Runs of white space and control characters, which a line of the notification shows as one space.
 *
 * @type {RegExp}
 */
const BREAKS: RegExp = /[\s\p{Cc}]+/gu;

/**
 * Function clipped
 *
 * @description
 * A text cut to a length, ending with an ellipsis when cut.
 *
 * @param {string} text - The text.
 * @param {number} max - The longest result.
 * @returns {string} The text, at most `max` characters long.
 */
function clipped(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/**
 * Function plain
 *
 * @description
 * A single-line text: each run of white space or control characters becomes one space.
 *
 * @param {string} text - The text.
 * @returns {string} The text on one line.
 */
function plain(text: string): string {
  return text.replace(BREAKS, ' ').trim();
}

/**
 * Function inboxDesktopNotification
 *
 * @description
 * The system notification of an inbox notification, in the words its row shows: the title is the
 * actor and the verb (`Lea Martin mentioned you`), the body the task's key and name, then the
 * excerpt, each on its own line. Clicking it opens the organization's home with the task's detail
 * (`/<slug>?task=<KEY>`), or the home alone without a task.
 *
 * @param {InboxNotification} item - The notification.
 * @param {string} organizationSlug - The slug of the organization it belongs to.
 * @returns {DesktopNotification} The title, body and path.
 */
export function inboxDesktopNotification(
  item: InboxNotification,
  organizationSlug: string,
): DesktopNotification {
  const verb: string = notificationVerb(item.kind, item.status);
  const title: string = plain(item.actorName === null ? verb : `${item.actorName} ${verb}`);
  const lines: string[] = [];
  if (item.taskKey !== null) {
    lines.push(plain([item.taskKey, item.taskName ?? ''].join(' ')));
  }
  if (item.excerpt !== null) lines.push(plain(item.excerpt));
  const home: string = `/${encodeURIComponent(organizationSlug)}`;
  return {
    title: clipped(title, TITLE_MAX),
    body: clipped(lines.filter((line: string) => line !== '').join('\n'), BODY_MAX),
    path: item.taskKey === null ? home : `${home}?task=${encodeURIComponent(item.taskKey)}`,
  };
}
