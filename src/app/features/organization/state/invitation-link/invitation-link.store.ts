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

import { INVITATION_SETTLE_DELAYS_MS } from '../invitations/invitation-settle-delays.token';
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

  /**
   * Property unsettled
   *
   * @description
   * The write whose outcome is still unknown, or null: until it is settled by an answer, the link
   * shown may be about to change and must not be copied.
   *
   * @type {InvitationLinkAction | null}
   * @readonly
   */
  readonly unsettled: InvitationLinkAction | null;

  /**
   * Property unconfirmed
   *
   * @description
   * Whether the reads after an uncertain write all ended without confirming it: the card asks to
   * reload, and `Copy` waits for a successful read.
   *
   * @type {boolean}
   * @readonly
   */
  readonly unconfirmed: boolean;

  /**
   * Property reloading
   *
   * @description
   * Whether the read asked by `Reload` is under way.
   *
   * @type {boolean}
   * @readonly
   */
  readonly reloading: boolean;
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

  /**
   * Property unsettled
   *
   * @description
   * The write whose outcome is still unknown, or null; `Copy` waits for it.
   *
   * @type {Signal<InvitationLinkAction | null>}
   * @readonly
   */
  readonly unsettled: Signal<InvitationLinkAction | null>;

  /**
   * Property unconfirmed
   *
   * @description
   * Whether an uncertain write could not be confirmed by the reads after it; `Reload` reads the
   * link again.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly unconfirmed: Signal<boolean>;

  /**
   * Property reloading
   *
   * @description
   * Whether `Reload` is reading the link.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly reloading: Signal<boolean>;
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

  /**
   * Method reload
   *
   * @description
   * `Reload` of an unconfirmed change: reads the link; a successful read shows what the server
   * holds and settles the card. A newer write makes its answer change nothing.
   *
   * @returns {Promise<void>} Resolves once read.
   */
  reload(): Promise<void>;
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
 * `Idempotency-Key`, except the explicit repetition of an action whose outcome was unknown (a
 * creation with the same settings, or any regeneration), which sends the key kept, so the gateway
 * replays the original token rather than rotating again, or answers `replay-superseded`. A
 * success drops the key, as does a definite refusal of the kept action; a refusal of another
 * action, which applied nothing, keeps it.
 *
 * No write is ever sent in the background. A write of unknown outcome, or a replay superseded by
 * a later change, leaves the card `unsettled` (`Copy` waits): the link is only read, after each of
 * `INVITATION_SETTLE_DELAYS_MS`, and the first read showing a link other than the one the write
 * started from (none included) is shown and settles the card. Once the waits are spent without
 * such a read, the card is `unconfirmed` and asks to `Reload`, whose successful read settles it.
 * A newer user write cancels the reads of a settling under way; a refusal of that write, which
 * applied nothing, lets the earlier uncertain write settle again. A disabling is never repeated
 * by the store. Every write and read is bound to the organization shown when it starts and to the
 * page; a switch drops the key, the uncertainty and any late answer.
 *
 * @returns {Type<InvitationLinkStoreInstance>} The store provider.
 */
function createInvitationLinkStore(): Type<InvitationLinkStoreInstance> {
  return signalStore(
    withState<InvitationLinkState>({
      pending: null,
      _kept: null,
      unsettled: null,
      unconfirmed: false,
      reloading: false,
    }),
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
      const delays: readonly number[] = inject(INVITATION_SETTLE_DELAYS_MS);
      // Moved by each user write, each settling started and each switch: a confirming read of an
      // older settling, answered after it moved, changes nothing.
      let generation: number = 0;
      // The link the uncertain write started from: `undefined` when any read confirms (after a
      // superseded replay), its id, or null when there was none.
      let uncertainFrom: string | null | undefined = undefined;
      const wait: (ms: number) => Promise<void> = (ms: number): Promise<void> =>
        new Promise<void>((resolve: () => void) => {
          setTimeout(resolve, ms);
        });
      // Whether a read confirms the uncertain write: any read when the write had no starting link
      // to compare with, else a link other than the one it started from (none included).
      const confirms: (link: OrganizationInvitationLink | null) => boolean = (
        link: OrganizationInvitationLink | null,
      ): boolean => uncertainFrom === undefined || (link?.id ?? null) !== uncertainFrom;
      // Settles an uncertain write by reading only: after each wait the link is read, and a read
      // that confirms it is shown and settles it. No write is ever sent in the background. Once
      // the waits are spent, `unconfirmed` asks the person to reload.
      const settle: (organizationId: string) => Promise<void> = async (
        organizationId: string,
      ): Promise<void> => {
        generation += 1;
        const mine: number = generation;
        const current: () => boolean = (): boolean =>
          !destroyRef.destroyed &&
          generation === mine &&
          store._workspace.organization().id === organizationId &&
          store.unsettled() !== null;
        patchState(store, { unconfirmed: false });
        for (const ms of delays) {
          await wait(ms);
          if (!current()) return;
          let link: OrganizationInvitationLink | null;
          try {
            link = await store._api.current();
          } catch {
            continue;
          }
          if (!current()) return;
          if (confirms(link)) {
            patchState(store, { unsettled: null, unconfirmed: false });
            store.link.set(link);
            return;
          }
        }
        if (current()) patchState(store, { unconfirmed: true });
      };
      // Runs a user write bound to the organization shown and classifies its end; `send` gives the
      // link after it, `onUnknown` keeps the key of an unknown outcome.
      const write: (
        action: InvitationLinkAction,
        send: () => Promise<OrganizationInvitationLink | null>,
        onUnknown?: (organizationId: string) => void,
      ) => Promise<InvitationLinkOutcome> = async (
        action: InvitationLinkAction,
        send: () => Promise<OrganizationInvitationLink | null>,
        onUnknown?: (organizationId: string) => void,
      ): Promise<InvitationLinkOutcome> => {
        if (store.pending() !== null || !store.readable()) return 'skipped';
        const organizationId: string = store._workspace.organization().id;
        const before: string | null = store.current()?.id ?? null;
        // A newer user write cancels the reads of a settling under way.
        generation += 1;
        const stillWanted: () => boolean = (): boolean =>
          !destroyRef.destroyed && store._workspace.organization().id === organizationId;
        patchState(store, { pending: action });
        try {
          const link: OrganizationInvitationLink | null = await send();
          if (!stillWanted()) return 'dropped';
          patchState(store, { _kept: null, unsettled: null, unconfirmed: false });
          store.link.set(link);
          return 'done';
        } catch (error: unknown) {
          if (!stillWanted() || isDroppedOrganizationWrite(error)) return 'dropped';
          const problem: ReturnType<typeof readProblem> = readProblem(error);
          const ownKey: boolean = store._kept()?.action === action;
          if (problem?.status === 409 && problem.code === 'invitation-link.replay-superseded') {
            if (ownKey) patchState(store, { _kept: null });
            // The replayed link was replaced: any read shows the link that stands.
            uncertainFrom = undefined;
            patchState(store, { unsettled: action });
            void settle(organizationId);
            return 'superseded';
          }
          if (isUnknownWriteOutcome(error)) {
            onUnknown?.(organizationId);
            uncertainFrom = before;
            patchState(store, { unsettled: action });
            void settle(organizationId);
            return 'uncertain';
          }
          // A definite refusal applied nothing and stores no replay: a later repetition of the
          // same action may run under a new key. A refusal of another action leaves the kept key,
          // and an earlier uncertain write it interrupted goes on settling.
          if (ownKey) patchState(store, { _kept: null });
          if (store.unsettled() !== null) void settle(organizationId);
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
          generation += 1;
          if (store.unsettled() !== null || store.unconfirmed()) {
            patchState(store, { unsettled: null, unconfirmed: false });
          }
        }),

        retry(): void {
          store.link.reload();
        },

        async reload(): Promise<void> {
          if (store.pending() !== null) return;
          const organizationId: string = store._workspace.organization().id;
          generation += 1;
          const mine: number = generation;
          patchState(store, { reloading: true });
          try {
            const link: OrganizationInvitationLink | null = await store._api.current();
            if (
              destroyRef.destroyed ||
              generation !== mine ||
              store._workspace.organization().id !== organizationId
            ) {
              return;
            }
            // A successful read: the card is what the server holds now.
            patchState(store, { unsettled: null, unconfirmed: false });
            store.link.set(link);
          } catch {
            // The notice and its Reload stay.
          } finally {
            if (!destroyRef.destroyed) patchState(store, { reloading: false });
          }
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
