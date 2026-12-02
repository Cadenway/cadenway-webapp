import {
  computed,
  DOCUMENT,
  inject,
  resource,
  type ResourceRef,
  type Signal,
  type Type,
} from '@angular/core';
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
 * What the monthly counters show: `none` (not an owner, or a `403`, `404` or `412` the workspace
 * recovery handles), `loading`, `ready`, `unavailable` (`503`, Billing cannot read its counters
 * or the plan) or `failed` (any other failure, an answer off the contract included).
 *
 * @type {'none' | 'loading' | 'ready' | 'unavailable' | 'failed'}
 */
export type MonthlyUsageState = 'none' | 'loading' | 'ready' | 'unavailable' | 'failed';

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
 * Constant MINUTE
 *
 * @description
 * Period of the clock that dates the cycle line and the forecasts, in milliseconds.
 *
 * @type {number}
 */
const MINUTE: number = 60_000;

/**
 * Constant STALE_AFTER
 *
 * @description
 * Age from which counters shown are read again when the tab becomes visible, in milliseconds.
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
 * Function silent
 *
 * @description
 * Whether a failed read means the person may no longer read the counters.
 *
 * @param {unknown} error - The failure.
 * @returns {boolean} Whether nothing should show.
 */
function silent(error: unknown): boolean {
  const problem: ApiProblem | null = readProblem(error);
  return problem !== null && SILENT_STATUSES.has(problem.status);
}

/**
 * Interface BillingUsageStoreState
 *
 * @description
 * Private state of the clock and of `refresh()`.
 */
interface BillingUsageStoreState {
  // #region Properties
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
   * Property _readAt
   *
   * @description
   * When the counters shown arrived, in epoch milliseconds, or null.
   *
   * @type {number | null}
   * @readonly
   */
  readonly _readAt: number | null;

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
   * @type {Promise<boolean>}
   * @readonly
   */
  readonly run: Promise<boolean>;
  // #endregion
}

/**
 * Interface BillingUsageTimers
 *
 * @description
 * The store's timers and listener, released when it is destroyed.
 */
interface BillingUsageTimers {
  // #region Properties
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
   * Property periodEnd
   *
   * @description
   * The wait for the end of the period shown.
   *
   * @type {ReturnType<typeof setTimeout> | undefined}
   */
  periodEnd: ReturnType<typeof setTimeout> | undefined;

  /**
   * Property pending
   *
   * @description
   * The refresh under way, or null.
   *
   * @type {PendingRefresh | null}
   */
  pending: PendingRefresh | null;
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
   * Property usage
   *
   * @description
   * The read of the counters; idle for anyone but an owner, read again after a switch, at the end
   * of the period shown and when the tab is shown again over counters older than 5 minutes.
   *
   * @type {ResourceRef<MonthlyUsage | undefined>}
   * @readonly
   */
  readonly usage: ResourceRef<MonthlyUsage | undefined>;

  /**
   * Property current
   *
   * @description
   * The counters read, or null.
   *
   * @type {Signal<MonthlyUsage | null>}
   * @readonly
   */
  readonly current: Signal<MonthlyUsage | null>;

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
   * The clock the cycle line and the forecasts are written at, in epoch milliseconds: it moves
   * every minute, with each read and when the tab is shown again.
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
   * Reads the counters again and waits for the answer, whatever is shown meanwhile (a first read
   * under way is given up for it). It sends nothing for anyone but an owner; a refresh under way
   * for the same organization is shared. Its outcome is dropped once the organization or the
   * owner role changed. A `403`, `404` or `412` resolves false silently; any other failure sets
   * `refreshFailed` until newer counters arrive.
   *
   * @returns {Promise<boolean>} Resolves once settled: whether `current` holds the answer.
   */
  refresh(): Promise<boolean>;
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
      _now: Date.now(),
      _readAt: null,
      _refreshFailedFor: null,
      _refreshing: false,
    })),
    withProps(() => {
      const api: BillingApi = inject(BillingApi);
      const workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);
      const timers: BillingUsageTimers = { tick: undefined, periodEnd: undefined, pending: null };
      return {
        _api: api,
        _workspace: workspace,
        _document: inject(DOCUMENT),
        _timers: timers,
        usage: resource({
          params: (): string | undefined =>
            workspace.role() === 'owner' ? workspace.organization().id : undefined,
          loader: ({ abortSignal }: { abortSignal: AbortSignal }): Promise<MonthlyUsage> =>
            api.usage(abortSignal),
        }),
      };
    }),
    withComputed((store) => {
      const error: Signal<unknown> = computed((): unknown => {
        if (store.usage.status() !== 'error') return null;
        const failure: Error | undefined = store.usage.error();
        return failure === undefined ? null : (failure.cause ?? failure);
      });
      const state: Signal<MonthlyUsageState> = computed((): MonthlyUsageState => {
        if (store.usage.hasValue()) return 'ready';
        switch (store.usage.status()) {
          case 'loading':
          case 'reloading':
            return 'loading';
          case 'error': {
            if (silent(error())) return 'none';
            const problem: ApiProblem | null = readProblem(error());
            return problem?.status === 503 ? 'unavailable' : 'failed';
          }
          default:
            return 'none';
        }
      });
      return {
        current: (): MonthlyUsage | null => (store.usage.hasValue() ? store.usage.value() : null),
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
      const tick: () => void = (): void => {
        patchState(store, { _now: Date.now() });
      };
      const waitForPeriodEnd: (periodEnd: number) => void = (periodEnd: number): void => {
        clearTimeout(store._timers.periodEnd);
        const delay: number = periodEnd - Date.now();
        if (delay > LONGEST_TIMER) {
          store._timers.periodEnd = setTimeout((): void => {
            waitForPeriodEnd(periodEnd);
          }, LONGEST_TIMER);
          return;
        }
        store._timers.periodEnd = setTimeout(
          (): void => {
            tick();
            store.usage.reload();
          },
          delay > 0 ? delay : MINUTE,
        );
      };
      return {
        _tick: tick,
        _onVisible(): void {
          if (store._document.visibilityState !== 'visible') return;
          tick();
          const readAt: number | null = store._readAt();
          if (store.current() !== null && readAt !== null && Date.now() - readAt >= STALE_AFTER) {
            store.usage.reload();
          }
        },
        _arrived: signalMethod<MonthlyUsage | null>((usage: MonthlyUsage | null): void => {
          clearTimeout(store._timers.periodEnd);
          if (usage === null) return;
          patchState(store, { _now: Date.now(), _readAt: Date.now(), _refreshFailedFor: null });
          waitForPeriodEnd(usage.periodEnd);
        }),
        retry(): void {
          patchState(store, { _refreshFailedFor: null });
          store.usage.reload();
        },
        refresh(): Promise<boolean> {
          if (store._workspace.role() !== 'owner') return Promise.resolve(false);
          const organizationId: string = store._workspace.organization().id;
          const pending: PendingRefresh | null = store._timers.pending;
          if (pending?.organizationId === organizationId) return pending.run;
          const stillCurrent: () => boolean = (): boolean =>
            store._workspace.organization().id === organizationId &&
            store._workspace.role() === 'owner';
          const run: Promise<boolean> = store._api
            .usage()
            .then(
              (read: MonthlyUsage): boolean => {
                if (!stillCurrent()) return false;
                store.usage.set(read);
                patchState(store, { _refreshFailedFor: null });
                return true;
              },
              (error: unknown): boolean => {
                if (!stillCurrent()) return false;
                if (!silent(error instanceof Error ? (error.cause ?? error) : error)) {
                  patchState(store, { _refreshFailedFor: organizationId });
                }
                return false;
              },
            )
            .finally((): void => {
              if (store._timers.pending?.run !== run) return;
              store._timers.pending = null;
              patchState(store, { _refreshing: false });
            });
          store._timers.pending = { organizationId, run };
          patchState(store, { _refreshing: true });
          return run;
        },
      };
    }),
    withHooks((store) => {
      const visible: () => void = (): void => {
        store._onVisible();
      };
      return {
        onInit(): void {
          store._timers.tick = setInterval(store._tick, MINUTE);
          store._document.addEventListener('visibilitychange', visible);
          store._arrived(store.current);
        },
        onDestroy(): void {
          clearInterval(store._timers.tick);
          clearTimeout(store._timers.periodEnd);
          store._document.removeEventListener('visibilitychange', visible);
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
 * rest of the page alone. Nobody but an owner sends it; it is read again after a switch, when the
 * period shown ends (the counters start over at midnight UTC on the first of the month) and when
 * the tab is shown again over counters older than 5 minutes. `now` is the minute clock the cycle
 * line and the forecasts follow. `refresh()` reads them again for an export and waits.
 *
 * @type {Type<BillingUsageStoreInstance>}
 */
export const BillingUsageStore: Type<BillingUsageStoreInstance> = createBillingUsageStore();
