import { InjectionToken } from '@angular/core';

/**
 * Constant COLLEAGUE_STATUS_RETRY_DELAYS_MS
 *
 * @description
 * Waits, in milliseconds, before each further read of a member a status message notice named,
 * while that read failed or answered below the version noticed: 2, 4 then 8 s, 14 s in all, as
 * Members settles an invitation (`INVITATION_SETTLE_DELAYS_MS`). After the last one the store
 * waits for the next notice, merge or reconnect. Specs provide shorter ones.
 *
 * @type {InjectionToken<readonly number[]>}
 */
export const COLLEAGUE_STATUS_RETRY_DELAYS_MS: InjectionToken<readonly number[]> =
  new InjectionToken<readonly number[]>('COLLEAGUE_STATUS_RETRY_DELAYS_MS', {
    factory: (): readonly number[] => [2_000, 4_000, 8_000],
  });
