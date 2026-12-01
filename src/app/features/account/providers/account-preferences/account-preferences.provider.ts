import type { Provider } from '@angular/core';

import { ACCOUNT_PREFERENCES } from '../../ports/account-preferences/account-preferences.token';
import { AccountPreferencesStore } from '../../state/account-preferences/account-preferences.store';

/**
 * Function provideAccountPreferences
 *
 * @description
 * Provides `AccountPreferencesStore` and binds `ACCOUNT_PREFERENCES` to it. Workspace calls it on
 * the `/:org` route, after the workspace context, so every organization of the session shares one
 * copy and the single-key shortcuts follow the account as soon as it is read.
 *
 * @returns {Provider[]} The providers of the account's preferences.
 */
export function provideAccountPreferences(): Provider[] {
  return [
    AccountPreferencesStore,
    { provide: ACCOUNT_PREFERENCES, useExisting: AccountPreferencesStore },
  ];
}
