import { isClosedStatus, type TaskSummary } from '@features/task';

import type { CalendarMode } from '../../models/calendar-view/calendar-view.interface';
import type { DueWindow } from '../../models/list-tasks/list-tasks.interface';
import type { TaskFieldChanges } from '../../models/view-task-write/view-task-write.interface';
import { todayIso, toLocalDate } from '../calendar-date/calendar-date.util';

/**
 * Constant MONTH_GRID_DAYS
 *
 * @description
 * Days of the month grid: six weeks, as `cw-calendar-view` and the mockup draw it.
 *
 * @type {number}
 */
const MONTH_GRID_DAYS: number = 42;

/**
 * Constant DAY_MS
 *
 * @description
 * Milliseconds in a day, for the distance between two local midnights.
 *
 * @type {number}
 */
const DAY_MS: number = 86_400_000;

/**
 * Function addDays
 *
 * @description
 * A plain date moved by a number of days, in the local calendar (no time zone shift).
 *
 * @param {string} iso - Plain date, `YYYY-MM-DD`.
 * @param {number} days - Days to add, negative to go back.
 * @returns {string} The moved date.
 */
export function addDays(iso: string, days: number): string {
  const date: Date = toLocalDate(iso);
  date.setDate(date.getDate() + days);
  return todayIso(date);
}

/**
 * Function daysBetween
 *
 * @description
 * Days from one plain date to another, negative when the second comes first.
 *
 * @param {string} from - First date.
 * @param {string} to - Second date.
 * @returns {number} The days between them.
 */
export function daysBetween(from: string, to: string): number {
  return Math.round((toLocalDate(to).getTime() - toLocalDate(from).getTime()) / DAY_MS);
}

/**
 * Function weekStart
 *
 * @description
 * The first day of a plain date's week, any day of the week: its Monday by default (the French
 * week, `weekStartsOn` 1), its Sunday (0) or its Saturday (6) when the week starts there.
 *
 * @param {string} iso - Plain date.
 * @param {number} [firstDay] - The first day of the week, 0 (Sunday) to 6 (Saturday).
 * @returns {string} The first day of its week.
 */
export function weekStart(iso: string, firstDay: number = 1): string {
  return addDays(iso, -((toLocalDate(iso).getDay() + 7 - firstDay) % 7));
}

/**
 * Function calendarWindow
 *
 * @description
 * The due dates the shown grid covers, both included: the six weeks from the week of the first
 * of the month (`App.dc.html` line 6385), or the seven days of the week, each week starting on
 * `firstDay`, which must be the day `cw-calendar-view` draws its weeks from (`weekStartsOn`).
 *
 * @param {CalendarMode} mode - Month or week.
 * @param {string} shown - A day of the month or week shown.
 * @param {number} [firstDay] - The first day of the week, 0 (Sunday) to 6 (Saturday).
 * @returns {DueWindow} The window the grid reads.
 */
export function calendarWindow(mode: CalendarMode, shown: string, firstDay: number = 1): DueWindow {
  if (mode === 'week') {
    const from: string = weekStart(shown, firstDay);
    return { from, to: addDays(from, 6) };
  }
  const from: string = weekStart(`${shown.slice(0, 8)}01`, firstDay);
  return { from, to: addDays(from, MONTH_GRID_DAYS - 1) };
}

/**
 * Function rescheduleChanges
 *
 * @description
 * The single-field write that gives a task a new due date, or null when it already has it. A
 * dated task sends the due date alone, so the gateway moves its start by the same days. An
 * undated task keeps its start unless it would come after the new due date, which the gateway
 * refuses (`422 task.start-date-invalid`): the start then moves to that day.
 *
 * @param {TaskSummary} task - The task, as shown.
 * @param {string} due - The new due date.
 * @returns {TaskFieldChanges | null} The write, or null for no change.
 */
export function rescheduleChanges(task: TaskSummary, due: string): TaskFieldChanges | null {
  if (task.due === due) return null;
  if (task.due !== null || task.start === null || task.start <= due) return { dueDate: due };
  return { dueDate: due, startDate: due };
}

/**
 * Function formatLongDay
 *
 * @description
 * A day as the mockup writes it in long form (`dueInfo(…).long`, the day menu's title): the
 * weekday, the day and the month, the year when it is not the current one, capitalized
 * (`Tuesday, November 24` in English, `Mardi 24 novembre` in French).
 *
 * @param {string} iso - Plain date.
 * @param {string} locale - Application locale.
 * @param {Date} [now] - Current instant, for the current year.
 * @returns {string} The formatted day.
 */
export function formatLongDay(iso: string, locale: string, now: Date = new Date()): string {
  const text: string = longDayText(iso, locale, now);
  return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
}

/**
 * Function rescheduledDueText
 *
 * @description
 * Second line of a rescheduled task's toast, the mockup's `Échéance : <dueInfo(…).long>.`:
 * `Due: Today, Monday, November 30.` for today, `Due: Friday, November 27 (late).` for a past
 * day of a task still open, otherwise `Due: Monday, November 30.`.
 *
 * @param {string} due - The new due date.
 * @param {TaskSummary} task - The task, for whether it is closed.
 * @param {string} locale - Application locale.
 * @param {Date} [now] - Current instant.
 * @returns {string} The text.
 */
export function rescheduledDueText(
  due: string,
  task: TaskSummary,
  locale: string,
  now: Date = new Date(),
): string {
  const today: string = todayIso(now);
  if (due === today) {
    const day: string = longDayText(due, locale, now);
    return $localize`:@@spaces.calendar.rescheduled-due-today:Due: Today, ${day}:date:.`;
  }
  const date: string = formatLongDay(due, locale, now);
  return due < today && !isClosedStatus(task.status)
    ? $localize`:@@spaces.calendar.rescheduled-due-late:Due: ${date}:date: (late).`
    : $localize`:@@spaces.calendar.rescheduled-due:Due: ${date}:date:.`;
}

/**
 * Function longDayText
 *
 * @description
 * The weekday, the day and the month (the year when it is not the current one), as the locale
 * writes them, uncapitalized in French (`lundi 30 novembre`).
 *
 * @param {string} iso - Plain date.
 * @param {string} locale - Application locale.
 * @param {Date} now - Current instant, for the current year.
 * @returns {string} The formatted day.
 */
function longDayText(iso: string, locale: string, now: Date): string {
  const date: Date = toLocalDate(iso);
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  }).format(date);
}
