import type { CurrentUser } from '@cadenway/api-client';

import {
  type AccountPreferenceChange,
  type AccountPreferences,
  type AccountPreferencesSettings,
  type DateFormatPreference,
  DEFAULT_ACCOUNT_PREFERENCES,
  type ListDensityPreference,
  type WeekStartPreference,
} from '../../../models/account-preferences/account-preferences.interface';

/**
 * Constant DATE_FORMATS
 *
 * @description
 * The date formats this version knows (`DateFormat` of `auth.yaml`, an extensible enumeration).
 *
 * @type {readonly DateFormatPreference[]}
 */
const DATE_FORMATS: readonly DateFormatPreference[] = ['numeric', 'abbreviated', 'iso'];

/**
 * Constant WEEK_STARTS
 *
 * @description
 * The week starts this version knows (`WeekStart` of `auth.yaml`, an extensible enumeration).
 *
 * @type {readonly WeekStartPreference[]}
 */
const WEEK_STARTS: readonly WeekStartPreference[] = ['monday', 'sunday', 'saturday'];

/**
 * Constant LIST_DENSITIES
 *
 * @description
 * The list densities this version knows (`ListDensity` of `auth.yaml`, an extensible
 * enumeration).
 *
 * @type {readonly ListDensityPreference[]}
 */
const LIST_DENSITIES: readonly ListDensityPreference[] = ['compact', 'standard', 'comfortable'];

/**
 * Function known
 *
 * @description
 * Reads a value of an extensible enumeration: a value this version does not know reads as the
 * contract's fallback.
 *
 * @param {readonly T[]} values - The values this version knows.
 * @param {string} value - The value the gateway answered.
 * @param {T} fallback - The value an unknown one reads as.
 * @returns {T} The known value, or the fallback.
 */
function known<T extends string>(values: readonly T[], value: string, fallback: T): T {
  return values.find((candidate: T): boolean => candidate === value) ?? fallback;
}

/**
 * Function toAccountPreferencesSettings
 *
 * @description
 * Maps the current user to the preferences the section shows. The account carries the five
 * preferences only once the gateway and identity-service run `@cadenway/contracts` 0.50.0; when
 * any is missing the server cannot save them either, so `preferences` is null and the section
 * does not offer them. A format, day or density a later version adds reads as the contract's
 * default (`numeric`, `monday`, `standard`).
 *
 * @param {CurrentUser} dto - The current user as the gateway answers it.
 * @returns {AccountPreferencesSettings} The preferences, or null, and the account version.
 */
export function toAccountPreferencesSettings(dto: CurrentUser): AccountPreferencesSettings {
  const dateFormat: string | undefined = dto.dateFormat;
  const weekStart: string | undefined = dto.weekStart;
  const listDensity: string | undefined = dto.listDensity;
  const reducedMotion: boolean | undefined = dto.reducedMotion;
  const singleKeyShortcuts: boolean | undefined = dto.singleKeyShortcuts;
  if (
    typeof dateFormat !== 'string' ||
    typeof weekStart !== 'string' ||
    typeof listDensity !== 'string' ||
    typeof reducedMotion !== 'boolean' ||
    typeof singleKeyShortcuts !== 'boolean'
  ) {
    return { preferences: null, version: dto.version };
  }
  const preferences: AccountPreferences = {
    dateFormat: known(DATE_FORMATS, dateFormat, DEFAULT_ACCOUNT_PREFERENCES.dateFormat),
    weekStart: known(WEEK_STARTS, weekStart, DEFAULT_ACCOUNT_PREFERENCES.weekStart),
    listDensity: known(LIST_DENSITIES, listDensity, DEFAULT_ACCOUNT_PREFERENCES.listDensity),
    reducedMotion,
    singleKeyShortcuts,
  };
  return { preferences, version: dto.version };
}

/**
 * Function holdsPreference
 *
 * @description
 * Whether an answer of the gateway carries the preference with the value sent, compared on the
 * raw answer so that an unknown value (read as the default) never counts as the default saved.
 *
 * @param {CurrentUser} dto - The current user as the gateway answers it.
 * @param {AccountPreferenceChange} change - The preference sent and its value.
 * @returns {boolean} Whether the answer holds the change.
 */
export function holdsPreference(dto: CurrentUser, change: AccountPreferenceChange): boolean {
  return toAccountPreferencesSettings(dto).preferences !== null && dto[change.key] === change.value;
}
