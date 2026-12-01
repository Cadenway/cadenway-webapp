import { InjectionToken } from '@angular/core';

/**
 * Constant ACCOUNT_PREFERENCES_SETTLE_DELAYS_MS
 *
 * @description
 * Waits, in milliseconds, before each further read settling a preference change whose outcome is
 * unknown: the account is read at once, then 2, 4 and 8 s later, as the status message settles a
 * write (`STATUS_MESSAGE_SETTLE_DELAYS_MS`). The change is never sent again; each read can only
 * confirm it. Specs provide shorter ones.
 *
 * @type {InjectionToken<readonly number[]>}
 */
export const ACCOUNT_PREFERENCES_SETTLE_DELAYS_MS: InjectionToken<readonly number[]> =
  new InjectionToken<readonly number[]>('ACCOUNT_PREFERENCES_SETTLE_DELAYS_MS', {
    factory: (): readonly number[] => [2_000, 4_000, 8_000],
  });
