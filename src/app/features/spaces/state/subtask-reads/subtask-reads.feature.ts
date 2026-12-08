import { DestroyRef, inject } from '@angular/core';
import {
  type EmptyFeatureResult,
  patchState,
  type SignalMethod,
  signalMethod,
  type SignalStoreFeature,
  signalStoreFeature,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';

import type { TaskSummary } from '@features/task';
import { isAccessRefusal, NotFoundRouteError } from '@shared/route-errors';

import { ListTasksApi } from '../../data-access/services/list-tasks-api/list-tasks-api.service';

/**
 * Constant SUBTASK_READS
 *
 * @description
 * Subtask reads in flight at most, so `Unfolded under their parent` opening every task of a view
 * never sends more than four `listSubtasks` reads at a time.
 *
 * @type {number}
 */
export const SUBTASK_READS: number = 4;

/**
 * Constant SUBTASK_READ_TIMEOUT_MS
 *
 * @description
 * How long a subtask read may run, in milliseconds, every page included, as the views' other
 * reads (10 s): past it the read is aborted and fails, so `Retry` can read it again and a stalled
 * request never keeps one of the `SUBTASK_READS` slots.
 *
 * @type {number}
 */
export const SUBTASK_READ_TIMEOUT_MS: number = 10_000;

/**
 * Interface ChildRows
 *
 * @description
 * The subtasks of one task, as read.
 */
export interface ChildRows {
  // #region Properties
  /**
   * Property status
   *
   * @description
   * Whether the read is running, succeeded or failed.
   *
   * @type {'loading' | 'loaded' | 'failed'}
   * @readonly
   */
  readonly status: 'loading' | 'loaded' | 'failed';

  /**
   * Property tasks
   *
   * @description
   * The subtasks last read; kept while they are read again and after a failed read.
   *
   * @type {readonly TaskSummary[]}
   * @readonly
   */
  readonly tasks: readonly TaskSummary[];
  // #endregion
}

/**
 * Interface SubtaskReadsState
 *
 * @description
 * The state the subtask reads add to their host store.
 */
interface SubtaskReadsState {
  // #region Properties
  /**
   * Property _children
   *
   * @description
   * Subtasks read, by parent key: only the parents the host follows (`_syncChildren`).
   *
   * @type {Readonly<Partial<Record<string, ChildRows>>>}
   * @readonly
   */
  readonly _children: Readonly<Partial<Record<string, ChildRows>>>;
  // #endregion
}

/**
 * Interface SubtaskReadsProps
 *
 * @description
 * The props the subtask reads add to their host store.
 */
interface SubtaskReadsProps {
  // #region Properties
  /**
   * Property _subtasksApi
   *
   * @description
   * The data access the subtasks are read through (`listSubtasks`).
   *
   * @type {ListTasksApi}
   * @readonly
   */
  readonly _subtasksApi: ListTasksApi;
  // #endregion
}

/**
 * Interface SubtaskReadsMethods
 *
 * @description
 * The methods the subtask reads add to their host store.
 */
interface SubtaskReadsMethods {
  // #region Properties
  /**
   * Property _syncChildren
   *
   * @description
   * Follows the parents whose subtasks show: drops the subtasks of the others (their running read
   * is aborted) and reads those of a parent not read yet. A parent already read is not read
   * again.
   *
   * @type {SignalMethod<readonly string[]>}
   * @readonly
   */
  readonly _syncChildren: SignalMethod<readonly string[]>;
  // #endregion

  // #region Methods
  /**
   * Method _readChildren
   *
   * @description
   * Reads the subtasks of a parent, keeping the ones shown until the answer; a read already
   * queued or running is not sent twice. With `refresh`, a running read is never aborted: the
   * parent is read once more after it ends, however many refreshes came meanwhile.
   *
   * @param {string} taskKey - The parent.
   * @param {boolean} [refresh] - Whether a running read is followed by one more read.
   */
  _readChildren(taskKey: string, refresh?: boolean): void;

  /**
   * Method _refreshChildren
   *
   * @description
   * Reads again the subtasks of the given parents that are already read, once, as the host reads
   * its own tasks again (never once per realtime notice: the host's refresh is audited).
   *
   * @param {readonly string[]} taskKeys - The parents.
   */
  _refreshChildren(taskKeys: readonly string[]): void;

  /**
   * Method _clearChildren
   *
   * @description
   * Forgets every subtask read and aborts the reads still running or queued, when the host's
   * scope (organization or list) changes.
   */
  _clearChildren(): void;

  /**
   * Method _onChildrenRead
   *
   * @description
   * Registers what the host does each time a subtask read has loaded, once its subtasks and rank
   * are published: the hosts settle their writes (`_settleWrites`), so a write on a subtask gives
   * way to the read that replaced it at once, not at the next read of their own tasks.
   *
   * @param {() => void} loaded - Called after each subtask read that loaded.
   */
  _onChildrenRead(loaded: () => void): void;

  /**
   * Method _onChildrenRefused
   *
   * @description
   * Registers what the host does when a subtask read is refused (`isAccessRefusal`, or not found:
   * the parent or its list deleted or no longer visible). The parent's subtasks are dropped at
   * once, without `Retry`, and its refreshes stop until it is followed again; the host checks its
   * own access with a read of its tasks.
   *
   * @param {(error: Error) => void} refused - Called with the refusal.
   */
  _onChildrenRefused(refused: (error: Error) => void): void;

  /**
   * Method _beginRead
   *
   * @description
   * Ranks a read of the host's own tasks as it begins, on the clock its subtask reads share, so a
   * write can tell which read, of either kind, began after it.
   *
   * @returns {number} The rank of the read.
   */
  _beginRead(): number;

  /**
   * Method _readsBegun
   *
   * @description
   * Reads begun so far on the shared clock, the host's own and its subtask reads.
   *
   * @returns {number} The count.
   */
  _readsBegun(): number;

  /**
   * Method _childRead
   *
   * @description
   * For a subtask shown from a read of its parent's subtasks, the rank of the read that loaded
   * them (failed reads keep the rank of the last one loaded); null for any other task. A read of
   * the host's own tasks never contains such a subtask, so only this read can settle a write on it.
   *
   * @param {string} key - Task key.
   * @returns {number | null} The rank.
   */
  _childRead(key: string): number | null;

  /**
   * Method _childTask
   *
   * @description
   * A subtask as last read, by key, for the writes of the host.
   *
   * @param {string} key - Task key.
   * @returns {TaskSummary | undefined} The subtask.
   */
  _childTask(key: string): TaskSummary | undefined;
  // #endregion
}

/**
 * Type Literal
 *
 * @description
 * An interface as the type literal a store feature's result needs (an interface has no index
 * signature, which `SignalStoreFeatureResult` requires of its members).
 *
 * @type {{ [K in keyof T]: T[K] }}
 */
type Literal<T> = { [K in keyof T]: T[K] };

/**
 * Interface ChildRead
 *
 * @description
 * A subtask read in flight, holding one of the `SUBTASK_READS` slots until it ends.
 */
interface ChildRead {
  // #region Methods
  /**
   * Method finish
   *
   * @description
   * Ends the read at once: aborts its request, stops its timeout and frees its slot for the next
   * read queued. Its answer, if one still comes, is ignored. Calling it again does nothing.
   */
  finish(): void;
  // #endregion
}

/**
 * Function withSubtaskReads
 *
 * @description
 * The subtask reads of a view that shows subtasks under their parent (the `List` and `Gantt`
 * views): the subtasks of each parent the host follows, unfiltered, through
 * `ListTasksApi.subtasks` (`listSubtasks`, every page), `SUBTASK_READS` at a time, the others
 * queued. Each read has its own `AbortController`: it is aborted, and its slot freed at once, when
 * a newer read of the same parent supersedes it, when the parent stops being followed, when the
 * host's scope changes (`_clearChildren`) or when the store is destroyed, so a stalled request
 * never holds a slot. A read still unanswered after `SUBTASK_READ_TIMEOUT_MS` is aborted and
 * fails. A refresh never aborts a running read: it reads the parent once more after it ends. A
 * read that fails temporarily keeps the subtasks last read and says so (`status: 'failed'`);
 * reading it again is the host's `Retry`. A refused read (`isAccessRefusal`, or not found) drops
 * them at once, without `Retry`, and tells the host (`_onChildrenRefused`). Every read is ranked on one clock with the host's own reads (`_beginRead`),
 * so the host's writes can tell which read began after them (`_childRead`).
 *
 * @returns {SignalStoreFeature} The feature.
 */
export function withSubtaskReads(): SignalStoreFeature<
  EmptyFeatureResult,
  {
    state: Literal<SubtaskReadsState>;
    props: Literal<SubtaskReadsProps>;
    methods: Literal<SubtaskReadsMethods>;
  }
> {
  return signalStoreFeature(
    withState<SubtaskReadsState>({ _children: {} }),
    withProps(() => ({ _subtasksApi: inject(ListTasksApi) })),
    withMethods((store) => {
      const queue: string[] = [];
      const versions: Map<string, number> = new Map<string, number>();
      const active: Map<string, ChildRead> = new Map<string, ChildRead>();
      // Parents refreshed while their read runs: read once more when it ends.
      const dirty: Set<string> = new Set<string>();
      // Rank, on the host's read clock, of the read each parent's subtasks were last loaded by.
      const ranks: Map<string, number> = new Map<string, number>();
      let version: number = 0;
      let clock: number = 0;
      let loaded: () => void = (): void => undefined;
      let refusedBy: (error: Error) => void = (): void => undefined;
      // Parents whose last read was refused: dropped, and not refreshed again until followed anew.
      const refused: Set<string> = new Set<string>();

      const settle: (
        taskKey: string,
        read: number,
        rows: (previous?: ChildRows) => ChildRows,
      ) => boolean = (
        taskKey: string,
        read: number,
        rows: (previous?: ChildRows) => ChildRows,
      ): boolean => {
        if (versions.get(taskKey) !== read) return false;
        patchState(store, (state: SubtaskReadsState): SubtaskReadsState => ({
          _children: { ...state._children, [taskKey]: rows(state._children[taskKey]) },
        }));
        return true;
      };

      const failed: (previous?: ChildRows) => ChildRows = (previous?: ChildRows): ChildRows => ({
        status: 'failed',
        tasks: previous?.tasks ?? [],
      });

      const pump: () => void = (): void => {
        while (active.size < SUBTASK_READS) {
          const index: number = queue.findIndex((key: string) => !active.has(key));
          if (index < 0) return;
          const taskKey: string = queue.splice(index, 1)[0];
          const read: number | undefined = versions.get(taskKey);
          if (read === undefined) continue;
          const controller: AbortController = new AbortController();
          const rank: number = ++clock;
          let open: boolean = true;
          const timing: { timer?: ReturnType<typeof setTimeout> } = {};
          // Frees the slot once, whichever comes first: the answer, the timeout or an abort.
          const release: () => boolean = (): boolean => {
            if (!open) return false;
            open = false;
            clearTimeout(timing.timer);
            active.delete(taskKey);
            return true;
          };
          active.set(taskKey, {
            finish(): void {
              if (!release()) return;
              controller.abort();
              pump();
            },
          });
          timing.timer = setTimeout((): void => {
            if (!release()) return;
            controller.abort();
            settle(taskKey, read, failed);
            next(taskKey);
          }, SUBTASK_READ_TIMEOUT_MS);
          store._subtasksApi.subtasks(taskKey, controller.signal).then(
            (tasks: readonly TaskSummary[]): void => {
              if (!release()) return;
              if (versions.get(taskKey) === read) ranks.set(taskKey, rank);
              if (settle(taskKey, read, (): ChildRows => ({ status: 'loaded', tasks }))) loaded();
              next(taskKey);
            },
            (error: unknown): void => {
              if (!release()) return;
              if (
                error instanceof Error &&
                (isAccessRefusal(error) || error instanceof NotFoundRouteError)
              ) {
                // Never keep showing, nor offer to act on, subtasks the caller may no longer see.
                dirty.delete(taskKey);
                ranks.delete(taskKey);
                if (settle(taskKey, read, (): ChildRows => ({ status: 'loaded', tasks: [] }))) {
                  refused.add(taskKey);
                  refusedBy(error);
                }
                pump();
                return;
              }
              settle(taskKey, read, failed);
              next(taskKey);
            },
          );
        }
      };

      const stop: (taskKey: string) => void = (taskKey: string): void => {
        versions.delete(taskKey);
        dirty.delete(taskKey);
        ranks.delete(taskKey);
        refused.delete(taskKey);
        const index: number = queue.indexOf(taskKey);
        if (index >= 0) queue.splice(index, 1);
        active.get(taskKey)?.finish();
      };

      const readChildren: (taskKey: string, refresh?: boolean) => void = (
        taskKey: string,
        refresh: boolean = false,
      ): void => {
        if (queue.includes(taskKey)) return;
        if (active.has(taskKey)) {
          if (refresh) dirty.add(taskKey);
          return;
        }
        versions.set(taskKey, ++version);
        refused.delete(taskKey);
        patchState(store, (state: SubtaskReadsState): SubtaskReadsState => ({
          _children: {
            ...state._children,
            [taskKey]: { status: 'loading', tasks: state._children[taskKey]?.tasks ?? [] },
          },
        }));
        queue.push(taskKey);
        pump();
      };

      /**
       * Function next
       *
       * @description
       * Ends a read (answered, failed or timed out): a parent refreshed meanwhile and still
       * followed is read once more, then the next queued read starts.
       *
       * @param {string} taskKey - The parent whose read ended.
       */
      function next(taskKey: string): void {
        if (dirty.delete(taskKey) && versions.has(taskKey)) readChildren(taskKey);
        pump();
      }

      const abortAll: () => void = (): void => {
        queue.length = 0;
        versions.clear();
        dirty.clear();
        ranks.clear();
        refused.clear();
        for (const read of [...active.values()]) read.finish();
      };
      inject(DestroyRef).onDestroy(abortAll);

      return {
        _readChildren: readChildren,
        _refreshChildren(taskKeys: readonly string[]): void {
          for (const taskKey of taskKeys) {
            if (store._children()[taskKey] && !refused.has(taskKey)) readChildren(taskKey, true);
          }
        },
        _clearChildren(): void {
          abortAll();
          patchState(store, { _children: {} });
        },
        _onChildrenRead(callback: () => void): void {
          loaded = callback;
        },
        _onChildrenRefused(callback: (error: Error) => void): void {
          refusedBy = callback;
        },
        _beginRead(): number {
          return ++clock;
        },
        _readsBegun(): number {
          return clock;
        },
        _childRead(key: string): number | null {
          for (const [parent, rows] of Object.entries(store._children())) {
            if (rows?.tasks.some((child: TaskSummary): boolean => child.key === key)) {
              return ranks.get(parent) ?? 0;
            }
          }
          return null;
        },
        _childTask(key: string): TaskSummary | undefined {
          for (const rows of Object.values(store._children())) {
            const task: TaskSummary | undefined = rows?.tasks.find(
              (child: TaskSummary): boolean => child.key === key,
            );
            if (task) return task;
          }
          return undefined;
        },
        _syncChildren: signalMethod<readonly string[]>((keys: readonly string[]): void => {
          const followed: Set<string> = new Set<string>(keys);
          const stale: string[] = Object.keys(store._children()).filter(
            (key: string) => !followed.has(key),
          );
          if (stale.length > 0) {
            for (const key of stale) stop(key);
            patchState(store, (state: SubtaskReadsState): SubtaskReadsState => ({
              _children: Object.fromEntries(
                Object.entries(state._children).filter(([key]: [string, ChildRows | undefined]) =>
                  followed.has(key),
                ),
              ),
            }));
          }
          for (const key of keys) if (!store._children()[key]) readChildren(key);
        }),
      };
    }),
  );
}
