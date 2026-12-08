import type {
  CwDependency,
  CwMilestone,
  CwTimelineGroup,
  CwTimelineItem,
  CwTimelineScale,
} from '@cadenway/ui/components/timeline';

import type { ListTaskItem, ListTaskSubtasks } from '../list-tasks/list-tasks.interface';

/**
 * Interface GanttDependencies
 *
 * @description
 * One chart's dependency read, before its task filters and groups are applied.
 */
export interface GanttDependencies {
  // #region Properties
  /**
   * Property edges
   *
   * @description
   * Directed links from a blocker task key to its successor task key.
   *
   * @type {readonly CwDependency[]}
   * @readonly
   */
  readonly edges: readonly CwDependency[];

  /**
   * Property truncated
   *
   * @description
   * Whether the read cap left dependency pages unread.
   *
   * @type {boolean}
   * @readonly
   */
  readonly truncated: boolean;
  // #endregion
}

/**
 * Type GanttGrouping
 *
 * @description
 * What the Gantt's group rows follow: the view's `groupBy`, or `all` for one `All tasks` group.
 *
 * @type {'status' | 'priority' | 'assignee' | 'all'}
 */
export type GanttGrouping = 'status' | 'priority' | 'assignee' | 'all';

/**
 * Interface GanttGroupOption
 *
 * @description
 * A group the Gantt can show, in the order it shows them.
 */
export interface GanttGroupOption {
  // #region Properties
  /**
   * Property value
   *
   * @description
   * The grouped value: a status key, a priority, a member id, `none` for `Unassigned` or `all`.
   *
   * @type {string}
   * @readonly
   */
  readonly value: string;

  /**
   * Property label
   *
   * @description
   * The group header's name.
   *
   * @type {string}
   * @readonly
   */
  readonly label: string;
  // #endregion
}

/**
 * Interface GanttGroupRules
 *
 * @description
 * Which groups the Gantt leaves out and which it shows without a task, as the `List` view does.
 */
export interface GanttGroupRules {
  // #region Properties
  /**
   * Property hidden
   *
   * @description
   * Groups left out with their top-level tasks: the statuses the space no longer uses, when
   * grouping by status. A subtask of a task shown stays under it whatever its own status.
   *
   * @type {readonly string[] | undefined}
   * @readonly
   */
  readonly hidden?: readonly string[];

  /**
   * Property shownEmpty
   *
   * @description
   * Groups of the options drawn even without a task (`emptyGroupsShown`), once the chart draws a
   * task; an empty chart keeps its empty state.
   *
   * @type {readonly string[] | undefined}
   * @readonly
   */
  readonly shownEmpty?: readonly string[];
  // #endregion
}

/**
 * Interface GanttNesting
 *
 * @description
 * How the Gantt shows subtasks under their parent, as the `List` view does: which parents are
 * unfolded and the subtasks read for each (`ListTasksStore.subtasks`).
 */
export interface GanttNesting {
  // #region Methods
  /**
   * Method open
   *
   * @description
   * Whether a parent's subtasks show under it.
   *
   * @param {string} taskKey - The parent.
   * @returns {boolean} Whether they do.
   */
  open(taskKey: string): boolean;

  /**
   * Method subtasks
   *
   * @description
   * The subtasks read for a parent, unfiltered, undefined while none was asked for.
   *
   * @param {string} taskKey - The parent.
   * @returns {ListTaskSubtasks | undefined} The subtasks.
   */
  subtasks(taskKey: string): ListTaskSubtasks | undefined;
  // #endregion
}

/**
 * Interface GanttParent
 *
 * @description
 * A task drawn with subtasks (`subtasks.total`), within `SUBTASK_DEPTH`.
 */
export interface GanttParent {
  // #region Properties
  /**
   * Property open
   *
   * @description
   * Whether its subtasks show.
   *
   * @type {boolean}
   * @readonly
   */
  readonly open: boolean;

  /**
   * Property count
   *
   * @description
   * How many subtasks it has, as the task counts them (`subtasks.total`), the `List` view's count.
   *
   * @type {number}
   * @readonly
   */
  readonly count: number;

  /**
   * Property failed
   *
   * @description
   * Whether its subtasks show and their read failed (those last read, if any, stay drawn).
   *
   * @type {boolean}
   * @readonly
   */
  readonly failed: boolean;
  // #endregion
}

/**
 * Interface GanttTimeline
 *
 * @description
 * What `cw-timeline` draws for the tasks of the view, and the task behind each of its items.
 */
export interface GanttTimeline {
  // #region Properties
  /**
   * Property items
   *
   * @description
   * One bar per task and group (a task assigned to two members shows in both groups), in the
   * read's order; an undated task offers `Schedule`.
   *
   * @type {readonly CwTimelineItem[]}
   * @readonly
   */
  readonly items: readonly CwTimelineItem[];

  /**
   * Property groups
   *
   * @description
   * The group rows that hold tasks and those shown without one, in the order of the group options.
   *
   * @type {readonly CwTimelineGroup[]}
   * @readonly
   */
  readonly groups: readonly CwTimelineGroup[];

  /**
   * Property milestones
   *
   * @description
   * The dated milestones, drawn as full-height lines.
   *
   * @type {readonly CwMilestone[]}
   * @readonly
   */
  readonly milestones: readonly CwMilestone[];

  /**
   * Property tasks
   *
   * @description
   * The task shown by each item, by item id.
   *
   * @type {ReadonlyMap<string, ListTaskItem>}
   * @readonly
   */
  readonly tasks: ReadonlyMap<string, ListTaskItem>;

  /**
   * Property depths
   *
   * @description
   * How deep each item sits under its top-level task, by item id: 0 for a top-level task, up to
   * `SUBTASK_DEPTH`; always 0 when subtasks show apart.
   *
   * @type {ReadonlyMap<string, number>}
   * @readonly
   */
  readonly depths: ReadonlyMap<string, number>;

  /**
   * Property parents
   *
   * @description
   * The items whose task has subtasks (within `SUBTASK_DEPTH`), by item id, when subtasks show
   * under their parent: their chevron.
   *
   * @type {ReadonlyMap<string, GanttParent>}
   * @readonly
   */
  readonly parents: ReadonlyMap<string, GanttParent>;

  /**
   * Property datedCount
   *
   * @description
   * Tasks with a due date, each counted once, for `Fit`.
   *
   * @type {number}
   * @readonly
   */
  readonly datedCount: number;
  // #endregion
}

/**
 * Interface GanttZoomStep
 *
 * @description
 * One step of the zoom ladder: a scale and the width factor of its columns.
 */
export interface GanttZoomStep {
  // #region Properties
  /**
   * Property scale
   *
   * @description
   * The column unit.
   *
   * @type {CwTimelineScale}
   * @readonly
   */
  readonly scale: CwTimelineScale;

  /**
   * Property zoom
   *
   * @description
   * The width factor of the columns (1 for the base width).
   *
   * @type {number}
   * @readonly
   */
  readonly zoom: number;
  // #endregion
}
