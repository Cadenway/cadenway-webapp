import { computed, inject, type Signal, type Type } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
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

import { type MemberStatusMessageChange, RealtimeConnection } from '@core/realtime';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import { MembersApi } from '../../data-access/services/members-api/members-api.service';
import type {
  ColleagueStatus,
  ColleagueStatusFence,
  ColleagueStatusMessage,
  MemberStatusRead,
} from '../../models/colleague-status/colleague-status.interface';

/**
 * Constant MAX_TIMER_DELAY
 *
 * @description
 * The longest delay a browser timer holds, in milliseconds; a later expiry is waited for in steps.
 *
 * @type {number}
 */
const MAX_TIMER_DELAY: number = 2_147_483_647;

/**
 * Interface ColleagueStatusState
 *
 * @description
 * The status messages held for the members of the workspace organization.
 */
interface ColleagueStatusState {
  // #region Properties
  /**
   * Property _organizationId
   *
   * @description
   * The organization the store is bound to, null before the first binding.
   *
   * @type {string | null}
   */
  _organizationId: string | null;

  /**
   * Property _epoch
   *
   * @description
   * The binding: it moves with each organization, so an answer issued before is dropped.
   *
   * @type {number}
   */
  _epoch: number;

  /**
   * Property _held
   *
   * @description
   * The status held for each member read, by membership: its message and version.
   *
   * @type {Readonly<Partial<Record<string, ColleagueStatus>>>}
   */
  _held: Readonly<Partial<Record<string, ColleagueStatus>>>;

  /**
   * Property _noticed
   *
   * @description
   * The greatest version a notice named for each member, kept until the held version reaches it.
   *
   * @type {Readonly<Partial<Record<string, number>>>}
   */
  _noticed: Readonly<Partial<Record<string, number>>>;

  /**
   * Property _removed
   *
   * @description
   * Members a read answered `404 member.not-found` for: a later answer never brings them back.
   *
   * @type {readonly string[]}
   */
  _removed: readonly string[];

  /**
   * Property _shown
   *
   * @description
   * The members the host shows, the only ones a notice reads again.
   *
   * @type {readonly string[]}
   */
  _shown: readonly string[];

  /**
   * Property _now
   *
   * @description
   * The instant the expiries are compared with, in milliseconds since the epoch, moved by each
   * merge and by the expiry timer.
   *
   * @type {number}
   */
  _now: number;
  // #endregion
}

/**
 * Constant initialState
 *
 * @description
 * Nothing held, before the first binding.
 *
 * @type {ColleagueStatusState}
 */
const initialState: ColleagueStatusState = {
  _organizationId: null,
  _epoch: 0,
  _held: {},
  _noticed: {},
  _removed: [],
  _shown: [],
  _now: 0,
};

/**
 * Function without
 *
 * @description
 * A copy of a record without one key.
 *
 * @param {Readonly<Partial<Record<string, T>>>} record - The record.
 * @param {string} key - The key to leave out.
 * @returns {Partial<Record<string, T>>} The copy.
 */
function without<T>(
  record: Readonly<Partial<Record<string, T>>>,
  key: string,
): Partial<Record<string, T>> {
  return Object.fromEntries(
    Object.entries(record).filter(
      ([candidate]: [string, T | undefined]): boolean => candidate !== key,
    ),
  );
}

/**
 * Function mergeStatus
 *
 * @description
 * Merges what a member read says into the status held, monotonically by version: an equal or
 * greater version replaces the held one, a lower one never does. An answer without the status
 * fields clears the message shown and keeps the held version, so an older answer still cannot
 * bring back an older message.
 *
 * @param {ColleagueStatus | undefined} held - The status held, if any.
 * @param {ColleagueStatus | null} read - What the answer carries, null without the fields.
 * @returns {ColleagueStatus | undefined} The status to hold.
 */
export function mergeStatus(
  held: ColleagueStatus | undefined,
  read: ColleagueStatus | null,
): ColleagueStatus | undefined {
  if (read === null)
    return held === undefined ? undefined : { message: null, version: held.version };
  if (held !== undefined && read.version < held.version) return held;
  return read;
}

/**
 * Interface ColleagueStatusStoreInstance
 *
 * @description
 * Public surface of `ColleagueStatusStore`.
 */
export interface ColleagueStatusStoreInstance {
  // #region Properties
  /**
   * Property messages
   *
   * @description
   * The status message of each member that has one, by membership, hidden from its `clearsAt`.
   *
   * @type {Signal<ReadonlyMap<string, ColleagueStatusMessage>>}
   * @readonly
   */
  readonly messages: Signal<ReadonlyMap<string, ColleagueStatusMessage>>;

  /**
   * Property removed
   *
   * @description
   * Members a read found gone from the organization.
   *
   * @type {Signal<ReadonlySet<string>>}
   * @readonly
   */
  readonly removed: Signal<ReadonlySet<string>>;
  // #endregion

  // #region Methods
  /**
   * Method fence
   *
   * @description
   * The organization a member read starts for; pass it to `merge` with the answer.
   *
   * @returns {ColleagueStatusFence} The fence.
   */
  fence(): ColleagueStatusFence;

  /**
   * Method merge
   *
   * @description
   * Merges the statuses of a member read issued under `fence`; dropped when the organization
   * changed since.
   *
   * @param {ColleagueStatusFence} fence - The fence taken when the read started.
   * @param {readonly MemberStatusRead[]} reads - The members it answered.
   */
  merge(fence: ColleagueStatusFence, reads: readonly MemberStatusRead[]): void;

  /**
   * Method show
   *
   * @description
   * Follows the members the host shows: only those are read again for a notice.
   *
   * @param {Signal<readonly string[]> | readonly string[]} memberIds - The members shown.
   */
  show(memberIds: Signal<readonly string[]> | readonly string[]): void;
  // #endregion
}

/**
 * Function createColleagueStatusStore
 *
 * @description
 * Builds `ColleagueStatusStore`.
 *
 * @returns {Type<ColleagueStatusStoreInstance>} The store class.
 */
function createColleagueStatusStore(): Type<ColleagueStatusStoreInstance> {
  return signalStore(
    withState(initialState),
    withProps(() => ({
      _api: inject(MembersApi),
      _workspace: inject<WorkspaceContextPort>(WORKSPACE_CONTEXT),
      _realtime: inject(RealtimeConnection, { optional: true }),
      _reads: { active: new Set<string>(), again: new Set<string>() },
      _life: {
        destroyed: false,
        expiry: undefined as ReturnType<typeof setTimeout> | undefined,
      },
    })),
    withComputed((store) => ({
      messages: computed((): ReadonlyMap<string, ColleagueStatusMessage> => {
        const now: number = store._now();
        const messages: Map<string, ColleagueStatusMessage> = new Map<
          string,
          ColleagueStatusMessage
        >();
        if (store._organizationId() !== store._workspace.organization().id) return messages;
        for (const [memberId, status] of Object.entries(store._held())) {
          const message: ColleagueStatusMessage | null = status?.message ?? null;
          if (message !== null && (message.clearsAt === null || message.clearsAt > now)) {
            messages.set(memberId, message);
          }
        }
        return messages;
      }),
      removed: computed((): ReadonlySet<string> => new Set<string>(store._removed())),
    })),
    withMethods((store) => {
      const stopExpiry: () => void = (): void => {
        clearTimeout(store._life.expiry);
        store._life.expiry = undefined;
      };
      // Moves `_now` at the next expiry of a message held, so `messages` hides it without a read.
      const scheduleExpiry: () => void = (): void => {
        stopExpiry();
        const now: number = store._now();
        let next: number | null = null;
        for (const status of Object.values(store._held())) {
          const clearsAt: number | null = status?.message?.clearsAt ?? null;
          if (clearsAt !== null && clearsAt > now && (next === null || clearsAt < next)) {
            next = clearsAt;
          }
        }
        if (next === null || store._life.destroyed) return;
        store._life.expiry = setTimeout(
          (): void => {
            store._life.expiry = undefined;
            patchState(store, { _now: Date.now() });
            scheduleExpiry();
          },
          Math.min(Math.max(next - now, 0), MAX_TIMER_DELAY),
        );
      };
      // Binds to the workspace organization at once, so a fence taken right after a switch, before
      // the binding's reaction ran, already belongs to the new organization.
      const sync: () => void = (): void => {
        const organizationId: string = store._workspace.organization().id;
        if (organizationId === store._organizationId()) return;
        stopExpiry();
        store._reads.active.clear();
        store._reads.again.clear();
        patchState(store, {
          ...initialState,
          _shown: store._shown(),
          _organizationId: organizationId,
          _epoch: store._epoch() + 1,
        });
      };
      const fence: () => ColleagueStatusFence = (): ColleagueStatusFence => {
        sync();
        return { organizationId: store._organizationId(), epoch: store._epoch() };
      };
      const live: (taken: ColleagueStatusFence) => boolean = (
        taken: ColleagueStatusFence,
      ): boolean =>
        !store._life.destroyed &&
        taken.epoch === store._epoch() &&
        taken.organizationId === store._organizationId() &&
        taken.organizationId === store._workspace.organization().id;
      const behind: (memberId: string) => boolean = (memberId: string): boolean => {
        const noticed: number | undefined = store._noticed()[memberId];
        return noticed !== undefined && (store._held()[memberId]?.version ?? -1) < noticed;
      };
      const shown: (memberId: string) => boolean = (memberId: string): boolean =>
        store._shown().includes(memberId);
      // Holds the answers and forgets the notices they reach.
      const apply: (reads: readonly MemberStatusRead[]) => void = (
        reads: readonly MemberStatusRead[],
      ): void => {
        const removed: ReadonlySet<string> = new Set<string>(store._removed());
        const held: Partial<Record<string, ColleagueStatus>> = { ...store._held() };
        let noticed: Partial<Record<string, number>> = store._noticed();
        for (const read of reads) {
          if (removed.has(read.memberId)) continue;
          const next: ColleagueStatus | undefined = mergeStatus(held[read.memberId], read.status);
          if (next === undefined) continue;
          held[read.memberId] = next;
          const notice: number | undefined = noticed[read.memberId];
          if (notice !== undefined && next.version >= notice) {
            noticed = without(noticed, read.memberId);
          }
        }
        patchState(store, { _held: held, _noticed: noticed, _now: Date.now() });
        scheduleExpiry();
      };
      const forget: (memberId: string) => void = (memberId: string): void => {
        patchState(store, {
          _held: without(store._held(), memberId),
          _noticed: without(store._noticed(), memberId),
          _removed: store._removed().includes(memberId)
            ? store._removed()
            : [...store._removed(), memberId],
        });
      };
      // Reads a member again for a notice. A notice that arrives during the read asks for one more
      // read once it settles still behind; otherwise a read behind the notice waits for the next
      // notice or reconnect, never a loop.
      const read: (memberId: string) => Promise<void> = async (memberId: string): Promise<void> => {
        if (store._reads.active.has(memberId)) {
          store._reads.again.add(memberId);
          return;
        }
        const taken: ColleagueStatusFence = fence();
        store._reads.active.add(memberId);
        let answer: MemberStatusRead | null | undefined;
        try {
          answer = await store._api.status(memberId);
        } catch {
          answer = undefined;
        }
        if (!live(taken)) return;
        store._reads.active.delete(memberId);
        const again: boolean = store._reads.again.delete(memberId);
        if (answer === null) {
          forget(memberId);
          return;
        }
        if (answer !== undefined) apply([answer]);
        if (again && behind(memberId) && shown(memberId)) void read(memberId);
      };
      return {
        _stopExpiry: stopExpiry,
        _bind: signalMethod<string>((): void => {
          sync();
        }),
        _notice(change: MemberStatusMessageChange): void {
          sync();
          if (store._removed().includes(change.memberId)) return;
          const held: ColleagueStatus | undefined = store._held()[change.memberId];
          if (held !== undefined && change.version <= held.version) return;
          const noticed: number = store._noticed()[change.memberId] ?? -1;
          if (change.version > noticed) {
            patchState(store, {
              _noticed: { ...store._noticed(), [change.memberId]: change.version },
            });
          }
          if (shown(change.memberId)) void read(change.memberId);
        },
        fence,
        merge(taken: ColleagueStatusFence, reads: readonly MemberStatusRead[]): void {
          if (!live(taken) || reads.length === 0) return;
          apply(reads);
          for (const item of reads) {
            if (shown(item.memberId) && behind(item.memberId)) void read(item.memberId);
          }
        },
        show: signalMethod<readonly string[]>((memberIds: readonly string[]): void => {
          sync();
          const before: ReadonlySet<string> = new Set<string>(store._shown());
          patchState(store, { _shown: [...memberIds] });
          for (const memberId of memberIds) {
            if (!before.has(memberId) && behind(memberId)) void read(memberId);
          }
        }),
      };
    }),
    withHooks({
      onInit(store): void {
        store._bind(computed((): string => store._workspace.organization().id));
        store._realtime?.memberStatusMessageChanges
          .pipe(takeUntilDestroyed())
          .subscribe((change: MemberStatusMessageChange): void => {
            store._notice(change);
          });
      },
      onDestroy(store): void {
        store._life.destroyed = true;
        store._stopExpiry();
      },
    }),
  );
}

/**
 * Constant ColleagueStatusStore
 *
 * @description
 * The status messages of the colleagues a screen shows (`members.yaml`, "Status messages"),
 * provided by that screen: the Members page and the share dialog. It binds to
 * `WORKSPACE_CONTEXT`'s organization: another organization starts over, and an answer issued for
 * the previous one is dropped.
 *
 * - The host merges every member read it makes (`fence()` when it starts, `merge()` with the
 *   answer) and says which members it shows (`show()`); it reads what it shows again after a
 *   realtime reconnect. The store makes no list read of its own.
 * - Merges are monotonic by `statusMessageVersion`: an equal or greater version replaces the held
 *   message, a lower one never does, whatever order answers and notices arrive in. An answer
 *   without the fields clears the message and keeps the version.
 * - `member.status-message-changed.v1` with a version above the held one is remembered and reads
 *   that member (`GET /v1/members/{memberId}`) when shown; a notice at or below the held version,
 *   a repeated delivery included, reads nothing. After any merge, a shown member still behind
 *   its noticed version is read again, once; a read answering behind it waits for the next notice
 *   or reconnect, unless a notice arrived during the read. A failed read changes nothing.
 * - `404 member.not-found` drops the member's status and leaves a tombstone (`removed`): no later
 *   answer, older or not, brings its message back.
 * - A message is hidden at its `clearsAt` by a local timer, without a request.
 *
 * @type {Type<ColleagueStatusStoreInstance>}
 */
export const ColleagueStatusStore: Type<ColleagueStatusStoreInstance> =
  createColleagueStatusStore();
