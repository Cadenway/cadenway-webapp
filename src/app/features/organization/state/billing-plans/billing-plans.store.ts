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
  BillingApi,
  retryAfterSeconds,
} from '../../data-access/services/billing-api/billing-api.service';
import type { PlanOffer } from '../../models/billing-plan/billing-plan.interface';

/**
 * Interface BillingPlansStoreInstance
 *
 * @description
 * The plan catalog of the `Billing` section.
 */
export interface BillingPlansStoreInstance {
  // #region Properties
  /**
   * Property catalog
   *
   * @description
   * The catalog read. It holds no organization data, so it is read once per page.
   *
   * @type {ResourceRef<readonly PlanOffer[] | undefined>}
   * @readonly
   */
  readonly catalog: ResourceRef<readonly PlanOffer[] | undefined>;

  /**
   * Property plans
   *
   * @description
   * The plans read, from the smallest to the largest; empty until read.
   *
   * @type {Signal<readonly PlanOffer[]>}
   * @readonly
   */
  readonly plans: Signal<readonly PlanOffer[]>;

  /**
   * Property loading
   *
   * @description
   * Whether the catalog is being read with nothing shown.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly loading: Signal<boolean>;

  /**
   * Property unavailable
   *
   * @description
   * Whether the last read answered `503` (Billing could not establish the prices).
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly unavailable: Signal<boolean>;

  /**
   * Property retryAfter
   *
   * @description
   * Seconds the unavailable answer asked to wait, or null.
   *
   * @type {Signal<number | null>}
   * @readonly
   */
  readonly retryAfter: Signal<number | null>;

  /**
   * Property failed
   *
   * @description
   * Whether the last read failed otherwise.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly failed: Signal<boolean>;
  // #endregion

  // #region Methods
  /**
   * Method retry
   *
   * @description
   * Reads the catalog again.
   */
  retry(): void;
  // #endregion
}

/**
 * Function createBillingPlansStore
 *
 * @description
 * Creates the plan catalog store.
 *
 * @returns {Type<BillingPlansStoreInstance>} Injectable store constructor.
 */
function createBillingPlansStore(): Type<BillingPlansStoreInstance> {
  return signalStore(
    withProps(() => {
      const api: BillingApi = inject(BillingApi);
      return {
        catalog: resource({
          loader: ({ abortSignal }: { abortSignal: AbortSignal }): Promise<PlanOffer[]> =>
            api.plans(abortSignal),
        }),
      };
    }),
    withComputed((store) => {
      const error: Signal<unknown> = computed((): unknown => {
        if (store.catalog.status() !== 'error') return null;
        const failure: Error | undefined = store.catalog.error();
        return failure === undefined ? null : (failure.cause ?? failure);
      });
      const unavailable: Signal<boolean> = computed((): boolean => {
        const problem: ApiProblem | null = readProblem(error());
        return problem?.status === 503;
      });
      return {
        plans: (): readonly PlanOffer[] => (store.catalog.hasValue() ? store.catalog.value() : []),
        loading: (): boolean => store.catalog.status() === 'loading',
        unavailable,
        retryAfter: (): number | null => (unavailable() ? retryAfterSeconds(error()) : null),
        failed: (): boolean => store.catalog.status() === 'error' && !unavailable(),
      };
    }),
    withMethods((store) => ({
      retry(): void {
        store.catalog.reload();
      },
    })),
  );
}

/**
 * Constant BillingPlansStore
 *
 * @description
 * The plan catalog (`GET /v1/billing/plans`) of the `Billing` section, provided by its page: a
 * secondary read whose failure stays in the `Change plan` area, with Retry. A `503` shows as
 * unavailable with Billing's `Retry-After`.
 *
 * @type {Type<BillingPlansStoreInstance>}
 */
export const BillingPlansStore: Type<BillingPlansStoreInstance> = createBillingPlansStore();
