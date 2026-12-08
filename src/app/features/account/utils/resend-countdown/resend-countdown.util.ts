import { DestroyRef, inject, signal, type Signal, type WritableSignal } from '@angular/core';

/**
 * Interface CountdownClock
 *
 * @description
 * A one-second clock for a countdown shown in a dialog. It ticks only between `start` and `stop`
 * (or the deadline `start` was given) and stops with the component that created it.
 */
export interface CountdownClock {
  // #region Properties
  /**
   * Property now
   *
   * @description
   * The time of the last tick, in milliseconds since the epoch.
   *
   * @type {Signal<number>}
   * @readonly
   */
  readonly now: Signal<number>;
  // #endregion

  // #region Methods
  /**
   * Method start
   *
   * @description
   * Reads the time now and ticks every second, replacing a running clock. With a deadline the
   * clock stops itself at the tick that reaches it.
   *
   * @param {number} [until] - The deadline, in milliseconds since the epoch.
   */
  start(until?: number): void;

  /**
   * Method stop
   *
   * @description
   * Stops ticking; `now` keeps its last value.
   */
  stop(): void;
  // #endregion
}

/**
 * Function secondsUntil
 *
 * @description
 * The whole seconds from `now` to `at`, rounded up so that a countdown reads `0:01` until the
 * last millisecond.
 *
 * @param {number | null} at - The target, in milliseconds since the epoch, or null for none.
 * @param {number} now - The time now, in milliseconds since the epoch.
 * @returns {number} The seconds left; 0 once `at` passed, was not given or is not a date.
 */
export function secondsUntil(at: number | null, now: number): number {
  if (at === null || !Number.isFinite(at)) return 0;
  return Math.max(0, Math.ceil((at - now) / 1000));
}

/**
 * Function formatCountdown
 *
 * @description
 * A wait in `m:ss`, as the mockup writes it (`0:27`).
 *
 * @param {number} seconds - Whole seconds left.
 * @returns {string} The wait.
 */
export function formatCountdown(seconds: number): string {
  return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * Function createCountdownClock
 *
 * @description
 * Creates the clock of a countdown. Call it in an injection context: the clock stops when the
 * component is destroyed.
 *
 * @returns {CountdownClock} The stopped clock.
 */
export function createCountdownClock(): CountdownClock {
  const now: WritableSignal<number> = signal(Date.now());
  let ticker: ReturnType<typeof setInterval> | null = null;

  const stop: () => void = (): void => {
    if (ticker !== null) clearInterval(ticker);
    ticker = null;
  };
  const start: (until?: number) => void = (until?: number): void => {
    stop();
    now.set(Date.now());
    if (until !== undefined && now() >= until) return;
    ticker = setInterval((): void => {
      now.set(Date.now());
      if (until !== undefined && now() >= until) stop();
    }, 1000);
  };

  inject(DestroyRef).onDestroy(stop);
  return { now: now.asReadonly(), start, stop };
}
