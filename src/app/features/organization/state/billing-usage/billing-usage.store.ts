import { computed, DOCUMENT, inject, resource, type Signal, type Type } from '@angular/core';
import {
  patchState,
  signalMethod,
  signalStore,
  withComputed,
  withHooks,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';

import { type ApiProblem, readProblem } from '@core/api';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import {
  BillingApi,
  retryAfterSeconds,
} from '../../data-access/services/billing-api/billing-api.service';
import type { MonthlyUsage } from '../../models/billing-usage/billing-usage.interface';

/**
 * Type MonthlyUsageState
 *
 * @description
 * What the monthly counters show: `none` (not an owner, a `403` or `404`, or a `412` the workspace
 * recovery handles), `loading`, `ready`, `unavailable` (`503`, Billing cannot read its counters
 * or the plan) or `failed` (any other failure, an answer off the contract included).
 *
 * @type {'none' | 'loading' | 'ready' | 'unavailable' | 'failed'}
 */
export type MonthlyUsageState = 'none' | 'loading' | 'ready' | 'unavailable' | 'failed';

/**
 * Type MonthlyUsageRefresh
 *
 * @description
 * Outcome of `refresh()`: `fresh` (the counters shown were read after the refresh started: its
 * own answer, or a later read applied meanwhile), `failed` (its read failed; `refreshFailed`
 * holds), `refused` (`403` or `404`: the counters shown are cleared) or `dropped` (the
 * organization or the owner role changed, or a `412`).
 *
 * @type {'fresh' | 'failed' | 'refused' | 'dropped'}
 */
export type MonthlyUsageRefresh = 'fresh' | 'failed' | 'refused' | 'dropped';

/**
 * Constant SILENT_STATUSES
 *
 * @description
 * Refusals after which nothing shows: the person is no longer an owner (`403`), the organization
 * is gone (`404`) or changed under the request (`412`); the workspace recovery takes over.
 *
 * @type {ReadonlySet<number>}
 */
const SILENT_STATUSES: ReadonlySet<number> = new Set([403, 404, 412]);

/**
 * Constant REFUSED_STATUSES
 *
 * @description
 * Refusals of a refresh that clear the counters shown, as a refused first read shows none.
 *
 * @type {ReadonlySet<number>}
 */
const REFUSED_STATUSES: ReadonlySet<number> = new Set([403, 404]);

/**
 * Constant MINUTE
 *
 * @description
 * Period of the clock that dates the cycle line, in milliseconds.
 *
 * @type {number}
 */
const MINUTE: number = 60_000;

/**
 * Constant STALE_AFTER
 *
 * @description
 * Age from which counters are read again: every 5 minutes while the tab is visible, and when it
 * becomes visible over older counters, in milliseconds.
 *
 * @type {number}
 */
const STALE_AFTER: number = 5 * MINUTE;

/**
 * Constant LONGEST_TIMER
 *
 * @description
 * Longest delay `setTimeout` keeps (2^31 - 1 ms, about 24.8 days, shorter than some months): a
 * later period end is reached in several waits.
 *
 * @type {number}
 */
const LONGEST_TIMER: number = 2_147_483_647;

/**
 * Function problemOf
 *
 * @description
 * The problem of a failed read, whether the client rejected with it or with an error caused by it.
 *
 * @param {unknown} error - The failure.
 * @returns {ApiProblem | null} The problem, or null without an HTTP answer.
 */
function problemOf(error: unknown): ApiProblem | null {
  return readProblem(error instanceof Error ? (error.cause ?? error) : error);
}

/**
 * Interface UsageRead
 *
 * @description
 * Counters as one read brought them.
 */
interface UsageRead {
  // #region Properties
  /**
   * Property usage
   *
   * @description
   * The counters.
   *
   * @type {MonthlyUsage}
   * @readonly
   */
  readonly usage: MonthlyUsage;

  /**
   * Property organizationId
   *
   * @description
   * Organization they belong to.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationId: string;

  /**
   * Property generation
   *
   * @description
   * Rank of the read among the store's reads, by the order they started.
   *
   * @type {number}
   * @readonly
   */
  readonly generation: number;

  /**
   * Property observedAt
   *
   * @description
   * When the answer arrived, in epoch milliseconds: the instant the counters describe.
   *
   * @type {number}
   * @readonly
   */
  readonly observedAt: number;
  // #endregion
}

/**
 * Interface BillingUsageStoreState
 *
 * @description
 * Private state of the counters applied, the clock and `refresh()`.
 */
interface BillingUsageStoreState {
  // #region Properties
  /**
   * Property _applied
   *
   * @description
   * The read shown: the one whose read started last among those that answered, or null.
   *
   * @type {UsageRead | null}
   * @readonly
   */
  readonly _applied: UsageRead | null;

  /**
   * Property _now
   *
   * @description
   * The clock, in epoch milliseconds, moved every minute, at each read and when the tab is shown.
   *
   * @type {number}
   * @readonly
   */
  readonly _now: number;

  /**
   * Property _refreshFailedFor
   *
   * @description
   * Organization whose last `refresh()` failed while nothing newer arrived, or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly _refreshFailedFor: string | null;

  /**
   * Property _refreshing
   *
   * @description
   * Whether a `refresh()` is under way.
   *
   * @type {boolean}
   * @readonly
   */
  readonly _refreshing: boolean;
  // #endregion
}

/**
 * Interface InFlightLoad
 *
 * @description
 * The resource's read under way.
 */
interface InFlightLoad {
  // #region Properties
  /**
   * Property generation
   *
   * @description
   * Its rank.
   *
   * @type {number}
   * @readonly
   */
  readonly generation: number;

  /**
   * Property done
   *
   * @description
   * Settles once it answered, failed or was given up.
   *
   * @type {Promise<void>}
   * @readonly
   */
  readonly done: Promise<void>;
  // #endregion
}

/**
 * Interface PendingRefresh
 *
 * @description
 * The refresh under way, shared with a second call for the same organization only.
 */
interface PendingRefresh {
  // #region Properties
  /**
   * Property organizationId
   *
   * @description
   * Organization the refresh reads.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationId: string;

  /**
   * Property run
   *
   * @description
   * The refresh's outcome.
   *
   * @type {Promise<MonthlyUsageRefresh>}
   * @readonly
   */
  readonly run: Promise<MonthlyUsageRefresh>;
  // #endregion
}

/**
 * Interface BillingUsageRuntime
 *
 * @description
 * The store's read ranks, timers and pending work, released when it is destroyed.
 */
interface BillingUsageRuntime {
  // #region Properties
  /**
   * Property generation
   *
   * @description
   * Rank given to the last read started.
   *
   * @type {number}
   */
  generation: number;

  /**
   * Property inFlight
   *
   * @description
   * The resource's read under way, or null.
   *
   * @type {InFlightLoad | null}
   */
  inFlight: InFlightLoad | null;

  /**
   * Property pending
   *
   * @description
   * The refresh under way, or null.
   *
   * @type {PendingRefresh | null}
   */
  pending: PendingRefresh | null;

  /**
   * Property tick
   *
   * @description
   * The minute clock.
   *
   * @type {ReturnType<typeof setInterval> | undefined}
   */
  tick: ReturnType<typeof setInterval> | undefined;

  /**
   * Property poll
   *
   * @description
   * The 5-minute reread while the tab is visible.
   *
   * @type {ReturnType<typeof setInterval> | undefined}
   */
  poll: ReturnType<typeof setInterval> | undefined;

  /**
   * Property periodEnd
   *
   * @description
   * The wait for the end of the period shown.
   *
   * @type {ReturnType<typeof setTimeout> | undefined}
   */
  periodEnd: ReturnType<typeof setTimeout> | undefined;
  // #endregion
}

/**
 * Interface BillingUsageStoreInstance
 *
 * @description
 * The current organization's monthly API calls and automation runs.
 */
export interface BillingUsageStoreInstance {
  // #region Properties
  /**
   * Property current
   *
   * @description
   * The counters shown, or null.
   *
   * @type {Signal<MonthlyUsage | null>}
   * @readonly
   */
  readonly current: Signal<MonthlyUsage | null>;

  /**
   * Property observedAt
   *
   * @description
   * When the counters shown were received, in epoch milliseconds, or null: the instant a pace is
   * measured at.
   *
   * @type {Signal<number | null>}
   * @readonly
   */
  readonly observedAt: Signal<number | null>;

  /**
   * Property state
   *
   * @description
   * What the counters show.
   *
   * @type {Signal<MonthlyUsageState>}
   * @readonly
   */
  readonly state: Signal<MonthlyUsageState>;

  /**
   * Property retryAfter
   *
   * @description
   * Seconds an unavailable answer asked to wait (`Retry-After`), or null.
   *
   * @type {Signal<number | null>}
   * @readonly
   */
  readonly retryAfter: Signal<number | null>;

  /**
   * Property now
   *
   * @description
   * The clock the cycle line is written at, in epoch milliseconds: it moves every minute, with
   * each read and when the tab is shown again.
   *
   * @type {Signal<number>}
   * @readonly
   */
  readonly now: Signal<number>;

  /**
   * Property refreshFailed
   *
   * @description
   * Whether the last `refresh()` of the organization shown failed (not with a `403`, `404` or
   * `412`) and nothing newer arrived since.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly refreshFailed: Signal<boolean>;

  /**
   * Property refreshing
   *
   * @description
   * Whether a `refresh()` is under way.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly refreshing: Signal<boolean>;
  // #endregion

  // #region Methods
  /**
   * Method retry
   *
   * @description
   * Reads the counters again.
   */
  retry(): void;

  /**
   * Method refresh
   *
   * @description
   * Reads the counters again and waits until the counters shown were read after it started (see
   * `MonthlyUsageRefresh`). Its answer is applied only if no read started later was applied; when
   * a read started later is still under way, it waits for it. It sends nothing for anyone but an
   * owner; a refresh under way for the same organization is shared.
   *
   * @returns {Promise<MonthlyUsageRefresh>} The outcome.
   */
  refresh(): Promise<MonthlyUsageRefresh>;
  // #endregion
}

/**
 * Function createBillingUsageStore
 *
 * @description
 * Creates the monthly usage store.
 *
 * @returns {Type<BillingUsageStoreInstance>} Injectable store constructor.
 */
function createBillingUsageStore(): Type<BillingUsageStoreInstance> {
  return signalStore(
    withState<BillingUsageStoreState>((): BillingUsageStoreState => ({
      _applied: null,
      _now: Date.now(),
      _refreshFailedFor: null,
      _refreshing: false,
    })),
    withProps((store) => {
      const api: BillingApi = inject(BillingApi);
      const workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);
      const runtime: BillingUsageRuntime = {
        generation: 0,
        inFlight: null,
        pending: null,
        tick: undefined,
        poll: undefined,
        periodEnd: undefined,
      };
      const apply: (read: UsageRead) => UsageRead = (read: UsageRead): UsageRead => {
        const applied: UsageRead | null = store._applied();
        if (
          applied !== null &&
          applied.organizationId === read.organizationId &&
          applied.generation > read.generation
        ) {
          return applied;
        }
        patchState(store, { _applied: read, _refreshFailedFor: null, _now: Date.now() });
        return read;
      };
      return {
        _api: api,
        _workspace: workspace,
        _document: inject(DOCUMENT),
        _runtime: runtime,
        _apply: apply,
        usage: resource({
          params: (): string | undefined =>
            workspace.role() === 'owner' ? workspace.organization().id : undefined,
          loader: async ({
            params,
            abortSignal,
          }: {
            params: string;
            abortSignal: AbortSignal;
          }): Promise<UsageRead> => {
            runtime.generation += 1;
            const generation: number = runtime.generation;
            let settle: () => void = (): void => undefined;
            const done: Promise<void> = new Promise<void>((resolve: () => void): void => {
              settle = resolve;
            });
            const load: InFlightLoad = { generation, done };
            runtime.inFlight = load;
            try {
              const usage: MonthlyUsage = await api.usage(abortSignal);
              return apply({ usage, organizationId: params, generation, observedAt: Date.now() });
            } finally {
              if (runtime.inFlight === load) runtime.inFlight = null;
              settle();
            }
          },
        }),
      };
    }),
    withComputed((store) => {
      const error: Signal<unknown> = computed((): unknown => {
        if (store.usage.status() !== 'error') return null;
        const failure: Error | undefined = store.usage.error();
        return failure === undefined ? null : (failure.cause ?? failure);
      });
      const shown: Signal<UsageRead | null> = computed((): UsageRead | null => {
        const applied: UsageRead | null = store._applied();
        if (applied === null || store.usage.status() === 'error') return null;
        if (store._workspace.role() !== 'owner') return null;
        return applied.organizationId === store._workspace.organization().id ? applied : null;
      });
      const state: Signal<MonthlyUsageState> = computed((): MonthlyUsageState => {
        if (shown() !== null) return 'ready';
        switch (store.usage.status()) {
          case 'loading':
          case 'reloading':
            return 'loading';
          case 'error': {
            const problem: ApiProblem | null = readProblem(error());
            if (problem !== null && SILENT_STATUSES.has(problem.status)) return 'none';
            return problem?.status === 503 ? 'unavailable' : 'failed';
          }
          default:
            return 'none';
        }
      });
      return {
        current: (): MonthlyUsage | null => shown()?.usage ?? null,
        observedAt: (): number | null => shown()?.observedAt ?? null,
        state,
        retryAfter: (): number | null =>
          state() === 'unavailable' ? retryAfterSeconds(error()) : null,
        now: (): number => store._now(),
        refreshFailed: (): boolean =>
          store._refreshFailedFor() !== null &&
          store._refreshFailedFor() === store._workspace.organization().id,
        refreshing: (): boolean => store._refreshing(),
      };
    }),
    withMethods((store) => {
      const runtime: BillingUsageRuntime = store._runtime;
      const tick: () => void = (): void => {
        patchState(store, { _now: Date.now() });
      };
      const visible: () => boolean = (): boolean => store._document.visibilityState === 'visible';
      const stopPolling: () => void = (): void => {
        clearInterval(runtime.poll);
        runtime.poll = undefined;
      };
      const startPolling: () => void = (): void => {
        stopPolling();
        runtime.poll = setInterval((): void => {
          if (visible() && store.current() !== null) store.usage.reload();
        }, STALE_AFTER);
      };
      const waitForPeriodEnd: (periodEnd: number) => void = (periodEnd: number): void => {
        clearTimeout(runtime.periodEnd);
        const delay: number = periodEnd - Date.now();
        if (delay > LONGEST_TIMER) {
          runtime.periodEnd = setTimeout((): void => {
            waitForPeriodEnd(periodEnd);
          }, LONGEST_TIMER);
          return;
        }
        runtime.periodEnd = setTimeout(
          (): void => {
            tick();
            store.usage.reload();
          },
          delay > 0 ? delay : MINUTE,
        );
      };
      const settled: (generation: number) => Promise<void> = async (
        generation: number,
      ): Promise<void> => {
        while (runtime.inFlight !== null && runtime.inFlight.generation > generation) {
          await runtime.inFlight.done;
        }
      };
      const read: (organizationId: string) => Promise<MonthlyUsageRefresh> = async (
        organizationId: string,
      ): Promise<MonthlyUsageRefresh> => {
        runtime.generation += 1;
        const generation: number = runtime.generation;
        const stillCurrent: () => boolean = (): boolean =>
          store._workspace.organization().id === organizationId &&
          store._workspace.role() === 'owner';
        let usage: MonthlyUsage;
        try {
          usage = await store._api.usage();
        } catch (error: unknown) {
          if (!stillCurrent()) return 'dropped';
          const problem: ApiProblem | null = problemOf(error);
          if (problem !== null && REFUSED_STATUSES.has(problem.status)) {
            patchState(store, { _applied: null, _refreshFailedFor: null });
            return 'refused';
          }
          if (problem?.status === 412) return 'dropped';
          patchState(store, { _refreshFailedFor: organizationId });
          return 'failed';
        }
        const observedAt: number = Date.now();
        await settled(generation);
        if (!stillCurrent()) return 'dropped';
        const applied: UsageRead = store._apply({ usage, organizationId, generation, observedAt });
        if (applied.generation === generation && store.usage.status() !== 'reloading') {
          store.usage.set(applied);
        }
        return 'fresh';
      };
      return {
        _tick: tick,
        _onVisibility(): void {
          if (!visible()) {
            stopPolling();
            return;
          }
          tick();
          const observedAt: number | null = store.observedAt();
          if (observedAt === null) return;
          if (Date.now() - observedAt >= STALE_AFTER) store.usage.reload();
          startPolling();
        },
        _shown: signalMethod<MonthlyUsage | null>((usage: MonthlyUsage | null): void => {
          clearTimeout(runtime.periodEnd);
          if (usage === null) {
            stopPolling();
            return;
          }
          waitForPeriodEnd(usage.periodEnd);
          if (visible()) startPolling();
          else stopPolling();
        }),
        _release(): void {
          clearInterval(runtime.tick);
          clearTimeout(runtime.periodEnd);
          stopPolling();
        },
        retry(): void {
          patchState(store, { _refreshFailedFor: null });
          store.usage.reload();
        },
        refresh(): Promise<MonthlyUsageRefresh> {
          if (store._workspace.role() !== 'owner') return Promise.resolve('dropped');
          const organizationId: string = store._workspace.organization().id;
          const pending: PendingRefresh | null = runtime.pending;
          if (pending?.organizationId === organizationId) return pending.run;
          const run: Promise<MonthlyUsageRefresh> = read(organizationId).finally((): void => {
            if (runtime.pending?.run !== run) return;
            runtime.pending = null;
            patchState(store, { _refreshing: false });
          });
          runtime.pending = { organizationId, run };
          patchState(store, { _refreshing: true });
          return run;
        },
      };
    }),
    withHooks((store) => {
      const visibility: () => void = (): void => {
        store._onVisibility();
      };
      return {
        onInit(): void {
          store._runtime.tick = setInterval(store._tick, MINUTE);
          store._document.addEventListener('visibilitychange', visibility);
          store._shown(store.current);
        },
        onDestroy(): void {
          store._release();
          store._document.removeEventListener('visibilitychange', visibility);
        },
      };
    }),
  );
}

/**
 * Constant BillingUsageStore
 *
 * @description
 * The monthly counters of the current organization (`GET /v1/billing/usage`, owner only, pinned
 * with `If-Organization-Match`), provided by what shows them: the quotas section's page and the
 * API usage strip of Account's `API tokens`. A secondary read: its failure stays with the counters
 * (`unavailable` with Billing's `Retry-After`, or `failed`), both with `retry()`, and leaves the
 * rest of the page alone. Nobody but an owner sends it. Every read (first read, switch, period end,
 * the 5-minute reread while the tab is visible, the reread when it is shown over counters 5
 * minutes old, `refresh()`) takes a rank by the order it started, and an answer is shown only if
 * no read started later was shown already, so an older answer never replaces newer counters.
 * `now` is the minute clock of the cycle line; `observedAt` dates the counters for the forecasts.
 *
 * @type {Type<BillingUsageStoreInstance>}
 */
export const BillingUsageStore: Type<BillingUsageStoreInstance> = createBillingUsageStore();
