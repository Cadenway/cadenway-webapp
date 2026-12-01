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

import { isDroppedOrganizationWrite, isUnknownWriteOutcome, readProblem } from '@core/api';

import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import { InvitationLinkApi } from '../../data-access/services/invitation-link-api/invitation-link-api.service';
import type {
  InvitationLinkSettings,
  OrganizationInvitationLink,
} from '../../models/invitation-link/invitation-link.interface';

/**
 * Type InvitationLinkAction
 *
 * @description
 * A write of the link: turning it on, giving it a new token, or turning it off.
 *
 * @type {'create' | 'regenerate' | 'disable'}
 */
export type InvitationLinkAction = 'create' | 'regenerate' | 'disable';

/**
 * Type InvitationLinkOutcome
 *
 * @description
 * How a write ended: `done`; `uncertain` when it may still have been applied (no answer, `408`,
 * `5xx`, `409 idempotency.request-in-progress`), the same action then being safe to send again
 * under the same key; `superseded` when the key replayed a link a later change replaced; `failed`
 * for a refusal; `dropped` when the organization changed, the page went away or the session
 * organization moved (the workspace recovery takes over); `skipped` when another write ran.
 *
 * @type {'done' | 'uncertain' | 'superseded' | 'failed' | 'dropped' | 'skipped'}
 */
export type InvitationLinkOutcome =
  'done' | 'uncertain' | 'superseded' | 'failed' | 'dropped' | 'skipped';

/**
 * Interface KeptKey
 *
 * @description
 * The `Idempotency-Key` of a write whose outcome is unknown, kept so that repeating the same
 * action sends it again: the same settings for a creation, any regeneration (the key belongs to the
 * user action, not to the link a reread shows, which the lost regeneration may itself have made).
 */
interface KeptKey {
  // #region Properties
  /**
   * Property organizationId
   *
   * @description
   * The organization the write was for.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationId: string;

  /**
   * Property action
   *
   * @description
   * The keyed action.
   *
   * @type {'create' | 'regenerate'}
   * @readonly
   */
  readonly action: 'create' | 'regenerate';

  /**
   * Property subject
   *
   * @description
   * What the action was sent with: the settings of a creation; `REGENERATION` for a regeneration,
   * which takes no settings.
   *
   * @type {string}
   * @readonly
   */
  readonly subject: string;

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
 * Interface InvitationLinkState
 *
 * @description
 * The write under way and the key kept after an unknown outcome.
 */
interface InvitationLinkState {
  // #region Properties
  /**
   * Property pending
   *
   * @description
   * The write under way, or null.
   *
   * @type {InvitationLinkAction | null}
   * @readonly
   */
  readonly pending: InvitationLinkAction | null;

  /**
   * Property _kept
   *
   * @description
   * The key of the last write of unknown outcome, or null.
   *
   * @type {KeptKey | null}
   * @readonly
   */
  readonly _kept: KeptKey | null;
  // #endregion
}

/**
 * Interface InvitationLinkStoreInstance
 *
 * @description
 * What the Members page reads and calls for the invitation link card.
 */
export interface InvitationLinkStoreInstance {
  // #region Properties
  /**
   * Property link
   *
   * @description
   * The link of the workspace organization, null when there is none; idle for whoever is not an
   * owner or administrator, whom the API answers `403`.
   *
   * @type {ResourceRef<OrganizationInvitationLink | null | undefined>}
   * @readonly
   */
  readonly link: ResourceRef<OrganizationInvitationLink | null | undefined>;

  /**
   * Property readable
   *
   * @description
   * Whether the person may manage the link (owner or administrator).
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly readable: Signal<boolean>;

  /**
   * Property current
   *
   * @description
   * The link shown, null when off or not read yet.
   *
   * @type {Signal<OrganizationInvitationLink | null>}
   * @readonly
   */
  readonly current: Signal<OrganizationInvitationLink | null>;

  /**
   * Property loading
   *
   * @description
   * Whether the link is read and nothing is shown yet.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly loading: Signal<boolean>;

  /**
   * Property failed
   *
   * @description
   * Whether the read failed (a secondary read: inline error with `Retry`).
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
   * @type {Signal<InvitationLinkAction | null>}
   * @readonly
   */
  readonly pending: Signal<InvitationLinkAction | null>;
  // #endregion

  // #region Methods
  /**
   * Method retry
   *
   * @description
   * Reads the link again.
   */
  retry(): void;

  /**
   * Method enable
   *
   * @description
   * Turns the link on with these settings, replacing any link.
   *
   * @param {InvitationLinkSettings} settings - The settings.
   * @returns {Promise<InvitationLinkOutcome>} How it ended.
   */
  enable(settings: InvitationLinkSettings): Promise<InvitationLinkOutcome>;

  /**
   * Method regenerate
   *
   * @description
   * Gives the link shown a new token.
   *
   * @returns {Promise<InvitationLinkOutcome>} How it ended.
   */
  regenerate(): Promise<InvitationLinkOutcome>;

  /**
   * Method disable
   *
   * @description
   * Turns the link off.
   *
   * @returns {Promise<InvitationLinkOutcome>} How it ended.
   */
  disable(): Promise<InvitationLinkOutcome>;
  // #endregion
}

/**
 * Constant REGENERATION
 *
 * @description
 * The subject of a regeneration, which takes no settings: any regeneration repeats the one kept.
 *
 * @type {string}
 */
const REGENERATION: string = 'regeneration';

/**
 * Function settingsSubject
 *
 * @description
 * What identifies the body of a creation, compared to reuse its key.
 *
 * @param {InvitationLinkSettings} settings - The settings.
 * @returns {string} The subject.
 */
function settingsSubject(settings: InvitationLinkSettings): string {
  return `${String(settings.validityDays)}|${settings.allowedEmailDomain ?? ''}`;
}

/**
 * Function createInvitationLinkStore
 *
 * @description
 * Creates the store of the invitation link card, provided by the Members page. The link is a
 * secondary read keyed by the workspace organization, for the owner and administrators only; a
 * failure shows inline with `Retry`. One write runs at a time. Each user action sends a fresh
 * `Idempotency-Key`, except the repetition of an action whose outcome was unknown (a creation with
 * the same settings, or any regeneration, whatever link a reread shows since), which sends the key
 * kept, so the gateway replays the original token rather than rotating again, or answers
 * `replay-superseded`. A success drops the key, as does a definite refusal of the kept action; a
 * refusal of another action, which applied nothing, keeps it. A `409
 * invitation-link.replay-superseded` reads the link again: the replayed token no longer works. A
 * write of unknown outcome reads the link again, without taking that read as its answer. Every
 * write is bound to the organization shown when it starts and to the page; a switch drops the key
 * and any late answer.
 *
 * @returns {Type<InvitationLinkStoreInstance>} The store provider.
 */
function createInvitationLinkStore(): Type<InvitationLinkStoreInstance> {
  return signalStore(
    withState<InvitationLinkState>({ pending: null, _kept: null }),
    withProps(() => {
      const api: InvitationLinkApi = inject(InvitationLinkApi);
      const workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);
      const readable: Signal<boolean> = computed((): boolean => workspace.can('admin'));
      return {
        _api: api,
        _workspace: workspace,
        readable,
        link: resource({
          params: (): string | undefined => (readable() ? workspace.organization().id : undefined),
          loader: ({
            abortSignal,
          }: {
            abortSignal: AbortSignal;
          }): Promise<OrganizationInvitationLink | null> => api.current(abortSignal),
        }),
      };
    }),
    withComputed((store) => ({
      current: (): OrganizationInvitationLink | null =>
        store.link.hasValue() ? (store.link.value() ?? null) : null,
      loading: (): boolean => store.link.status() === 'loading',
      failed: (): boolean => store.link.status() === 'error',
    })),
    withMethods((store, destroyRef: DestroyRef = inject(DestroyRef)) => {
      // Runs a write bound to the organization shown and classifies its end; `send` gives the link
      // after it, `onUnknown` keeps the key of an unknown outcome.
      const write: (
        action: InvitationLinkAction,
        send: (organizationId: string) => Promise<OrganizationInvitationLink | null>,
        onUnknown?: (organizationId: string) => void,
      ) => Promise<InvitationLinkOutcome> = async (
        action: InvitationLinkAction,
        send: (organizationId: string) => Promise<OrganizationInvitationLink | null>,
        onUnknown?: (organizationId: string) => void,
      ): Promise<InvitationLinkOutcome> => {
        if (store.pending() !== null || !store.readable()) return 'skipped';
        const organizationId: string = store._workspace.organization().id;
        const stillWanted: () => boolean = (): boolean =>
          !destroyRef.destroyed && store._workspace.organization().id === organizationId;
        patchState(store, { pending: action });
        try {
          const link: OrganizationInvitationLink | null = await send(organizationId);
          if (!stillWanted()) return 'dropped';
          patchState(store, { _kept: null });
          store.link.set(link);
          return 'done';
        } catch (error: unknown) {
          if (!stillWanted() || isDroppedOrganizationWrite(error)) return 'dropped';
          const problem: ReturnType<typeof readProblem> = readProblem(error);
          const ownKey: boolean = store._kept()?.action === action;
          if (problem?.status === 409 && problem.code === 'invitation-link.replay-superseded') {
            if (ownKey) patchState(store, { _kept: null });
            store.link.reload();
            return 'superseded';
          }
          if (isUnknownWriteOutcome(error)) {
            onUnknown?.(organizationId);
            store.link.reload();
            return 'uncertain';
          }
          // A definite refusal applied nothing and stores no replay: a later repetition of the
          // same action may run under a new key. A refusal of another action leaves the kept key.
          if (ownKey) patchState(store, { _kept: null });
          return 'failed';
        } finally {
          if (!destroyRef.destroyed) patchState(store, { pending: null });
        }
      };

      // The key of an action: the one kept for the same action, subject and organization, else a
      // fresh one for this user action.
      const keyFor: (action: 'create' | 'regenerate', subject: string) => string = (
        action: 'create' | 'regenerate',
        subject: string,
      ): string => {
        const kept: KeptKey | null = store._kept();
        return kept !== null &&
          kept.action === action &&
          kept.subject === subject &&
          kept.organizationId === store._workspace.organization().id
          ? kept.key
          : crypto.randomUUID();
      };

      return {
        _forget: signalMethod<string>((organizationId: string): void => {
          if (store._kept() !== null && store._kept()?.organizationId !== organizationId) {
            patchState(store, { _kept: null });
          }
        }),

        retry(): void {
          store.link.reload();
        },

        enable(settings: InvitationLinkSettings): Promise<InvitationLinkOutcome> {
          const subject: string = settingsSubject(settings);
          const key: string = keyFor('create', subject);
          return write(
            'create',
            () => store._api.create(settings, key),
            (organizationId: string) => {
              patchState(store, { _kept: { organizationId, action: 'create', subject, key } });
            },
          );
        },

        regenerate(): Promise<InvitationLinkOutcome> {
          const link: OrganizationInvitationLink | null = store.current();
          if (link === null) return Promise.resolve('skipped');
          const key: string = keyFor('regenerate', REGENERATION);
          return write(
            'regenerate',
            () => store._api.regenerate(key),
            (organizationId: string) => {
              patchState(store, {
                _kept: { organizationId, action: 'regenerate', subject: REGENERATION, key },
              });
            },
          );
        },

        disable(): Promise<InvitationLinkOutcome> {
          return write('disable', async (): Promise<null> => {
            await store._api.disable();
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
 * Constant InvitationLinkStore
 *
 * @description
 * State of the invitation link card, provided by the Members page.
 *
 * @type {Type<InvitationLinkStoreInstance>}
 */
export const InvitationLinkStore: Type<InvitationLinkStoreInstance> = createInvitationLinkStore();
