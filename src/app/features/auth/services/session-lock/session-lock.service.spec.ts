import {
  firstValueFrom,
  NEVER,
  Observable,
  of,
  type Subscription,
  Subject,
  TimeoutError,
} from 'rxjs';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import { SESSION_WRITE_BOUND_MS, underLock, withSessionLock } from './session-lock.service';
import { WriteOutcomeUnknownError } from './write-outcome-unknown.error';

/**
 * Function stubLocks
 *
 * @description
 * Installs a Web Locks double that grants one request at a time, in order, and withdraws a waiting
 * request whose signal aborts, as the browser does for an exclusive lock.
 *
 * @returns {Mock} The `request` double.
 */
function stubLocks(): Mock {
  let queue: Promise<unknown> = Promise.resolve();
  const request: Mock = vi.fn(
    (_name: string, options: LockOptions, run: () => Promise<void>): Promise<void> => {
      const granted: Promise<void> = queue.then(() => {
        if (options.signal?.aborted) throw new DOMException('Withdrawn.', 'AbortError');
        return run();
      });
      queue = granted.catch((): undefined => undefined);
      return granted;
    },
  );
  vi.stubGlobal('navigator', { locks: { request } });
  return request;
}

/**
 * Function stalled
 *
 * @description
 * An operation that never answers, like a gateway connection that stays open, recording its
 * cancellation and the signal it was given.
 *
 * @returns {{ operation: (signal: AbortSignal) => Observable<string>; cancelled: Mock; signal: () => AbortSignal | null }}
 * The operation, its teardown and the signal it received.
 */
function stalled(): {
  operation: (signal: AbortSignal) => Observable<string>;
  cancelled: Mock;
  signal: () => AbortSignal | null;
} {
  const cancelled: Mock = vi.fn();
  let given: AbortSignal | null = null;
  return {
    operation: (signal: AbortSignal): Observable<string> => {
      given = signal;
      return new Observable<string>(() => cancelled);
    },
    cancelled,
    signal: (): AbortSignal | null => given,
  };
}

describe('withSessionLock', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('runs the operation under the exclusive session lock by default', async () => {
    const request: Mock = vi.fn(
      (_name: string, _options: LockOptions, run: () => Promise<void>): Promise<void> => run(),
    );
    vi.stubGlobal('navigator', { locks: { request } });

    await expect(firstValueFrom(withSessionLock(() => of('done')))).resolves.toBe('done');
    expect(request).toHaveBeenCalledWith(
      'cadenway-gateway-session',
      expect.objectContaining({ mode: 'exclusive' }),
      expect.any(Function),
    );
  });

  it('fails without sending anything when the browser has no Web Locks', async () => {
    vi.stubGlobal('navigator', {});
    const operation: Mock<() => Observable<string>> = vi.fn(() => of('done'));

    await expect(firstValueFrom(withSessionLock(operation))).rejects.toThrow();
    expect(operation).not.toHaveBeenCalled();
  });

  it('cancels a stalled exclusive operation at its bound, releases the lock and runs the next one', async () => {
    vi.useFakeTimers();
    stubLocks();
    const first: ReturnType<typeof stalled> = stalled();
    const write: Promise<string> = firstValueFrom(
      withSessionLock(first.operation, 'exclusive', 1_000),
    );
    const outcome: Promise<unknown> = write.catch((error: unknown) => error);
    const next: Promise<string> = firstValueFrom(withSessionLock(() => of('signed out')));

    await vi.advanceTimersByTimeAsync(999);
    expect(first.cancelled).not.toHaveBeenCalled();
    expect(first.signal()?.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    const error: unknown = await outcome;
    expect(error).toBeInstanceOf(WriteOutcomeUnknownError);
    expect(first.cancelled).toHaveBeenCalledTimes(1);
    expect(first.signal()?.aborted).toBe(true);
    expect(first.signal()?.reason).toBe(error);
    await expect(next).resolves.toBe('signed out');
  });

  it('bounds an exclusive operation to SESSION_WRITE_BOUND_MS by default', async () => {
    vi.useFakeTimers();
    stubLocks();
    const outcome: Promise<unknown> = firstValueFrom(withSessionLock(() => NEVER)).catch(
      (error: unknown) => error,
    );
    const settled: Mock = vi.fn();
    void outcome.then(settled);

    await vi.advanceTimersByTimeAsync(SESSION_WRITE_BOUND_MS - 1);
    expect(settled).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(await outcome).toBeInstanceOf(WriteOutcomeUnknownError);
  });

  it('keeps a stalled shared read failing with a timeout after 8 s', async () => {
    vi.useFakeTimers();
    stubLocks();
    const read: ReturnType<typeof stalled> = stalled();
    const outcome: Promise<unknown> = firstValueFrom(
      withSessionLock(read.operation, 'shared'),
    ).catch((error: unknown) => error);

    await vi.advanceTimersByTimeAsync(8_000);
    expect(await outcome).toBeInstanceOf(TimeoutError);
    expect(read.cancelled).toHaveBeenCalledTimes(1);
  });

  it('keeps a dispatched exclusive operation running when its subscriber leaves', async () => {
    vi.useFakeTimers();
    stubLocks();
    const answer: Subject<string> = new Subject<string>();
    let given: AbortSignal | null = null;
    const subscription: Subscription = withSessionLock((signal: AbortSignal) => {
      given = signal;
      return answer;
    }).subscribe();
    await vi.advanceTimersByTimeAsync(0);

    subscription.unsubscribe();
    await vi.advanceTimersByTimeAsync(0);
    expect(answer.observed).toBe(true);
    expect((given as AbortSignal | null)?.aborted).toBe(false);

    answer.next('saved');
    await vi.advanceTimersByTimeAsync(0);
    expect(answer.observed).toBe(false);
  });
});

describe('underLock', () => {
  it('cancels the request and rejects with the reason once the signal aborts', async () => {
    const controller: AbortController = new AbortController();
    const cancelled: Mock = vi.fn();
    const answer: Promise<string> = underLock(
      new Observable<string>(() => cancelled),
      controller.signal,
    );
    const reason: WriteOutcomeUnknownError = new WriteOutcomeUnknownError(1_000);

    controller.abort(reason);

    await expect(answer).rejects.toBe(reason);
    expect(cancelled).toHaveBeenCalledTimes(1);
  });

  it('sends nothing once the signal already aborted', async () => {
    const controller: AbortController = new AbortController();
    controller.abort(new Error('released'));
    const subscribed: Mock = vi.fn();

    await expect(
      underLock(
        new Observable<string>(() => {
          subscribed();
        }),
        controller.signal,
      ),
    ).rejects.toThrow('released');
    expect(subscribed).not.toHaveBeenCalled();
  });
});
