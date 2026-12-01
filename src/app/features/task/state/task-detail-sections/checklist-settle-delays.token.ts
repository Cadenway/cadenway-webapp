import { InjectionToken } from '@angular/core';

/**
 * Constant CHECKLIST_SETTLE_DELAYS_MS
 *
 * @description
 * Waits, in milliseconds, before each further read settling a checklist removal whose answer was
 * lost: the task is read at once, then 2, 4 and 8 s later, as a row write settles
 * (`ROW_RECONCILE_DELAYS_MS`). The removal is never sent again; a read can only confirm it.
 *
 * @type {InjectionToken<readonly number[]>}
 */
export const CHECKLIST_SETTLE_DELAYS_MS: InjectionToken<readonly number[]> = new InjectionToken<
  readonly number[]
>('CHECKLIST_SETTLE_DELAYS_MS', { factory: (): readonly number[] => [2_000, 4_000, 8_000] });
