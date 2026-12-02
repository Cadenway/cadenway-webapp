import { InjectionToken } from '@angular/core';

/**
 * Constant PROVIDERS_RETRY_DELAY_MS
 *
 * @description
 * How long the sign-in screen waits, in milliseconds, before reading the configured providers a
 * second time after a failed read, so a passing failure never hides the provider buttons.
 *
 * @type {number}
 */
export const PROVIDERS_RETRY_DELAY_MS: number = 2_000;

/**
 * Constant PROVIDERS_RETRY_DELAY
 *
 * @description
 * The delay `LoginPage` waits before its automatic second read of the configured providers;
 * specs provide a shorter one.
 *
 * @type {InjectionToken<number>}
 */
export const PROVIDERS_RETRY_DELAY: InjectionToken<number> = new InjectionToken<number>(
  'PROVIDERS_RETRY_DELAY',
  { factory: (): number => PROVIDERS_RETRY_DELAY_MS },
);

/**
 * Constant PROVIDERS_READ_TIMEOUT_MS
 *
 * @description
 * How long, in milliseconds, the sign-in screen waits for one read of the configured providers
 * before it cancels the request and counts the read as failed, so a stalled request never hides
 * the provider buttons without `Retry`.
 *
 * @type {number}
 */
export const PROVIDERS_READ_TIMEOUT_MS: number = 8_000;

/**
 * Constant PROVIDERS_READ_TIMEOUT
 *
 * @description
 * The bound of each read of the configured providers by `LoginPage`; specs provide a shorter one.
 *
 * @type {InjectionToken<number>}
 */
export const PROVIDERS_READ_TIMEOUT: InjectionToken<number> = new InjectionToken<number>(
  'PROVIDERS_READ_TIMEOUT',
  { factory: (): number => PROVIDERS_READ_TIMEOUT_MS },
);
