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
import type { AuthProblem } from '../../models/auth-problem/auth-problem.interface';
import type {
  OrganizationChoice,
  ReceivedInvitation,
} from '../../models/organization/organization.interface';
import {
  CREATED_ORGANIZATION_LIFETIME_MS,
  type CreatedOrganizationRecovery,
  type LostLogo,
  readStoredCreatedOrganization,
  storedCreatedOrganization,
  type StoredCreationOutcome,
  type StoredForAccount,
  type UnresolvedCreation,
  unresolvedCreation,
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
   * Property _lostLogos
   *
   * @description
   * The organizations just created whose chosen logo could not be uploaded, one per creation,
   * oldest first; independent of `_created` and of the reads.
   *
   * @type {readonly LostLogo[]}
   * @readonly
   */
  readonly _lostLogos: readonly LostLogo[];

  /**
   * Property _outcomes
   *
   * @description
   * The creations of the confirmed account whose outcome stays unresolved, oldest first.
   *
   * @type {readonly UnresolvedCreation[]}
   * @readonly
   */
  readonly _outcomes: readonly UnresolvedCreation[];

  /**
   * Property _accountId
   *
   * @description
   * The account the session guard confirmed when the chooser opened, whose records of a creation
   * the chooser reads and forgets, or null when none was confirmed.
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
   * Property lostLogos
   *
   * @description
   * The organizations just created whose chosen logo could not be uploaded (`restoreCreated`), one
   * per creation, oldest first. They do not depend on the reads: an organization may already be
   * listed. Each stays, across reloads, until the person dismisses it (`dismissLostLogo`); a new
   * creation never replaces another one's.
   *
   * @type {Signal<readonly LostLogo[]>}
   * @readonly
   */
  readonly lostLogos: Signal<readonly LostLogo[]>;

  /**
   * Property creationOutcomes
   *
   * @description
   * The creations of the confirmed account whose outcome stays unresolved (`restoreCreated`),
   * oldest first: each shown, across reloads, until the person dismisses it
   * (`dismissCreationOutcome`). An organization of the same name in the list resolves nothing: it
   * may be another one, or the duplicate.
   *
   * @type {Signal<readonly UnresolvedCreation[]>}
   * @readonly
   */
  readonly creationOutcomes: Signal<readonly UnresolvedCreation[]>;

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
   * failed, and as `lostLogos` those whose chosen logo could not be uploaded: what the navigation
   * from the creation hands over, else the records the tab keeps for the signed-in account
   * (`AuthStorageService`), which survive a reload or a later visit; likewise, as the
   * `creationOutcomes`, the creations whose outcome stays unresolved. A handover or a record of
   * another account, or any of them while no session is confirmed, is ignored and left for its
   * owner; an expired or unreadable record is forgotten. The recovery stays until a successful
   * organizations read lists it; choosing it retries the switch's `404` like a joined one. It
   * never stands for the listed record.
   *
   * @param {string | null} accountId - The account of the session the guard confirmed, or null.
   * @param {CreatedOrganizationRecovery | null} handedOver - What the navigation handed over.
   * @param {UnresolvedCreation | null} [handedOutcome] - The unresolved creation the navigation
   * handed over, if any.
   */
  restoreCreated(
    accountId: string | null,
    handedOver: CreatedOrganizationRecovery | null,
    handedOutcome?: UnresolvedCreation | null,
  ): void;

  /**
   * Method dismissLostLogo
   *
   * @description
   * Forgets one creation's lost logo once the person dismissed its notice, its stored record
   * included; the other notices stay.
   *
   * @param {string} organizationId - The created organization.
   */
  dismissLostLogo(organizationId: string): void;

  /**
   * Method dismissCreationOutcome
   *
   * @description
   * Forgets an unresolved creation once the person dismissed its notice, its stored record
   * included. A `duplicate` record that carries an organization the list does not show yet is the
   * only durable recovery of it: the organization is first kept as the account's recovery record
   * (read back, never in place of another organization's), and when that cannot be, the notice
   * is hidden in memory only and its record stays.
   *
   * @param {string} key - The creation's key.
   */
  dismissCreationOutcome(key: string): void;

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
  _lostLogos: [],
  _outcomes: [],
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
      return {
        _api: api,
        _storage: inject(AuthStorageService),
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
      lostLogos: (): readonly LostLogo[] => store._lostLogos(),
      creationOutcomes: (): readonly UnresolvedCreation[] => store._outcomes(),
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
          handedOutcome: UnresolvedCreation | null = null,
        ): void {
          if (accountId === null) {
            patchState(store, {
              _accountId: null,
              _created: null,
              _lostLogos: [],
              _outcomes: [],
            });
            return;
          }
          const read: <T>(
            stored: string | null,
            parse: (stored: string, accountId: string, now: number) => StoredForAccount<T>,
            forget: () => void,
          ) => T | null = <T>(
            stored: string | null,
            parse: (stored: string, accountId: string, now: number) => StoredForAccount<T>,
            forget: () => void,
          ): T | null => {
            if (stored === null) return null;
            const kept: StoredForAccount<T> = parse(stored, accountId, Date.now());
            if (kept === 'stale') forget();
            return kept === 'stale' || kept === 'foreign' ? null : kept;
          };
          const created: OrganizationChoice | null = read(
            store._storage.createdOrganization(accountId),
            readStoredCreatedOrganization,
            () => {
              store._storage.keepCreatedOrganization(accountId, null);
            },
          );
          const lostLogos: LostLogo[] = store._storage.lostLogos(accountId);
          const settled: UnresolvedCreation | null =
            store._storage.settleUnresolvedCreation(accountId);
          const records: StoredCreationOutcome[] = store._storage.creationOutcomes(accountId);
          const outcomes: UnresolvedCreation[] = records.map(unresolvedCreation);
          // A `duplicate` record carries the organization its creation answered: when no recovery
          // record names one (it could not be kept), the most recent such organization, within
          // the recovery's lifetime, is offered the same way.
          const now: number = Date.now();
          const duplicated: OrganizationChoice | null =
            [
              ...(handedOutcome?.accountId === accountId ? [handedOutcome.organization] : []),
              ...records
                .filter(
                  (record: StoredCreationOutcome) =>
                    record.createdAt <= now &&
                    now - record.createdAt < CREATED_ORGANIZATION_LIFETIME_MS,
                )
                .reverse()
                .map((record: StoredCreationOutcome) => record.organization),
            ].find(
              (organization: OrganizationChoice | undefined): organization is OrganizationChoice =>
                organization !== undefined,
            ) ?? null;
          // What the navigation hands over says most (a possible duplicate rather than the
          // unknown outcome its kept entry ends with), so it stands for the record of its key.
          for (const extra of [settled, handedOutcome]) {
            if (extra?.accountId !== accountId) continue;
            const index: number = outcomes.findIndex(
              (stored: UnresolvedCreation) => stored.key === extra.key,
            );
            if (index < 0) outcomes.push(extra);
            else if (extra === handedOutcome) outcomes[index] = extra;
          }
          const own: CreatedOrganizationRecovery | null =
            handedOver?.accountId === accountId ? handedOver : null;
          patchState(store, {
            _accountId: accountId,
            _created: own?.organization ?? created ?? duplicated,
            _lostLogos:
              own?.logoLost === true &&
              !lostLogos.some((lost: LostLogo) => lost.organizationId === own.organization.id)
                ? [
                    ...lostLogos,
                    { organizationId: own.organization.id, name: own.organization.name },
                  ]
                : lostLogos,
            _outcomes: outcomes,
          });
        },
        dismissLostLogo(organizationId: string): void {
          const accountId: string | null = store._accountId();
          if (accountId !== null) store._storage.keepLostLogo(accountId, organizationId, null);
          patchState(store, (state: OrganizationChoiceState) => ({
            _lostLogos: state._lostLogos.filter(
              (lost: LostLogo) => lost.organizationId !== organizationId,
            ),
          }));
        },
        dismissCreationOutcome(key: string): void {
          const accountId: string | null = store._accountId();
          const organization: OrganizationChoice | undefined = store
            ._outcomes()
            .find((outcome: UnresolvedCreation) => outcome.key === key)?.organization;
          const listed: boolean =
            organization !== undefined &&
            store.organizations.hasValue() &&
            store.organizations
              .value()
              .some((item: OrganizationChoice) => item.id === organization.id);
          let recovered: boolean = true;
          if (accountId !== null && organization !== undefined && !listed) {
            const stored: string | null = store._storage.createdOrganization(accountId);
            const kept: StoredForAccount<OrganizationChoice> | null =
              stored === null ? null : readStoredCreatedOrganization(stored, accountId, Date.now());
            if (typeof kept === 'object' && kept !== null) {
              recovered = kept.id === organization.id;
            } else {
              const record: string = storedCreatedOrganization(organization, accountId, Date.now());
              store._storage.keepCreatedOrganization(accountId, record);
              recovered = store._storage.createdOrganization(accountId) === record;
            }
            if (recovered && store._created() === null) {
              patchState(store, { _created: organization });
            }
          }
          if (recovered) store._storage.forgetUnresolvedCreation(key);
          patchState(store, (state: OrganizationChoiceState) => ({
            _outcomes: state._outcomes.filter((outcome: UnresolvedCreation) => outcome.key !== key),
          }));
        },
        _forgetListedCreated: signalMethod<readonly OrganizationChoice[] | null>(
          (listed: readonly OrganizationChoice[] | null): void => {
            const accountId: string | null = store._accountId();
            if (listed === null || accountId === null) return;
            const created: OrganizationChoice | null = store._created();
            if (
              created !== null &&
              listed.some((item: OrganizationChoice) => item.id === created.id)
            ) {
              patchState(store, { _created: null });
              store._storage.keepCreatedOrganization(accountId, null);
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
