import {
  DestroyRef,
  inject,
  resource,
  type ResourceRef,
  type Signal,
  type Type,
} from '@angular/core';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';

import { type ApiProblem, isUnknownWriteOutcome, readProblem } from '@core/api';

import { OrganizationApi } from '../../data-access/services/organization-api/organization-api.service';
import {
  isUpstreamUnavailable,
  retryWhenUpstreamUnavailable,
} from '../../utils/upstream-unavailable/upstream-unavailable.util';
import type {
  OrganizationChoice,
  OwnedOrganizationDeletion,
} from '../../models/organization/organization.interface';

/**
 * Type DeletionCancellation
 *
 * @description
 * How a cancellation ended: `cancelled`; `gone` when the deletion can no longer be cancelled
 * (`404 organization-deletion.not-found`: cancelled already, or carried out); `failed` for
 * another definite refusal; `skipped` when another cancellation ran. An ambiguous answer (no
 * answer, `408`, `5xx`, `503` included, which the gateway answers alike for a route not served
 * and an outage) is settled by both lists read again: still pending, `unavailable` after a `503`
 * and `uncertain` otherwise; no longer pending, `cancelled` when the organization is listed again
 * without a deletion, `deleted` when it is no longer listed (the deletion was carried out);
 * `uncertain` when a read fails or the lists disagree.
 *
 * @type {string}
 */
export type DeletionCancellation =
  'cancelled' | 'deleted' | 'gone' | 'unavailable' | 'uncertain' | 'failed' | 'skipped';

/**
 * Interface OwnedDeletionsState
 *
 * @description
 * The cancellation under way.
 */
interface OwnedDeletionsState {
  // #region Properties
  /**
   * Property pendingId
   *
   * @description
   * The deletion being cancelled, or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly pendingId: string | null;
  // #endregion
}

/**
 * Interface OwnedDeletionsStoreInstance
 *
 * @description
 * What the chooser reads and calls for the pending deletions of the organizations the person owns.
 */
export interface OwnedDeletionsStoreInstance {
  // #region Properties
  /**
   * Property deletions
   *
   * @description
   * The pending deletions, loading, loaded or failed.
   *
   * @type {ResourceRef<readonly OwnedOrganizationDeletion[] | undefined>}
   * @readonly
   */
  readonly deletions: ResourceRef<readonly OwnedOrganizationDeletion[] | undefined>;

  /**
   * Property listed
   *
   * @description
   * The pending deletions read, none while the read runs or failed; the organizations' own
   * `deletion` still shows those they know.
   *
   * @type {Signal<readonly OwnedOrganizationDeletion[]>}
   * @readonly
   */
  readonly listed: Signal<readonly OwnedOrganizationDeletion[]>;

  /**
   * Property failed
   *
   * @description
   * Whether the pending deletions could not be read, `unavailable` included.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly failed: Signal<boolean>;

  /**
   * Property unavailable
   *
   * @description
   * Whether the failed read answered `503 upstream.unavailable` twice: organization-service has
   * the deletion switched off or is down, which the gateway answers alike. The chooser says
   * discreetly that the scheduled deletions could not be checked, with `Retry` (the organizations'
   * own `deletion` still shows); any other failure is reported with the alert and `Retry`.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly unavailable: Signal<boolean>;

  /**
   * Property pendingId
   *
   * @description
   * The deletion being cancelled, or null.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  readonly pendingId: Signal<string | null>;
  // #endregion

  // #region Methods
  /**
   * Method reload
   *
   * @description
   * Reads the pending deletions again.
   */
  reload(): void;

  /**
   * Method cancel
   *
   * @description
   * Cancels a pending deletion, then reads the pending deletions again.
   *
   * @param {string} deletionId - The deletion.
   * @param {string} organizationId - Its organization, looked for in the organizations read
   * again after an ambiguous answer.
   * @returns {Promise<DeletionCancellation>} How it ended.
   */
  cancel(deletionId: string, organizationId: string): Promise<DeletionCancellation>;
  // #endregion
}

/**
 * Function createOwnedDeletionsStore
 *
 * @description
 * Creates the store of the pending deletions of the organizations the person owns, provided by
 * the chooser (`/organizations`), where the owner finds a scheduled deletion and cancels it
 * (`POST /v1/me/organization-deletions/{deletionId}/cancellation`). The list completes the
 * organizations' own `deletion`; it reads every page. A read answered
 * `503 upstream.unavailable` is read once more at once; answered so again, it is `unavailable`
 * (the deletion switched off or an outage, which cannot be told apart). Any other failed read is a
 * failure with `Retry`. One cancellation runs at a time; an ambiguous answer is never reported as done or as
 * not done on its own: both lists are read again, and only they settle it, a deletion no longer
 * pending being either cancelled or carried out.
 *
 * @returns {Type<OwnedDeletionsStoreInstance>} The store provider.
 */
function createOwnedDeletionsStore(): Type<OwnedDeletionsStoreInstance> {
  return signalStore(
    withState<OwnedDeletionsState>({ pendingId: null }),
    withProps(() => {
      const api: OrganizationApi = inject(OrganizationApi);
      return {
        _api: api,
        deletions: resource({
          loader: (): Promise<readonly OwnedOrganizationDeletion[]> =>
            retryWhenUpstreamUnavailable(() => api.listOwnedDeletions()),
        }),
      };
    }),
    withComputed((store) => ({
      listed: (): readonly OwnedOrganizationDeletion[] =>
        store.deletions.hasValue() ? store.deletions.value() : [],
      failed: (): boolean => store.deletions.status() === 'error',
      unavailable: (): boolean =>
        store.deletions.status() === 'error' && isUpstreamUnavailable(store.deletions.error()),
    })),
    withMethods((store, destroyRef: DestroyRef = inject(DestroyRef)) => {
      // After an ambiguous answer: still listed, the deletion is pending (`pending` tells how to
      // say it); no longer listed, it was cancelled or carried out, which the organizations tell:
      // listed again without a deletion, cancelled; not listed, deleted. A failed read, or lists
      // that disagree, settle nothing.
      const settle: (
        deletionId: string,
        organizationId: string,
        pending: DeletionCancellation,
      ) => Promise<DeletionCancellation> = async (
        deletionId: string,
        organizationId: string,
        pending: DeletionCancellation,
      ): Promise<DeletionCancellation> => {
        let deletions: readonly OwnedOrganizationDeletion[];
        try {
          deletions = await store._api.listOwnedDeletions();
        } catch {
          if (!destroyRef.destroyed) store.deletions.reload();
          return 'uncertain';
        }
        if (!destroyRef.destroyed) store.deletions.set(deletions);
        if (deletions.some((deletion: OwnedOrganizationDeletion) => deletion.id === deletionId)) {
          return pending;
        }
        try {
          const organization: OrganizationChoice | undefined = (await store._api.listMine()).find(
            (item: OrganizationChoice) => item.id === organizationId,
          );
          if (organization === undefined) return 'deleted';
          return organization.deletion === null ? 'cancelled' : 'uncertain';
        } catch {
          return 'uncertain';
        }
      };

      return {
        reload(): void {
          store.deletions.reload();
        },

        async cancel(deletionId: string, organizationId: string): Promise<DeletionCancellation> {
          if (store.pendingId() !== null) return 'skipped';
          patchState(store, { pendingId: deletionId });
          let outcome: DeletionCancellation;
          try {
            await store._api.cancelDeletion(deletionId);
            outcome = 'cancelled';
          } catch (error: unknown) {
            const problem: ApiProblem | null = readProblem(error);
            if (problem?.status === 404 && problem.code === 'organization-deletion.not-found') {
              outcome = 'gone';
            } else if (problem?.status === 503) {
              outcome = await settle(deletionId, organizationId, 'unavailable');
            } else if (isUnknownWriteOutcome(error)) {
              outcome = await settle(deletionId, organizationId, 'uncertain');
            } else {
              outcome = 'failed';
            }
          }
          if (!destroyRef.destroyed) {
            patchState(store, { pendingId: null });
            if (outcome === 'cancelled' || outcome === 'gone' || outcome === 'deleted') {
              store.deletions.reload();
            }
          }
          return outcome;
        },
      };
    }),
  );
}

/**
 * Constant OwnedDeletionsStore
 *
 * @description
 * State of the pending deletions of the organizations the person owns, provided by the chooser.
 *
 * @type {Type<OwnedDeletionsStoreInstance>}
 */
export const OwnedDeletionsStore: Type<OwnedDeletionsStoreInstance> = createOwnedDeletionsStore();
