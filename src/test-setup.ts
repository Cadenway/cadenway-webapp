import { afterEach, type TestContext, vi } from 'vitest';

/**
 * Constant FRAME_WAIT_MS
 *
 * @description
 * How long, in milliseconds, the check waits for an animation frame: jsdom runs frames every
 * 16.7 ms, so a frame that has not run after this wait never will.
 *
 * @type {number}
 */
const FRAME_WAIT_MS: number = 300;

/**
 * Constant state
 *
 * @description
 * Whether the current test installed fake timers, and whether a leak was already reported in this
 * worker (later tests would only repeat it).
 *
 * @type {{ faked: boolean; reported: boolean }}
 */
const state: { faked: boolean; reported: boolean } = { faked: false, reported: false };

/**
 * Constant installFakeTimers
 *
 * @description
 * Vitest's own `useFakeTimers`, wrapped below to note that the current test faked time.
 *
 * @type {typeof vi.useFakeTimers}
 */
const installFakeTimers: typeof vi.useFakeTimers = vi.useFakeTimers.bind(vi);

vi.useFakeTimers = (
  ...config: Parameters<typeof vi.useFakeTimers>
): ReturnType<typeof vi.useFakeTimers> => {
  state.faked = true;
  return installFakeTimers(...config);
};

/**
 * Function frameRuns
 *
 * @description
 * Whether an animation frame requested now still runs.
 *
 * @returns {Promise<boolean>} Resolves with false when no frame ran within `FRAME_WAIT_MS`.
 */
function frameRuns(): Promise<boolean> {
  return new Promise<boolean>((resolve: (ran: boolean) => void): void => {
    const timeout: ReturnType<typeof setTimeout> = setTimeout((): void => {
      resolve(false);
    }, FRAME_WAIT_MS);
    requestAnimationFrame((): void => {
      clearTimeout(timeout);
      resolve(true);
    });
  });
}

/*
 * The specs share one jsdom window per worker (`isolate` is off). jsdom runs its animation frames
 * and its focus fix-up (a focused element removed from the document) on the global `setInterval`.
 * A test that fakes `setInterval` and restores real timers while that loop is pending leaves it on
 * a discarded fake clock: from then on, no `requestAnimationFrame` callback runs in the worker,
 * and an unrelated spec file fails later. After a test that faked time, check that frames still
 * run, so the failure names the test that stopped them.
 */
afterEach(async (context: TestContext): Promise<void> => {
  if (!state.faked) return;
  state.faked = false;
  if (state.reported || vi.isFakeTimers()) return;
  if (await frameRuns()) return;
  state.reported = true;
  throw new Error(
    `"${context.task.name}" stopped requestAnimationFrame for this worker: it restored real ` +
      'timers while jsdom had a frame or focus fix-up pending on the fake clock. Destroy the ' +
      'tested code (TestBed.resetTestingModule()) and run the fake timers (vi.runAllTimers()) ' +
      'before vi.useRealTimers().',
  );
});
