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
 * Function calendarFirstDay
 *
 * @description
 * The first day a calendar brick starts its weeks on. The bricks offer Sunday or Monday only, so
 * `saturday` starts on Monday, the contract's default.
 *
 * @param {WeekStartPreference} weekStart - The account's week start.
 * @returns {CalendarFirstDay} Sunday (0) or Monday (1).
 */
export function calendarFirstDay(weekStart: WeekStartPreference): CalendarFirstDay {
  return weekStart === 'sunday' ? 0 : 1;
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
