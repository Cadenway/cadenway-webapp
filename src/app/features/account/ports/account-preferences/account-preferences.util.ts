import { computed, inject, type Signal } from '@angular/core';

import type {
  DateFormatPreference,
  ListDensityPreference,
  WeekStartPreference,
} from '../../models/account-preferences/account-preferences.interface';
import type { AccountPreferencesPort } from './account-preferences-port.interface';
import { ACCOUNT_PREFERENCES } from './account-preferences.token';

/**
 * Type CalendarFirstDay
 *
 * @description
 * The first day of a week as `cw-calendar` and `cw-calendar-view` take it: Sunday (0) or
 * Monday (1).
 *
 * @type {0 | 1}
 */
export type CalendarFirstDay = 0 | 1;

/**
 * Constant ACCOUNT_DATE_PATTERNS
 *
 * @description
 * The `formatDate` pattern of each date format, as the mockup writes the 8 November 2026
 * (`DateFormat` of `auth.yaml`): `08/11/2026`, `8 Nov 2026` (`8 nov. 2026` in French) and
 * `2026-11-08`.
 *
 * @type {Readonly<Record<DateFormatPreference, string>>}
 */
export const ACCOUNT_DATE_PATTERNS: Readonly<Record<DateFormatPreference, string>> = {
  numeric: 'dd/MM/y',
  abbreviated: 'd MMM y',
  iso: 'y-MM-dd',
};

/**
 * Function accountDatePattern
 *
 * @description
 * The pattern a date is written with: the account's format once the account serves its
 * preferences, otherwise the screen's own pattern.
 *
 * @param {AccountPreferencesPort} port - The account's preferences.
 * @param {string} fallback - The screen's own pattern.
 * @returns {string} The pattern.
 */
export function accountDatePattern(port: AccountPreferencesPort, fallback: string): string {
  return port.supported() ? ACCOUNT_DATE_PATTERNS[port.preferences().dateFormat] : fallback;
}

/**
 * Function injectAccountDatePattern
 *
 * @description
 * The pattern dates are written with, following the account, for a screen whose own pattern is
 * `fallback`. Call it in an injection context.
 *
 * @param {string} fallback - The screen's own pattern.
 * @returns {Signal<string>} The pattern.
 */
export function injectAccountDatePattern(fallback: string): Signal<string> {
  const port: AccountPreferencesPort = inject(ACCOUNT_PREFERENCES);
  return computed((): string => accountDatePattern(port, fallback));
}

/**
 * Type WeekFirstDay
 *
 * @description
 * The day an account's weeks start on, as `Date.getDay()` numbers it: Sunday (0), Monday (1) or
 * Saturday (6).
 *
 * @type {0 | 1 | 6}
 */
export type WeekFirstDay = 0 | 1 | 6;

/**
 * Constant WEEK_FIRST_DAYS
 *
 * @description
 * The day number of each week start.
 *
 * @type {Readonly<Record<WeekStartPreference, WeekFirstDay>>}
 */
const WEEK_FIRST_DAYS: Readonly<Record<WeekStartPreference, WeekFirstDay>> = {
  sunday: 0,
  monday: 1,
  saturday: 6,
};

/**
 * Function weekFirstDay
 *
 * @description
 * The day an account's weeks start on, for the week computations the application owns.
 *
 * @param {WeekStartPreference} weekStart - The account's week start.
 * @returns {WeekFirstDay} Sunday (0), Monday (1) or Saturday (6).
 */
export function weekFirstDay(weekStart: WeekStartPreference): WeekFirstDay {
  return WEEK_FIRST_DAYS[weekStart];
}

/**
 * Function calendarFirstDay
 *
 * @description
 * The first day a calendar brick (`cw-calendar`, `cw-calendar-view`) starts its weeks on. Their
 * `weekStartsOn` takes Sunday (0) or Monday (1) only, so a `saturday` week start keeps their
 * Monday default rather than drawing a week the account did not choose: a known gap until
 * `@cadenway/ui` takes any day (`weekStartsOn` 0 to 6). The computations that must match a brick's
 * grid use this day, not `weekFirstDay`.
 *
 * @param {WeekStartPreference} weekStart - The account's week start.
 * @returns {CalendarFirstDay} Sunday (0) or Monday (1).
 */
export function calendarFirstDay(weekStart: WeekStartPreference): CalendarFirstDay {
  const day: WeekFirstDay = weekFirstDay(weekStart);
  return day === 0 ? 0 : 1;
}

/**
 * Function injectCalendarFirstDay
 *
 * @description
 * The first day of the calendars and date pickers, following the account: Monday until the
 * account serves its preferences. Call it in an injection context.
 *
 * @returns {Signal<CalendarFirstDay>} Sunday (0) or Monday (1).
 */
export function injectCalendarFirstDay(): Signal<CalendarFirstDay> {
  const port: AccountPreferencesPort = inject(ACCOUNT_PREFERENCES);
  return computed((): CalendarFirstDay =>
    port.supported() ? calendarFirstDay(port.preferences().weekStart) : 1,
  );
}

/**
 * Function injectListDensity
 *
 * @description
 * The row height of the List view and of the cards, following the account: `standard` until the
 * account serves its preferences. Call it in an injection context.
 *
 * @returns {Signal<ListDensityPreference>} The density.
 */
export function injectListDensity(): Signal<ListDensityPreference> {
  const port: AccountPreferencesPort = inject(ACCOUNT_PREFERENCES);
  return computed((): ListDensityPreference =>
    port.supported() ? port.preferences().listDensity : 'standard',
  );
}
