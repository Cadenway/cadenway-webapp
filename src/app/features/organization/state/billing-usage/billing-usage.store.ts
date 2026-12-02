import {
  computed,
  inject,
  resource,
  type ResourceRef,
  type Signal,
  type Type,
} from '@angular/core';
import { signalStore, withComputed, withMethods, withProps } from '@ngrx/signals';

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
   * The read of the counters; idle for anyone but an owner, read again after a switch.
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
  // #endregion

  // #region Methods
  /**
   * Method retry
   *
   * @description
   * Reads the counters again.
   */
  retry(): void;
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
    withProps(() => {
      const api: BillingApi = inject(BillingApi);
      const workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);
      return {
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
            const problem: ApiProblem | null = readProblem(error());
            if (problem !== null && SILENT_STATUSES.has(problem.status)) return 'none';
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
      };
    }),
    withMethods((store) => ({
      retry(): void {
        store.usage.reload();
      },
    })),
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
 * rest of the page alone. Nobody but an owner sends it; it is read again after a switch.
 *
 * @type {Type<BillingUsageStoreInstance>}
 */
export const BillingUsageStore: Type<BillingUsageStoreInstance> = createBillingUsageStore();
