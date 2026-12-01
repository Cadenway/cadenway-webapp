import type {
  DateFormatPreference,
  ListDensityPreference,
  WeekStartPreference,
} from '../../models/account-preferences/account-preferences.interface';

/**
 * Interface AccountPreferenceOption
 *
 * @description
 * One choice of a preference control, with its label.
 */
export interface AccountPreferenceOption<T extends string> {
  // #region Properties
  /**
   * Property value
   *
   * @description
   * The value the choice saves.
   *
   * @type {T}
   * @readonly
   */
  readonly value: T;

  /**
   * Property label
   *
   * @description
   * What the control shows for it.
   *
   * @type {string}
   * @readonly
   */
  readonly label: string;
  // #endregion
}

/**
 * Constant DATE_FORMAT_OPTIONS
 *
 * @description
 * The `Date format` choices in the mockup's order, each written as the 8 November 2026 reads in it
 * (`Compte.dc.html` line 820).
 *
 * @type {readonly AccountPreferenceOption<DateFormatPreference>[]}
 */
export const DATE_FORMAT_OPTIONS: readonly AccountPreferenceOption<DateFormatPreference>[] = [
  { value: 'numeric', label: $localize`:@@account.preferences.date-numeric:08/11/2026` },
  { value: 'abbreviated', label: $localize`:@@account.preferences.date-abbreviated:8 Nov 2026` },
  { value: 'iso', label: $localize`:@@account.preferences.date-iso:2026-11-08` },
];

/**
 * Constant WEEK_START_OPTIONS
 *
 * @description
 * The `Week start` choices in the mockup's order (`Compte.dc.html` line 821).
 *
 * @type {readonly AccountPreferenceOption<WeekStartPreference>[]}
 */
export const WEEK_START_OPTIONS: readonly AccountPreferenceOption<WeekStartPreference>[] = [
  { value: 'monday', label: $localize`:@@account.preferences.week-monday:Monday` },
  { value: 'sunday', label: $localize`:@@account.preferences.week-sunday:Sunday` },
  { value: 'saturday', label: $localize`:@@account.preferences.week-saturday:Saturday` },
];

/**
 * Constant LIST_DENSITY_OPTIONS
 *
 * @description
 * The `List density` choices in the mockup's order (`Compte.dc.html` line 1678).
 *
 * @type {readonly AccountPreferenceOption<ListDensityPreference>[]}
 */
export const LIST_DENSITY_OPTIONS: readonly AccountPreferenceOption<ListDensityPreference>[] = [
  { value: 'compact', label: $localize`:@@account.preferences.density-compact:Compact` },
  { value: 'standard', label: $localize`:@@account.preferences.density-standard:Standard` },
  {
    value: 'comfortable',
    label: $localize`:@@account.preferences.density-comfortable:Comfortable`,
  },
];
