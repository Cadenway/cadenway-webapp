import {
  computed,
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

import { workspacePath } from '@core/routing';

import { authProblem } from '../../utils/auth-problem/auth-problem.util';
import { OrganizationApi } from '../../data-access/services/organization-api/organization-api.service';
import { AuthStorageService } from '../../services/auth-storage/auth-storage.service';
import {
  type CreationSettlement,
  LateCreation,
  type PendingCreation,
} from '../../services/late-creation/late-creation.service';
import type { AuthProblem } from '../../models/auth-problem/auth-problem.interface';
import type {
  OrganizationChoice,
  ReceivedInvitation,
} from '../../models/organization/organization.interface';
import {
  type CreatedOrganizationRecovery,
  type LostLogo,
  readStoredCreatedOrganization,
  readStoredLostLogo,
  type StoredForAccount,
} from '../../utils/created-organization/created-organization.util';

/**
 * Constant UNDO_DELAY_MS
 *
 * @description
 * How long a refusal can be undone before it is sent, as long as the mockup's toasts last.
 *
 * @type {number}
 */
const UNDO_DELAY_MS: number = 6_000;

/**
 * Interface StoredRecords
 *
 * @description
 * The recovery records the tab keeps for the signed-in account (`AuthStorageService`).
 */
interface StoredRecords {
  // #region Properties
  /**
   * Property created
   *
   * @description
   * The organization created while the session could not move to it, or null.
   *
   * @type {OrganizationChoice | null}
   * @readonly
   */
  readonly created: OrganizationChoice | null;

  /**
   * Property lostLogo
   *
   * @description
   * The created organization whose chosen logo could not be uploaded, or null.
   *
   * @type {LostLogo | null}
   * @readonly
   */
  readonly lostLogo: LostLogo | null;
  // #endregion
}

/**
 * Function listsCreation
 *
 * @description
 * Whether a read of the organizations shows a pending creation: an organization the person owns
 * under the submitted name that they did not own when the creation was submitted
 * (`ownedBefore`). The name alone is never enough, since an organization that already had it
 * would end the pending state while the request may still commit a second one; without the
 * snapshot, no read shows it and only the creation's own answer ends the pending state.
 *
 * @param {readonly OrganizationChoice[] | null} listed - The organizations read, or null.
 * @param {PendingCreation} creation - The pending creation.
 * @returns {boolean} Whether the read shows it.
 */
function listsCreation(
  listed: readonly OrganizationChoice[] | null,
  creation: PendingCreation,
): boolean {
  const ownedBefore: readonly string[] | null = creation.ownedBefore;
  if (ownedBefore === null) return false;
  const name: string = creation.name.trim();
  return (
    listed?.some(
      (item: OrganizationChoice): boolean =>
        item.role === 'owner' && item.name.trim() === name && !ownedBefore.includes(item.id),
    ) === true
  );
}

/**
 * Type ChoiceAction
 *
 * @description
 * The chooser action a refusal belongs to.
 *
 * @type {'choose' | 'accept' | 'refuse'}
 */
export type ChoiceAction = 'choose' | 'accept' | 'refuse';

/**
 * Interface OrganizationChoiceState
 *
 * @description
 * Actions of the chooser on top of its two reads.
 */
interface OrganizationChoiceState {
  // #region Properties
  /**
   * Property pendingId
   *
   * @description
   * Organization or invitation being acted on, or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly pendingId: string | null;

  /**
   * Property failure
   *
   * @description
   * The last refused action and its problem, or null.
   *
   * @type {{ readonly action: ChoiceAction; readonly problem: AuthProblem } | null}
   * @readonly
   */
  readonly failure: { readonly action: ChoiceAction; readonly problem: AuthProblem } | null;

  /**
   * Property joined
   *
   * @description
   * Organizations joined during this visit, shown first with `New`.
   *
   * @type {readonly OrganizationChoice[]}
   * @readonly
   */
  readonly joined: readonly OrganizationChoice[];

  /**
   * Property refused
   *
   * @description
   * The invitation refused last, still undoable, or null.
   *
   * @type {ReceivedInvitation | null}
   * @readonly
   */
  readonly refused: ReceivedInvitation | null;

  /**
   * Property _answered
   *
   * @description
   * Invitations accepted or refused during this visit, hidden from the list.
   *
   * @type {readonly string[]}
   * @readonly
   */
  readonly _answered: readonly string[];

  /**
   * Property _created
   *
   * @description
   * An organization just created whose session switch failed, kept apart from the reads until a
   * successful organizations read lists it; never merged into `joined`.
   *
   * @type {OrganizationChoice | null}
   * @readonly
   */
  readonly _created: OrganizationChoice | null;

  /**
   * Property _lostLogo
   *
   * @description
   * The organization just created whose chosen logo could not be uploaded, or null; independent
   * of `_created` and of the reads.
   *
   * @type {LostLogo | null}
   * @readonly
   */
  readonly _lostLogo: LostLogo | null;

  /**
   * Property _accountId
   *
   * @description
   * The signed-in account the chooser restored its records for (`restoreCreated`), or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly _accountId: string | null;
  // #endregion
}

/**
 * Interface OrganizationChoiceStoreInstance
 *
 * @description
 * Public API of the chooser store.
 */
interface OrganizationChoiceStoreInstance {
  // #region Properties
  /**
   * Property organizations
   *
   * @description
   * The caller's organizations, loading, loaded or failed.
   *
   * @type {ResourceRef<readonly OrganizationChoice[] | undefined>}
   * @readonly
   */
  readonly organizations: ResourceRef<readonly OrganizationChoice[] | undefined>;

  /**
   * Property invitations
   *
   * @description
   * The invitations addressed to the caller, loading, loaded or failed.
   *
   * @type {ResourceRef<readonly ReceivedInvitation[] | undefined>}
   * @readonly
   */
  readonly invitations: ResourceRef<readonly ReceivedInvitation[] | undefined>;

  /**
   * Property choices
   *
   * @description
   * Organizations joined during this visit first, then the listed ones.
   *
   * @type {Signal<readonly OrganizationChoice[]>}
   * @readonly
   */
  readonly choices: Signal<readonly OrganizationChoice[]>;

  /**
   * Property recovery
   *
   * @description
   * The organization just created whose switch failed (`restoreCreated`), while no successful
   * organizations read lists it yet, or null. Once listed, the listed record, deletion included,
   * is the only one shown and the recovery is forgotten for good, its stored record included.
   *
   * @type {Signal<OrganizationChoice | null>}
   * @readonly
   */
  readonly recovery: Signal<OrganizationChoice | null>;

  /**
   * Property lostLogo
   *
   * @description
   * The organization just created whose chosen logo could not be uploaded (`restoreCreated`), or
   * null. It does not depend on the reads: the organization may already be listed.
   *
   * @type {Signal<LostLogo | null>}
   * @readonly
   */
  readonly lostLogo: Signal<LostLogo | null>;

  /**
   * Property creationPending
   *
   * @description
   * A creation of the signed-in account that got no answer in time and may still be applied
   * (`LateCreation`), while no organizations read shows it, or null. Its late answer ends it: a
   * success restores the recovery records again and reloads the organizations, a failure only
   * ends it.
   *
   * @type {Signal<PendingCreation | null>}
   * @readonly
   */
  readonly creationPending: Signal<PendingCreation | null>;

  /**
   * Property pendingInvitations
   *
   * @description
   * Invitations still to answer.
   *
   * @type {Signal<readonly ReceivedInvitation[]>}
   * @readonly
   */
  readonly pendingInvitations: Signal<readonly ReceivedInvitation[]>;

  /**
   * Property loadProblem
   *
   * @description
   * Problem of the failed organization list, or null.
   *
   * @type {Signal<AuthProblem | null>}
   * @readonly
   */
  readonly loadProblem: Signal<AuthProblem | null>;

  /**
   * Property invitationsProblem
   *
   * @description
   * Problem of the failed invitation list, or null; the page shows it inline with `Retry`
   * instead of an empty list.
   *
   * @type {Signal<AuthProblem | null>}
   * @readonly
   */
  readonly invitationsProblem: Signal<AuthProblem | null>;

  /**
   * Property pendingId
   *
   * @description
   * Organization or invitation being acted on.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  readonly pendingId: Signal<string | null>;

  /**
   * Property failure
   *
   * @description
   * The last refused action.
   *
   * @type {Signal<{ readonly action: ChoiceAction; readonly problem: AuthProblem } | null>}
   * @readonly
   */
  readonly failure: Signal<{ readonly action: ChoiceAction; readonly problem: AuthProblem } | null>;

  /**
   * Property joined
   *
   * @description
   * Organizations joined during this visit.
   *
   * @type {Signal<readonly OrganizationChoice[]>}
   * @readonly
   */
  readonly joined: Signal<readonly OrganizationChoice[]>;

  /**
   * Property refused
   *
   * @description
   * The invitation refused last, still undoable.
   *
   * @type {Signal<ReceivedInvitation | null>}
   * @readonly
   */
  readonly refused: Signal<ReceivedInvitation | null>;
  // #endregion

  // #region Methods
  /**
   * Method reload
   *
   * @description
   * Reads the organizations and the invitations again (`Retry`).
   */
  reload(): void;

  /**
   * Method reloadInvitations
   *
   * @description
   * Reads the invitations again (`Retry` of their inline error).
   */
  reloadInvitations(): void;

  /**
   * Method choose
   *
   * @description
   * Makes an organization the session's current one.
   *
   * @param {OrganizationChoice} organization - The chosen organization.
   * @returns {Promise<string | null>} Its workspace path, or null when refused.
   */
  choose(organization: OrganizationChoice): Promise<string | null>;

  /**
   * Method accept
   *
   * @description
   * Joins the organization of an invitation; it then shows first with `New`.
   *
   * @param {ReceivedInvitation} invitation - The invitation.
   * @returns {Promise<void>} Resolves once handled.
   */
  accept(invitation: ReceivedInvitation): Promise<void>;

  /**
   * Method restoreCreated
   *
   * @description
   * Offers, as the `recovery`, an organization the person has just created whose session switch
   * failed, and as `lostLogo` one whose chosen logo could not be uploaded: what the navigation
   * from the creation hands over, else the records the tab keeps for the signed-in account
   * (`AuthStorageService`), which survive a reload or a later visit. A record of another account is
   * ignored; an expired or unreadable one is forgotten. The recovery stays until a successful
   * organizations read lists it; choosing it retries the switch's `404` like a joined one. It
   * never stands for the listed record. When a creation of that account settles late while the
   * chooser is open (`LateCreation`), its records are restored again and the organizations read
   * again; its lost logo is then said at once and forgotten from the tab.
   *
   * @param {string | null} accountId - The signed-in account, or null when unknown.
   * @param {CreatedOrganizationRecovery | null} handedOver - What the navigation handed over.
   */
  restoreCreated(accountId: string | null, handedOver: CreatedOrganizationRecovery | null): void;

  /**
   * Method acknowledgeLostLogo
   *
   * @description
   * Forgets the stored lost logo once the chooser has said so: it stays in `lostLogo` for this
   * visit only.
   */
  acknowledgeLostLogo(): void;

  /**
   * Method refuse
   *
   * @description
   * Hides an invitation at once and refuses it 6 seconds later unless undone; a refusal still
   * waiting is sent first.
   *
   * @param {ReceivedInvitation} invitation - The invitation.
   */
  refuse(invitation: ReceivedInvitation): void;

  /**
   * Method undoRefuse
   *
   * @description
   * Cancels the waiting refusal and shows the invitation again (`Undo`).
   */
  undoRefuse(): void;
  // #endregion
}

/**
 * Constant initialState
 *
 * @description
 * Nothing pending, joined or refused.
 *
 * @type {OrganizationChoiceState}
 */
const initialState: OrganizationChoiceState = {
  pendingId: null,
  failure: null,
  joined: [],
  refused: null,
  _answered: [],
  _created: null,
  _lostLogo: null,
  _accountId: null,
};

/**
 * Function createOrganizationChoiceStore
 *
 * @description
 * Creates the chooser store, provided by the organizations page. Its two reads are independent
 * resources: a failed one shows its own error with `Retry` and never empties the other. A
 * refusal waits 6 seconds for `Undo` and is sent at once when the page closes.
 *
 * @returns {Type<OrganizationChoiceStoreInstance>} The store provider.
 */
function createOrganizationChoiceStore(): Type<OrganizationChoiceStoreInstance> {
  return signalStore(
    withState(initialState),
    withProps(() => {
      const api: OrganizationApi = inject(OrganizationApi);
      const late: LateCreation = inject(LateCreation);
      return {
        _api: api,
        _storage: inject(AuthStorageService),
        _late: late,
        _settledBefore: late.settled(),
        organizations: resource({ loader: () => api.listMine() }),
        invitations: resource({ loader: () => api.listReceivedInvitations() }),
      };
    }),
    withComputed((store) => ({
      choices: (): readonly OrganizationChoice[] => {
        const listed: readonly OrganizationChoice[] = store.organizations.hasValue()
          ? store.organizations.value()
          : [];
        return [
          ...store.joined(),
          ...listed.filter(
            (item: OrganizationChoice) =>
              !store.joined().some((added: OrganizationChoice) => added.id === item.id),
          ),
        ];
      },
      pendingInvitations: (): readonly ReceivedInvitation[] =>
        (store.invitations.hasValue() ? store.invitations.value() : []).filter(
          (item: ReceivedInvitation) => !store._answered().includes(item.id),
        ),
      loadProblem: (): AuthProblem | null => {
        const error: Error | undefined = store.organizations.error();
        return error === undefined ? null : authProblem(error.cause ?? error);
      },
      recovery: (): OrganizationChoice | null => {
        const created: OrganizationChoice | null = store._created();
        if (created === null || !store.organizations.hasValue()) return created;
        return store.organizations
          .value()
          .some((item: OrganizationChoice) => item.id === created.id)
          ? null
          : created;
      },
      lostLogo: (): LostLogo | null => store._lostLogo(),
      creationPending: (): PendingCreation | null => {
        const pending: PendingCreation | null = store._late.pending();
        const accountId: string | null = store._accountId();
        if (pending === null || accountId === null || pending.accountId !== accountId) return null;
        return listsCreation(
          store.organizations.hasValue() ? store.organizations.value() : null,
          pending,
        )
          ? null
          : pending;
      },
      invitationsProblem: (): AuthProblem | null => {
        const error: Error | undefined = store.invitations.error();
        return error === undefined ? null : authProblem(error.cause ?? error);
      },
    })),
    withMethods((store) => {
      let refusal: { readonly id: string; readonly timer: ReturnType<typeof setTimeout> } | null =
        null;

      const sendRefusal: (id: string) => Promise<void> = async (id: string): Promise<void> => {
        refusal = null;
        patchState(store, { refused: null });
        try {
          await store._api.refuseInvitation(id);
        } catch (error: unknown) {
          patchState(store, (state: OrganizationChoiceState) => ({
            _answered: state._answered.filter((answered: string) => answered !== id),
            failure: { action: 'refuse' as const, problem: authProblem(error) },
          }));
        }
      };

      const flush: () => void = (): void => {
        if (refusal === null) return;
        clearTimeout(refusal.timer);
        void sendRefusal(refusal.id);
      };

      const read: <T>(
        accountId: string | null,
        stored: string | null,
        parse: (stored: string, accountId: string, now: number) => StoredForAccount<T>,
        forget: () => void,
      ) => T | null = <T>(
        accountId: string | null,
        stored: string | null,
        parse: (stored: string, accountId: string, now: number) => StoredForAccount<T>,
        forget: () => void,
      ): T | null => {
        if (stored === null || accountId === null) return null;
        const kept: StoredForAccount<T> = parse(stored, accountId, Date.now());
        if (kept === 'stale') forget();
        return kept === 'stale' || kept === 'foreign' ? null : kept;
      };

      const readRecords: (accountId: string | null) => StoredRecords = (
        accountId: string | null,
      ): StoredRecords => ({
        created: read(
          accountId,
          store._storage.createdOrganization(),
          readStoredCreatedOrganization,
          () => {
            store._storage.keepCreatedOrganization(null);
          },
        ),
        lostLogo: read(accountId, store._storage.lostLogo(), readStoredLostLogo, () => {
          store._storage.keepLostLogo(null);
        }),
      });

      return {
        reload(): void {
          store.organizations.reload();
          store.invitations.reload();
        },
        reloadInvitations(): void {
          store.invitations.reload();
        },
        async choose(organization: OrganizationChoice): Promise<string | null> {
          if (store.pendingId() !== null) return null;
          patchState(store, { pendingId: organization.id, failure: null });
          try {
            await store._api.choose(
              organization.id,
              store._created()?.id === organization.id ||
                store.joined().some((item: OrganizationChoice) => item.id === organization.id),
            );
            patchState(store, { pendingId: null });
            return workspacePath(organization.slug);
          } catch (error: unknown) {
            patchState(store, {
              pendingId: null,
              failure: { action: 'choose', problem: authProblem(error) },
            });
            return null;
          }
        },
        async accept(invitation: ReceivedInvitation): Promise<void> {
          if (store.pendingId() !== null) return;
          patchState(store, { pendingId: invitation.id, failure: null });
          try {
            const organization: OrganizationChoice = await store._api.acceptInvitation(
              invitation.id,
            );
            patchState(store, (state: OrganizationChoiceState) => ({
              pendingId: null,
              joined: [organization, ...state.joined],
              _answered: [...state._answered, invitation.id],
            }));
          } catch (error: unknown) {
            patchState(store, {
              pendingId: null,
              failure: { action: 'accept', problem: authProblem(error) },
            });
          }
        },
        restoreCreated(
          accountId: string | null,
          handedOver: CreatedOrganizationRecovery | null,
        ): void {
          const { created, lostLogo }: StoredRecords = readRecords(accountId);
          patchState(store, {
            _accountId: accountId,
            _created: handedOver?.organization ?? created,
            _lostLogo:
              handedOver?.logoLost === true
                ? { organizationId: handedOver.organization.id, name: handedOver.organization.name }
                : lostLogo,
          });
        },
        _followSettlement: signalMethod<CreationSettlement | null>(
          (settlement: CreationSettlement | null): void => {
            if (
              settlement === null ||
              settlement === store._settledBefore ||
              settlement.created === null ||
              settlement.accountId !== store._accountId()
            ) {
              return;
            }
            const { created, lostLogo }: StoredRecords = readRecords(settlement.accountId);
            patchState(store, (state: OrganizationChoiceState) => ({
              _created: created ?? state._created,
              _lostLogo: lostLogo ?? state._lostLogo,
            }));
            if (lostLogo !== null) store._storage.keepLostLogo(null);
            store.organizations.reload();
          },
        ),
        acknowledgeLostLogo(): void {
          store._storage.keepLostLogo(null);
        },
        _forgetListedCreated: signalMethod<readonly OrganizationChoice[] | null>(
          (listed: readonly OrganizationChoice[] | null): void => {
            const created: OrganizationChoice | null = store._created();
            if (
              created !== null &&
              listed?.some((item: OrganizationChoice) => item.id === created.id) === true
            ) {
              patchState(store, { _created: null });
              store._storage.keepCreatedOrganization(null);
            }
            const pending: PendingCreation | null = store._late.pending();
            if (
              pending !== null &&
              pending.accountId === store._accountId() &&
              listsCreation(listed, pending)
            ) {
              store._late.reconcile(pending);
            }
          },
        ),
        refuse(invitation: ReceivedInvitation): void {
          flush();
          patchState(store, (state: OrganizationChoiceState) => ({
            refused: invitation,
            failure: null,
            _answered: [...state._answered, invitation.id],
          }));
          refusal = {
            id: invitation.id,
            timer: setTimeout(() => {
              void sendRefusal(invitation.id);
            }, UNDO_DELAY_MS),
          };
        },
        undoRefuse(): void {
          if (refusal === null) return;
          clearTimeout(refusal.timer);
          const id: string = refusal.id;
          refusal = null;
          patchState(store, (state: OrganizationChoiceState) => ({
            refused: null,
            _answered: state._answered.filter((answered: string) => answered !== id),
          }));
        },
        _flush: flush,
      };
    }),
    withHooks({
      onInit(store): void {
        store._forgetListedCreated(
          computed((): readonly OrganizationChoice[] | null =>
            store.organizations.hasValue() ? store.organizations.value() : null,
          ),
        );
        store._followSettlement(store._late.settled);
      },
      onDestroy(store): void {
        store._flush();
      },
    }),
  );
}

/**
 * Constant OrganizationChoiceStore
 *
 * @description
 * Chooser state, provided by the organizations page.
 *
 * @type {Type<OrganizationChoiceStoreInstance>}
 */
export const OrganizationChoiceStore: Type<OrganizationChoiceStoreInstance> =
  createOrganizationChoiceStore();

/**
 * Type OrganizationChoiceStore
 *
 * @description
 * Instance type of the chooser store.
 *
 * @type {OrganizationChoiceStoreInstance}
 */
export type OrganizationChoiceStore = OrganizationChoiceStoreInstance;
