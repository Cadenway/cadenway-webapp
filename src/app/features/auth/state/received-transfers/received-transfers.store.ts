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

import { type ApiProblem, readProblem } from '@core/api';

import { OrganizationApi } from '../../data-access/services/organization-api/organization-api.service';
import type { ReceivedOwnershipTransfer } from '../../models/organization/organization.interface';

/**
 * Type ReceivedTransferAnswer
 *
 * @description
 * How an answer ended: `accepted` or `declined`; `gone` when the transfer no longer stands
 * (`404 ownership-transfer.not-found`, `409 ownership-transfer.not-pending`); `failed` for
 * another refusal or no answer; `skipped` when another answer ran.
 *
 * @type {'accepted' | 'declined' | 'gone' | 'failed' | 'skipped'}
 */
export type ReceivedTransferAnswer = 'accepted' | 'declined' | 'gone' | 'failed' | 'skipped';

/**
 * Interface ReceivedTransfersState
 *
 * @description
 * The transfers answered and the answer under way.
 */
interface ReceivedTransfersState {
  // #region Properties
  /**
   * Property _answered
   *
   * @description
   * The transfers answered or found gone, hidden from the list.
   *
   * @type {readonly string[]}
   * @readonly
   */
  readonly _answered: readonly string[];

  /**
   * Property pendingId
   *
   * @description
   * The transfer being answered, or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly pendingId: string | null;
  // #endregion
}

/**
 * Interface ReceivedTransfersStoreInstance
 *
 * @description
 * What the chooser reads and calls for the transfers proposed to the person.
 */
export interface ReceivedTransfersStoreInstance {
  // #region Properties
  /**
   * Property transfers
   *
   * @description
   * The pending transfers proposed to the person, from every organization; none while the
   * transfers are not served (`503 upstream.unavailable`).
   *
   * @type {ResourceRef<readonly ReceivedOwnershipTransfer[] | undefined>}
   * @readonly
   */
  readonly transfers: ResourceRef<readonly ReceivedOwnershipTransfer[] | undefined>;

  /**
   * Property pending
   *
   * @description
   * The transfers still to answer.
   *
   * @type {Signal<readonly ReceivedOwnershipTransfer[]>}
   * @readonly
   */
  readonly pending: Signal<readonly ReceivedOwnershipTransfer[]>;

  /**
   * Property failed
   *
   * @description
   * Whether the list could not be read.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly failed: Signal<boolean>;

  /**
   * Property pendingId
   *
   * @description
   * The transfer being answered, or null.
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
   * Reads the list again.
   */
  reload(): void;

  /**
   * Method accept
   *
   * @description
   * Becomes the owner of the transfer's organization.
   *
   * @param {ReceivedOwnershipTransfer} transfer - The transfer.
   * @returns {Promise<ReceivedTransferAnswer>} How it ended.
   */
  accept(transfer: ReceivedOwnershipTransfer): Promise<ReceivedTransferAnswer>;

  /**
   * Method decline
   *
   * @description
   * Declines the transfer.
   *
   * @param {ReceivedOwnershipTransfer} transfer - The transfer.
   * @returns {Promise<ReceivedTransferAnswer>} How it ended.
   */
  decline(transfer: ReceivedOwnershipTransfer): Promise<ReceivedTransferAnswer>;
  // #endregion
}

/**
 * Function isGone
 *
 * @description
 * Whether a refusal says the transfer no longer stands.
 *
 * @param {ApiProblem | null} problem - The problem.
 * @returns {boolean} Whether it is gone.
 */
function isGone(problem: ApiProblem | null): boolean {
  return (
    (problem?.status === 404 && problem.code === 'ownership-transfer.not-found') ||
    (problem?.status === 409 && problem.code === 'ownership-transfer.not-pending')
  );
}

/**
 * Function createReceivedTransfersStore
 *
 * @description
 * Creates the store of the transfers of ownership proposed to the person, provided by the
 * chooser (`/organizations`): the mockup has no page for the proposed owner, so they answer next
 * to their invitations. The list reads every page; while organization-service does not serve the
 * transfers (`503 upstream.unavailable`) it is empty, without an error. One answer runs at a
 * time; an answered transfer, or one that no longer stands, leaves the list.
 *
 * @returns {Type<ReceivedTransfersStoreInstance>} The store provider.
 */
function createReceivedTransfersStore(): Type<ReceivedTransfersStoreInstance> {
  return signalStore(
    withState<ReceivedTransfersState>({ _answered: [], pendingId: null }),
    withProps(() => {
      const api: OrganizationApi = inject(OrganizationApi);
      return {
        _api: api,
        transfers: resource({
          loader: async (): Promise<readonly ReceivedOwnershipTransfer[]> => {
            try {
              return await api.listReceivedTransfers();
            } catch (error: unknown) {
              const problem: ApiProblem | null = readProblem(error);
              if (problem?.status === 503 && problem.code === 'upstream.unavailable') return [];
              throw error;
            }
          },
        }),
      };
    }),
    withComputed((store) => ({
      pending: (): readonly ReceivedOwnershipTransfer[] =>
        (store.transfers.hasValue() ? store.transfers.value() : []).filter(
          (transfer: ReceivedOwnershipTransfer) => !store._answered().includes(transfer.id),
        ),
      failed: (): boolean => store.transfers.status() === 'error',
    })),
    withMethods((store, destroyRef: DestroyRef = inject(DestroyRef)) => {
      const answer: (
        transfer: ReceivedOwnershipTransfer,
        send: (id: string) => Promise<void>,
        done: ReceivedTransferAnswer,
      ) => Promise<ReceivedTransferAnswer> = async (
        transfer: ReceivedOwnershipTransfer,
        send: (id: string) => Promise<void>,
        done: ReceivedTransferAnswer,
      ): Promise<ReceivedTransferAnswer> => {
        if (store.pendingId() !== null) return 'skipped';
        patchState(store, { pendingId: transfer.id });
        let outcome: ReceivedTransferAnswer;
        try {
          await send(transfer.id);
          outcome = done;
        } catch (error: unknown) {
          outcome = isGone(readProblem(error)) ? 'gone' : 'failed';
        }
        if (!destroyRef.destroyed) {
          patchState(store, (state: ReceivedTransfersState) => ({
            pendingId: null,
            _answered: outcome === 'failed' ? state._answered : [...state._answered, transfer.id],
          }));
        }
        return outcome;
      };
      return {
        reload(): void {
          store.transfers.reload();
        },
        accept(transfer: ReceivedOwnershipTransfer): Promise<ReceivedTransferAnswer> {
          return answer(transfer, (id: string) => store._api.acceptTransfer(id), 'accepted');
        },
        decline(transfer: ReceivedOwnershipTransfer): Promise<ReceivedTransferAnswer> {
          return answer(transfer, (id: string) => store._api.declineTransfer(id), 'declined');
        },
      };
    }),
  );
}

/**
 * Constant ReceivedTransfersStore
 *
 * @description
 * State of the transfers proposed to the person, provided by the chooser.
 *
 * @type {Type<ReceivedTransfersStoreInstance>}
 */
export const ReceivedTransfersStore: Type<ReceivedTransfersStoreInstance> =
  createReceivedTransfersStore();
