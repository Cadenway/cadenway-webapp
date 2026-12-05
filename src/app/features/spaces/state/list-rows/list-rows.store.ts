import {
  computed,
  DestroyRef,
  inject,
  resource,
  type ResourceRef,
  type ResourceStatus,
  type Signal,
  type Type,
  untracked,
} from '@angular/core';
import type { StatusKey } from '@cadenway/contracts';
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
  addEntities,
  removeAllEntities,
  setAllEntities,
  withEntities,
} from '@ngrx/signals/entities';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import {
  catchError,
  auditTime,
  EMPTY,
  filter,
  merge,
  type Observable,
  pipe,
  Subject,
  switchMap,
  tap,
} from 'rxjs';

import { type RealtimeChange, RealtimeConnection } from '@core/realtime';
import { MotionService } from '@core/theme';
import {
  type CreatedTask,
  type TaskBulkAction,
  TaskCreate,
  TaskDetailOpener,
  type TaskStatusChange,
  TaskStatusChangesStore,
  type TaskSummary,
} from '@features/task';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';
import { AccessDeniedRouteError, UnavailableRouteError } from '@shared/route-errors';

import { ListTasksApi } from '../../data-access/services/list-tasks-api/list-tasks-api.service';
import type {
  GroupProgress,
  ListActOutcome,
  ListRow,
  ListRowsQuery,
  ListRowsSummary,
  ListTaskPage,
} from '../../models/list-rows/list-rows.interface';
import type {
  ListGroupQuery,
  SubtaskMode,
} from '../../models/list-view-config/list-view-config.interface';
import type {
  TaskFieldChanges,
  TaskLabelChange,
} from '../../models/view-task-write/view-task-write.interface';
import {
  advanceGroup,
  groupValuesOf,
  nextGroup,
  rowsKey,
  startGroups,
} from '../../utils/list-rows/list-rows.util';
import {
  type AppliedTaskWrite,
  withViewTaskWrites,
} from '../view-task-writes/view-task-writes.feature';

/**
 * Constant LIST_PAGE_SIZE
 *
 * @description
 * Tasks per page read; the first read fills at least one page of open groups.
 *
 * @type {number}
 */
export const LIST_PAGE_SIZE: number = 50;

/**
 * Constant SUBTASK_DEPTH
 *
 * @description
 * Deepest subtask level shown under a task (`KID_MAX_DEPTH` of `App.dc.html`).
 *
 * @type {number}
 */
const SUBTASK_DEPTH: number = 2;

/**
 * Constant ENTER_MS
 *
 * @description
 * How long a row that joined its group keeps its entry motion (`rowInTimer` of `App.dc.html`),
 * in milliseconds.
 *
 * @type {number}
 */
const ENTER_MS: number = 520;

/**
 * Constant NOTICE_REFRESH_MS
 *
 * @description
 * Time between the first realtime notice or completed status write of a window and the read of the
 * rows it gathers, in milliseconds: one read per window, so a steady flow of changes cannot hold
 * the rows back, and wide enough that the reads leave room for loading more while it lasts.
 *
 * @type {number}
 */
const NOTICE_REFRESH_MS: number = 1000;

/**
 * Constant CHILD_READS
 *
 * @description
 * Subtask reads in flight at most when `Unfolded under their parent` opens every task.
 *
 * @type {number}
 */
const CHILD_READS: number = 4;

/**
 * Interface RowsParams
 *
 * @description
 * A read of the rows: the view's query in the committed organization, with its key.
 */
interface RowsParams extends ListRowsQuery {
  // #region Properties
  /**
   * Property organizationId
   *
   * @description
   * The committed organization.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationId: string;

  /**
   * Property key
   *
   * @description
   * Identity of the read (`rowsKey`).
   *
   * @type {string}
   * @readonly
   */
  readonly key: string;
  // #endregion
}

/**
 * Interface RowsSnapshot
 *
 * @description
 * What the primary read of the rows answers: the group progress and the tasks read so far.
 */
export interface RowsSnapshot {
  // #region Properties
  /**
   * Property key
   *
   * @description
   * Identity of the read.
   *
   * @type {string}
   * @readonly
   */
  readonly key: string;

  /**
   * Property generation
   *
   * @description
   * Rank of the read among the reads of the rows begun by the store, from 1.
   *
   * @type {number}
   * @readonly
   */
  readonly generation: number;

  /**
   * Property groups
   *
   * @description
   * How far each group is read.
   *
   * @type {readonly GroupProgress[]}
   * @readonly
   */
  readonly groups: readonly GroupProgress[];

  /**
   * Property groupKeys
   *
   * @description
   * Task keys in the order returned for each group.
   *
   * @type {Readonly<Partial<Record<string, readonly string[]>>>}
   * @readonly
   */
  readonly groupKeys: Readonly<Partial<Record<string, readonly string[]>>>;

  /**
   * Property tasks
   *
   * @description
   * The tasks read, in the groups' order then the view's order.
   *
   * @type {readonly TaskSummary[]}
   * @readonly
   */
  readonly tasks: readonly TaskSummary[];
  // #endregion
}

/**
 * Interface ChildRows
 *
 * @description
 * The subtasks of one task, as read.
 */
interface ChildRows {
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
   * The subtasks last read; kept while they are read again.
   *
   * @type {readonly TaskSummary[]}
   * @readonly
   */
  readonly tasks: readonly TaskSummary[];
  // #endregion
}

/**
 * Interface ListRowsState
 *
 * @description
 * The rows shown and what is left to read.
 */
interface ListRowsState {
  // #region Properties
  /**
   * Property loadingMore
   *
   * @description
   * Whether a next page is being read.
   *
   * @type {boolean}
   * @readonly
   */
  readonly loadingMore: boolean;

  /**
   * Property _groupSelectionBusy
   *
   * @description
   * Whether the group selection is reading the remaining pages of a group.
   *
   * @type {boolean}
   * @readonly
   */
  readonly _groupSelectionBusy: boolean;

  /**
   * Property moreFailed
   *
   * @description
   * Whether reading the next page failed; the page offers `Retry`.
   *
   * @type {boolean}
   * @readonly
   */
  readonly moreFailed: boolean;

  /**
   * Property _query
   *
   * @description
   * The list and the view's query, null before `load`.
   *
   * @type {ListRowsQuery | null}
   * @readonly
   */
  readonly _query: ListRowsQuery | null;

  /**
   * Property _scope
   *
   * @description
   * Organization and list of the rows shown; another one empties them at once.
   *
   * @type {string | null}
   * @readonly
   */
  readonly _scope: string | null;

  /**
   * Property _key
   *
   * @description
   * Key of the read the rows come from, null before the first answer.
   *
   * @type {string | null}
   * @readonly
   */
  readonly _key: string | null;

  /**
   * Property _groups
   *
   * @description
   * How far each group is read.
   *
   * @type {readonly GroupProgress[]}
   * @readonly
   */
  readonly _groups: readonly GroupProgress[];

  /**
   * Property _groupKeys
   *
   * @description
   * Loaded task keys in each group's gateway sort order.
   *
   * @type {Readonly<Partial<Record<string, readonly string[]>>>}
   * @readonly
   */
  readonly _groupKeys: Readonly<Partial<Record<string, readonly string[]>>>;

  /**
   * Property _collapsed
   *
   * @description
   * Folded group values by grouping field (`all` without grouping).
   *
   * @type {Readonly<Partial<Record<string, readonly string[]>>>}
   * @readonly
   */
  readonly _collapsed: Readonly<Partial<Record<string, readonly string[]>>>;

  /**
   * Property _subtasks
   *
   * @description
   * The subtask display of the view.
   *
   * @type {SubtaskMode}
   * @readonly
   */
  readonly _subtasks: SubtaskMode;

  /**
   * Property _open
   *
   * @description
   * Tasks whose subtasks were opened or closed by hand, by key.
   *
   * @type {Readonly<Partial<Record<string, boolean>>>}
   * @readonly
   */
  readonly _open: Readonly<Partial<Record<string, boolean>>>;

  /**
   * Property _children
   *
   * @description
   * Subtasks read, by parent key.
   *
   * @type {Readonly<Partial<Record<string, ChildRows>>>}
   * @readonly
   */
  readonly _children: Readonly<Partial<Record<string, ChildRows>>>;

  /**
   * Property _entering
   *
   * @description
   * Keys of the tasks that just joined their group.
   *
   * @type {readonly string[]}
   * @readonly
   */
  readonly _entering: readonly string[];

  /**
   * Property _hidden
   *
   * @description
   * Statuses the space no longer uses, whose groups the view hides.
   *
   * @type {readonly string[]}
   * @readonly
   */
  readonly _hidden: readonly string[];
  // #endregion
}

/**
 * Constant initialState
 *
 * @description
 * Nothing read, `Folded under their parent`.
 *
 * @type {ListRowsState}
 */
const initialState: ListRowsState = {
  loadingMore: false,
  _groupSelectionBusy: false,
  moreFailed: false,
  _query: null,
  _scope: null,
  _key: null,
  _groups: [],
  _groupKeys: {},
  _collapsed: {},
  _subtasks: 'nested',
  _open: {},
  _children: {},
  _entering: [],
  _hidden: [],
};

/**
 * Function groupingOf
 *
 * @description
 * The field a read groups by, null when it does not group.
 *
 * @param {ListRowsQuery | null | undefined} query - The read.
 * @returns {ListGroupQuery['groupBy'] | null} The grouping field.
 */
function groupingOf(query: ListRowsQuery | null | undefined): ListGroupQuery['groupBy'] | null {
  return query?.groupQuery?.groupBy ?? null;
}

/**
 * Function collapsedOf
 *
 * @description
 * The folded groups of a grouping: what the user folded, else `Cancelled` when grouping by
 * status (collapsed by default, as in `App.dc.html`).
 *
 * @param {Readonly<Partial<Record<string, readonly string[]>>>} collapsed - Folded groups by grouping.
 * @param {ListGroupQuery['groupBy'] | null} groupBy - The grouping field.
 * @returns {readonly string[]} The folded group values.
 */
function collapsedOf(
  collapsed: Readonly<Partial<Record<string, readonly string[]>>>,
  groupBy: ListGroupQuery['groupBy'] | null,
): readonly string[] {
  return collapsed[groupBy ?? 'all'] ?? (groupBy === 'status' ? ['cancelled'] : []);
}

/**
 * Function uniqueTasks
 *
 * @description
 * The tasks without repeats, first occurrence kept: a task moved into a group read later comes
 * back with that group.
 *
 * @param {readonly TaskSummary[]} tasks - Tasks in reading order.
 * @returns {TaskSummary[]} The tasks, each once.
 */
function uniqueTasks(tasks: readonly TaskSummary[]): TaskSummary[] {
  const seen: Set<string> = new Set<string>();
  return tasks.filter((task: TaskSummary): boolean => {
    if (seen.has(task.id)) return false;
    seen.add(task.id);
    return true;
  });
}

/**
 * Function loadSnapshot
 *
 * @description
 * The primary read of the rows: the group counts, then at least a page of visible open tasks.
 * Folded groups met along the way get a first page. A refresh restores the loaded depth of
 * each group, reading previously complete groups to the end even when new items shift a page.
 * Hidden groups are skipped.
 *
 * @param {ListTasksApi} api - The rows' data access.
 * @param {RowsParams} params - The read.
 * @param {readonly string[]} collapsed - Folded group values.
 * @param {readonly string[]} hidden - Hidden status group values.
 * @param {ReadonlyMap<string, number>} refreshDepth - Loaded rows to restore by group, or Infinity for a group previously read to its end.
 * @param {number} generation - Rank of the read.
 * @param {AbortSignal} signal - Cancels a superseded read.
 * @returns {Promise<RowsSnapshot>} What was read.
 */
async function loadSnapshot(
  api: ListTasksApi,
  params: RowsParams,
  collapsed: readonly string[],
  hidden: readonly string[],
  refreshDepth: ReadonlyMap<string, number>,
  generation: number,
  signal: AbortSignal,
): Promise<RowsSnapshot> {
  const grouping: ListGroupQuery | null = params.groupQuery;
  let groups: GroupProgress[] = startGroups(
    grouping ? await api.groups(params.listId, grouping, signal) : null,
  );
  const tasks: TaskSummary[] = [];
  const groupKeys: Partial<Record<string, string[]>> = {};
  let shown: number = 0;
  const nextTarget: () => GroupProgress | null = (): GroupProgress | null => {
    const visible: GroupProgress[] = groups.filter((group) => !hidden.includes(group.value));
    const target: GroupProgress | null = nextGroup(visible, collapsed);
    if (target && (shown < LIST_PAGE_SIZE || collapsed.includes(target.value))) return target;
    return (
      visible.find(
        (group: GroupProgress): boolean =>
          !group.done &&
          (groupKeys[group.value]?.length ?? 0) < (refreshDepth.get(group.value) ?? 0),
      ) ?? null
    );
  };
  const seenCursors: Map<string, Set<string>> = new Map<string, Set<string>>();
  for (let target: GroupProgress | null = nextTarget(); target !== null; target = nextTarget()) {
    signal.throwIfAborted();
    const folded: boolean = collapsed.includes(target.value);
    const page: ListTaskPage = await api.page(
      params.listId,
      params.query,
      grouping ? { groupBy: grouping.groupBy, value: target.value } : null,
      target.cursor,
      LIST_PAGE_SIZE,
      signal,
    );
    if (page.nextCursor !== null) {
      const seen: Set<string> = seenCursors.get(target.value) ?? new Set<string>();
      if (seen.has(page.nextCursor)) throw new Error('Group pagination repeated a cursor');
      seen.add(page.nextCursor);
      seenCursors.set(target.value, seen);
    }
    groups = advanceGroup(groups, target.value, page);
    tasks.push(...page.items);
    (groupKeys[target.value] ??= []).push(...page.items.map((task: TaskSummary) => task.key));
    if (!folded) shown += page.items.length;
  }
  return { key: params.key, generation, groups, tasks, groupKeys };
}

/**
 * Interface ListRowsStoreInstance
 *
 * @description
 * Public API of `ListRowsStore`.
 */
export interface ListRowsStoreInstance {
  // #region Properties
  /**
   * Property primary
   *
   * @description
   * The primary read of the rows. A reload keeps the rows through transient failures. An
   * access denial discards the snapshot so the error boundary can render it from `value()`.
   *
   * @type {ResourceRef<RowsSnapshot | undefined>}
   * @readonly
   */
  readonly primary: ResourceRef<RowsSnapshot | undefined>;

  /**
   * Property rows
   *
   * @description
   * The rows in reading order, subtasks under their parent, each in its group.
   *
   * @type {Signal<readonly ListRow[]>}
   * @readonly
   */
  readonly rows: Signal<readonly ListRow[]>;

  /**
   * Property groupSelectionRows
   *
   * @description
   * Loaded members by group, excluding the descendant rows shown under their parents.
   *
   * @type {Signal<ReadonlyMap<string, readonly ListRow[]>>}
   * @readonly
   */
  readonly groupSelectionRows: Signal<ReadonlyMap<string, readonly ListRow[]>>;

  /**
   * Property groupSelectionBusy
   *
   * @description
   * Whether group selection is blocked by its remaining pages or a primary read in progress.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly groupSelectionBusy: Signal<boolean>;

  /**
   * Property queryKey
   *
   * @description
   * Identifies the requested organization, list, filters, sort and grouping. Reloading the
   * same set of parameters keeps the key so the table can keep its selection. The key stays
   * null while no snapshot is available, including while list access is checked again.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  readonly queryKey: Signal<string | null>;

  /**
   * Property groupBy
   *
   * @description
   * The field the rows are grouped by, null when the view does not group.
   *
   * @type {Signal<ListGroupQuery['groupBy'] | null>}
   * @readonly
   */
  readonly groupBy: Signal<ListGroupQuery['groupBy'] | null>;

  /**
   * Property groupOrder
   *
   * @description
   * Group values in the gateway's order.
   *
   * @type {Signal<readonly string[]>}
   * @readonly
   */
  readonly groupOrder: Signal<readonly string[]>;

  /**
   * Property nearEndThreshold
   *
   * @description
   * Base virtual window threshold plus header and add-row lines of unread visible groups.
   *
   * @type {Signal<number>}
   * @readonly
   */
  readonly nearEndThreshold: Signal<number>;

  /**
   * Property collapsed
   *
   * @description
   * Folded group values; `Cancelled` by default when grouping by status.
   *
   * @type {Signal<readonly string[]>}
   * @readonly
   */
  readonly collapsed: Signal<readonly string[]>;

  /**
   * Property initialLoading
   *
   * @description
   * Whether the first read runs with no row to show: the table draws its skeleton.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly initialLoading: Signal<boolean>;

  /**
   * Property seekingRows
   *
   * @description
   * Whether visible groups remain unread while no renderable rows are available.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly seekingRows: Signal<boolean>;

  /**
   * Property hasCurrentSnapshot
   *
   * @description
   * Whether the current query has already produced rows, including an empty result.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly hasCurrentSnapshot: Signal<boolean>;

  /**
   * Property empty
   *
   * @description
   * Whether the read succeeded with no task: the empty state, never a failure.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly empty: Signal<boolean>;

  /**
   * Property loadingMore
   *
   * @description
   * Whether a next page is being read.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly loadingMore: Signal<boolean>;

  /**
   * Property moreFailed
   *
   * @description
   * Whether reading the next page failed.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly moreFailed: Signal<boolean>;

  /**
   * Property summary
   *
   * @description
   * The count of tasks the view shows (the sum of its groups' counts, null while one is unknown
   * or when grouped by assignee) and whether the tasks read have subtasks, for the list page.
   *
   * @type {Signal<ListRowsSummary>}
   * @readonly
   */
  readonly summary: Signal<ListRowsSummary>;
  // #endregion

  // #region Methods
  /**
   * Method load
   *
   * @description
   * Follows the list and the view's query. Another query reads again and keeps the rows until
   * the answer; another list or organization empties them at once.
   *
   * @param {Signal<ListRowsQuery> | ListRowsQuery} query - The list and the view's query.
   */
  load(query: Signal<ListRowsQuery> | ListRowsQuery): void;

  /**
   * Method useSubtasks
   *
   * @description
   * Follows the subtask display; a change forgets the subtasks opened or closed by hand.
   *
   * @param {Signal<SubtaskMode> | SubtaskMode} mode - The subtask display.
   */
  useSubtasks(mode: Signal<SubtaskMode> | SubtaskMode): void;

  /**
   * Method hideStatuses
   *
   * @description
   * Follows the statuses the space no longer uses, whose groups the view hides.
   *
   * @param {Signal<readonly string[]> | readonly string[]} keys - The hidden status keys.
   */
  hideStatuses(keys: Signal<readonly string[]> | readonly string[]): void;

  /**
   * Method groupCount
   *
   * @description
   * Displayed task count, adjusted for loaded tasks that changed groups; null for an unknown group.
   *
   * @param {string} value - The group value.
   * @returns {number | null} The count.
   */
  groupCount(value: string): number | null;

  /**
   * Method hasUnloadedGroupMembers
   *
   * @description
   * Whether a group has more pages, even if it is folded or has no loaded rows yet.
   *
   * @param {string} value - Group value.
   * @returns {boolean} Whether the group has unread pages.
   */
  hasUnloadedGroupMembers(value: string): boolean;

  /**
   * Method loadGroupForSelection
   *
   * @description
   * Reads all remaining pages of one group so the page can select its complete membership.
   *
   * @param {string} value - Group value.
   * @returns {Promise<readonly ListRow[] | null>} The members, or null when the read cannot
   * start, was cancelled, or no longer matches the current query.
   * @throws {Error} The route error of a failed page read.
   */
  loadGroupForSelection(value: string): Promise<readonly ListRow[] | null>;

  /**
   * Method cancelGroupSelection
   *
   * @description
   * Cancels the pending selection and releases any queued list refresh. Already loaded pages
   * remain available for scrolling or a later selection.
   */
  cancelGroupSelection(): void;

  /**
   * Method setCollapsed
   *
   * @description
   * Folds the given groups; an opened group that is not read to its end reads its next page.
   *
   * @param {readonly string[]} values - The folded group values.
   */
  setCollapsed(values: readonly string[]): void;

  /**
   * Method loadMore
   *
   * @description
   * Reads the next page of the rows, when one is left and none is being read or failed.
   */
  loadMore(): void;

  /**
   * Method retryMore
   *
   * @description
   * `Retry` after a failed next page.
   */
  retryMore(): void;

  /**
   * Method toggleSubtasks
   *
   * @description
   * Opens or closes the subtasks of a task.
   *
   * @param {string} taskKey - The parent task.
   */
  toggleSubtasks(taskKey: string): void;

  /**
   * Method retrySubtasks
   *
   * @description
   * `Retry` after a failed read of the subtasks of a task.
   *
   * @param {string} taskKey - The parent task.
   */
  retrySubtasks(taskKey: string): void;

  /**
   * Method reload
   *
   * @description
   * Refreshes the loaded rows in place. Coalesces requests while a primary read or a group
   * selection is in progress.
   */
  reload(): void;

  /**
   * Method act
   *
   * @description
   * Applies an action of the row menu or of the selection bar to tasks shown by the view, through
   * `TaskActionsApi.bulk` (chunks of 50), with the shared task writes (`withViewTaskWrites`).
   * Writes are serialized per task: an action waits until the earlier actions of its tasks are
   * answered, then sends each task at its newest known
   * version (the last read, or the version the gateway returned to an earlier action), never at a
   * version the gateway already superseded. A status change still waiting is replaced by a newer
   * status change of the same task and that task is not sent with it. The rows change at once:
   * the icon, the word or the people at once, the group 460 ms after the task's last action (at
   * once with reduced motion); a moved or deleted row leaves at once. A refused, uncertain or
   * unsent task loses only this action's change. The rows are read again when something may have
   * changed. The promise never rejects.
   *
   * With `expected` (an `Undo`, from the `after` of the action it undoes), a task is sent only
   * while its newest known version is still the expected one, and at that version, so a change
   * the view has not read yet makes the gateway refuse it (`412`). A task known to have changed
   * since, by this view or a read, is not sent and is reported in `changed`.
   *
   * @param {readonly TaskSummary[]} tasks - The tasks, as shown.
   * @param {TaskBulkAction} action - The action.
   * @param {Readonly<Partial<Record<string, number>>>} [expected] - The version each task must
   * still be at; a task without one counts as changed.
   * @returns {Promise<ListActOutcome>} What was applied, refused, uncertain, not sent or changed,
   * the sent tasks as confirmed before the action and the versions it left them at.
   */
  act(
    tasks: readonly TaskSummary[],
    action: TaskBulkAction,
    expected?: Readonly<Partial<Record<string, number>>>,
  ): Promise<ListActOutcome>;

  /**
   * Method update
   *
   * @description
   * Writes fields of one task (`updateTask` with `If-Match`: dates, estimate, name, custom
   * fields), serialized with the actions of `act`; the name and the dates show at once and a
   * refusal puts them back. With `expected` (an `Undo`), the task is sent only while still at
   * that version. The promise never rejects.
   *
   * @param {TaskSummary} task - The task, as shown.
   * @param {TaskFieldChanges} changes - The fields.
   * @param {Readonly<Partial<Record<string, number>>>} [expected] - The version the task must
   * still be at.
   * @returns {Promise<ListActOutcome>} What the write ended with.
   */
  update(
    task: TaskSummary,
    changes: TaskFieldChanges,
    expected?: Readonly<Partial<Record<string, number>>>,
  ): Promise<ListActOutcome>;

  /**
   * Method setLabel
   *
   * @description
   * Applies a versioned label change to the task and shows it at once.
   *
   * @param {TaskSummary} task - The task, as shown.
   * @param {TaskLabelChange} change - The label and its desired membership.
   * @param {Readonly<Partial<Record<string, number>>>} [expected] - The version required by Undo.
   * @returns {Promise<ListActOutcome>} What the write ended with.
   */
  setLabel(
    task: TaskSummary,
    change: TaskLabelChange,
    expected?: Readonly<Partial<Record<string, number>>>,
  ): Promise<ListActOutcome>;

  /**
   * Method shownStatus
   *
   * @description
   * The status a task shows in the rows (a pending change or a write included), else the status
   * store's displayed status.
   *
   * @param {TaskSummary} task - The task.
   * @returns {StatusKey} The status.
   */
  shownStatus(task: TaskSummary): StatusKey;

  /**
   * Method remind
   *
   * @description
   * Sets the caller's reminder of each task at the same moment, four calls at a time; resolves
   * with the keys whose reminder was recorded.
   *
   * @param {readonly string[]} taskKeys - The tasks.
   * @param {Date} at - When to remind.
   * @returns {Promise<readonly string[]>} The recorded keys.
   */
  remind(taskKeys: readonly string[], at: Date): Promise<readonly string[]>;

  /**
   * Method restore
   *
   * @description
   * Takes deleted tasks out of the trash (the `Undo` of a deletion), four calls at a time, then
   * reads the rows again; resolves with whether every entry came back.
   *
   * @param {readonly string[]} entryIds - The trash entries.
   * @returns {Promise<boolean>} Whether all were restored.
   */
  restore(entryIds: readonly string[]): Promise<boolean>;
  // #endregion
}

/**
 * Function createListRowsStore
 *
 * @description
 * Creates the store of the rows of the `List` view.
 *
 * @returns {Type<ListRowsStoreInstance>} Injectable store constructor.
 */
function createListRowsStore(): Type<ListRowsStoreInstance> {
  return signalStore(
    withEntities<TaskSummary>(),
    withState(initialState),
    withProps((store) => {
      const api: ListTasksApi = inject(ListTasksApi);
      const workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);
      const params: Signal<RowsParams | undefined> = computed(
        (): RowsParams | undefined => {
          const query: ListRowsQuery | null = store._query();
          if (!query) return undefined;
          const organizationId: string = workspace.organization().id;
          return { ...query, organizationId, key: rowsKey(organizationId, query) };
        },
        { equal: (a: RowsParams | undefined, b: RowsParams | undefined) => a?.key === b?.key },
      );
      let reads: number = 0;
      const primary: ResourceRef<RowsSnapshot | undefined> = resource({
        params: () => params(),
        loader: ({
          params: read,
          abortSignal,
        }: {
          params: RowsParams;
          abortSignal: AbortSignal;
        }): Promise<RowsSnapshot> => {
          const sameKey: boolean = untracked(store._key) === read.key;
          const collapsed: readonly string[] = untracked(() =>
            collapsedOf(store._collapsed(), groupingOf(read)),
          );
          const hidden: readonly string[] =
            groupingOf(read) === 'status' ? untracked(store._hidden) : [];
          const refreshDepth: Map<string, number> = new Map<string, number>();
          if (sameKey) {
            const keys: Readonly<Partial<Record<string, readonly string[]>>> = untracked(
              store._groupKeys,
            );
            for (const group of untracked(store._groups)) {
              if (!group.started) continue;
              refreshDepth.set(
                group.value,
                group.done ? Infinity : (keys[group.value]?.length ?? 0),
              );
            }
          }
          return loadSnapshot(api, read, collapsed, hidden, refreshDepth, ++reads, abortSignal);
        },
      });
      return {
        _api: api,
        _destroyRef: inject(DestroyRef),
        _reloadRequests: new Subject<void>(),
        _reads: (): number => reads,
        _params: params,
        _accessDenied: computed((): boolean => primary.error() instanceof AccessDeniedRouteError),
        _status: inject(TaskStatusChangesStore),
        _reduceMotion: inject(MotionService).reduced,
        _taskCreate: inject(TaskCreate),
        _taskDetail: inject(TaskDetailOpener),
        _realtime: inject(RealtimeConnection, { optional: true }),
        primary,
      };
    }),
    withViewTaskWrites(),
    withComputed((store) => {
      const patchOf: (task: TaskSummary) => AppliedTaskWrite | null = (
        task: TaskSummary,
      ): AppliedTaskWrite | null => store._appliedWrite(task);
      const effective: (task: TaskSummary) => TaskSummary = (task: TaskSummary): TaskSummary => {
        const settled: TaskSummary = store._status.settledTask(task);
        const shown: TaskSummary = store._reduceMotion()
          ? { ...settled, status: store._status.displayedStatus(settled) }
          : settled;
        const patch: AppliedTaskWrite | null = patchOf(task);
        return patch ? { ...shown, ...patch.filedChanges } : shown;
      };
      const groupBy: () => ListGroupQuery['groupBy'] | null = () => groupingOf(store._params());
      return {
        groupBy,
        queryKey: (): string | null =>
          store._key() === null || store._accessDenied() ? null : (store._params()?.key ?? null),
        groupSelectionBusy: (): boolean => store._groupSelectionBusy() || store.primary.isLoading(),
        groupOrder: (): readonly string[] =>
          store._groups().map((group: GroupProgress): string => group.value),
        collapsed: (): readonly string[] => collapsedOf(store._collapsed(), groupBy()),
        nearEndThreshold: (): number => {
          const hidden: readonly string[] = groupBy() === 'status' ? store._hidden() : [];
          const folded: readonly string[] = collapsedOf(store._collapsed(), groupBy());
          return (
            10 +
            store
              ._groups()
              .filter((group) => !group.started && !hidden.includes(group.value))
              .reduce((lines, group) => lines + (folded.includes(group.value) ? 1 : 2), 0)
          );
        },
        initialLoading: (): boolean =>
          store._key() === null && store._params() !== undefined && !store._accessDenied(),
        hasCurrentSnapshot: (): boolean =>
          store._params() !== undefined &&
          store._key() === store._params()?.key &&
          !store._accessDenied(),
        rows: (): readonly ListRow[] => {
          if (store._accessDenied()) return [];
          const grouping: ListGroupQuery['groupBy'] | null = groupBy();
          const mode: SubtaskMode = store._subtasks();
          const hidden: readonly string[] = grouping === 'status' ? store._hidden() : [];
          const open: Readonly<Partial<Record<string, boolean>>> = store._open();
          const children: Readonly<Partial<Record<string, ChildRows>>> = store._children();
          const entering: readonly string[] = store._entering();
          const entities: Readonly<Partial<Record<string, TaskSummary>>> = store.entityMap();
          const rows: ListRow[] = [];
          const walk: (task: TaskSummary, group: string, depth: number) => void = (
            task: TaskSummary,
            group: string,
            depth: number,
          ): void => {
            const patch: AppliedTaskWrite | null = patchOf(task);
            if (patch?.hidden) return;
            const shown: TaskSummary = patch
              ? { ...effective(task), ...patch.changes }
              : effective(task);
            const expandable: boolean =
              mode !== 'separate' && depth < SUBTASK_DEPTH && shown.subtasks.total > 0;
            const expanded: boolean = expandable && (open[shown.key] ?? mode === 'expanded');
            const kids: ChildRows | undefined = children[shown.key];
            let actualDepth: number = depth;
            if (mode === 'separate') {
              let parent: string | null = shown.parentKey;
              while (parent !== null && actualDepth < SUBTASK_DEPTH) {
                const ancestor: TaskSummary | undefined = entities[parent];
                if (!ancestor) {
                  actualDepth = SUBTASK_DEPTH;
                  break;
                }
                actualDepth++;
                parent = ancestor.parentKey;
              }
            }
            rows.push({
              id: grouping === 'assignee' ? `${group}/${shown.key}` : shown.key,
              group,
              task: shown,
              status: patch?.changes.status ?? store._status.displayedStatus(shown),
              depth,
              canAddSubtask: actualDepth < SUBTASK_DEPTH && shown.subtasks.total < 25,
              expandable,
              expanded,
              childrenFailed: expanded && kids?.status === 'failed',
              entering: depth === 0 && entering.includes(shown.key),
            });
            if (expanded && kids) {
              for (const child of kids.tasks) walk(child, group, depth + 1);
            }
          };
          if (grouping === 'assignee') {
            for (const group of store._groups()) {
              for (const key of store._groupKeys()[group.value] ?? []) {
                const task: TaskSummary | undefined = entities[key];
                if (task) walk(task, group.value, 0);
              }
            }
          } else {
            for (const task of store.entities()) {
              for (const group of groupValuesOf(effective(task), grouping)) {
                if (!hidden.includes(group)) walk(task, group, 0);
              }
            }
          }
          const selected: readonly string[] | undefined =
            grouping === null ? undefined : store._params()?.query[grouping];
          if (!selected?.length) return rows;
          const groups: ReadonlySet<string> = new Set(store._groups().map((group) => group.value));
          return rows.filter((row) => groups.has(row.group));
        },
      };
    }),
    withComputed((store) => ({
      groupSelectionRows: (): ReadonlyMap<string, readonly ListRow[]> => {
        const members: Map<string, ListRow[]> = new Map<string, ListRow[]>();
        if (store.groupBy() === null) return members;
        for (const row of store.rows()) {
          if (row.depth !== 0) continue;
          const group: ListRow[] | undefined = members.get(row.group);
          if (group) group.push(row);
          else members.set(row.group, [row]);
        }
        return members;
      },
      _hasMoreVisible: (): boolean => {
        const hidden: readonly string[] = store.groupBy() === 'status' ? store._hidden() : [];
        return store
          ._groups()
          .some((group: GroupProgress) => !hidden.includes(group.value) && !group.done);
      },
      _visibleChildren: (): readonly string[] => {
        const collapsed: readonly string[] = store.collapsed();
        return [
          ...new Set(
            store
              .rows()
              .filter((row: ListRow): boolean => row.expanded && !collapsed.includes(row.group))
              .map((row: ListRow): string => row.task.key),
          ),
        ];
      },
    })),
    withComputed((store) => ({
      seekingRows: (): boolean =>
        store.hasCurrentSnapshot() &&
        store.rows().length === 0 &&
        store._hasMoreVisible() &&
        !store.moreFailed(),
      empty: (): boolean =>
        store.hasCurrentSnapshot() && store.rows().length === 0 && !store._hasMoreVisible(),
      summary: (): ListRowsSummary => {
        if (!store.hasCurrentSnapshot()) return { visibleCount: null, hasSubtasks: null };
        const counts: readonly (number | null)[] =
          store.groupBy() === 'assignee'
            ? [null]
            : store._groups().map((group: GroupProgress): number | null => group.count);
        return {
          visibleCount: counts.includes(null)
            ? null
            : counts.reduce((sum: number, count: number | null): number => sum + (count ?? 0), 0),
          hasSubtasks: store
            .entities()
            .some(
              (task: TaskSummary): boolean => task.subtasks.total > 0 || task.parentKey !== null,
            ),
        };
      },
    })),
    withMethods((store) => {
      let moreController: AbortController | null = null;
      let moreRead: Promise<void> | null = null;
      let moreRequested: boolean = false;
      let groupSelectionController: AbortController | null = null;
      let reloadQueued: boolean = false;
      const childQueue: string[] = [];
      const childVersions: Map<string, number> = new Map<string, number>();
      const childInFlight: Set<string> = new Set<string>();
      let childVersion: number = 0;
      let childReads: number = 0;

      const abortMore: () => void = (): void => {
        moreController?.abort();
        moreController = null;
        moreRead = null;
      };

      const abortGroupSelection: () => void = (): void => {
        groupSelectionController?.abort();
        groupSelectionController = null;
        moreRequested = false;
      };

      const groupProgress: (value: string) => GroupProgress | undefined = (
        value: string,
      ): GroupProgress | undefined =>
        store._groups().find((group: GroupProgress): boolean => group.value === value);

      const appendPage: (value: string, page: ListTaskPage) => void = (
        value: string,
        page: ListTaskPage,
      ): void => {
        patchState(
          store,
          addEntities([...page.items]),
          (state: ListRowsState): Partial<ListRowsState> => ({
            loadingMore: false,
            _groups: advanceGroup(state._groups, value, page),
            _groupKeys: {
              ...state._groupKeys,
              [value]: [
                ...new Set([
                  ...(state._groupKeys[value] ?? []),
                  ...page.items.map((task: TaskSummary): string => task.key),
                ]),
              ],
            },
          }),
        );
      };

      const pumpChildren: () => void = (): void => {
        while (childReads < CHILD_READS) {
          const index: number = childQueue.findIndex((key: string) => !childInFlight.has(key));
          if (index < 0) return;
          const taskKey: string = childQueue.splice(index, 1)[0];
          const version: number | undefined = childVersions.get(taskKey);
          if (version === undefined) continue;
          const scope: string | null = store._scope();
          childInFlight.add(taskKey);
          childReads++;
          store._api
            .subtasks(taskKey)
            .then(
              (tasks: readonly TaskSummary[]): void => {
                if (scope !== store._scope() || childVersions.get(taskKey) !== version) return;
                patchState(store, (state: ListRowsState): Partial<ListRowsState> => ({
                  _children: { ...state._children, [taskKey]: { status: 'loaded', tasks } },
                }));
              },
              (): void => {
                if (scope !== store._scope() || childVersions.get(taskKey) !== version) return;
                patchState(store, (state: ListRowsState): Partial<ListRowsState> => ({
                  _children: {
                    ...state._children,
                    [taskKey]: { status: 'failed', tasks: state._children[taskKey]?.tasks ?? [] },
                  },
                }));
              },
            )
            .finally((): void => {
              childInFlight.delete(taskKey);
              childReads--;
              pumpChildren();
            });
        }
      };

      const readChildren: (taskKey: string, refresh?: boolean) => void = (
        taskKey: string,
        refresh: boolean = false,
      ): void => {
        if (
          childQueue.includes(taskKey) ||
          (!refresh && childInFlight.has(taskKey) && childVersions.has(taskKey))
        )
          return;
        childVersions.set(taskKey, ++childVersion);
        patchState(store, (state: ListRowsState): Partial<ListRowsState> => ({
          _children: {
            ...state._children,
            [taskKey]: { status: 'loading', tasks: state._children[taskKey]?.tasks ?? [] },
          },
        }));
        childQueue.push(taskKey);
        pumpChildren();
      };

      const loadMore: () => void = (): void => {
        if (groupSelectionController) {
          moreRequested = true;
          return;
        }
        const params: RowsParams | undefined = store._params();
        const key: string | null = store._key();
        if (
          params?.key !== key ||
          store.loadingMore() ||
          store.moreFailed() ||
          store.primary.isLoading()
        )
          return;
        const collapsed: readonly string[] = store.collapsed();
        const hidden: readonly string[] = store.groupBy() === 'status' ? store._hidden() : [];
        const target: GroupProgress | null = nextGroup(
          store._groups().filter((group: GroupProgress) => !hidden.includes(group.value)),
          store.rows().length === 0 ? [] : collapsed,
        );
        if (!target) return;
        const folded: boolean = collapsed.includes(target.value);
        const grouping: ListGroupQuery | null = params.groupQuery;
        const controller: AbortController = new AbortController();
        moreController = controller;
        patchState(store, { loadingMore: true });
        moreRead = store._api
          .page(
            params.listId,
            params.query,
            grouping ? { groupBy: grouping.groupBy, value: target.value } : null,
            target.cursor,
            LIST_PAGE_SIZE,
            controller.signal,
          )
          .then(
            (page: ListTaskPage): void => {
              if (controller.signal.aborted || store._key() !== key) return;
              moreController = null;
              const known: ReadonlySet<string> = new Set(store.entities().map((task) => task.id));
              const noNewRows: boolean = page.items.every((task) => known.has(task.id));
              moreRead = null;
              appendPage(target.value, page);
              if (folded || noNewRows) loadMore();
            },
            (error: unknown): void => {
              if (controller.signal.aborted || store._key() !== key) return;
              if (store._params() === params && recheckAccessOnPageError(error)) return;
              moreController = null;
              moreRead = null;
              patchState(store, { loadingMore: false, moreFailed: true });
            },
          );
      };

      const reload: () => void = (): void => {
        if (
          groupSelectionController ||
          (!store.primary.reload() && store._params() !== undefined)
        ) {
          reloadQueued = true;
        }
      };
      const flushReload: () => void = (): void => {
        if (!reloadQueued || groupSelectionController || store.primary.isLoading()) return;
        reloadQueued = false;
        store.primary.reload();
      };
      const finishGroupSelection: () => void = (): void => {
        groupSelectionController = null;
        const resumeScroll: boolean = moreRequested;
        moreRequested = false;
        patchState(store, { _groupSelectionBusy: false });
        flushReload();
        if (resumeScroll) loadMore();
      };
      const timers: Set<ReturnType<typeof setTimeout>> = new Set<ReturnType<typeof setTimeout>>();
      store._destroyRef.onDestroy((): void => {
        abortMore();
        abortGroupSelection();
        for (const timer of timers) clearTimeout(timer);
      });
      const later: (ms: number, run: () => void) => void = (ms: number, run: () => void): void => {
        const timer: ReturnType<typeof setTimeout> = setTimeout((): void => {
          timers.delete(timer);
          run();
        }, ms);
        timers.add(timer);
      };
      const loadedTask: (key: string) => TaskSummary | undefined = (
        key: string,
      ): TaskSummary | undefined =>
        store.entityMap()[key] ??
        Object.values(store._children())
          .flatMap((rows: ChildRows | undefined): readonly TaskSummary[] => rows?.tasks ?? [])
          .find((task: TaskSummary): boolean => task.key === key);
      const discardSnapshot: (scope: string | null) => void = (scope: string | null): void => {
        store._resetWrites();
        abortMore();
        abortGroupSelection();
        childQueue.length = 0;
        childVersions.clear();
        patchState(store, removeAllEntities(), {
          _scope: scope,
          _key: null,
          _groups: [],
          _groupKeys: {},
          _children: {},
          _open: {},
          _entering: [],
          loadingMore: false,
          _groupSelectionBusy: false,
          moreFailed: false,
        });
      };
      const recheckAccessOnPageError: (error: unknown) => boolean = (error: unknown): boolean => {
        if (
          !(error instanceof AccessDeniedRouteError) &&
          !(error instanceof UnavailableRouteError && error.status === 403)
        )
          return false;
        // A continuation can be refused before the primary read hears about it. Remove the
        // actionable snapshot now and let a fresh primary read determine the route state.
        reloadQueued = false;
        discardSnapshot(store._scope());
        reload();
        return true;
      };

      return {
        _follow: signalMethod<RowsParams | undefined>((params: RowsParams | undefined): void => {
          if (!params) return;
          reloadQueued = false;
          const scope: string = `${params.organizationId}\u0000${params.listId}`;
          if (scope === store._scope()) {
            if (groupSelectionController) {
              abortGroupSelection();
              patchState(store, { _groupSelectionBusy: false });
            }
            return;
          }
          discardSnapshot(scope);
        }),
        _apply: signalMethod<RowsSnapshot | undefined>(
          (snapshot: RowsSnapshot | undefined): void => {
            if (!snapshot || snapshot.key !== store._params()?.key) return;
            const sameKey: boolean = snapshot.key === store._key();
            abortMore();
            abortGroupSelection();
            patchState(store, setAllEntities(uniqueTasks(snapshot.tasks)), {
              _key: snapshot.key,
              _groups: snapshot.groups,
              _groupKeys: snapshot.groupKeys,
              loadingMore: false,
              _groupSelectionBusy: false,
              moreFailed: false,
            });
            store._settleWrites(snapshot.generation);
            if (sameKey) {
              for (const taskKey of store._visibleChildren()) {
                if (store._children()[taskKey]) readChildren(taskKey, true);
              }
            }
          },
        ),
        _flushReload: signalMethod<ResourceStatus>((status: ResourceStatus): void => {
          if (status === 'error' && store._accessDenied()) {
            reloadQueued = false;
            if (store._key() !== null) discardSnapshot(store._scope());
            return;
          }
          flushReload();
        }),
        _fillEmpty: signalMethod<boolean>((needed: boolean): void => {
          if (needed) loadMore();
        }),
        _syncChildren: signalMethod<readonly string[]>((keys: readonly string[]): void => {
          const visible: Set<string> = new Set<string>(keys);
          const stale: string[] = Object.keys(store._children()).filter(
            (key: string) => !visible.has(key),
          );
          if (stale.length > 0) {
            for (const key of stale) {
              childVersions.delete(key);
              const index: number = childQueue.indexOf(key);
              if (index >= 0) childQueue.splice(index, 1);
            }
            patchState(store, (state: ListRowsState): Partial<ListRowsState> => ({
              _children: Object.fromEntries(
                Object.entries(state._children).filter(([key]: [string, ChildRows | undefined]) =>
                  visible.has(key),
                ),
              ),
            }));
          }
          for (const key of keys) if (!store._children()[key]) readChildren(key);
        }),
        _watch: rxMethod<string | null>(
          pipe(
            switchMap((listId: string | null): Observable<RealtimeChange> =>
              listId === null || !store._realtime
                ? EMPTY
                : store._realtime.watch({ kind: 'list', listId }).pipe(catchError(() => EMPTY)),
            ),
            filter((notice: RealtimeChange): boolean => {
              const data: unknown = notice.data;
              const listId: string | undefined = store._params()?.listId;
              return (
                typeof data === 'object' &&
                data !== null &&
                (!('listId' in data) || data.listId === listId)
              );
            }),
            tap((): void => {
              store._reloadRequests.next();
            }),
          ),
        ),
        _entered(change: TaskStatusChange): void {
          if (groupingOf(store._params()) !== 'status' || change.from === change.to) return;
          patchState(store, (state: ListRowsState): Partial<ListRowsState> => ({
            _entering: [
              ...state._entering.filter((key: string): boolean => key !== change.taskId),
              change.taskId,
            ],
          }));
        },
        _settledEntry(taskKey: string): void {
          patchState(store, (state: ListRowsState): Partial<ListRowsState> => ({
            _entering: state._entering.filter((key: string): boolean => key !== taskKey),
          }));
        },
        load: signalMethod<ListRowsQuery>((query: ListRowsQuery): void => {
          patchState(store, { _query: query });
        }),
        useSubtasks: signalMethod<SubtaskMode>((mode: SubtaskMode): void => {
          if (mode !== store._subtasks()) patchState(store, { _subtasks: mode, _open: {} });
        }),
        hideStatuses: signalMethod<readonly string[]>((keys: readonly string[]): void => {
          patchState(store, { _hidden: keys });
        }),
        groupCount(value: string): number | null {
          const count: number | null =
            store._groups().find((group) => group.value === value)?.count ?? null;
          if (count === null || store.groupBy() !== 'status') return count;
          const serverKeys: ReadonlySet<string> = new Set(store._groupKeys()[value] ?? []);
          const effectiveKeys: ReadonlySet<string> = new Set(
            store
              .entities()
              .filter((task) => {
                const own: AppliedTaskWrite | null = store._appliedWrite(task);
                if (own?.hidden) return false;
                const status: string =
                  own?.filedChanges.status ??
                  (store._reduceMotion()
                    ? store._status.displayedStatus(task)
                    : store._status.settledTask(task).status);
                return status === value;
              })
              .map((task) => task.key),
          );
          return count + effectiveKeys.size - serverKeys.size;
        },
        hasUnloadedGroupMembers(value: string): boolean {
          return groupProgress(value)?.done === false;
        },
        async loadGroupForSelection(value: string): Promise<readonly ListRow[] | null> {
          const params: RowsParams | undefined = store._params();
          const groupBy: ListGroupQuery['groupBy'] | undefined = params?.groupQuery?.groupBy;
          if (!params || !groupBy || !store.hasCurrentSnapshot() || store.groupSelectionBusy())
            return null;
          if (groupProgress(value)?.done !== false)
            return store.groupSelectionRows().get(value) ?? [];

          const controller: AbortController = new AbortController();
          const current: () => boolean = (): boolean =>
            !controller.signal.aborted &&
            store._params() === params &&
            (groupBy !== 'status' || !store._hidden().includes(value));

          // A scroll read can own the next cursor already. Let it settle before taking over.
          groupSelectionController = controller;
          patchState(store, { _groupSelectionBusy: true });
          try {
            await moreRead;
            const cursors: Set<string | null> = new Set<string | null>();
            let target: GroupProgress | undefined = groupProgress(value);
            while (current() && target && !target.done) {
              cursors.add(target.cursor);
              const page: ListTaskPage = await store._api.page(
                params.listId,
                params.query,
                { groupBy, value },
                target.cursor,
                LIST_PAGE_SIZE,
                controller.signal,
              );
              if (!current()) return null;
              if (page.nextCursor !== null && cursors.has(page.nextCursor)) {
                throw new Error('Group pagination repeated a cursor');
              }
              appendPage(value, page);
              target = groupProgress(value);
            }
            return current() ? (store.groupSelectionRows().get(value) ?? []) : null;
          } catch (error: unknown) {
            if (!current()) return null;
            if (recheckAccessOnPageError(error)) return null;
            moreRequested = false;
            throw error;
          } finally {
            if (groupSelectionController === controller) finishGroupSelection();
          }
        },
        cancelGroupSelection(): void {
          if (!groupSelectionController) return;
          groupSelectionController.abort();
          finishGroupSelection();
        },
        setCollapsed(values: readonly string[]): void {
          const grouping: string = groupingOf(store._params()) ?? 'all';
          patchState(store, (state: ListRowsState): Partial<ListRowsState> => ({
            _collapsed: { ...state._collapsed, [grouping]: [...values] },
          }));
          loadMore();
        },
        loadMore,
        retryMore(): void {
          patchState(store, { moreFailed: false });
          loadMore();
        },
        toggleSubtasks(taskKey: string): void {
          const row: ListRow | undefined = store
            .rows()
            .find((item: ListRow): boolean => item.task.key === taskKey);
          if (!row?.expandable) return;
          patchState(store, (state: ListRowsState): Partial<ListRowsState> => ({
            _open: { ...state._open, [taskKey]: !row.expanded },
          }));
        },
        retrySubtasks(taskKey: string): void {
          readChildren(taskKey);
        },
        reload,
        shownStatus(task: TaskSummary): StatusKey {
          return (
            store.rows().find((row: ListRow): boolean => row.task.key === task.key)?.status ??
            store._status.displayedStatus(task)
          );
        },
        _taskOf: loadedTask,
        _filed(keys: readonly string[]): void {
          patchState(store, (state: ListRowsState): Partial<ListRowsState> => ({
            _entering: [
              ...state._entering.filter((key: string): boolean => !keys.includes(key)),
              ...keys,
            ],
          }));
          later(ENTER_MS, (): void => {
            patchState(store, (state: ListRowsState): Partial<ListRowsState> => ({
              _entering: state._entering.filter((key: string): boolean => !keys.includes(key)),
            }));
          });
        },
      };
    }),
    withHooks({
      onInit(store): void {
        const destroyRef: DestroyRef = inject(DestroyRef);
        const timers: Set<ReturnType<typeof setTimeout>> = new Set<ReturnType<typeof setTimeout>>();
        store._connectWrites({
          taskOf: store._taskOf,
          reads: store._reads,
          scope: (): string | null => {
            const params: RowsParams | undefined = store._params();
            return params ? `${params.organizationId}\u0000${params.listId}` : null;
          },
          reload: (): void => {
            store.reload();
          },
          filed: (keys: readonly string[]): void => {
            store._filed(keys);
          },
        });
        store._follow(store._params);
        store._apply(
          computed((): RowsSnapshot | undefined =>
            store.primary.hasValue() ? store.primary.value() : undefined,
          ),
        );
        store._flushReload(store.primary.status);
        store._fillEmpty(
          computed(
            (): boolean =>
              store.seekingRows() && !store.loadingMore() && !store.primary.isLoading(),
          ),
        );
        store._syncChildren(store._visibleChildren);
        const reloads: { unsubscribe: () => void } = store._reloadRequests
          .pipe(auditTime(NOTICE_REFRESH_MS))
          .subscribe((): void => {
            store.reload();
          });
        store._watch(computed((): string | null => store._params()?.listId ?? null));
        const completions: { unsubscribe: () => void } = store._status.completed.subscribe(
          ({
            task,
            organizationId,
          }: {
            task: TaskSummary;
            organizationId: string | null;
          }): void => {
            const params: RowsParams | undefined = store._params();
            if (task.listId === params?.listId && organizationId === params.organizationId)
              store._reloadRequests.next();
          },
        );
        const changes: { unsubscribe: () => void } = store._status.changed.subscribe(
          (change: TaskStatusChange): void => {
            store._entered(change);
            const timer: ReturnType<typeof setTimeout> = setTimeout((): void => {
              timers.delete(timer);
              store._settledEntry(change.taskId);
            }, ENTER_MS);
            timers.add(timer);
          },
        );
        const created: { unsubscribe: () => void } = store._taskCreate.created.subscribe(
          (task: CreatedTask): void => {
            if (task.listId === store._params()?.listId) store.reload();
          },
        );
        const detailClosings: { unsubscribe: () => void } = merge(
          store._taskDetail.closed,
          store._taskDetail.changed,
        ).subscribe((): void => {
          if (store._params()) store._reloadRequests.next();
        });
        destroyRef.onDestroy((): void => {
          changes.unsubscribe();
          completions.unsubscribe();
          detailClosings.unsubscribe();
          reloads.unsubscribe();
          store._reloadRequests.complete();
          created.unsubscribe();
          for (const timer of timers) clearTimeout(timer);
        });
      },
    }),
  );
}

/**
 * Constant ListRowsStore
 *
 * @description
 * The rows of the `List` view, provided by the `list` route with `TaskStatusChangesStore`. Grouping is a filter: the primary read takes the group counts
 * (`countTaskGroups`), then cursor pages of each group in order (`queryListTasks` with the
 * group's value); `loadMore` reads the next page as the table scrolls, and a folded group reads
 * its first page only, so its header shows. A row is filed under its settled status, so it joins
 * its new group 460 ms after the last click while its icon and word change at once. Subtasks are
 * read under each opened parent (`listSubtasks`), two levels deep. A realtime notice of the list
 * reads the rows again in place, 1 s after the first notice of a window; so does a task detail
 * that closes over the view or gives way to another, or whose `Undo` restored a task (Task's
 * `TaskDetailOpener.closed` and `changed`), since
 * its writes reach the rows only through realtime otherwise. The status store keeps pending
 * and in-flight changes over what it reads. The rows follow the committed organization: a switch
 * or another list empties them at once and drops late answers.
 *
 * @type {Type<ListRowsStoreInstance>}
 */
export const ListRowsStore: Type<ListRowsStoreInstance> = createListRowsStore();
