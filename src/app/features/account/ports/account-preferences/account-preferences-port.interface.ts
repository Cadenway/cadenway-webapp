import type { Signal } from '@angular/core';

import type { AccountPreferences } from '../../models/account-preferences/account-preferences.interface';

/**
 * Interface AccountPreferencesPort
 *
 * @description
 * The account's preferences as the rest of the application applies them: date format, week
 * start, list density, reduced motion and single-key shortcuts. While they are unknown, or the
 * server does not serve them yet, it holds the contract's defaults (`numeric`, `monday`,
 * `standard`, `false`, `true`). A pick shows here at once and goes back when it is not saved.
 */
export interface AccountPreferencesPort {
  // #region Properties
  /**
   * Property preferences
   *
   * @description
   * The preferences to apply.
   *
   * @type {Signal<AccountPreferences>}
   * @readonly
   */
  readonly preferences: Signal<AccountPreferences>;
  // #endregion
}
