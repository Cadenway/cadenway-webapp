import { InjectionToken } from '@angular/core';

/**
 * Constant STATUS_MESSAGE_SETTLE_DELAYS_MS
 *
 * @description
 * Waits, in milliseconds, before each further read settling a save or a clear whose outcome is
 * unknown: the message is read at once, then 2, 4 and 8 s later, 14 s in all, as Members settles
 * an invitation (`INVITATION_SETTLE_DELAYS_MS`). A write is never sent again; each read can only
 * confirm it. Specs provide shorter ones.
 *
 * @type {InjectionToken<readonly number[]>}
 */
export const STATUS_MESSAGE_SETTLE_DELAYS_MS: InjectionToken<readonly number[]> =
  new InjectionToken<readonly number[]>('STATUS_MESSAGE_SETTLE_DELAYS_MS', {
    factory: (): readonly number[] => [2_000, 4_000, 8_000],
  });
