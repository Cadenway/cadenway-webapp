import { inject } from '@angular/core';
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
   * Follows the parents whose subtasks show: drops the subtasks of the others (a late answer for
   * them is ignored) and reads those of a parent not read yet. A parent already read is not read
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
   * queued or running is not sent twice unless `refresh` asks for a newer answer.
   *
   * @param {string} taskKey - The parent.
   * @param {boolean} [refresh] - Whether a running read is superseded by a new one.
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
   * Forgets every subtask read and drops the answers still to come, when the host's scope
   * (organization or list) changes.
   */
  _clearChildren(): void;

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
 * Function withSubtaskReads
 *
 * @description
 * The subtask reads of a view that shows subtasks under their parent (the `List` and `Gantt`
 * views): the subtasks of each parent the host follows, unfiltered, through
 * `ListTasksApi.subtasks` (`listSubtasks`, every page), `SUBTASK_READS` at a time, the others
 * queued. Each parent's answer is versioned, so an answer superseded by a newer read, or arriving
 * after the parent stopped being followed or the host's scope changed (`_clearChildren`), is
 * ignored. A failed read keeps the subtasks last read and says so (`status: 'failed'`); reading it
 * again is the host's `Retry`.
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
      const inFlight: Set<string> = new Set<string>();
      let version: number = 0;
      let reads: number = 0;

      const settle: (
        taskKey: string,
        read: number,
        rows: (previous?: ChildRows) => ChildRows,
      ) => void = (
        taskKey: string,
        read: number,
        rows: (previous?: ChildRows) => ChildRows,
      ): void => {
        if (versions.get(taskKey) !== read) return;
        patchState(store, (state: SubtaskReadsState): SubtaskReadsState => ({
          _children: { ...state._children, [taskKey]: rows(state._children[taskKey]) },
        }));
      };

      const pump: () => void = (): void => {
        while (reads < SUBTASK_READS) {
          const index: number = queue.findIndex((key: string) => !inFlight.has(key));
          if (index < 0) return;
          const taskKey: string = queue.splice(index, 1)[0];
          const read: number | undefined = versions.get(taskKey);
          if (read === undefined) continue;
          inFlight.add(taskKey);
          reads++;
          store._subtasksApi
            .subtasks(taskKey)
            .then(
              (tasks: readonly TaskSummary[]): void => {
                settle(taskKey, read, (): ChildRows => ({ status: 'loaded', tasks }));
              },
              (): void => {
                settle(taskKey, read, (previous?: ChildRows): ChildRows => ({
                  status: 'failed',
                  tasks: previous?.tasks ?? [],
                }));
              },
            )
            .finally((): void => {
              inFlight.delete(taskKey);
              reads--;
              pump();
            });
        }
      };

      const readChildren: (taskKey: string, refresh?: boolean) => void = (
        taskKey: string,
        refresh: boolean = false,
      ): void => {
        if (queue.includes(taskKey) || (!refresh && inFlight.has(taskKey) && versions.has(taskKey)))
          return;
        versions.set(taskKey, ++version);
        patchState(store, (state: SubtaskReadsState): SubtaskReadsState => ({
          _children: {
            ...state._children,
            [taskKey]: { status: 'loading', tasks: state._children[taskKey]?.tasks ?? [] },
          },
        }));
        queue.push(taskKey);
        pump();
      };

      return {
        _readChildren: readChildren,
        _refreshChildren(taskKeys: readonly string[]): void {
          for (const taskKey of taskKeys) {
            if (store._children()[taskKey]) readChildren(taskKey, true);
          }
        },
        _clearChildren(): void {
          queue.length = 0;
          versions.clear();
          patchState(store, { _children: {} });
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
            for (const key of stale) {
              versions.delete(key);
              const index: number = queue.indexOf(key);
              if (index >= 0) queue.splice(index, 1);
            }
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
