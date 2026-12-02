/**
 * Constant SESSION_UNCERTAIN_KEY
 *
 * @description
 * `localStorage` key of the cross-tab session uncertainty marker: the time, in milliseconds since
 * the epoch, until which an exclusive session mutation whose outcome is unknown may still be
 * committed by the gateway. `localStorage` is shared by the tabs of the browser.
 *
 * @type {string}
 */
const SESSION_UNCERTAIN_KEY: string = 'cadenway-session-uncertain';

/**
 * Constant SESSION_UNCERTAINTY_MS
 *
 * @description
 * How long a session mutation without an answer keeps the next ones fenced, in milliseconds:
 * past it a gateway that has not committed the mutation is not expected to.
 *
 * @type {number}
 */
export const SESSION_UNCERTAINTY_MS: number = 60_000;

/**
 * Function storage
 *
 * @description
 * The browser's `localStorage`, or null where it is missing or refused.
 *
 * @returns {Storage | null} The storage.
 */
function storage(): Storage | null {
  try {
    const environment: { localStorage?: Storage } = globalThis;
    return environment.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Function markSessionUncertain
 *
 * @description
 * Records, for every tab, that an exclusive session mutation got no answer and may still be
 * committed, for `SESSION_UNCERTAINTY_MS`. Without storage nothing is recorded.
 *
 * @param {number} [now] - The current time, in milliseconds since the epoch.
 */
export function markSessionUncertain(now: number = Date.now()): void {
  try {
    storage()?.setItem(SESSION_UNCERTAIN_KEY, String(now + SESSION_UNCERTAINTY_MS));
  } catch {
    return;
  }
}

/**
 * Function clearSessionUncertainty
 *
 * @description
 * Forgets the marker once a read of the session settled what the session holds.
 */
export function clearSessionUncertainty(): void {
  try {
    storage()?.removeItem(SESSION_UNCERTAIN_KEY);
  } catch {
    return;
  }
}

/**
 * Function isSessionUncertain
 *
 * @description
 * Whether a marker recorded by any tab is still running. An expired or unreadable marker is
 * forgotten.
 *
 * @param {number} [now] - The current time, in milliseconds since the epoch.
 * @returns {boolean} Whether the next session mutation must read the session first.
 */
export function isSessionUncertain(now: number = Date.now()): boolean {
  let until: number;
  try {
    until = Number(storage()?.getItem(SESSION_UNCERTAIN_KEY) ?? Number.NaN);
  } catch {
    return false;
  }
  if (Number.isFinite(until) && until > now && until <= now + SESSION_UNCERTAINTY_MS) return true;
  if (!Number.isNaN(until)) clearSessionUncertainty();
  return false;
}
