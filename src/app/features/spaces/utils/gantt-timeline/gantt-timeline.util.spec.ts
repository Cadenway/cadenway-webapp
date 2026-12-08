import type { StatusKey } from '@cadenway/contracts';
import { describe, expect, it } from 'vitest';

import type { TaskSummary } from '@features/task';

import type { GanttTimeline } from '../../models/gantt-timeline/gantt-timeline.interface';
import type { ListTaskItem } from '../../models/list-tasks/list-tasks.interface';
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

  it('nests each subtask under its top-level task, two levels deep, and leaves out the others', () => {
    const items: readonly ListTaskItem[] = [
      shown(task('CAD-488', { parentKey: 'CAD-486' })),
      shown(task('CAD-482')),
      shown(task('CAD-486', { parentKey: 'CAD-482' })),
      shown(task('CAD-489', { parentKey: 'CAD-488' })),
      shown(task('CAD-490', { parentKey: 'CAD-999' })),
      shown(task('CAD-483')),
    ];

    const nested: GanttTimeline = ganttTimelineOf(items, 'all', [], String, () => true);
    expect(nested.items.map((item) => [item.id, item.depth])).toEqual([
      ['CAD-482', 0],
      ['CAD-486', 1],
      ['CAD-488', 2],
      ['CAD-483', 0],
    ]);
    expect([...nested.parents]).toEqual([
      ['CAD-482', { open: true, count: 1 }],
      ['CAD-486', { open: true, count: 1 }],
    ]);

    const apart: GanttTimeline = ganttTimelineOf(items, 'all', [], String);
    expect(apart.items.map((item) => [item.id, item.depth])).toEqual([
      ['CAD-488', 0],
      ['CAD-482', 0],
      ['CAD-486', 0],
      ['CAD-489', 0],
      ['CAD-490', 0],
      ['CAD-483', 0],
    ]);
  });

  it('leaves out the subtasks of a folded parent, with theirs, and marks the parents drawn', () => {
    const items: readonly ListTaskItem[] = [
      shown(task('CAD-482', { due: '2026-11-27' })),
      shown(task('CAD-486', { parentKey: 'CAD-482', due: '2026-11-25' })),
      shown(task('CAD-488', { parentKey: 'CAD-486', milestone: true, due: '2026-11-26' })),
      shown(task('CAD-483')),
    ];

    const folded: GanttTimeline = ganttTimelineOf(items, 'all', [], String, () => false);
    expect(folded.items.map((item) => item.id)).toEqual(['CAD-482', 'CAD-483']);
    expect([...folded.parents]).toEqual([['CAD-482', { open: false, count: 1 }]]);
    expect(folded.milestones).toEqual([]);
    expect(folded.datedCount).toBe(1);

    const partly: GanttTimeline = ganttTimelineOf(
      items,
      'all',
      [],
      String,
      (key: string): boolean => key === 'CAD-482',
    );
    expect(partly.items.map((item) => item.id)).toEqual(['CAD-482', 'CAD-486', 'CAD-483']);
    expect([...partly.parents]).toEqual([
      ['CAD-482', { open: true, count: 1 }],
      ['CAD-486', { open: false, count: 1 }],
    ]);
  });

  it('keeps the subtasks in the group of their top-level task, whatever their own status', () => {
    const items: readonly ListTaskItem[] = [
      shown(task('CAD-482', { status: 'todo' })),
      shown(task('CAD-486', { parentKey: 'CAD-482', status: 'triage' })),
      shown(task('CAD-487', { parentKey: 'CAD-482', status: 'backlog' })),
      shown(task('CAD-488', { parentKey: 'CAD-482', status: 'review' })),
      shown(task('CAD-489', { parentKey: 'CAD-482', status: 'done' })),
    ];
    const statuses: readonly { value: string; label: string }[] = [
      { value: 'triage', label: 'To sort' },
      { value: 'backlog', label: 'To plan' },
      { value: 'todo', label: 'To do' },
      { value: 'review', label: 'In review' },
      { value: 'done', label: 'Done' },
    ];

    const folded: GanttTimeline = ganttTimelineOf(items, 'status', statuses, String, () => false);
    expect(folded.items.map((item) => [item.id, item.group, item.depth])).toEqual([
      ['CAD-482', 'todo', 0],
    ]);
    expect(folded.groups).toEqual([{ id: 'todo', label: 'To do', status: 'todo' }]);
    expect([...folded.parents]).toEqual([['CAD-482', { open: false, count: 4 }]]);

    const open: GanttTimeline = ganttTimelineOf(items, 'status', statuses, String, () => true);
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
    const items: readonly ListTaskItem[] = [
      shown(task('CAD-482', { assigneeIds: ['u-ines'] })),
      shown(task('CAD-486', { parentKey: 'CAD-482', assigneeIds: ['u-ines', 'u-camille'] })),
    ];
    const people: readonly { value: string; label: string }[] = [
      { value: 'u-ines', label: 'Inès Robert' },
      { value: 'u-camille', label: 'Camille Martin' },
    ];

    const folded: GanttTimeline = ganttTimelineOf(items, 'assignee', people, String, () => false);
    expect(folded.items.map((item) => [item.id, folded.depths.get(item.id)])).toEqual([
      ['CAD-482|u-ines', 0],
    ]);
    expect([...folded.parents.keys()]).toEqual(['CAD-482|u-ines']);

    const open: GanttTimeline = ganttTimelineOf(items, 'assignee', people, String, () => true);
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
    const items: readonly ListTaskItem[] = [
      shown(task('CAD-482', { status: 'cancelled' })),
      shown(task('CAD-483', { status: 'triage' })),
      shown(task('CAD-486', { parentKey: 'CAD-482', status: 'triage' })),
    ];

    const timeline: GanttTimeline = ganttTimelineOf(
      items,
      'status',
      statuses,
      String,
      () => true,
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

    expect(ganttTimelineOf([], 'status', statuses, String, () => true, rules).groups).toEqual([]);
    expect(emptyGroupsShown('status', true)).toEqual([]);
    expect(emptyGroupsShown('priority', false)).toEqual([]);
  });

  it('draws a subtask whose parent the read lacks only when the read stopped at the cap', () => {
    const items: readonly ListTaskItem[] = [
      shown(task('CAD-486', { parentKey: 'CAD-482', status: 'review', milestone: true })),
      shown(task('CAD-488', { parentKey: 'CAD-486', status: 'done' })),
      shown(task('CAD-483', { status: 'todo' })),
    ];
    const statuses: readonly { value: string; label: string }[] = [
      { value: 'todo', label: 'To do' },
      { value: 'review', label: 'In review' },
      { value: 'done', label: 'Done' },
    ];

    const filtered: GanttTimeline = ganttTimelineOf(items, 'status', statuses, String, () => true);
    expect(filtered.items.map((item) => item.id)).toEqual(['CAD-483']);

    const capped: GanttTimeline = ganttTimelineOf(items, 'status', statuses, String, () => false, {
      partial: true,
    });
    expect(capped.items.map((item) => [item.id, item.group, item.depth])).toEqual([
      ['CAD-486', 'review', 0],
      ['CAD-483', 'todo', 0],
    ]);
    expect([...capped.parents]).toEqual([['CAD-486', { open: false, count: 1 }]]);
    expect(capped.groups.map((group) => group.id)).toEqual(['todo', 'review']);
  });

  it('draws no subtask that points at another without a top-level task above them', () => {
    const nested: GanttTimeline = ganttTimelineOf(
      [
        shown(task('CAD-482', { parentKey: 'CAD-486' })),
        shown(task('CAD-486', { parentKey: 'CAD-482' })),
      ],
      'all',
      [],
      String,
      () => true,
    );

    expect(nested.items).toEqual([]);
  });
});
