import {
  inject,
  type EnvironmentProviders,
  provideEnvironmentInitializer,
  type Provider,
} from '@angular/core';

import { ACCOUNT_PREFERENCES } from '../../ports/account-preferences/account-preferences.token';
import { AccountPreferencesStore } from '../../state/account-preferences/account-preferences.store';

/**
 * Function provideAccountPreferences
 *
 * @description
 * Provides `AccountPreferencesStore`, binds `ACCOUNT_PREFERENCES` to it and creates it with the
 * route's injector. Workspace calls it on the `/:org` route, after the workspace context, so every
 * organization of the session shares one copy, and the account's preferences are read and the
 * single-key shortcuts applied when the workspace starts, before any page reads the store. The
 * store waits for the workspace resolver to commit the person before it reads.
 *
 * @returns {(Provider | EnvironmentProviders)[]} The providers of the account's preferences.
 */
export function provideAccountPreferences(): (Provider | EnvironmentProviders)[] {
  return [
    AccountPreferencesStore,
    { provide: ACCOUNT_PREFERENCES, useExisting: AccountPreferencesStore },
    provideEnvironmentInitializer((): void => {
      inject(AccountPreferencesStore);
    }),
  ];
}
