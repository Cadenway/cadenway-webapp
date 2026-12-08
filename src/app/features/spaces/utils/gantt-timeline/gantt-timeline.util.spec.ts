import type { StatusKey } from '@cadenway/contracts';
import { describe, expect, it } from 'vitest';

import type { TaskSummary } from '@features/task';

import type {
  GanttNesting,
  GanttTimeline,
} from '../../models/gantt-timeline/gantt-timeline.interface';
import type { ListTaskItem, ListTaskSubtasks } from '../../models/list-tasks/list-tasks.interface';
import { emptyGroupsShown } from '../list-rows/list-rows.util';
import {
  addMonths,
  ganttTimelineOf,
  ganttWindow,
  shiftGanttWindow,
  taskProgress,
  zoomIndexOf,
} from './gantt-timeline.util';

/**
 * Function task
 *
 * @description
 * A task of Sprint 14 in the `Product` space of Atelier Nord.
 *
 * @param {string} key - Task key.
 * @param {Partial<TaskSummary>} [changes] - Other members.
 * @returns {TaskSummary} The task.
 */
function task(key: string, changes: Partial<TaskSummary> = {}): TaskSummary {
  return {
    id: key,
    key,
    name: key,
    status: 'todo',
    cancelReason: null,
    priority: 'haute',
    assigneeIds: [],
    due: null,
    start: null,
    labels: [],
    subtasks: { closed: 0, total: 0 },
    checklist: { closed: 0, total: 0 },
    comments: null,
    parentKey: null,
    milestone: false,
    recurrence: 'none',
    listId: 'sprint-14',
    spaceId: 'product',
    version: 3,
    ...changes,
  };
}

/**
 * Function shown
 *
 * @description
 * A task as a view shows it, with its saved status.
 *
 * @param {TaskSummary} summary - The task.
 * @param {StatusKey} [status] - The status it shows.
 * @returns {ListTaskItem} The item.
 */
function shown(summary: TaskSummary, status: StatusKey = summary.status): ListTaskItem {
  return { task: summary, status };
}

/**
 * Function nestingOf
 *
 * @description
 * Subtasks shown under their parent, with the subtasks read for each parent.
 *
 * @param {(taskKey: string) => boolean} open - Whether a parent is unfolded.
 * @param {Readonly<Record<string, readonly ListTaskItem[]>>} reads - The subtasks read, by parent.
 * @returns {GanttNesting} The nesting.
 */
function nestingOf(
  open: (taskKey: string) => boolean,
  reads: Readonly<Record<string, readonly ListTaskItem[]>>,
): GanttNesting {
  return {
    open,
    subtasks: (taskKey: string): ListTaskSubtasks | undefined =>
      taskKey in reads ? { status: 'loaded', items: reads[taskKey] } : undefined,
  };
}

describe('gantt-timeline util', () => {
  it('gives the periods cw-timeline shows around a day', () => {
    const thursday: Date = new Date(2026, 10, 26);

    expect(ganttWindow('day', thursday)).toEqual({
      start: new Date(2026, 10, 23),
      end: new Date(2026, 11, 13),
    });
    expect(ganttWindow('week', thursday)).toEqual({
      start: new Date(2026, 10, 9),
      end: new Date(2027, 0, 31),
    });
    expect(ganttWindow('month', thursday)).toEqual({
      start: new Date(2026, 9, 1),
      end: new Date(2027, 2, 31),
    });
  });

  it('moves a period by a week, four weeks or three months', () => {
    const shown: { start: Date; end: Date } = {
      start: new Date(2026, 10, 23),
      end: new Date(2026, 11, 13),
    };

    expect(shiftGanttWindow(shown, 'day', 1)).toEqual({
      start: new Date(2026, 10, 30),
      end: new Date(2026, 11, 20),
    });
    expect(shiftGanttWindow(shown, 'week', -1)).toEqual({
      start: new Date(2026, 9, 26),
      end: new Date(2026, 10, 15),
    });
    expect(addMonths(new Date(2026, 0, 31), 1)).toEqual(new Date(2026, 1, 28));
  });

  it('keeps a month end at the month end when moving months forth and back', () => {
    const summer: { start: Date; end: Date } = {
      start: new Date(2026, 2, 1),
      end: new Date(2026, 7, 31),
    };

    const autumn: { start: Date; end: Date } = shiftGanttWindow(summer, 'month', 1);
    expect(autumn).toEqual({ start: new Date(2026, 5, 1), end: new Date(2026, 10, 30) });
    expect(shiftGanttWindow(autumn, 'month', -1)).toEqual(summer);
    expect(shiftGanttWindow(summer, 'month', -2)).toEqual({
      start: new Date(2025, 8, 1),
      end: new Date(2026, 1, 28),
    });
    expect(
      shiftGanttWindow({ start: new Date(2026, 2, 15), end: new Date(2026, 7, 30) }, 'month', 1),
    ).toEqual({ start: new Date(2026, 5, 15), end: new Date(2026, 10, 30) });
  });

  it('finds the step of the zoom ladder, falling back on the first step of a scale', () => {
    expect(zoomIndexOf('month', 1)).toBe(0);
    expect(zoomIndexOf('week', 1.5)).toBe(3);
    expect(zoomIndexOf('day', 3)).toBe(7);
    expect(zoomIndexOf('day', 1.2)).toBe(4);
  });

  it('derives the progress from the status, then the subtasks and checklist', () => {
    expect(taskProgress(task('CAD-482'), 'done')).toBe(100);
    expect(taskProgress(task('CAD-482', { subtasks: { closed: 1, total: 4 } }), 'cancelled')).toBe(
      0,
    );
    expect(taskProgress(task('CAD-482', { subtasks: { closed: 1, total: 4 } }), 'progress')).toBe(
      25,
    );
    expect(taskProgress(task('CAD-482', { checklist: { closed: 2, total: 3 } }), 'todo')).toBe(67);
    expect(taskProgress(task('CAD-482'), 'review')).toBe(80);
    expect(taskProgress(task('CAD-482'), 'progress')).toBe(40);
    expect(taskProgress(task('CAD-482'), 'todo')).toBe(0);
  });

  it('draws dated bars, undated rows and milestone lines in the order of the groups', () => {
    const timeline: GanttTimeline = ganttTimelineOf(
      [
        shown(task('CAD-482', { start: '2026-11-23', due: '2026-11-27' }), 'progress'),
        shown(task('CAD-483', { due: '2026-11-25' })),
        shown(task('CAD-484', { start: '2026-11-30', due: '2026-11-27' })),
        shown(task('CAD-485')),
        shown(task('CAD-490', { milestone: true, start: '2026-11-20', due: '2026-12-04' })),
      ],
      'status',
      [
        { value: 'todo', label: 'To do' },
        { value: 'progress', label: 'In progress' },
        { value: 'done', label: 'Done' },
      ],
      (value: string): string => value,
    );

    expect(timeline.groups).toEqual([
      { id: 'todo', label: 'To do', status: 'todo' },
      { id: 'progress', label: 'In progress', status: 'progress' },
    ]);
    expect(timeline.items.map((item) => [item.id, item.start, item.end, item.group])).toEqual([
      ['CAD-482', new Date(2026, 10, 23), new Date(2026, 10, 27), 'progress'],
      ['CAD-483', new Date(2026, 10, 25), new Date(2026, 10, 25), 'todo'],
      ['CAD-484', new Date(2026, 10, 27), new Date(2026, 10, 27), 'todo'],
      ['CAD-485', null, null, 'todo'],
      ['CAD-490', new Date(2026, 11, 4), new Date(2026, 11, 4), 'todo'],
    ]);
    expect(timeline.items[0]).toEqual(
      expect.objectContaining({ progress: 40, status: 'progress', milestone: false }),
    );
    expect(timeline.items[4]).toEqual(expect.objectContaining({ milestone: true, depth: 0 }));
    expect(timeline.milestones).toEqual([
      { id: 'CAD-490', label: 'CAD-490', date: new Date(2026, 11, 4) },
    ]);
    expect(timeline.datedCount).toBe(4);
  });

  it('shows a task under each of its assignees and names unknown groups', () => {
    const timeline: GanttTimeline = ganttTimelineOf(
      [
        shown(task('CAD-482', { assigneeIds: ['u-ines', 'u-camille'], due: '2026-11-27' })),
        shown(task('CAD-483')),
      ],
      'assignee',
      [
        { value: 'u-camille', label: 'Camille Martin' },
        { value: 'none', label: 'Unassigned' },
      ],
      (value: string): string => `? ${value}`,
    );

    expect(timeline.items.map((item) => item.id)).toEqual([
      'CAD-482|u-ines',
      'CAD-482|u-camille',
      'CAD-483|none',
    ]);
    expect(timeline.groups).toEqual([
      { id: 'u-camille', label: 'Camille Martin' },
      { id: 'none', label: 'Unassigned' },
      { id: 'u-ines', label: '? u-ines' },
    ]);
    expect(timeline.tasks.get('CAD-482|u-camille')?.task.key).toBe('CAD-482');
    expect(timeline.datedCount).toBe(1);
  });

  it('nests the subtasks read for each unfolded parent, two levels deep', () => {
    const roots: readonly ListTaskItem[] = [
      shown(task('CAD-482', { subtasks: { closed: 0, total: 1 } })),
      shown(task('CAD-483')),
    ];
    const nesting: GanttNesting = nestingOf(() => true, {
      'CAD-482': [
        shown(task('CAD-486', { parentKey: 'CAD-482', subtasks: { closed: 0, total: 1 } })),
      ],
      'CAD-486': [
        shown(task('CAD-488', { parentKey: 'CAD-486', subtasks: { closed: 0, total: 1 } })),
      ],
      'CAD-488': [shown(task('CAD-489', { parentKey: 'CAD-488' }))],
    });

    const nested: GanttTimeline = ganttTimelineOf(roots, 'all', [], String, nesting);
    expect(nested.items.map((item) => [item.id, item.depth])).toEqual([
      ['CAD-482', 0],
      ['CAD-486', 1],
      ['CAD-488', 2],
      ['CAD-483', 0],
    ]);
    expect([...nested.parents]).toEqual([
      ['CAD-482', { open: true, count: 1, failed: false }],
      ['CAD-486', { open: true, count: 1, failed: false }],
    ]);

    const everyLevel: readonly ListTaskItem[] = [
      shown(task('CAD-488', { parentKey: 'CAD-486' })),
      shown(task('CAD-482', { subtasks: { closed: 0, total: 1 } })),
      shown(task('CAD-486', { parentKey: 'CAD-482' })),
    ];
    const apart: GanttTimeline = ganttTimelineOf(everyLevel, 'all', [], String);
    expect(apart.items.map((item) => [item.id, item.depth])).toEqual([
      ['CAD-488', 0],
      ['CAD-482', 0],
      ['CAD-486', 0],
    ]);
    expect(apart.parents.size).toBe(0);
  });

  it('leaves out the subtasks of a folded parent, with theirs, and marks the parents drawn', () => {
    const roots: readonly ListTaskItem[] = [
      shown(task('CAD-482', { due: '2026-11-27', subtasks: { closed: 0, total: 1 } })),
      shown(task('CAD-483')),
    ];
    const reads: Readonly<Record<string, readonly ListTaskItem[]>> = {
      'CAD-482': [
        shown(
          task('CAD-486', {
            parentKey: 'CAD-482',
            due: '2026-11-25',
            subtasks: { closed: 0, total: 1 },
          }),
        ),
      ],
      'CAD-486': [
        shown(task('CAD-488', { parentKey: 'CAD-486', milestone: true, due: '2026-11-26' })),
      ],
    };

    const folded: GanttTimeline = ganttTimelineOf(
      roots,
      'all',
      [],
      String,
      nestingOf(() => false, reads),
    );
    expect(folded.items.map((item) => item.id)).toEqual(['CAD-482', 'CAD-483']);
    expect([...folded.parents]).toEqual([['CAD-482', { open: false, count: 1, failed: false }]]);
    expect(folded.milestones).toEqual([]);
    expect(folded.datedCount).toBe(1);

    const partly: GanttTimeline = ganttTimelineOf(
      roots,
      'all',
      [],
      String,
      nestingOf((key: string): boolean => key === 'CAD-482', reads),
    );
    expect(partly.items.map((item) => item.id)).toEqual(['CAD-482', 'CAD-486', 'CAD-483']);
    expect([...partly.parents]).toEqual([
      ['CAD-482', { open: true, count: 1, failed: false }],
      ['CAD-486', { open: false, count: 1, failed: false }],
    ]);
  });

  it('keeps the unfiltered subtasks in the group of their top-level task, whatever their own status', () => {
    const roots: readonly ListTaskItem[] = [
      shown(task('CAD-482', { status: 'todo', subtasks: { closed: 1, total: 4 } })),
    ];
    const nesting: (open: boolean) => GanttNesting = (open: boolean): GanttNesting =>
      nestingOf(() => open, {
        'CAD-482': [
          shown(task('CAD-486', { parentKey: 'CAD-482', status: 'triage' })),
          shown(task('CAD-487', { parentKey: 'CAD-482', status: 'backlog' })),
          shown(task('CAD-488', { parentKey: 'CAD-482', status: 'review' })),
          shown(task('CAD-489', { parentKey: 'CAD-482', status: 'done' })),
        ],
      });
    const statuses: readonly { value: string; label: string }[] = [
      { value: 'triage', label: 'To sort' },
      { value: 'backlog', label: 'To plan' },
      { value: 'todo', label: 'To do' },
      { value: 'review', label: 'In review' },
      { value: 'done', label: 'Done' },
    ];

    const folded: GanttTimeline = ganttTimelineOf(
      roots,
      'status',
      statuses,
      String,
      nesting(false),
    );
    expect(folded.items.map((item) => [item.id, item.group, item.depth])).toEqual([
      ['CAD-482', 'todo', 0],
    ]);
    expect(folded.groups).toEqual([{ id: 'todo', label: 'To do', status: 'todo' }]);
    expect([...folded.parents]).toEqual([['CAD-482', { open: false, count: 4, failed: false }]]);

    const open: GanttTimeline = ganttTimelineOf(roots, 'status', statuses, String, nesting(true));
    expect(open.items.map((item) => [item.id, item.group, item.depth, item.status])).toEqual([
      ['CAD-482', 'todo', 0, 'todo'],
      ['CAD-486', 'todo', 1, 'triage'],
      ['CAD-487', 'todo', 1, 'backlog'],
      ['CAD-488', 'todo', 1, 'review'],
      ['CAD-489', 'todo', 1, 'done'],
    ]);
    expect(open.groups.map((group) => group.id)).toEqual(['todo']);
  });

  it('nests a subtask under each assignee group of its top-level task only', () => {
    const roots: readonly ListTaskItem[] = [
      shown(task('CAD-482', { assigneeIds: ['u-ines'], subtasks: { closed: 0, total: 1 } })),
    ];
    const reads: Readonly<Record<string, readonly ListTaskItem[]>> = {
      'CAD-482': [
        shown(task('CAD-486', { parentKey: 'CAD-482', assigneeIds: ['u-ines', 'u-camille'] })),
      ],
    };
    const people: readonly { value: string; label: string }[] = [
      { value: 'u-ines', label: 'Inès Robert' },
      { value: 'u-camille', label: 'Camille Martin' },
    ];

    const folded: GanttTimeline = ganttTimelineOf(
      roots,
      'assignee',
      people,
      String,
      nestingOf(() => false, reads),
    );
    expect(folded.items.map((item) => [item.id, folded.depths.get(item.id)])).toEqual([
      ['CAD-482|u-ines', 0],
    ]);
    expect([...folded.parents.keys()]).toEqual(['CAD-482|u-ines']);

    const open: GanttTimeline = ganttTimelineOf(
      roots,
      'assignee',
      people,
      String,
      nestingOf(() => true, reads),
    );
    expect(open.items.map((item) => [item.id, open.depths.get(item.id)])).toEqual([
      ['CAD-482|u-ines', 0],
      ['CAD-486|u-ines', 1],
    ]);
    expect(open.groups.map((group) => group.id)).toEqual(['u-ines']);
  });

  it('leaves out hidden status groups and shows the default ones without a task', () => {
    const statuses: readonly { value: string; label: string }[] = [
      { value: 'triage', label: 'To sort' },
      { value: 'todo', label: 'To do' },
      { value: 'progress', label: 'In progress' },
      { value: 'review', label: 'In review' },
      { value: 'blocked', label: 'Blocked' },
      { value: 'done', label: 'Done' },
      { value: 'cancelled', label: 'Cancelled' },
    ];
    const rules: { hidden: readonly string[]; shownEmpty: readonly string[] } = {
      hidden: ['triage'],
      shownEmpty: emptyGroupsShown('status', false),
    };
    const roots: readonly ListTaskItem[] = [
      shown(task('CAD-482', { status: 'cancelled', subtasks: { closed: 0, total: 1 } })),
      shown(task('CAD-483', { status: 'triage' })),
    ];
    const nesting: GanttNesting = nestingOf(() => true, {
      'CAD-482': [shown(task('CAD-486', { parentKey: 'CAD-482', status: 'triage' }))],
    });

    const timeline: GanttTimeline = ganttTimelineOf(
      roots,
      'status',
      statuses,
      String,
      nesting,
      rules,
    );
    expect(timeline.items.map((item) => [item.id, item.group])).toEqual([
      ['CAD-482', 'cancelled'],
      ['CAD-486', 'cancelled'],
    ]);
    expect(timeline.groups).toEqual([
      { id: 'todo', label: 'To do', status: 'todo' },
      { id: 'progress', label: 'In progress', status: 'progress' },
      { id: 'review', label: 'In review', status: 'review' },
      { id: 'blocked', label: 'Blocked', status: 'blocked' },
      { id: 'done', label: 'Done', status: 'done' },
      { id: 'cancelled', label: 'Cancelled', status: 'cancelled' },
    ]);

    expect(ganttTimelineOf([], 'status', statuses, String, nesting, rules).groups).toEqual([]);
    expect(emptyGroupsShown('status', true)).toEqual([]);
    expect(emptyGroupsShown('priority', false)).toEqual([]);
  });

  it('draws only the top-level tasks of the read at depth 0, never a subtask on its own', () => {
    const statuses: readonly { value: string; label: string }[] = [
      { value: 'todo', label: 'To do' },
      { value: 'review', label: 'In review' },
      { value: 'done', label: 'Done' },
    ];
    // A subtask of a parent the read left out (the query excluded it, or the cap cut it off) has a
    // subtask read only through a parent drawn, so it never shows as a top-level task.
    const nesting: GanttNesting = nestingOf(() => true, {
      'CAD-482': [shown(task('CAD-486', { parentKey: 'CAD-482', status: 'review' }))],
    });

    const timeline: GanttTimeline = ganttTimelineOf(
      [shown(task('CAD-483', { status: 'todo' }))],
      'status',
      statuses,
      String,
      nesting,
    );
    expect(timeline.items.map((item) => [item.id, item.group, item.depth])).toEqual([
      ['CAD-483', 'todo', 0],
    ]);
  });

  it('marks a parent whose subtask read failed, keeping the subtasks last read', () => {
    const roots: readonly ListTaskItem[] = [
      shown(task('CAD-482', { subtasks: { closed: 0, total: 2 } })),
    ];
    const nesting: GanttNesting = {
      open: (): boolean => true,
      subtasks: (key: string): ListTaskSubtasks | undefined =>
        key === 'CAD-482'
          ? { status: 'failed', items: [shown(task('CAD-486', { parentKey: 'CAD-482' }))] }
          : undefined,
    };

    const timeline: GanttTimeline = ganttTimelineOf(roots, 'all', [], String, nesting);
    expect(timeline.items.map((item) => item.id)).toEqual(['CAD-482', 'CAD-486']);
    expect([...timeline.parents]).toEqual([['CAD-482', { open: true, count: 2, failed: true }]]);
  });

  it('draws a task once in a group when a subtask read names its parent again', () => {
    const nested: GanttTimeline = ganttTimelineOf(
      [shown(task('CAD-482', { subtasks: { closed: 0, total: 1 } }))],
      'all',
      [],
      String,
      nestingOf(() => true, {
        'CAD-482': [shown(task('CAD-482', { subtasks: { closed: 0, total: 1 } }))],
      }),
    );

    expect(nested.items.map((item) => item.id)).toEqual(['CAD-482']);
  });
});
