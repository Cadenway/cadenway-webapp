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
import type { OwnedOrganizationDeletion } from '../../models/organization/organization.interface';

/**
 * Type DeletionCancellation
 *
 * @description
 * How a cancellation ended: `cancelled`; `gone` when the deletion can no longer be cancelled
 * (`404 organization-deletion.not-found`: cancelled already, or carried out); `unavailable`
 * (`503`, organization-service not serving the deletion yet, or down); after an answer of unknown
 * outcome, what the pending deletions read again show: `cancelled` when it is no longer listed,
 * `uncertain` while it still is or when the read failed too; `failed` for another refusal;
 * `skipped` when another cancellation ran.
 *
 * @type {string}
 */
export type DeletionCancellation =
  'cancelled' | 'gone' | 'unavailable' | 'uncertain' | 'failed' | 'skipped';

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
   * The pending deletions read, none while the read runs or failed: the organizations' own
   * `deletion` still shows them, so a failed read adds nothing rather than an error.
   *
   * @type {Signal<readonly OwnedOrganizationDeletion[]>}
   * @readonly
   */
  readonly listed: Signal<readonly OwnedOrganizationDeletion[]>;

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
   * @returns {Promise<DeletionCancellation>} How it ended.
   */
  cancel(deletionId: string): Promise<DeletionCancellation>;
  // #endregion
}

/**
 * Function createOwnedDeletionsStore
 *
 * @description
 * Creates the store of the pending deletions of the organizations the person owns, provided by
 * the chooser (`/organizations`), where the owner finds a scheduled deletion and cancels it
 * (`POST /v1/me/organization-deletions/{deletionId}/cancellation`). The list completes the
 * organizations' own `deletion`; it reads every page. One cancellation runs at a time; an answer
 * of unknown outcome is never reported as a failure: the list is read again, and only that read
 * settles it.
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
          loader: (): Promise<readonly OwnedOrganizationDeletion[]> => api.listOwnedDeletions(),
        }),
      };
    }),
    withComputed((store) => ({
      listed: (): readonly OwnedOrganizationDeletion[] =>
        store.deletions.hasValue() ? store.deletions.value() : [],
    })),
    withMethods((store, destroyRef: DestroyRef = inject(DestroyRef)) => {
      // After an answer of unknown outcome: a deletion no longer listed was cancelled (or carried
      // out, which the owner cannot stop anyway); still listed, or unread, it may not be.
      const settle: (deletionId: string) => Promise<DeletionCancellation> = async (
        deletionId: string,
      ): Promise<DeletionCancellation> => {
        try {
          const listed: readonly OwnedOrganizationDeletion[] =
            await store._api.listOwnedDeletions();
          if (!destroyRef.destroyed) store.deletions.set(listed);
          return listed.some((deletion: OwnedOrganizationDeletion) => deletion.id === deletionId)
            ? 'uncertain'
            : 'cancelled';
        } catch {
          if (!destroyRef.destroyed) store.deletions.reload();
          return 'uncertain';
        }
      };

      return {
        reload(): void {
          store.deletions.reload();
        },

        async cancel(deletionId: string): Promise<DeletionCancellation> {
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
              outcome = 'unavailable';
            } else if (isUnknownWriteOutcome(error)) {
              outcome = await settle(deletionId);
            } else {
              outcome = 'failed';
            }
          }
          if (!destroyRef.destroyed) {
            patchState(store, { pendingId: null });
            if (outcome === 'cancelled' || outcome === 'gone') store.deletions.reload();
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
