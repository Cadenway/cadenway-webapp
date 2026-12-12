import { InjectionToken } from '@angular/core';

/**
 * Type DesktopRedeemWait
 *
 * @description
 * Waits before a redemption is sent again.
 *
 * @type {(milliseconds: number) => Promise<void>}
 */
export type DesktopRedeemWait = (milliseconds: number) => Promise<void>;

/**
 * Constant DESKTOP_REDEEM_WAIT
 *
 * @description
 * How the completion page waits out a `429 rate-limit.exceeded` before it sends the same code and
 * verifier again: a timer. Specs replace it so that they do not wait.
 *
 * @type {InjectionToken<DesktopRedeemWait>}
 */
export const DESKTOP_REDEEM_WAIT: InjectionToken<DesktopRedeemWait> =
  new InjectionToken<DesktopRedeemWait>('DESKTOP_REDEEM_WAIT', {
    providedIn: 'root',
    factory:
      (): DesktopRedeemWait =>
      (milliseconds: number): Promise<void> =>
        new Promise<void>((resolve: () => void) => {
          setTimeout(resolve, milliseconds);
        }),
  });
