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
import type { ReceivedOwnershipTransfer } from '../../models/organization/organization.interface';

/**
 * Type ReceivedTransferAnswer
 *
 * @description
 * How an answer ended: `accepted` or `declined`; `gone` when the transfer no longer stands
 * (`404 ownership-transfer.not-found`, `409 ownership-transfer.not-pending`); after an answer of
 * unknown outcome, what the list read again shows: `unsettled-pending` (still listed, the answer
 * may yet apply), `unsettled-gone` (no longer pending) or `unsettled` (the read failed too);
 * `failed` for a definite refusal; `skipped` when another answer ran.
 *
 * @type {string}
 */
export type ReceivedTransferAnswer =
  | 'accepted'
  | 'declined'
  | 'gone'
  | 'unsettled-pending'
  | 'unsettled-gone'
  | 'unsettled'
  | 'failed'
  | 'skipped';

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
   * The pending transfers proposed to the person, from every organization; none while the read
   * failed.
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
   * Property unavailable
   *
   * @description
   * Whether the failed read answered `503 upstream.unavailable` twice: organization-service has
   * the transfers switched off (the contract's rollout switch) or is down, which the gateway
   * answers alike. A transfer may then be pending unseen, so the chooser says discreetly that the
   * transfers could not be checked, with `Retry`; any other failure is reported with the alert
   * and `Retry`.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly unavailable: Signal<boolean>;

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
 * to their invitations. The list reads every page. A read answered `503 upstream.unavailable` is
 * read once more at once; answered so again, it is `unavailable`: the transfers switched off by
 * organization-service (`organizations.yaml`, Rollout of the transfer) or an outage, which cannot
 * be told apart. Any other failed read is a failure with `Retry`.
 * One answer runs at a time; an answered transfer, or one that no longer stands, leaves the list.
 * An answer of unknown outcome (`isUnknownWriteOutcome`) is never reported as a failure: the list
 * is read again, and only that read settles whether the transfer still stands.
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
          loader: (): Promise<readonly ReceivedOwnershipTransfer[]> =>
            retryWhenUpstreamUnavailable(() => api.listReceivedTransfers()),
        }),
      };
    }),
    withComputed((store) => ({
      pending: (): readonly ReceivedOwnershipTransfer[] =>
        (store.transfers.hasValue() ? store.transfers.value() : []).filter(
          (transfer: ReceivedOwnershipTransfer) => !store._answered().includes(transfer.id),
        ),
      failed: (): boolean => store.transfers.status() === 'error',
      unavailable: (): boolean =>
        store.transfers.status() === 'error' && isUpstreamUnavailable(store.transfers.error()),
    })),
    withMethods((store, destroyRef: DestroyRef = inject(DestroyRef)) => {
      // After an answer of unknown outcome, reads the list again: a transfer still listed is
      // pending (the answer may yet apply), one gone is no longer pending, which the read alone
      // cannot tie to this answer. A failed read settles nothing and reads the list again.
      const settle: (
        transfer: ReceivedOwnershipTransfer,
      ) => Promise<ReceivedTransferAnswer> = async (
        transfer: ReceivedOwnershipTransfer,
      ): Promise<ReceivedTransferAnswer> => {
        try {
          const listed: readonly ReceivedOwnershipTransfer[] =
            await store._api.listReceivedTransfers();
          if (!destroyRef.destroyed) store.transfers.set(listed);
          return listed.some((item: ReceivedOwnershipTransfer) => item.id === transfer.id)
            ? 'unsettled-pending'
            : 'unsettled-gone';
        } catch {
          if (!destroyRef.destroyed) store.transfers.reload();
          return 'unsettled';
        }
      };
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
          if (isGone(readProblem(error))) {
            outcome = 'gone';
          } else if (isUnknownWriteOutcome(error)) {
            outcome = await settle(transfer);
          } else {
            outcome = 'failed';
          }
        }
        if (!destroyRef.destroyed) {
          patchState(store, (state: ReceivedTransfersState) => ({
            pendingId: null,
            _answered:
              outcome === 'failed' || outcome === 'unsettled-pending' || outcome === 'unsettled'
                ? state._answered
                : [...state._answered, transfer.id],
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
