import { InjectionToken, signal } from '@angular/core';

import { DEFAULT_ACCOUNT_PREFERENCES } from '../../models/account-preferences/account-preferences.interface';
import type { AccountPreferencesPort } from './account-preferences-port.interface';

/**
 * Constant ACCOUNT_PREFERENCES
 *
 * @description
 * The account's preferences, provided on `/:org` by `provideAccountPreferences()`. Outside that
 * route (the sign-in screens, specs of a single screen) the token's own factory answers the
 * defaults, not supported, so every consumer keeps its own presentation there.
 *
 * @type {InjectionToken<AccountPreferencesPort>}
 */
export const ACCOUNT_PREFERENCES: InjectionToken<AccountPreferencesPort> =
  new InjectionToken<AccountPreferencesPort>('ACCOUNT_PREFERENCES', {
    factory: (): AccountPreferencesPort => ({
      preferences: signal(DEFAULT_ACCOUNT_PREFERENCES).asReadonly(),
      supported: signal(false).asReadonly(),
    }),
  });
