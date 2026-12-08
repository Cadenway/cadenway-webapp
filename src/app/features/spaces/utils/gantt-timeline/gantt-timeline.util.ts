import { STATUS_KEYS, type StatusKey } from '@cadenway/contracts';
import type {
  CwMilestone,
  CwTimelineGroup,
  CwTimelineItem,
  CwTimelineRange,
  CwTimelineScale,
} from '@cadenway/ui/components/timeline';

import type { TaskSummary } from '@features/task';

import type {
  GanttGroupOption,
  GanttGrouping,
  GanttGroupRules,
  GanttParent,
  GanttTimeline,
  GanttZoomStep,
} from '../../models/gantt-timeline/gantt-timeline.interface';
import type { ListTaskItem } from '../../models/list-tasks/list-tasks.interface';
import { toLocalDate } from '../calendar-date/calendar-date.util';
import { NO_ASSIGNEE_GROUP, SUBTASK_DEPTH } from '../list-rows/list-rows.util';

/**
 * Constant GANTT_ZOOM_LADDER
 *
 * @description
 * The zoom steps of the Gantt, from the widest period to the narrowest (`App.dc.html` line
 * 6427), the ones `cw-timeline` follows for Ctrl + wheel and Ctrl +/−.
 *
 * @type {readonly GanttZoomStep[]}
 */
export const GANTT_ZOOM_LADDER: readonly GanttZoomStep[] = [
  { scale: 'month', zoom: 1 },
  { scale: 'month', zoom: 1.6 },
  { scale: 'week', zoom: 1 },
  { scale: 'week', zoom: 1.5 },
  { scale: 'day', zoom: 1 },
  { scale: 'day', zoom: 1.5 },
  { scale: 'day', zoom: 2 },
  { scale: 'day', zoom: 3 },
];

/**
 * Constant GANTT_SCHEDULE_DAYS
 *
 * @description
 * Days `Schedule` gives an undated task, its first day included (`App.dc.html` line 6564).
 *
 * @type {number}
 */
export const GANTT_SCHEDULE_DAYS: number = 3;

/**
 * Function addDays
 *
 * @description
 * A local day moved by a number of days.
 *
 * @param {Date} date - The day.
 * @param {number} days - Days to add, negative to go back.
 * @returns {Date} The moved day, at midnight.
 */
export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/**
 * Function addMonths
 *
 * @description
 * A local day moved by a number of months, its day of month held within the target month.
 *
 * @param {Date} date - The day.
 * @param {number} months - Months to add, negative to go back.
 * @returns {Date} The moved day, at midnight.
 */
export function addMonths(date: Date, months: number): Date {
  const target: Date = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const days: number = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return new Date(target.getFullYear(), target.getMonth(), Math.min(date.getDate(), days));
}

/**
 * Function daysBetween
 *
 * @description
 * Days from one local day to another, whatever the daylight saving changes between them.
 *
 * @param {Date} from - The first day.
 * @param {Date} to - The second day.
 * @returns {number} The days, negative when `to` comes first.
 */
export function daysBetween(from: Date, to: Date): number {
  return Math.round(
    (Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) -
      Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) /
      86_400_000,
  );
}

/**
 * Function ganttWindow
 *
 * @description
 * The period `cw-timeline` shows around a day for a scale when no range is set: three weeks from
 * the Monday of the day's week, twelve weeks from two weeks before it, or six months from the
 * month before it.
 *
 * @param {CwTimelineScale} scale - The scale.
 * @param {Date} anchor - The day.
 * @returns {CwTimelineRange} The period, both days included.
 */
export function ganttWindow(scale: CwTimelineScale, anchor: Date): CwTimelineRange {
  const monday: Date = addDays(anchor, -((anchor.getDay() + 6) % 7));
  switch (scale) {
    case 'day':
      return { start: monday, end: addDays(monday, 20) };
    case 'week': {
      const start: Date = addDays(monday, -14);
      return { start, end: addDays(start, 83) };
    }
    case 'month': {
      const start: Date = addMonths(new Date(anchor.getFullYear(), anchor.getMonth(), 1), -1);
      return { start, end: addDays(addMonths(start, 6), -1) };
    }
  }
}

/**
 * Function shiftMonths
 *
 * @description
 * A day moved by whole months that keeps a month end at the month end (31 August, three months
 * on, is 30 November, and back again 31 August); any other day keeps its day of month, held
 * within the target month.
 *
 * @param {Date} date - The day.
 * @param {number} months - Months to add, negative to go back.
 * @returns {Date} The moved day, at midnight.
 */
function shiftMonths(date: Date, months: number): Date {
  const monthEnd: boolean = addDays(date, 1).getDate() === 1;
  if (!monthEnd) return addMonths(date, months);
  return new Date(date.getFullYear(), date.getMonth() + months + 1, 0);
}

/**
 * Function shiftGanttWindow
 *
 * @description
 * The period before or after one, as `cw-timeline`'s Page Up and Page Down move it: a week by
 * day, four weeks by week, three months by month (a month end stays a month end).
 *
 * @param {CwTimelineRange} range - The period shown.
 * @param {CwTimelineScale} scale - The scale.
 * @param {number} steps - Periods to move, negative to go back.
 * @returns {CwTimelineRange} The moved period.
 */
export function shiftGanttWindow(
  range: CwTimelineRange,
  scale: CwTimelineScale,
  steps: number,
): CwTimelineRange {
  if (scale === 'month') {
    return {
      start: shiftMonths(range.start, 3 * steps),
      end: shiftMonths(range.end, 3 * steps),
    };
  }
  const days: number = (scale === 'week' ? 28 : 7) * steps;
  return { start: addDays(range.start, days), end: addDays(range.end, days) };
}

/**
 * Function zoomIndexOf
 *
 * @description
 * The step of the zoom ladder a scale and zoom stand on: the exact step, else the scale's first.
 *
 * @param {CwTimelineScale} scale - The scale.
 * @param {number} zoom - The width factor.
 * @returns {number} The index in `GANTT_ZOOM_LADDER`.
 */
export function zoomIndexOf(scale: CwTimelineScale, zoom: number): number {
  const exact: number = GANTT_ZOOM_LADDER.findIndex(
    (step: GanttZoomStep): boolean => step.scale === scale && step.zoom === zoom,
  );
  return exact >= 0
    ? exact
    : GANTT_ZOOM_LADDER.findIndex((step: GanttZoomStep): boolean => step.scale === scale);
}

/**
 * Function taskProgress
 *
 * @description
 * The share of a task done, which fills its bar (`App.dc.html` line 6479): all of it once done,
 * none once cancelled, else the closed share of its subtasks, then of its checklist, else 80 % in
 * review, 40 % in progress and none otherwise. The contract has no progress field.
 *
 * @param {TaskSummary} task - The task.
 * @param {StatusKey} status - The status it shows.
 * @returns {number} The share, 0 to 100.
 */
export function taskProgress(task: TaskSummary, status: StatusKey): number {
  if (status === 'done') return 100;
  if (status === 'cancelled') return 0;
  if (task.subtasks.total > 0)
    return Math.round((100 * task.subtasks.closed) / task.subtasks.total);
  if (task.checklist.total > 0) {
    return Math.round((100 * task.checklist.closed) / task.checklist.total);
  }
  if (status === 'review') return 80;
  return status === 'progress' ? 40 : 0;
}

/**
 * Function datesOf
 *
 * @description
 * The days of a task's bar: from its start (when set and not after its due date) to its due date;
 * a milestone holds its due date only. A task without a due date has no bar, as in the mockup.
 *
 * @param {TaskSummary} task - The task.
 * @returns {{ start: Date; end: Date } | null} The days, null when undated.
 */
function datesOf(task: TaskSummary): { start: Date; end: Date } | null {
  if (task.due === null) return null;
  const end: Date = toLocalDate(task.due);
  if (task.milestone || task.start === null || task.start > task.due) return { start: end, end };
  return { start: toLocalDate(task.start), end };
}

/**
 * Function groupValuesOf
 *
 * @description
 * The groups a task shows in: its status, its priority, each of its assignees (`none` without
 * one) or the single `all` group.
 *
 * @param {ListTaskItem} item - The task as shown.
 * @param {GanttGrouping} grouping - What the groups follow.
 * @returns {readonly string[]} The group values.
 */
function groupValuesOf(item: ListTaskItem, grouping: GanttGrouping): readonly string[] {
  switch (grouping) {
    case 'status':
      return [item.status];
    case 'priority':
      return [item.task.priority];
    case 'assignee':
      return item.task.assigneeIds.length > 0 ? item.task.assigneeIds : [NO_ASSIGNEE_GROUP];
    case 'all':
      return ['all'];
  }
}

/**
 * Interface GroupRows
 *
 * @description
 * The tasks one group draws in order, with the depth of each and the parents drawn.
 */
interface GroupRows {
  // #region Properties
  /**
   * Property ordered
   *
   * @description
   * The tasks to draw, each shown subtask right after its parent.
   *
   * @type {ListTaskItem[]}
   * @readonly
   */
  readonly ordered: ListTaskItem[];

  /**
   * Property depths
   *
   * @description
   * The depth of each task drawn, by task key.
   *
   * @type {Map<string, number>}
   * @readonly
   */
  readonly depths: Map<string, number>;

  /**
   * Property parents
   *
   * @description
   * Each drawn task with subtasks in the read, by task key: whether they show and how many.
   *
   * @type {Map<string, GanttParent>}
   * @readonly
   */
  readonly parents: Map<string, GanttParent>;
  // #endregion
}

/**
 * Interface GroupedRows
 *
 * @description
 * The rows of each group and the groups in the order the tasks met them.
 */
interface GroupedRows {
  // #region Properties
  /**
   * Property rows
   *
   * @description
   * The rows of each group, by group value.
   *
   * @type {ReadonlyMap<string, GroupRows>}
   * @readonly
   */
  readonly rows: ReadonlyMap<string, GroupRows>;

  /**
   * Property met
   *
   * @description
   * The group values, in the order the tasks met them.
   *
   * @type {readonly string[]}
   * @readonly
   */
  readonly met: readonly string[];
  // #endregion
}

/**
 * Function groupedRowsOf
 *
 * @description
 * Files the tasks of the read into their groups, as the `List` view does. Without nesting
 * (`subtasksOpen` null, subtasks apart), each task in its own groups, in the read's order, at
 * depth 0. When nesting, only the top-level tasks (no `parentKey`, the `List` view's `roots`
 * level) are filed by their own groups; each is followed by its subtasks of the read, then
 * theirs, up to `SUBTASK_DEPTH`, in its group whatever their own status, priority or assignees,
 * unless the parent is folded. A subtask whose top-level task is not drawn is not drawn either:
 * the `List` view reads only the top-level tasks that match the view's filters, search and
 * `Milestones`, so a matching subtask under a parent that does not match is not shown there either
 * (`App.dc.html` lines 6160 and 6203-6209). When the read stopped at the cap (`partial`), a subtask
 * whose parent the read does not hold may have lost it to the cap: it is filed as a top-level task
 * by its own groups, with its own subtasks under it, so no task the read holds goes missing. A
 * group of `hidden` is left out with its top-level tasks.
 *
 * @param {readonly ListTaskItem[]} items - The tasks as shown, in the read's order.
 * @param {GanttGrouping} grouping - What the groups follow.
 * @param {((taskKey: string) => boolean) | null} subtasksOpen - Whether a parent's subtasks show,
 * or null when subtasks show apart.
 * @param {ReadonlySet<string>} hidden - The groups left out.
 * @param {boolean} partial - Whether the read stopped at the cap.
 * @returns {GroupedRows} The rows of each group.
 */
function groupedRowsOf(
  items: readonly ListTaskItem[],
  grouping: GanttGrouping,
  subtasksOpen: ((taskKey: string) => boolean) | null,
  hidden: ReadonlySet<string>,
  partial: boolean,
): GroupedRows {
  const rows: Map<string, GroupRows> = new Map<string, GroupRows>();
  const met: string[] = [];
  const rowsOf: (group: string) => GroupRows = (group: string): GroupRows => {
    const known: GroupRows | undefined = rows.get(group);
    if (known) return known;
    const created: GroupRows = { ordered: [], depths: new Map(), parents: new Map() };
    rows.set(group, created);
    met.push(group);
    return created;
  };
  const shownGroups: (item: ListTaskItem) => string[] = (item: ListTaskItem): string[] =>
    [...new Set<string>(groupValuesOf(item, grouping))].filter(
      (group: string): boolean => !hidden.has(group),
    );
  if (subtasksOpen === null) {
    for (const item of items) {
      for (const group of shownGroups(item)) {
        const row: GroupRows = rowsOf(group);
        row.ordered.push(item);
        row.depths.set(item.task.key, 0);
      }
    }
    return { rows, met };
  }
  const children: Map<string, ListTaskItem[]> = new Map<string, ListTaskItem[]>();
  for (const item of items) {
    const parent: string | null = item.task.parentKey;
    if (parent !== null && parent !== item.task.key) {
      children.set(parent, [...(children.get(parent) ?? []), item]);
    }
  }
  const walk: (row: GroupRows, item: ListTaskItem, depth: number) => void = (
    row: GroupRows,
    item: ListTaskItem,
    depth: number,
  ): void => {
    const key: string = item.task.key;
    if (row.depths.has(key)) return;
    row.ordered.push(item);
    row.depths.set(key, depth);
    const kids: readonly ListTaskItem[] = depth < SUBTASK_DEPTH ? (children.get(key) ?? []) : [];
    if (kids.length === 0) return;
    const open: boolean = subtasksOpen(key);
    row.parents.set(key, { open, count: kids.length });
    if (open) for (const kid of kids) walk(row, kid, depth + 1);
  };
  const keys: ReadonlySet<string> = new Set<string>(
    items.map((item: ListTaskItem): string => item.task.key),
  );
  for (const item of items) {
    const parent: string | null = item.task.parentKey;
    if (parent !== null && !(partial && !keys.has(parent))) continue;
    for (const group of shownGroups(item)) walk(rowsOf(group), item, 0);
  }
  return { rows, met };
}

/**
 * Function statusOfGroup
 *
 * @description
 * The status a status group stands for, so the timeline draws its icon beside the label, even
 * without a task.
 *
 * @param {string} value - The group value.
 * @returns {StatusKey | undefined} The status, undefined for a value that is not one.
 */
function statusOfGroup(value: string): StatusKey | undefined {
  return STATUS_KEYS.find((status: StatusKey): boolean => status === value);
}

/**
 * Function ganttTimelineOf
 *
 * @description
 * What the Gantt draws for the tasks of the view, with the `List` view's groups and subtask rules
 * (`groupedRowsOf`): one item per task and group (an item's id is the task key, followed by `|`
 * and the member when grouping by assignee, since a task assigned to two members shows twice).
 * When nesting, a top-level task shows in its own groups with its subtasks right after it,
 * indented, whatever their own group, and the subtasks of a folded parent are left out; without
 * nesting, every task shows in its own groups in the read's order. Each item carries its depth
 * under its top-level task (the brick's indent and `aria-level`) and its milestone mark (the
 * duration column's `Milestone`). The result includes the drawn parents and depths, the populated
 * groups and the groups of `rules.shownEmpty` (once a task is drawn) in option order, followed by
 * any other groups encountered, and the marker lines for dated milestones. Status groups carry
 * their status key so the timeline can draw its icon beside the label.
 *
 * @param {readonly ListTaskItem[]} items - The tasks as shown.
 * @param {GanttGrouping} grouping - What the groups follow.
 * @param {readonly GanttGroupOption[]} options - The known groups, in order.
 * @param {(value: string) => string} fallbackLabel - The name of a group the options lack.
 * @param {((taskKey: string) => boolean) | null} [subtasksOpen] - Whether a parent's subtasks
 * show under it, indented; null (the default) when subtasks show apart, as tasks.
 * @param {GanttGroupRules} [rules] - The groups left out, those shown without a task and whether
 * the read stopped at the cap.
 * @returns {GanttTimeline} The timeline.
 */
export function ganttTimelineOf(
  items: readonly ListTaskItem[],
  grouping: GanttGrouping,
  options: readonly GanttGroupOption[],
  fallbackLabel: (value: string) => string,
  subtasksOpen: ((taskKey: string) => boolean) | null = null,
  rules: GanttGroupRules = {},
): GanttTimeline {
  const hidden: ReadonlySet<string> = new Set<string>(rules.hidden ?? []);
  const grouped: GroupedRows = groupedRowsOf(
    items,
    grouping,
    subtasksOpen,
    hidden,
    rules.partial ?? false,
  );
  const parents: Map<string, GanttParent> = new Map<string, GanttParent>();
  const depths: Map<string, number> = new Map<string, number>();
  const timelineItems: CwTimelineItem[] = [];
  const tasks: Map<string, ListTaskItem> = new Map<string, ListTaskItem>();
  const used: Set<string> = new Set<string>();
  const milestones: CwMilestone[] = [];
  const dated: Set<string> = new Set<string>();
  for (const group of grouped.met) {
    const order: GroupRows | undefined = grouped.rows.get(group);
    for (const item of order?.ordered ?? []) {
      const task: TaskSummary = item.task;
      const id: string = grouping === 'assignee' ? `${task.key}|${group}` : task.key;
      if (tasks.has(id)) continue;
      const dates: { start: Date; end: Date } | null = datesOf(task);
      if (dates && !dated.has(task.key)) {
        dated.add(task.key);
        if (task.milestone) milestones.push({ id: task.key, label: task.name, date: dates.end });
      }
      tasks.set(id, item);
      const depth: number = order?.depths.get(task.key) ?? 0;
      depths.set(id, depth);
      const parent: GanttParent | undefined = order?.parents.get(task.key);
      if (parent) parents.set(id, parent);
      used.add(group);
      timelineItems.push({
        id,
        name: task.name,
        start: dates?.start ?? null,
        end: dates?.end ?? null,
        progress: taskProgress(task, item.status),
        status: item.status,
        group,
        depth,
        milestone: task.milestone,
      });
    }
  }
  const shownEmpty: ReadonlySet<string> = new Set<string>(
    timelineItems.length > 0 ? (rules.shownEmpty ?? []) : [],
  );
  const known: Set<string> = new Set<string>(options.map((option) => option.value));
  const groups: CwTimelineGroup[] = [
    ...options
      .filter(
        (option: GanttGroupOption): boolean =>
          !hidden.has(option.value) && (used.has(option.value) || shownEmpty.has(option.value)),
      )
      .map((option: GanttGroupOption): CwTimelineGroup => ({
        id: option.value,
        label: option.label,
      })),
    ...grouped.met
      .filter((value: string): boolean => !known.has(value) && used.has(value))
      .map((value: string): CwTimelineGroup => ({ id: value, label: fallbackLabel(value) })),
  ];
  return {
    items: timelineItems,
    groups:
      grouping === 'status'
        ? groups.map((group) => ({ ...group, status: statusOfGroup(group.id) }))
        : groups,
    milestones,
    tasks,
    depths,
    parents,
    datedCount: dated.size,
  };
}
