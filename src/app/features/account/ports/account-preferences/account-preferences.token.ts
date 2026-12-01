import { InjectionToken } from '@angular/core';

import type { AccountPreferencesPort } from './account-preferences-port.interface';

/**
 * Constant ACCOUNT_PREFERENCES
 *
 * @description
 * The account's preferences, provided on `/:org` by `provideAccountPreferences()`.
 *
 * @type {InjectionToken<AccountPreferencesPort>}
 */
export const ACCOUNT_PREFERENCES: InjectionToken<AccountPreferencesPort> =
  new InjectionToken<AccountPreferencesPort>('ACCOUNT_PREFERENCES');
