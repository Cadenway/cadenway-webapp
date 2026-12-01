/**
 * Type DateFormatPreference
 *
 * @description
 * "Date format" of the account (`DateFormat` of `auth.yaml`), as the mockup shows the 8 November
 * 2026: `numeric` (`08/11/2026`, day, month and year), `abbreviated` (`8 Nov 2026`) or `iso`
 * (`2026-11-08`).
 *
 * @type {'numeric' | 'abbreviated' | 'iso'}
 */
export type DateFormatPreference = 'numeric' | 'abbreviated' | 'iso';

/**
 * Type WeekStartPreference
 *
 * @description
 * "Week start" of the account (`WeekStart` of `auth.yaml`): the first day of calendars, date
 * pickers and week groupings.
 *
 * @type {'monday' | 'sunday' | 'saturday'}
 */
export type WeekStartPreference = 'monday' | 'sunday' | 'saturday';

/**
 * Type ListDensityPreference
 *
 * @description
 * "List density" of the account (`ListDensity` of `auth.yaml`): the row height of the List view
 * and of the cards.
 *
 * @type {'compact' | 'standard' | 'comfortable'}
 */
export type ListDensityPreference = 'compact' | 'standard' | 'comfortable';

/**
 * Interface AccountPreferences
 *
 * @description
 * The preferences of Account › Preferences that follow the account on every device. The theme is
 * not one of them: it stays per device (`core/theme`).
 */
export interface AccountPreferences {
  // #region Properties
  /**
   * Property dateFormat
   *
   * @description
   * How dates are written.
   *
   * @type {DateFormatPreference}
   * @readonly
   */
  readonly dateFormat: DateFormatPreference;

  /**
   * Property weekStart
   *
   * @description
   * The first day of the week.
   *
   * @type {WeekStartPreference}
   * @readonly
   */
  readonly weekStart: WeekStartPreference;

  /**
   * Property listDensity
   *
   * @description
   * The row height of the List view and of the cards.
   *
   * @type {ListDensityPreference}
   * @readonly
   */
  readonly listDensity: ListDensityPreference;

  /**
   * Property reducedMotion
   *
   * @description
   * True turns off the ripples, fades and slides whatever the system's setting; false follows the
   * device.
   *
   * @type {boolean}
   * @readonly
   */
  readonly reducedMotion: boolean;

  /**
   * Property singleKeyShortcuts
   *
   * @description
   * True turns on the shortcuts without a modifier key (`C`, `G` then `I`); false leaves only the
   * shortcuts with a modifier.
   *
   * @type {boolean}
   * @readonly
   */
  readonly singleKeyShortcuts: boolean;
  // #endregion
}

/**
 * Type AccountPreferenceKey
 *
 * @description
 * The name of one preference.
 *
 * @type {keyof AccountPreferences}
 */
export type AccountPreferenceKey = keyof AccountPreferences;

/**
 * Type AccountPreferenceChange
 *
 * @description
 * One preference and the value the person picked for it: each control saves alone.
 *
 * @type {{ [K in AccountPreferenceKey]: { readonly key: K; readonly value: AccountPreferences[K] } }[AccountPreferenceKey]}
 */
export type AccountPreferenceChange = {
  [K in AccountPreferenceKey]: { readonly key: K; readonly value: AccountPreferences[K] };
}[AccountPreferenceKey];

/**
 * Interface AccountPreferencesSettings
 *
 * @description
 * The preferences of an account as one read or one answer of the gateway gives them, with the
 * account version changes are sent against.
 */
export interface AccountPreferencesSettings {
  // #region Properties
  /**
   * Property preferences
   *
   * @description
   * The five preferences, or null when the answer lacks any of them: a gateway or
   * identity-service older than `@cadenway/contracts` 0.50.0 neither returns nor saves them, so
   * the section does not offer them (`updateCurrentUser` of `auth.yaml`).
   *
   * @type {AccountPreferences | null}
   * @readonly
   */
  readonly preferences: AccountPreferences | null;

  /**
   * Property version
   *
   * @description
   * Version of the account (its `ETag`), sent as `If-Match` with a change.
   *
   * @type {number}
   * @readonly
   */
  readonly version: number;
  // #endregion
}

/**
 * Interface AccountPreferencesWrite
 *
 * @description
 * The answer to one preference change.
 */
export interface AccountPreferencesWrite {
  // #region Properties
  /**
   * Property settings
   *
   * @description
   * The account the gateway answered.
   *
   * @type {AccountPreferencesSettings}
   * @readonly
   */
  readonly settings: AccountPreferencesSettings;

  /**
   * Property saved
   *
   * @description
   * Whether the answer carries the preference with the value sent. A server that cannot save
   * preferences answers `200` without them, so an answer lacking it or carrying another value
   * means the change was not saved.
   *
   * @type {boolean}
   * @readonly
   */
  readonly saved: boolean;
  // #endregion
}

/**
 * Constant DEFAULT_ACCOUNT_PREFERENCES
 *
 * @description
 * The contract's defaults (`CurrentUser` of `auth.yaml`), applied while the account's
 * preferences are unknown or not served.
 *
 * @type {AccountPreferences}
 */
export const DEFAULT_ACCOUNT_PREFERENCES: AccountPreferences = {
  dateFormat: 'numeric',
  weekStart: 'monday',
  listDensity: 'standard',
  reducedMotion: false,
  singleKeyShortcuts: true,
};
