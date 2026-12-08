import { firstValueFrom, fromEvent, map, Observable, takeUntil, throwError, timeout } from 'rxjs';

import { WriteOutcomeUnknownError } from './write-outcome-unknown.error';

/**
 * Constant SESSION_LOCK
 *
 * @description
 * Shared by all cooperating tabs using the browser's session cookie.
 *
 * @type {string}
 */
const SESSION_LOCK: string = 'cadenway-gateway-session';

/**
 * Constant SESSION_READ_BOUND_MS
 *
 * @description
 * How long a shared operation may hold the session lock, in milliseconds.
 *
 * @type {number}
 */
export const SESSION_READ_BOUND_MS: number = 8_000;

/**
 * Constant SESSION_WRITE_BOUND_MS
 *
 * @description
 * How long an exclusive operation may hold the session lock, in milliseconds. A write the gateway
 * answers normally settles in well under a second, and an account write runs after an account
 * check bounded to 8 s (`SessionAccount`): 20 s leaves such a check and a slow write room, while
 * a gateway connection that stays open without answering blocks sign-in, sign-out and the other
 * tabs' writes for 20 s at most. A keyed organization creation passes its own longer bound
 * (`OrganizationApi.sendCreationChecked`, 29 s: its session read, then its creation).
 *
 * @type {number}
 */
export const SESSION_WRITE_BOUND_MS: number = 20_000;

/**
 * Function withSessionLock
 *
 * @description
 * Coordinates cookie changes and dependent requests across tabs. Shared reads can run together;
 * an exclusive operation runs alone. Every operation is bounded once the lock is granted (by
 * default `SESSION_READ_BOUND_MS` for a shared one, `SESSION_WRITE_BOUND_MS` for an exclusive one):
 * past its bound its subscription is cancelled (an HTTP request is aborted), the signal given to
 * the operation aborts and the lock is released. A shared operation then fails with rxjs's
 * `TimeoutError`; an exclusive one with `WriteOutcomeUnknownError`, since the gateway may still
 * apply what it received. A shared read also ends when its subscriber unsubscribes; a dispatched
 * exclusive operation keeps its lock until it settles or its bound expires, even if the initiating
 * view unsubscribes. An operation built from promises observes the signal (`underLock`), so
 * nothing runs outside the lock once it is released. `expired` runs when an exclusive operation's
 * bound expires, while the lock is still held and whether or not anyone still subscribes, so what
 * it records is in place before another tab can take the lock.
 *
 * @template T
 * @param {(signal: AbortSignal) => Observable<T>} operation - The single-response operation under
 * the lock, given a signal that aborts when the lock is released or the bound expires.
 * @param {LockMode} mode - Shared for cancellable reads, exclusive for cookie changes and writes.
 * @param {number} [boundMs] - How long the operation may hold the lock, in milliseconds.
 * @param {() => void} [expired] - Runs under the lock when an exclusive operation's bound expires;
 * a failure it throws is ignored.
 * @returns {Observable<T>} The response, or an error when browser coordination is unavailable or
 * the bound expired.
 */
export function withSessionLock<T>(
  operation: (signal: AbortSignal) => Observable<T>,
  mode: LockMode = 'exclusive',
  boundMs: number = mode === 'shared' ? SESSION_READ_BOUND_MS : SESSION_WRITE_BOUND_MS,
  expired?: () => void,
): Observable<T> {
  return new Observable<T>((subscriber) => {
    const environment: { navigator?: { locks?: LockManager } } = globalThis;
    const locks: LockManager | undefined = environment.navigator?.locks;
    if (!locks) {
      subscriber.error(new Error('Browser session coordination is unavailable.'));
      return;
    }

    // Withdraws a lock request still waiting when the subscriber leaves.
    const request: AbortController = new AbortController();
    // Ends the operation: when the lock is released, when the bound expires, and for a shared
    // read when the subscriber leaves.
    const held: AbortController = new AbortController();
    void locks
      .request(SESSION_LOCK, { mode, signal: request.signal }, async () => {
        if (request.signal.aborted) return;
        try {
          const response: Observable<T> = operation(held.signal).pipe(
            takeUntil(fromEvent(held.signal, 'abort')),
          );
          const result: T = await firstValueFrom(
            mode === 'shared'
              ? response.pipe(timeout({ first: boundMs }))
              : response.pipe(
                  timeout({
                    first: boundMs,
                    with: () => throwError(() => new WriteOutcomeUnknownError(boundMs)),
                  }),
                ),
          );
          subscriber.next(result);
          subscriber.complete();
        } catch (error: unknown) {
          if (error instanceof WriteOutcomeUnknownError) {
            try {
              expired?.();
            } catch {
              // A failing record must not keep the lock nor hide the expiry.
            }
          }
          held.abort(error);
          throw error;
        } finally {
          held.abort();
        }
      })
      .catch((error: unknown) => {
        subscriber.error(error);
      });

    return () => {
      request.abort();
      if (mode === 'shared') held.abort();
    };
  });
}

/**
 * Function underLock
 *
 * @description
 * Awaits a single-answer observable inside a `withSessionLock` operation, or any operation a
 * signal ends: once the signal aborts, the observable is unsubscribed (an HTTP request is
 * cancelled) and the promise rejects with the signal's reason. An operation built from promises
 * sends its requests through it so none outlives the lock.
 *
 * @template T
 * @param {Observable<T>} request - The observable.
 * @param {AbortSignal} signal - The signal that ends it, such as the one `withSessionLock` gives.
 * @returns {Promise<T>} The answer.
 * @throws {unknown} The signal's reason once it aborted.
 */
export async function underLock<T>(request: Observable<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  return firstValueFrom(
    request.pipe(
      takeUntil(
        fromEvent(signal, 'abort').pipe(
          map((): never => {
            throw signal.reason;
          }),
        ),
      ),
    ),
  );
}
