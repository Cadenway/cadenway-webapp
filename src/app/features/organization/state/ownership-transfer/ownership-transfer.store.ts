import {
  computed,
  DestroyRef,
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

import {
  type ApiProblem,
  isDroppedOrganizationWrite,
  isUnknownWriteOutcome,
  readProblem,
} from '@core/api';

import {
  ReauthenticationCancelledError,
  ReauthenticationService,
} from '@features/account/reauthentication';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import { MembersApi } from '../../data-access/services/members-api/members-api.service';
import { OwnershipTransferApi } from '../../data-access/services/ownership-transfer-api/ownership-transfer-api.service';
import type { MemberPage, OrganizationMember } from '../../models/member/member.interface';
import type {
  PendingOwnershipTransfer,
  TransferCandidate,
} from '../../models/ownership-transfer/ownership-transfer.interface';

/**
 * Constant CANDIDATES_LIMIT
 *
 * @description
 * No limit: the recipient picker reads every page of administrators and members, so every
 * eligible member can be chosen, however large the organization.
 *
 * @type {number}
 */
const CANDIDATES_LIMIT: number = Number.MAX_SAFE_INTEGER;

/**
 * Constant UNAVAILABLE
 *
 * @description
 * The read of a release of organization-service that does not serve the transfers yet.
 *
 * @type {'unavailable'}
 */
const UNAVAILABLE: 'unavailable' = 'unavailable';

/**
 * Type TransferRead
 *
 * @description
 * What the transfer read answered: the transfer, none, or the routes not served yet.
 *
 * @type {PendingOwnershipTransfer | null | 'unavailable'}
 */
export type TransferRead = PendingOwnershipTransfer | null | typeof UNAVAILABLE;

/**
 * Type OwnershipTransferOutcome
 *
 * @description
 * How a request or a cancellation ended: `done`; `uncertain` when it may still have been applied
 * (sending the same request again replays it under the same key); `superseded` when the key
 * replayed a transfer that is no longer the pending one; `outdated` for
 * `412 request.version-mismatch` (the organization changed since it was read);
 * `ineligible` (`422 ownership-transfer.recipient-ineligible`); `member-gone`
 * (`404 member.not-found`); `unavailable` (`503 upstream.unavailable`, the routes not served
 * yet); `cancelled` when the reauthentication dialog was closed; `dropped` after an organization
 * switch, once the page is gone or for another session organization; `failed` for another
 * refusal; `skipped` when another write ran.
 *
 * @type {string}
 */
export type OwnershipTransferOutcome =
  | 'done'
  | 'uncertain'
  | 'superseded'
  | 'outdated'
  | 'ineligible'
  | 'member-gone'
  | 'unavailable'
  | 'cancelled'
  | 'dropped'
  | 'failed'
  | 'skipped';

/**
 * Interface KeptTransferKey
 *
 * @description
 * The `Idempotency-Key` of a request whose outcome is unknown, sent again by a request to the
 * same member of the same organization.
 */
interface KeptTransferKey {
  // #region Properties
  /**
   * Property organizationId
   *
   * @description
   * The organization of the request.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationId: string;

  /**
   * Property memberId
   *
   * @description
   * The proposed owner.
   *
   * @type {string}
   * @readonly
   */
  readonly memberId: string;

  /**
   * Property key
   *
   * @description
   * The key sent.
   *
   * @type {string}
   * @readonly
   */
  readonly key: string;
  // #endregion
}

/**
 * Interface OwnershipTransferState
 *
 * @description
 * The write under way, the key kept and whether the picker's candidates are wanted.
 */
interface OwnershipTransferState {
  // #region Properties
  /**
   * Property pending
   *
   * @description
   * The write under way, or null.
   *
   * @type {'request' | 'cancel' | null}
   * @readonly
   */
  readonly pending: 'request' | 'cancel' | null;

  /**
   * Property _kept
   *
   * @description
   * The key of the last request of unknown outcome, or null.
   *
   * @type {KeptTransferKey | null}
   * @readonly
   */
  readonly _kept: KeptTransferKey | null;

  /**
   * Property _candidatesFor
   *
   * @description
   * The organization whose candidates the picker asked for, or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly _candidatesFor: string | null;

  /**
   * Property _refusedFor
   *
   * @description
   * The organization a write found the transfers unavailable for (`503 upstream.unavailable`).
   *
   * @type {string | null}
   * @readonly
   */
  readonly _refusedFor: string | null;
  // #endregion
}

/**
 * Interface OwnershipTransferStoreInstance
 *
 * @description
 * What the General page reads and calls for the transfer of ownership.
 */
export interface OwnershipTransferStoreInstance {
  // #region Properties
  /**
   * Property transfer
   *
   * @description
   * The transfer read, for the owner only (idle for anybody else).
   *
   * @type {ResourceRef<TransferRead | undefined>}
   * @readonly
   */
  readonly transfer: ResourceRef<TransferRead | undefined>;

  /**
   * Property candidates
   *
   * @description
   * The administrators and members the picker offers, read once it opens.
   *
   * @type {ResourceRef<readonly TransferCandidate[] | undefined>}
   * @readonly
   */
  readonly candidates: ResourceRef<readonly TransferCandidate[] | undefined>;

  /**
   * Property owner
   *
   * @description
   * Whether the person owns the organization, the only one who may transfer it.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly owner: Signal<boolean>;

  /**
   * Property current
   *
   * @description
   * The pending or expired transfer, or null.
   *
   * @type {Signal<PendingOwnershipTransfer | null>}
   * @readonly
   */
  readonly current: Signal<PendingOwnershipTransfer | null>;

  /**
   * Property unavailable
   *
   * @description
   * Whether the transfers are not served yet (`503 upstream.unavailable`).
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly unavailable: Signal<boolean>;

  /**
   * Property loading
   *
   * @description
   * Whether the transfer is read and nothing is shown yet.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly loading: Signal<boolean>;

  /**
   * Property failed
   *
   * @description
   * Whether the transfer read failed otherwise (inline error with `Retry`).
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly failed: Signal<boolean>;

  /**
   * Property pending
   *
   * @description
   * The write under way, or null.
   *
   * @type {Signal<'request' | 'cancel' | null>}
   * @readonly
   */
  readonly pending: Signal<'request' | 'cancel' | null>;
  // #endregion

  // #region Methods
  /**
   * Method retry
   *
   * @description
   * Reads the transfer again.
   */
  retry(): void;

  /**
   * Method loadCandidates
   *
   * @description
   * Reads the administrators and members for the picker, again each time it opens.
   */
  loadCandidates(): void;

  /**
   * Method request
   *
   * @description
   * Asks a member to become the owner, through the reauthentication the gateway may ask for.
   *
   * @param {string} memberId - The proposed owner.
   * @param {number} version - The organization version shown (`If-Match`).
   * @returns {Promise<OwnershipTransferOutcome>} How it ended.
   */
  request(memberId: string, version: number): Promise<OwnershipTransferOutcome>;

  /**
   * Method cancel
   *
   * @description
   * Cancels the pending transfer.
   *
   * @returns {Promise<OwnershipTransferOutcome>} How it ended.
   */
  cancel(): Promise<OwnershipTransferOutcome>;
  // #endregion
}

/**
 * Function isUnavailable
 *
 * @description
 * Whether a problem says the transfer routes are not served (`503 upstream.unavailable`).
 *
 * @param {ApiProblem | null} problem - The problem.
 * @returns {boolean} Whether the transfers are unavailable.
 */
function isUnavailable(problem: ApiProblem | null): boolean {
  return problem?.status === 503 && problem.code === 'upstream.unavailable';
}

/**
 * Function toCandidate
 *
 * @description
 * A member of the picker.
 *
 * @param {OrganizationMember} member - The member.
 * @returns {TransferCandidate} The candidate.
 */
function toCandidate(member: OrganizationMember): TransferCandidate {
  return {
    memberId: member.id,
    name: member.name,
    role: member.role === 'admin' ? 'admin' : 'member',
  };
}

/**
 * Function createOwnershipTransferStore
 *
 * @description
 * Creates the store of the transfer of ownership, provided by the General page. The transfer is
 * a secondary read keyed by the workspace organization, for its owner only; `503
 * upstream.unavailable` (organization-service has not enabled the transfers yet) shows the
 * action unavailable, another failure an inline error with `Retry`. A request runs through
 * Account's `ReauthenticationService`: on `403 auth.reauthentication-required` the person
 * confirms who they are, then the same request is sent again with the same `Idempotency-Key` and
 * the same `If-Match`. Each user action has a fresh key, except a request to the same member after
 * an unknown outcome, which sends the kept key so the gateway replays the original transfer. One
 * write runs at a time, bound to the organization and the page it started on.
 *
 * @returns {Type<OwnershipTransferStoreInstance>} The store provider.
 */
function createOwnershipTransferStore(): Type<OwnershipTransferStoreInstance> {
  return signalStore(
    withState<OwnershipTransferState>({
      pending: null,
      _kept: null,
      _candidatesFor: null,
      _refusedFor: null,
    }),
    withProps((store) => {
      const api: OwnershipTransferApi = inject(OwnershipTransferApi);
      const members: MembersApi = inject(MembersApi);
      const workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);
      const owner: Signal<boolean> = computed((): boolean => workspace.role() === 'owner');
      return {
        _api: api,
        _workspace: workspace,
        _reauthentication: inject(ReauthenticationService),
        owner,
        transfer: resource({
          params: (): string | undefined => (owner() ? workspace.organization().id : undefined),
          loader: async ({ abortSignal }: { abortSignal: AbortSignal }): Promise<TransferRead> => {
            try {
              return await api.current(abortSignal);
            } catch (error: unknown) {
              if (isUnavailable(readProblem(error))) return UNAVAILABLE;
              throw error;
            }
          },
        }),
        candidates: resource({
          params: (): string | undefined => {
            const organizationId: string = workspace.organization().id;
            return store._candidatesFor() === organizationId ? organizationId : undefined;
          },
          loader: async ({
            abortSignal,
          }: {
            abortSignal: AbortSignal;
          }): Promise<readonly TransferCandidate[]> => {
            const page: MemberPage = await members.all(
              { search: '', roles: ['admin', 'member'] },
              CANDIDATES_LIMIT,
              abortSignal,
            );
            return page.items
              .filter(
                (member: OrganizationMember) => member.role === 'admin' || member.role === 'member',
              )
              .map(toCandidate);
          },
        }),
      };
    }),
    withComputed((store) => {
      const read: Signal<TransferRead | undefined> = computed((): TransferRead | undefined =>
        store.transfer.hasValue() ? store.transfer.value() : undefined,
      );
      return {
        current: (): PendingOwnershipTransfer | null => {
          const value: TransferRead | undefined = read();
          return value === undefined || value === UNAVAILABLE ? null : value;
        },
        unavailable: (): boolean =>
          read() === UNAVAILABLE || store._refusedFor() === store._workspace.organization().id,
        loading: (): boolean => store.transfer.status() === 'loading',
        failed: (): boolean => store.transfer.status() === 'error',
      };
    }),
    withMethods((store, destroyRef: DestroyRef = inject(DestroyRef)) => {
      // Runs a write bound to the organization shown and classifies its end. `send` gives the
      // transfer after it; `onUnknown` keeps the key of a request of unknown outcome.
      const write: (
        action: 'request' | 'cancel',
        send: () => Promise<PendingOwnershipTransfer | null>,
        onUnknown?: (organizationId: string) => void,
      ) => Promise<OwnershipTransferOutcome> = async (
        action: 'request' | 'cancel',
        send: () => Promise<PendingOwnershipTransfer | null>,
        onUnknown?: (organizationId: string) => void,
      ): Promise<OwnershipTransferOutcome> => {
        if (store.pending() !== null || !store.owner()) return 'skipped';
        const organizationId: string = store._workspace.organization().id;
        const stillWanted: () => boolean = (): boolean =>
          !destroyRef.destroyed && store._workspace.organization().id === organizationId;
        patchState(store, { pending: action });
        try {
          const transfer: PendingOwnershipTransfer | null = await send();
          if (!stillWanted()) return 'dropped';
          patchState(store, { _kept: null });
          store.transfer.set(transfer);
          return 'done';
        } catch (error: unknown) {
          if (error instanceof ReauthenticationCancelledError) return 'cancelled';
          if (!stillWanted() || isDroppedOrganizationWrite(error)) return 'dropped';
          const problem: ApiProblem | null = readProblem(error);
          if (isUnavailable(problem)) {
            // Nothing ran: the release does not serve the route. The key stays, in case the
            // same request is made once it does.
            onUnknown?.(organizationId);
            patchState(store, { _refusedFor: organizationId });
            return 'unavailable';
          }
          if (problem?.status === 409 && problem.code === 'ownership-transfer.replay-superseded') {
            patchState(store, { _kept: null });
            store.transfer.reload();
            return 'superseded';
          }
          if (isUnknownWriteOutcome(error)) {
            onUnknown?.(organizationId);
            store.transfer.reload();
            return 'uncertain';
          }
          patchState(store, { _kept: null });
          if (problem?.status === 412 && problem.code === 'request.version-mismatch') {
            return 'outdated';
          }
          if (
            problem?.status === 422 &&
            problem.code === 'ownership-transfer.recipient-ineligible'
          ) {
            store.candidates.reload();
            return 'ineligible';
          }
          if (problem?.status === 404 && problem.code === 'member.not-found') {
            store.candidates.reload();
            return 'member-gone';
          }
          return 'failed';
        } finally {
          if (!destroyRef.destroyed) patchState(store, { pending: null });
        }
      };

      return {
        _forget: signalMethod<string>((organizationId: string): void => {
          if (store._kept() !== null && store._kept()?.organizationId !== organizationId) {
            patchState(store, { _kept: null });
          }
        }),

        retry(): void {
          patchState(store, { _refusedFor: null });
          store.transfer.reload();
        },

        loadCandidates(): void {
          const organizationId: string = store._workspace.organization().id;
          if (store._candidatesFor() === organizationId) {
            store.candidates.reload();
          } else {
            patchState(store, { _candidatesFor: organizationId });
          }
        },

        request(memberId: string, version: number): Promise<OwnershipTransferOutcome> {
          const kept: KeptTransferKey | null = store._kept();
          const key: string =
            kept !== null &&
            kept.memberId === memberId &&
            kept.organizationId === store._workspace.organization().id
              ? kept.key
              : crypto.randomUUID();
          const organizationId: string = store._workspace.organization().id;
          const abandoned: Error = new Error('The transfer request was abandoned.');
          return write(
            'request',
            () =>
              // The retry after a reauthentication sends the same key and version, and nothing
              // once the organization changed or the page went away.
              store._reauthentication.run(async (): Promise<PendingOwnershipTransfer> => {
                if (destroyRef.destroyed || store._workspace.organization().id !== organizationId) {
                  throw abandoned;
                }
                return store._api.request(memberId, version, key);
              }),
            (organization: string) => {
              patchState(store, { _kept: { organizationId: organization, memberId, key } });
            },
          );
        },

        cancel(): Promise<OwnershipTransferOutcome> {
          return write('cancel', async (): Promise<null> => {
            await store._api.cancel();
            return null;
          });
        },
      };
    }),
    withHooks({
      onInit(store): void {
        store._forget(computed((): string => store._workspace.organization().id));
      },
    }),
  );
}

/**
 * Constant OwnershipTransferStore
 *
 * @description
 * State of the transfer of ownership, provided by the General page.
 *
 * @type {Type<OwnershipTransferStoreInstance>}
 */
export const OwnershipTransferStore: Type<OwnershipTransferStoreInstance> =
  createOwnershipTransferStore();
