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

import { OrganizationDeletionApi } from '../../data-access/services/organization-deletion-api/organization-deletion-api.service';
import type {
  OrganizationDeletionImpact,
  ScheduledOrganizationDeletion,
} from '../../models/organization-deletion/organization-deletion.interface';

/**
 * Constant UNAVAILABLE
 *
 * @description
 * The impact read of a release of organization-service that does not serve the deletion yet.
 *
 * @type {'unavailable'}
 */
const UNAVAILABLE: 'unavailable' = 'unavailable';

/**
 * Type DeletionImpactRead
 *
 * @description
 * What the impact read answered: the impact, or the routes not served yet.
 *
 * @type {OrganizationDeletionImpact | 'unavailable'}
 */
export type DeletionImpactRead = OrganizationDeletionImpact | typeof UNAVAILABLE;

/**
 * Type OrganizationDeletionOutcome
 *
 * @description
 * How a scheduling ended: `scheduled` (a `202`, a deletion already pending, or a lost answer the
 * owner's pending deletions show went through); `uncertain` when it may still have been applied
 * and the pending deletions do not show it yet, or could not be read (sending it again replays it
 * under the same key); `superseded` when the key replayed a deletion cancelled since; `mismatch`
 * for `422 organization.deletion-confirmation-mismatch` (the name changed since it was read);
 * `outdated` for `412 request.version-mismatch`; `unavailable` (`503 upstream.unavailable`, the
 * routes not served yet, once the pending deletions read do not list the organization);
 * `cancelled` when the reauthentication dialog was closed; `dropped` after
 * an organization switch or once the page is gone; `failed` for another refusal; `skipped` when
 * another scheduling ran or the person is not the owner.
 *
 * @type {string}
 */
export type OrganizationDeletionOutcome =
  | 'scheduled'
  | 'uncertain'
  | 'superseded'
  | 'mismatch'
  | 'outdated'
  | 'unavailable'
  | 'cancelled'
  | 'dropped'
  | 'failed'
  | 'skipped';

/**
 * Type PendingDeletionCheck
 *
 * @description
 * What the owner's pending deletions say of the organization after an ambiguous answer: `listed`
 * (the scheduling went through), `absent` (it did not, so far) or `unknown` (the read failed).
 *
 * @type {'listed' | 'absent' | 'unknown'}
 */
type PendingDeletionCheck = 'listed' | 'absent' | 'unknown';

/**
 * Interface KeptDeletionKey
 *
 * @description
 * The `Idempotency-Key` of a scheduling whose outcome is unknown, sent again by a scheduling of
 * the same organization with the same confirmation, so the gateway replays it.
 */
interface KeptDeletionKey {
  // #region Properties
  /**
   * Property organizationId
   *
   * @description
   * The organization of the scheduling.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationId: string;

  /**
   * Property confirmationName
   *
   * @description
   * The name sent; another body under the same key would answer `422 idempotency.key-reused`.
   *
   * @type {string}
   * @readonly
   */
  readonly confirmationName: string;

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
 * Interface OrganizationDeletionState
 *
 * @description
 * The scheduling under way, the key kept and the organization found unavailable.
 */
interface OrganizationDeletionState {
  // #region Properties
  /**
   * Property pending
   *
   * @description
   * Whether a scheduling is under way.
   *
   * @type {boolean}
   * @readonly
   */
  readonly pending: boolean;

  /**
   * Property _kept
   *
   * @description
   * The key of the last scheduling of unknown outcome, or null.
   *
   * @type {KeptDeletionKey | null}
   * @readonly
   */
  readonly _kept: KeptDeletionKey | null;

  /**
   * Property _refusedFor
   *
   * @description
   * The organization a scheduling found the deletion unavailable for (`503 upstream.unavailable`).
   *
   * @type {string | null}
   * @readonly
   */
  readonly _refusedFor: string | null;
  // #endregion
}

/**
 * Interface OrganizationDeletionStoreInstance
 *
 * @description
 * What the General page reads and calls for the deletion of the organization.
 */
export interface OrganizationDeletionStoreInstance {
  // #region Properties
  /**
   * Property impact
   *
   * @description
   * The impact read, for the owner only (idle for anybody else).
   *
   * @type {ResourceRef<DeletionImpactRead | undefined>}
   * @readonly
   */
  readonly impact: ResourceRef<DeletionImpactRead | undefined>;

  /**
   * Property owner
   *
   * @description
   * Whether the person owns the organization, the only one who may delete it.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly owner: Signal<boolean>;

  /**
   * Property current
   *
   * @description
   * What the deletion removes, or null while not read or unavailable.
   *
   * @type {Signal<OrganizationDeletionImpact | null>}
   * @readonly
   */
  readonly current: Signal<OrganizationDeletionImpact | null>;

  /**
   * Property unavailable
   *
   * @description
   * Whether the deletion is not served yet (`503 upstream.unavailable`).
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly unavailable: Signal<boolean>;

  /**
   * Property loading
   *
   * @description
   * Whether the impact is read and nothing is shown yet.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly loading: Signal<boolean>;

  /**
   * Property failed
   *
   * @description
   * Whether the impact read failed otherwise (inline error with `Retry`).
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly failed: Signal<boolean>;

  /**
   * Property pending
   *
   * @description
   * Whether a scheduling is under way.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly pending: Signal<boolean>;
  // #endregion

  // #region Methods
  /**
   * Method retry
   *
   * @description
   * Reads the impact again.
   */
  retry(): void;

  /**
   * Method schedule
   *
   * @description
   * Schedules the deletion of the organization, through the reauthentication the gateway asks for.
   *
   * @param {string} confirmationName - The name typed to confirm, trimmed.
   * @param {number} version - The organization version shown (`If-Match`).
   * @returns {Promise<OrganizationDeletionOutcome>} How it ended.
   */
  schedule(confirmationName: string, version: number): Promise<OrganizationDeletionOutcome>;
  // #endregion
}

/**
 * Function isUnavailable
 *
 * @description
 * Whether a problem says the deletion routes are not served (`503 upstream.unavailable`).
 *
 * @param {ApiProblem | null} problem - The problem.
 * @returns {boolean} Whether the deletion is unavailable.
 */
function isUnavailable(problem: ApiProblem | null): boolean {
  return problem?.status === 503 && problem.code === 'upstream.unavailable';
}

/**
 * Function isOrganizationLeft
 *
 * @description
 * Whether the gateway no longer gives the session this organization
 * (`403 organization.not-selected`, `404 organization.not-found`): what a scheduling sent again
 * after its deletion committed usually answers, before any replay.
 *
 * @param {ApiProblem | null} problem - The problem.
 * @returns {boolean} Whether the organization left the session.
 */
function isOrganizationLeft(problem: ApiProblem | null): boolean {
  return (
    (problem?.status === 403 && problem.code === 'organization.not-selected') ||
    (problem?.status === 404 && problem.code === 'organization.not-found')
  );
}

/**
 * Function createOrganizationDeletionStore
 *
 * @description
 * Creates the store of the deletion of the organization, provided by the General page. The
 * impact is a secondary read keyed by the workspace organization, for its owner only;
 * `503 upstream.unavailable` (organization-service has not enabled the deletion yet) shows the
 * action unavailable, another failure an inline error with `Retry`. A scheduling runs through
 * Account's `ReauthenticationService`: on `403 auth.reauthentication-required` the person confirms
 * who they are, then the same request is sent again with the same `Idempotency-Key` and the same
 * `If-Match`. Each user action has a fresh key, except a scheduling of the same organization with
 * the same name after an unknown outcome, which sends the kept key so the gateway replays it. An
 * unknown outcome, a `503` (which the gateway answers alike for a route not served and an
 * outage) and a refusal saying the organization left the session read the owner's pending
 * deletions (`GET /v1/me/organization-deletions`), as the contract asks: listed, the deletion is
 * scheduled; unread, it is uncertain, never reported as not done. One scheduling runs at a time,
 * bound to the organization and the page it started on.
 *
 * @returns {Type<OrganizationDeletionStoreInstance>} The store provider.
 */
function createOrganizationDeletionStore(): Type<OrganizationDeletionStoreInstance> {
  return signalStore(
    withState<OrganizationDeletionState>({ pending: false, _kept: null, _refusedFor: null }),
    withProps(() => {
      const api: OrganizationDeletionApi = inject(OrganizationDeletionApi);
      const workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);
      const owner: Signal<boolean> = computed((): boolean => workspace.role() === 'owner');
      return {
        _api: api,
        _workspace: workspace,
        _reauthentication: inject(ReauthenticationService),
        owner,
        impact: resource({
          params: (): string | undefined => (owner() ? workspace.organization().id : undefined),
          loader: async ({
            abortSignal,
          }: {
            abortSignal: AbortSignal;
          }): Promise<DeletionImpactRead> => {
            try {
              return await api.impact(abortSignal);
            } catch (error: unknown) {
              if (isUnavailable(readProblem(error))) return UNAVAILABLE;
              throw error;
            }
          },
        }),
      };
    }),
    withComputed((store) => {
      const read: Signal<DeletionImpactRead | undefined> = computed(
        (): DeletionImpactRead | undefined =>
          store.impact.hasValue() ? store.impact.value() : undefined,
      );
      return {
        current: (): OrganizationDeletionImpact | null => {
          const value: DeletionImpactRead | undefined = read();
          return value === undefined || value === UNAVAILABLE ? null : value;
        },
        unavailable: (): boolean =>
          read() === UNAVAILABLE || store._refusedFor() === store._workspace.organization().id,
        loading: (): boolean => store.impact.status() === 'loading',
        failed: (): boolean => store.impact.status() === 'error',
      };
    }),
    withMethods((store, destroyRef: DestroyRef = inject(DestroyRef)) => {
      // Whether the owner's pending deletions list this organization: `listed`, `absent`, or
      // `unknown` when the read fails, which proves nothing either way.
      const listed: (organizationId: string) => Promise<PendingDeletionCheck> = async (
        organizationId: string,
      ): Promise<PendingDeletionCheck> => {
        try {
          return (await store._api.pending()).some(
            (deletion: ScheduledOrganizationDeletion) => deletion.organizationId === organizationId,
          )
            ? 'listed'
            : 'absent';
        } catch {
          return 'unknown';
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
          store.impact.reload();
        },

        async schedule(
          confirmationName: string,
          version: number,
        ): Promise<OrganizationDeletionOutcome> {
          if (store.pending() || !store.owner()) return 'skipped';
          const organizationId: string = store._workspace.organization().id;
          const kept: KeptDeletionKey | null = store._kept();
          const key: string =
            kept !== null &&
            kept.organizationId === organizationId &&
            kept.confirmationName === confirmationName
              ? kept.key
              : crypto.randomUUID();
          const stillWanted: () => boolean = (): boolean =>
            !destroyRef.destroyed && store._workspace.organization().id === organizationId;
          const keep: () => void = (): void => {
            patchState(store, { _kept: { organizationId, confirmationName, key } });
          };
          const abandoned: Error = new Error('The deletion of the organization was abandoned.');
          patchState(store, { pending: true });
          try {
            // The retry after a reauthentication sends the same key and version, and nothing once
            // the organization changed or the page went away.
            await store._reauthentication.run(async (): Promise<string> => {
              if (!stillWanted()) throw abandoned;
              return store._api.schedule(confirmationName, version, key);
            });
            if (!stillWanted()) return 'dropped';
            patchState(store, { _kept: null });
            return 'scheduled';
          } catch (error: unknown) {
            if (error instanceof ReauthenticationCancelledError) return 'cancelled';
            if (!stillWanted() || isDroppedOrganizationWrite(error)) return 'dropped';
            const problem: ApiProblem | null = readProblem(error);
            if (isUnavailable(problem)) {
              // The gateway answers a route organization-service does not serve as it answers an
              // outage, so the pending deletions settle it: listed, it went through; absent,
              // nothing ran and the deletion is not available; unread, it may have run. The key
              // stays until it is known to have gone through.
              keep();
              const check: PendingDeletionCheck = await listed(organizationId);
              if (!stillWanted()) return 'dropped';
              if (check === 'listed') {
                patchState(store, { _kept: null });
                return 'scheduled';
              }
              if (check === 'unknown') return 'uncertain';
              patchState(store, { _refusedFor: organizationId });
              return 'unavailable';
            }
            if (problem?.status === 409 && problem.code === 'organization.deletion-scheduled') {
              patchState(store, { _kept: null });
              return 'scheduled';
            }
            if (
              problem?.status === 409 &&
              problem.code === 'organization.deletion-replay-superseded'
            ) {
              patchState(store, { _kept: null });
              return 'superseded';
            }
            const unknown: boolean = isUnknownWriteOutcome(error);
            if (unknown || isOrganizationLeft(problem)) {
              if (unknown) keep();
              const check: PendingDeletionCheck = await listed(organizationId);
              if (!stillWanted()) return 'dropped';
              if (check === 'listed') {
                patchState(store, { _kept: null });
                return 'scheduled';
              }
              return unknown || check === 'unknown' ? 'uncertain' : 'failed';
            }
            patchState(store, { _kept: null });
            if (problem?.status === 412 && problem.code === 'request.version-mismatch') {
              return 'outdated';
            }
            if (
              problem?.status === 422 &&
              problem.code === 'organization.deletion-confirmation-mismatch'
            ) {
              return 'mismatch';
            }
            return 'failed';
          } finally {
            if (!destroyRef.destroyed) patchState(store, { pending: false });
          }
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
 * Constant OrganizationDeletionStore
 *
 * @description
 * State of the deletion of the organization, provided by the General page.
 *
 * @type {Type<OrganizationDeletionStoreInstance>}
 */
export const OrganizationDeletionStore: Type<OrganizationDeletionStoreInstance> =
  createOrganizationDeletionStore();
