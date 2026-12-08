import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { StatusKey } from '@cadenway/contracts';
import { CwToastService } from '@cadenway/ui/components/toast';
import { type Observable, of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { OrganizationPin } from '@core/api';
import { type RealtimeChange, RealtimeConnection } from '@core/realtime';
import { parseChange } from '@core/realtime/realtime-protocol.util';
import {
  TaskActionsApi,
  type TaskBulkOutcome,
  TaskDetailOpener,
  type TaskStatusChangesInstance,
  TaskStatusChangesStore,
  type TaskSummary,
} from '@features/task';
import { TaskApi } from '@features/task/data-access/services/task-api/task-api.service';
import { WORKSPACE_CONTEXT } from '@features/workspace/ports/workspace-context';
import {
  AccessDeniedRouteError,
  NotFoundRouteError,
  UnavailableRouteError,
} from '@shared/route-errors';

import { ListTasksApi } from '../../data-access/services/list-tasks-api/list-tasks-api.service';
import type {
  GroupFilter,
  ListActOutcome,
  ListRow,
  ListRowsQuery,
  ListTaskPage,
  TaskGroupCount,
} from '../../models/list-rows/list-rows.interface';
import type { ListTaskQuery } from '../../models/list-view-config/list-view-config.interface';
import { LIST_PAGE_SIZE, ListRowsStore } from './list-rows.store';

/**
 * Function task
 *
 * @description
 * A task of Sprint 14 in the `Product` space of Atelier Nord.
 *
 * @param {string} key - Task key.
 * @param {StatusKey} status - Saved status.
 * @param {Partial<TaskSummary>} [changes] - Other fields.
 * @returns {TaskSummary} The task.
 */
function task(key: string, status: StatusKey, changes: Partial<TaskSummary> = {}): TaskSummary {
  return {
    id: key,
    key,
    name: `Task ${key}`,
    status,
    cancelReason: null,
    priority: 'moyenne',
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
 * Constant cad482
 *
 * @description
 * CAD-482, `Redesign the SSO sign-in screen`, to do.
 *
 * @type {TaskSummary}
 */
const cad482: TaskSummary = task('CAD-482', 'todo', {
  name: 'Redesign the SSO sign-in screen',
  priority: 'haute',
});

/**
 * Constant query
 *
 * @description
 * The default query of the `List` view.
 *
 * @type {ListTaskQuery}
 */
const query: ListTaskQuery = { level: 'roots', sort: 'manual' };

/**
 * Constant byStatus
 *
 * @description
 * Sprint 14 grouped by status.
 *
 * @type {ListRowsQuery}
 */
const byStatus: ListRowsQuery = {
  listId: 'sprint-14',
  query,
  groupQuery: { groupBy: 'status', query },
};

/**
 * Constant flat
 *
 * @description
 * Sprint 14 without grouping.
 *
 * @type {ListRowsQuery}
 */
const flat: ListRowsQuery = { listId: 'sprint-14', query, groupQuery: null };

/**
 * Function pageOf
 *
 * @description
 * A page of tasks.
 *
 * @param {readonly TaskSummary[]} items - The tasks.
 * @param {string | null} [nextCursor] - The next cursor.
 * @returns {ListTaskPage} The page.
 */
function pageOf(items: readonly TaskSummary[], nextCursor: string | null = null): ListTaskPage {
  return { items, nextCursor, total: items.length };
}

/**
 * Type PageRead
 *
 * @description
 * Signature of `ListTasksApi.page`.
 *
 * @type {ListTasksApi['page']}
 */
type PageRead = ListTasksApi['page'];

describe('ListRowsStore', () => {
  let groups: Mock<ListTasksApi['groups']>;
  let page: Mock<PageRead>;
  let subtasks: Mock<ListTasksApi['subtasks']>;
  let changeStatus: Mock<TaskApi['changeStatus']>;
  let bulk: Mock<TaskActionsApi['bulk']>;
  let notices: Subject<RealtimeChange>;
  let detailClosings: Subject<string>;
  let detailChanges: Subject<string>;
  let organization: WritableSignal<{ id: string; slug: string }>;

  /**
   * Function setup
   *
   * @description
   * Provides the rows store with the task stores, the faked data access, toasts and realtime.
   *
   * @param {ListRowsQuery} rowsQuery - What the rows read.
   * @returns {InstanceType<typeof ListRowsStore>} The store, loading.
   */
  function setup(rowsQuery: ListRowsQuery): InstanceType<typeof ListRowsStore> {
    TestBed.configureTestingModule({
      providers: [
        TaskStatusChangesStore,
        ListRowsStore,
        { provide: ListTasksApi, useValue: { groups, page, subtasks } },
        { provide: TaskApi, useValue: { changeStatus, read: vi.fn() } },
        {
          provide: TaskActionsApi,
          useValue: { bulk, remind: vi.fn(), restore: vi.fn(() => Promise.resolve()) },
        },
        {
          provide: CwToastService,
          useValue: { show: vi.fn(), error: vi.fn(), warning: vi.fn(), dismiss: vi.fn() },
        },
        { provide: RealtimeConnection, useValue: { watch: () => notices.asObservable() } },
        {
          provide: TaskDetailOpener,
          useValue: {
            closed: detailClosings.asObservable(),
            changed: detailChanges.asObservable(),
          },
        },
        {
          provide: WORKSPACE_CONTEXT,
          useValue: { organization, user: () => ({ id: 'u-camille' }) },
        },
      ],
    });
    const store: InstanceType<typeof ListRowsStore> = TestBed.inject(ListRowsStore);
    store.load(rowsQuery);
    return store;
  }

  /**
   * Function settle
   *
   * @description
   * Runs the effects, the pending timers and the promises until the store is still.
   *
   * @returns {Promise<void>} Resolves once settled.
   */
  async function settle(): Promise<void> {
    for (let round: number = 0; round < 4; round++) {
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(0);
    }
  }

  /**
   * Function rowOf
   *
   * @description
   * The row of a task.
   *
   * @param {InstanceType<typeof ListRowsStore>} store - The store.
   * @param {string} key - Task key.
   * @returns {ListRow | undefined} The row.
   */
  function rowOf(store: InstanceType<typeof ListRowsStore>, key: string): ListRow | undefined {
    return store.rows().find((row: ListRow): boolean => row.task.key === key);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    notices = new Subject<RealtimeChange>();
    detailClosings = new Subject<string>();
    detailChanges = new Subject<string>();
    organization = signal({ id: 'org-atelier-nord', slug: 'atelier-nord' });
    groups = vi.fn<ListTasksApi['groups']>(() =>
      Promise.resolve<readonly TaskGroupCount[]>([
        { value: 'todo', count: 1 },
        { value: 'progress', count: 0 },
        { value: 'cancelled', count: 0 },
      ]),
    );
    page = vi.fn<PageRead>(() => Promise.resolve(pageOf([cad482])));
    subtasks = vi.fn<ListTasksApi['subtasks']>(() => Promise.resolve([]));
    bulk = vi.fn<TaskActionsApi['bulk']>(() =>
      Promise.resolve<TaskBulkOutcome>({
        affected: 1,
        done: [{ taskKey: 'CAD-482', version: 4, newTaskKey: null, trashEntryId: null }],
        failed: [],
        unknown: [],
        notSent: [],
      }),
    );
    changeStatus = vi.fn<TaskApi['changeStatus']>(
      (key: string, version: number, status: StatusKey): Observable<TaskSummary> =>
        of({ ...cad482, status, version: version + 1 }),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads the first page, then the next one by cursor as the table scrolls', async () => {
    const first: TaskSummary[] = Array.from(
      { length: LIST_PAGE_SIZE },
      (_: unknown, index: number) => task(`CAD-${String(400 + index)}`, 'todo'),
    );
    page
      .mockResolvedValueOnce(pageOf(first, 'cursor-2'))
      .mockResolvedValueOnce(pageOf([task('CAD-499', 'todo')]));
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    expect(store.initialLoading()).toBe(true);
    await settle();

    expect(store.initialLoading()).toBe(false);
    expect(store.rows()).toHaveLength(LIST_PAGE_SIZE);
    expect(store.rows()[0].group).toBe('all');
    expect(store.groupCount('all')).toBe(LIST_PAGE_SIZE);
    expect(groups).not.toHaveBeenCalled();

    store.loadMore();
    await settle();

    expect(page).toHaveBeenLastCalledWith(
      'sprint-14',
      query,
      null,
      'cursor-2',
      LIST_PAGE_SIZE,
      expect.any(AbortSignal),
    );
    expect(store.rows()).toHaveLength(LIST_PAGE_SIZE + 1);
    store.loadMore();
    await settle();
    expect(page).toHaveBeenCalledTimes(2);
  });

  it('continues after a page containing only already loaded tasks', async () => {
    const first: TaskSummary[] = Array.from({ length: LIST_PAGE_SIZE }, (_, index) =>
      task(`CAD-${String(index)}`, 'todo'),
    );
    page
      .mockResolvedValueOnce(pageOf(first, 'next'))
      .mockResolvedValueOnce(pageOf([first[0]], 'last'))
      .mockResolvedValueOnce(pageOf([task('CAD-new', 'todo')]));
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();
    store.loadMore();
    await settle();
    expect(page).toHaveBeenCalledTimes(3);
    expect(store.rows()).toHaveLength(LIST_PAGE_SIZE + 1);
  });

  it('loads every matching member of a folded group without reading a different group', async () => {
    const filtered: ListTaskQuery = { ...query, search: 'release' };
    groups.mockResolvedValue([
      { value: 'todo', count: 1 },
      { value: 'cancelled', count: 3 },
    ]);
    page
      .mockResolvedValueOnce(pageOf([cad482]))
      .mockResolvedValueOnce(pageOf([task('CAD-470', 'cancelled')], 'next'))
      .mockResolvedValueOnce(pageOf([task('CAD-471', 'cancelled')], 'last'))
      .mockResolvedValueOnce(pageOf([task('CAD-472', 'cancelled')]));
    const store: InstanceType<typeof ListRowsStore> = setup({
      ...byStatus,
      query: filtered,
      groupQuery: { groupBy: 'status', query: filtered },
    });
    await settle();
    expect(store.collapsed()).toEqual(['cancelled']);
    expect(store.hasUnloadedGroupMembers('cancelled')).toBe(true);

    const members: Promise<readonly ListRow[] | null> = store.loadGroupForSelection('cancelled');
    expect(store.groupSelectionBusy()).toBe(true);
    expect((await members)?.map((row: ListRow): string => row.id)).toEqual([
      'CAD-470',
      'CAD-471',
      'CAD-472',
    ]);
    expect(page.mock.calls.slice(2).map((call: Parameters<PageRead>) => call.slice(1, 4))).toEqual([
      [filtered, { groupBy: 'status', value: 'cancelled' }, 'next'],
      [filtered, { groupBy: 'status', value: 'cancelled' }, 'last'],
    ]);
    expect(store.hasUnloadedGroupMembers('cancelled')).toBe(false);
    expect(store.groupSelectionBusy()).toBe(false);
  });

  it('continues from the cursor that an ongoing scroll read advanced', async () => {
    groups.mockResolvedValue([{ value: 'todo', count: LIST_PAGE_SIZE + 2 }]);
    const first: TaskSummary[] = Array.from({ length: LIST_PAGE_SIZE }, (_, index) =>
      task(`CAD-task-${String(index)}`, 'todo'),
    );
    let finishScroll: (page: ListTaskPage) => void = () => undefined;
    page
      .mockResolvedValueOnce(pageOf(first, 'scroll'))
      .mockImplementationOnce(
        () =>
          new Promise<ListTaskPage>((resolve) => {
            finishScroll = resolve;
          }),
      )
      .mockResolvedValueOnce(pageOf([task('CAD-last', 'todo')]));
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();
    store.loadMore();
    const members: Promise<readonly ListRow[] | null> = store.loadGroupForSelection('todo');
    finishScroll(pageOf([task('CAD-scrolled', 'todo')], 'last'));

    expect(await members).toHaveLength(LIST_PAGE_SIZE + 2);
    expect(page.mock.calls.map((call: Parameters<PageRead>) => call[3])).toEqual([
      null,
      'scroll',
      'last',
    ]);
  });

  it('reports a page error without returning a selection and retries the failed cursor', async () => {
    groups.mockResolvedValue([{ value: 'cancelled', count: 3 }]);
    page
      .mockResolvedValueOnce(pageOf([task('CAD-470', 'cancelled')], 'next'))
      .mockResolvedValueOnce(pageOf([task('CAD-471', 'cancelled')], 'last'))
      .mockRejectedValueOnce(new Error('503'))
      .mockResolvedValueOnce(pageOf([task('CAD-472', 'cancelled')]));
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();

    await expect(store.loadGroupForSelection('cancelled')).rejects.toThrow('503');
    expect(store.groupSelectionBusy()).toBe(false);
    expect(store.hasUnloadedGroupMembers('cancelled')).toBe(true);
    expect(await store.loadGroupForSelection('cancelled')).toHaveLength(3);
    expect(page.mock.calls.map((call: Parameters<PageRead>) => call[3])).toEqual([
      null,
      'next',
      'last',
      'last',
    ]);
  });

  it.each(['scrolling', 'group selection'])(
    'clears the old selection scope and rechecks list access after a 403 during %s',
    async (source: string) => {
      const first: TaskSummary[] = Array.from({ length: LIST_PAGE_SIZE }, (_, index) =>
        task(`CAD-${String(index + 1)}`, 'todo'),
      );
      page
        .mockResolvedValueOnce(pageOf(first, 'next'))
        .mockRejectedValueOnce(new UnavailableRouteError(403, null));
      groups.mockResolvedValueOnce([{ value: 'todo', count: first.length + 1 }]);
      const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
      await settle();
      expect(store.groupSelectionRows().get('todo')).toHaveLength(first.length);
      expect(store.queryKey()).not.toBeNull();
      let rejectRecheck: (error: Error) => void = () => undefined;
      groups.mockImplementationOnce(
        () =>
          new Promise<readonly TaskGroupCount[]>((_resolve, reject) => {
            rejectRecheck = reject;
          }),
      );

      if (source === 'scrolling') store.loadMore();
      else await expect(store.loadGroupForSelection('todo')).resolves.toBeNull();
      await settle();

      expect(groups).toHaveBeenCalledTimes(2);
      expect(store.primary.isLoading()).toBe(true);
      expect(store.queryKey()).toBeNull();
      expect(store.groupSelectionRows().size).toBe(0);
      expect(store.rows()).toEqual([]);
      expect(store.hasCurrentSnapshot()).toBe(false);
      expect(store.moreFailed()).toBe(false);

      const denial: AccessDeniedRouteError = new AccessDeniedRouteError({
        kind: 'list',
        id: byStatus.listId,
        name: null,
        ownerName: null,
      });
      rejectRecheck(denial);
      await settle();
      expect(() => store.primary.value()).toThrow(expect.objectContaining({ cause: denial }));
      expect(store.rows()).toEqual([]);
    },
  );

  it('stops at a repeated cursor and can retry from the last successful page', async () => {
    groups.mockResolvedValue([{ value: 'cancelled', count: 3 }]);
    page
      .mockResolvedValueOnce(pageOf([task('CAD-470', 'cancelled')], 'next'))
      .mockResolvedValueOnce(pageOf([task('CAD-471', 'cancelled')], 'last'))
      .mockResolvedValueOnce(pageOf([], 'next'))
      .mockResolvedValueOnce(pageOf([task('CAD-472', 'cancelled')]));
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();

    await expect(store.loadGroupForSelection('cancelled')).rejects.toThrow('repeated a cursor');
    expect(store.groupSelectionBusy()).toBe(false);
    expect(store.hasUnloadedGroupMembers('cancelled')).toBe(true);
    expect(await store.loadGroupForSelection('cancelled')).toHaveLength(3);
    expect(page.mock.calls.map((call: Parameters<PageRead>) => call[3])).toEqual([
      null,
      'next',
      'last',
      'last',
    ]);
  });

  it('restores a later folded group to its loaded depth on refresh', async () => {
    const first: TaskSummary[] = Array.from({ length: LIST_PAGE_SIZE }, (_, index) =>
      task(`CAD-task-${String(index)}`, 'todo'),
    );
    const cancelled: readonly TaskSummary[] = [
      task('CAD-470', 'cancelled'),
      task('CAD-471', 'cancelled'),
    ];
    groups.mockResolvedValue([
      { value: 'todo', count: LIST_PAGE_SIZE * 3 },
      { value: 'cancelled', count: cancelled.length },
    ]);
    page.mockImplementation((_listId, _query, group, cursor) =>
      Promise.resolve(
        group?.value === 'todo'
          ? pageOf(first, 'scroll')
          : cursor === null
            ? pageOf([cancelled[0]], 'next')
            : pageOf([cancelled[1]]),
      ),
    );
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();
    expect(store.groupSelectionRows().get('cancelled')).toBeUndefined();
    expect(await store.loadGroupForSelection('cancelled')).toHaveLength(2);
    page.mockClear();

    store.reload();
    await settle();

    expect(
      store
        .groupSelectionRows()
        .get('cancelled')
        ?.map((row: ListRow): string => row.id),
    ).toEqual(cancelled.map((item: TaskSummary): string => item.key));
    expect(page.mock.calls.map((call: Parameters<PageRead>) => [call[2]?.value, call[3]])).toEqual([
      ['todo', null],
      ['cancelled', null],
      ['cancelled', 'next'],
    ]);
  });

  it('keeps every selected member of a completed group when a new task shifts its last page', async () => {
    const original: TaskSummary[] = Array.from({ length: LIST_PAGE_SIZE * 2 }, (_, index) =>
      task(`CAD-${String(index + 1)}`, 'todo'),
    );
    const newcomer: TaskSummary = task('CAD-new', 'todo');
    let serverTasks: readonly TaskSummary[] = original;
    groups.mockImplementation(() =>
      Promise.resolve([{ value: 'todo', count: serverTasks.length }]),
    );
    page.mockImplementation((_listId, _query, _group, cursor) => {
      const start: number = cursor === null ? 0 : Number(cursor);
      const end: number = start + LIST_PAGE_SIZE;
      return Promise.resolve(
        pageOf(serverTasks.slice(start, end), end < serverTasks.length ? String(end) : null),
      );
    });
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();
    const selection: Set<string> = new Set<string>(
      (await store.loadGroupForSelection('todo'))?.map((row: ListRow): string => row.id),
    );
    expect(selection.size).toBe(original.length);

    const updatedLast: TaskSummary = { ...original[original.length - 1], version: 12 };
    serverTasks = [newcomer, ...original.slice(0, -1), updatedLast];
    store.reload();
    await settle();

    const targets: TaskSummary[] = store
      .rows()
      .filter((row: ListRow): boolean => selection.has(row.id))
      .map((row: ListRow): TaskSummary => row.task);
    expect(targets.map((target: TaskSummary): string => target.key)).toEqual(
      original.map((item: TaskSummary): string => item.key),
    );
    expect(store.hasUnloadedGroupMembers('todo')).toBe(false);
    await store.act(targets, { type: 'priority', priority: 'urgente' });
    expect(bulk).toHaveBeenLastCalledWith(
      targets.map((target: TaskSummary) => ({ taskKey: target.key, version: target.version })),
      { type: 'priority', priority: 'urgente' },
      expect.any(Function),
    );
  });

  it('preserves the prior group when refreshed pagination repeats a cursor and retries cleanly', async () => {
    const first: TaskSummary[] = Array.from({ length: LIST_PAGE_SIZE }, (_, index) =>
      task(`CAD-${String(index + 1)}`, 'todo'),
    );
    const last: TaskSummary = task('CAD-last', 'todo');
    let remainingPage: ListTaskPage = pageOf([last]);
    groups.mockResolvedValue([{ value: 'todo', count: first.length + 1 }]);
    page.mockImplementation((_listId, _query, _group, cursor) =>
      Promise.resolve(cursor === null ? pageOf(first, 'next') : remainingPage),
    );
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();
    expect(await store.loadGroupForSelection('todo')).toHaveLength(first.length + 1);

    remainingPage = pageOf([], 'next');
    store.reload();
    await settle();
    expect(store.primary.error()).toMatchObject({ message: 'Group pagination repeated a cursor' });
    expect(store.groupSelectionRows().get('todo')).toHaveLength(first.length + 1);

    remainingPage = pageOf([]);
    groups.mockResolvedValue([{ value: 'todo', count: first.length }]);
    store.reload();
    await settle();
    expect(store.primary.error()).toBeUndefined();
    expect(store.groupSelectionRows().get('todo')).toHaveLength(first.length);
    expect(rowOf(store, last.key)).toBeUndefined();
  });

  it('queues a background refresh until a multipage group selection finishes', async () => {
    const first: TaskSummary[] = Array.from({ length: LIST_PAGE_SIZE }, (_, index) =>
      task(`CAD-${String(index + 1)}`, 'todo'),
    );
    const last: TaskSummary = task('CAD-last', 'todo');
    groups.mockResolvedValue([{ value: 'todo', count: first.length + 1 }]);
    let finishPage: (answer: ListTaskPage) => void = () => undefined;
    page
      .mockResolvedValueOnce(pageOf(first, 'next'))
      .mockImplementationOnce(
        () =>
          new Promise<ListTaskPage>((resolve) => {
            finishPage = resolve;
          }),
      )
      .mockResolvedValueOnce(pageOf(first, 'next'))
      .mockResolvedValueOnce(pageOf([last]));
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();
    const selection: Promise<readonly ListRow[] | null> = store.loadGroupForSelection('todo');
    await Promise.resolve();

    store.reload();
    await settle();
    expect(page).toHaveBeenCalledTimes(2);
    finishPage(pageOf([last]));

    expect(await selection).toHaveLength(first.length + 1);
    await settle();
    expect(page).toHaveBeenCalledTimes(4);
    expect(store.groupSelectionRows().get('todo')).toHaveLength(first.length + 1);
  });

  it('discards a late group page after the list query changes', async () => {
    groups.mockResolvedValue([{ value: 'cancelled', count: 2 }]);
    let finishGroup: (page: ListTaskPage) => void = () => undefined;
    page
      .mockResolvedValueOnce(pageOf([task('CAD-470', 'cancelled')], 'next'))
      .mockImplementationOnce(
        () =>
          new Promise<ListTaskPage>((resolve) => {
            finishGroup = resolve;
          }),
      )
      .mockResolvedValueOnce(pageOf([task('CAD-filtered', 'cancelled')]));
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();
    const members: Promise<readonly ListRow[] | null> = store.loadGroupForSelection('cancelled');
    await Promise.resolve();
    const pendingSignal: AbortSignal | undefined = page.mock.calls[1][5];
    const filtered: ListTaskQuery = { ...query, search: 'updated' };
    store.reload();
    store.load({
      ...byStatus,
      query: filtered,
      groupQuery: { groupBy: 'status', query: filtered },
    });
    await settle();
    finishGroup(pageOf([task('CAD-471', 'cancelled')]));

    expect(pendingSignal?.aborted).toBe(true);
    expect(await members).toBeNull();
    expect(store.groupSelectionBusy()).toBe(false);
    expect(page).toHaveBeenCalledTimes(3);
    expect(
      store
        .groupSelectionRows()
        .get('cancelled')
        ?.map((row: ListRow): string => row.id),
    ).toEqual(['CAD-filtered']);
  });

  it('cancels the current group read and allows a new selection at the same cursor', async () => {
    groups.mockResolvedValue([{ value: 'cancelled', count: 2 }]);
    let finishCancelled: (answer: ListTaskPage) => void = () => undefined;
    page
      .mockResolvedValueOnce(pageOf([task('CAD-470', 'cancelled')], 'next'))
      .mockImplementationOnce(
        () =>
          new Promise<ListTaskPage>((resolve) => {
            finishCancelled = resolve;
          }),
      )
      .mockResolvedValueOnce(pageOf([task('CAD-471', 'cancelled')]));
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();
    const cancelled: Promise<readonly ListRow[] | null> = store.loadGroupForSelection('cancelled');
    await Promise.resolve();
    const pendingSignal: AbortSignal | undefined = page.mock.calls[1][5];

    store.cancelGroupSelection();

    expect(store.groupSelectionBusy()).toBe(false);
    expect(pendingSignal?.aborted).toBe(true);
    const selected: readonly ListRow[] | null = await store.loadGroupForSelection('cancelled');
    expect(selected?.map((row: ListRow): string => row.id)).toEqual(['CAD-470', 'CAD-471']);
    finishCancelled(pageOf([task('CAD-stale', 'cancelled')]));
    expect(await cancelled).toBeNull();
    expect(rowOf(store, 'CAD-stale')).toBeUndefined();
    expect(page.mock.calls.map((call: Parameters<PageRead>) => call[3])).toEqual([
      null,
      'next',
      'next',
    ]);
  });

  it('counts subtasks as group members only when they are listed separately', async () => {
    const parent: TaskSummary = { ...cad482, subtasks: { closed: 1, total: 1 } };
    const child: TaskSummary = task('CAD-490', 'done', { parentKey: parent.key });
    page.mockResolvedValueOnce(pageOf([parent]));
    subtasks.mockResolvedValue([child]);
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();
    store.toggleSubtasks(parent.key);
    await settle();

    expect(store.rows().map((row: ListRow): string => row.id)).toEqual([parent.key, child.key]);
    expect(
      store
        .groupSelectionRows()
        .get('todo')
        ?.map((row: ListRow): string => row.id),
    ).toEqual([parent.key]);

    const separate: ListTaskQuery = { ...query, level: 'all' };
    groups.mockResolvedValue([{ value: 'done', count: 1 }]);
    page.mockResolvedValueOnce(pageOf([child]));
    store.useSubtasks('separate');
    store.load({
      ...byStatus,
      query: separate,
      groupQuery: { groupBy: 'status', query: separate },
    });
    await settle();

    const members: readonly ListRow[] | null = await store.loadGroupForSelection('done');
    expect(members?.map((row: ListRow): string => row.id)).toEqual([child.key]);
  });

  it('includes unread group lines in the near-end threshold', async () => {
    groups.mockResolvedValue([
      { value: 'todo', count: 50 },
      { value: 'progress', count: 1 },
      { value: 'cancelled', count: 1 },
    ]);
    page.mockResolvedValue(
      pageOf(
        Array.from({ length: LIST_PAGE_SIZE }, (_, index) => task(`CAD-${String(index)}`, 'todo')),
        'next',
      ),
    );
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();
    expect(store.nearEndThreshold()).toBe(13);
  });

  it('reads each group with its value as a filter and folds `Cancelled` by default', async () => {
    groups.mockResolvedValue([
      { value: 'todo', count: 1 },
      { value: 'progress', count: 1 },
      { value: 'done', count: 0 },
      { value: 'cancelled', count: 2 },
    ]);
    page.mockImplementation((_listId: string, _query: ListTaskQuery, group: GroupFilter | null) =>
      Promise.resolve(
        pageOf(
          group?.value === 'todo'
            ? [cad482]
            : group?.value === 'progress'
              ? [task('CAD-483', 'progress')]
              : [task('CAD-470', 'cancelled'), task('CAD-471', 'cancelled')],
        ),
      ),
    );
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();

    expect(page.mock.calls.map((call: Parameters<PageRead>) => call[2]?.value)).toEqual([
      'todo',
      'progress',
      'cancelled',
    ]);
    expect(store.groupOrder()).toEqual(['todo', 'progress', 'done', 'cancelled']);
    expect(store.groupCount('cancelled')).toBe(2);
    expect(store.collapsed()).toEqual(['cancelled']);
    expect(store.rows().map((row: ListRow) => [row.task.key, row.group])).toEqual([
      ['CAD-482', 'todo'],
      ['CAD-483', 'progress'],
      ['CAD-470', 'cancelled'],
      ['CAD-471', 'cancelled'],
    ]);
  });

  it('skips a full hidden status group and reads the following visible group', async () => {
    groups.mockResolvedValue([
      { value: 'triage', count: LIST_PAGE_SIZE },
      { value: 'todo', count: 1 },
    ]);
    page.mockImplementation((_listId, _query, group) =>
      Promise.resolve(
        group?.value === 'triage'
          ? pageOf(
              Array.from({ length: LIST_PAGE_SIZE }, (_, index: number) =>
                task(`CAD-hidden-${String(index)}`, 'triage'),
              ),
            )
          : pageOf([cad482]),
      ),
    );
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    store.hideStatuses(['triage']);
    await settle();

    expect(store.rows().map((row: ListRow) => row.task.key)).toEqual(['CAD-482']);
    expect(page.mock.calls.map((call: Parameters<PageRead>) => call[2]?.value)).toEqual(['todo']);
    expect(store.empty()).toBe(false);
  });

  it('continues loading when a status becomes hidden during the first read', async () => {
    groups.mockResolvedValue([
      { value: 'triage', count: LIST_PAGE_SIZE },
      { value: 'todo', count: 1 },
    ]);
    let finishHidden: (page: ListTaskPage) => void = () => undefined;
    let finishVisible: (page: ListTaskPage) => void = () => undefined;
    page.mockImplementation(
      (_listId, _query, group) =>
        new Promise<ListTaskPage>((resolve) => {
          if (group?.value === 'triage') finishHidden = resolve;
          else finishVisible = resolve;
        }),
    );
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();
    expect(page).toHaveBeenCalledTimes(1);
    store.hideStatuses(['triage']);
    await settle();
    finishHidden(
      pageOf(
        Array.from({ length: LIST_PAGE_SIZE }, (_, index: number) =>
          task(`CAD-hidden-${String(index)}`, 'triage'),
        ),
      ),
    );
    await settle();

    expect(page).toHaveBeenCalledTimes(2);
    expect(store.rows()).toEqual([]);
    expect(store.seekingRows()).toBe(true);
    expect(store.empty()).toBe(false);
    finishVisible(pageOf([cad482]));
    await settle();
    expect(store.rows().map((row: ListRow) => row.task.key)).toEqual(['CAD-482']);
    expect(store.seekingRows()).toBe(false);
  });

  it('shows an empty result when every visible group has been read', async () => {
    groups.mockResolvedValue([
      { value: 'triage', count: LIST_PAGE_SIZE },
      { value: 'todo', count: 0 },
    ]);
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    store.hideStatuses(['triage']);
    await settle();

    expect(store.rows()).toEqual([]);
    expect(store.seekingRows()).toBe(false);
    expect(store.empty()).toBe(true);
    expect(page).not.toHaveBeenCalled();
  });

  it('does not show an empty result while a visible folded group has unread pages', async () => {
    groups.mockResolvedValue([{ value: 'cancelled', count: 1 }]);
    page
      .mockResolvedValueOnce(pageOf([], 'next'))
      .mockResolvedValueOnce(pageOf([task('CAD-483', 'cancelled')]));
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();

    expect(page).toHaveBeenCalledTimes(2);
    expect(store.rows().map((row: ListRow) => row.task.key)).toEqual(['CAD-483']);
    expect(store.empty()).toBe(false);
  });

  it('keeps a failed visible continuation distinct from an empty result and retries it', async () => {
    groups.mockResolvedValue([
      { value: 'triage', count: 50 },
      { value: 'todo', count: 1 },
    ]);
    let finishHidden: (page: ListTaskPage) => void = () => undefined;
    page
      .mockReturnValueOnce(new Promise<ListTaskPage>((resolve) => (finishHidden = resolve)))
      .mockRejectedValueOnce(new Error('503'))
      .mockResolvedValueOnce(pageOf([cad482]));
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();
    store.hideStatuses(['triage']);
    await settle();
    finishHidden(
      pageOf(
        Array.from({ length: 50 }, (_, index: number) =>
          task(`CAD-hidden-${String(index)}`, 'triage'),
        ),
      ),
    );
    await settle();

    expect(store.moreFailed()).toBe(true);
    expect(store.empty()).toBe(false);
    expect(store.seekingRows()).toBe(false);
    store.retryMore();
    await settle();
    expect(store.moreFailed()).toBe(false);
    expect(store.rows().map((row: ListRow) => row.task.key)).toEqual(['CAD-482']);
  });

  it('shows a status at once and files the row under it 460 ms after the click', async () => {
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();
    const status: TaskStatusChangesInstance = TestBed.inject(TaskStatusChangesStore);

    status.request(cad482, 'progress');
    TestBed.tick();
    expect(rowOf(store, 'CAD-482')).toMatchObject({ status: 'progress', group: 'todo' });

    await vi.advanceTimersByTimeAsync(459);
    TestBed.tick();
    expect(rowOf(store, 'CAD-482')?.group).toBe('todo');

    await vi.advanceTimersByTimeAsync(1);
    TestBed.tick();
    expect(rowOf(store, 'CAD-482')).toMatchObject({
      status: 'progress',
      group: 'progress',
      entering: true,
    });
    expect(changeStatus).toHaveBeenCalledExactlyOnceWith('CAD-482', 3, 'progress', null);

    await vi.advanceTimersByTimeAsync(520);
    TestBed.tick();
    expect(rowOf(store, 'CAD-482')?.entering).toBe(false);
  });

  it('continues a filtered group after its last row moves and shows empty when exhausted', async () => {
    const first: TaskSummary = task('CAD-470', 'cancelled');
    const second: TaskSummary = task('CAD-471', 'cancelled');
    const response: Subject<TaskSummary> = new Subject<TaskSummary>();
    changeStatus.mockReturnValue(response);
    groups.mockResolvedValue([{ value: 'cancelled', count: 2 }]);
    page.mockResolvedValueOnce(pageOf([first], 'next')).mockResolvedValueOnce(pageOf([second]));
    const filteredQuery: ListTaskQuery = { ...query, status: ['cancelled'] };
    const store: InstanceType<typeof ListRowsStore> = setup({
      listId: 'sprint-14',
      query: filteredQuery,
      groupQuery: { groupBy: 'status', query: filteredQuery },
    });
    await settle();
    expect(store.rows().map((row) => row.task.key)).toEqual(['CAD-470']);

    const status: TaskStatusChangesInstance = TestBed.inject(TaskStatusChangesStore);
    status.request(first, 'todo');
    await vi.advanceTimersByTimeAsync(460);
    await settle();
    expect(page).toHaveBeenCalledTimes(2);
    expect(store.rows().map((row) => row.task.key)).toEqual(['CAD-471']);
    expect(store.empty()).toBe(false);

    status.request(second, 'todo');
    await vi.advanceTimersByTimeAsync(460);
    await settle();
    expect(store.rows()).toEqual([]);
    expect(store.seekingRows()).toBe(false);
    expect(store.empty()).toBe(true);
  });

  it('refreshes filtered rows and group counts after a status write without realtime', async () => {
    notices.complete();
    const response: Subject<TaskSummary> = new Subject<TaskSummary>();
    changeStatus.mockReturnValue(response);
    let matchesFilter: boolean = true;
    groups.mockImplementation(() =>
      Promise.resolve([{ value: 'todo', count: matchesFilter ? 1 : 0 }]),
    );
    page.mockImplementation(() => Promise.resolve(pageOf(matchesFilter ? [cad482] : [])));
    const filteredQuery: ListTaskQuery = { ...query, status: ['todo'] };
    const store: InstanceType<typeof ListRowsStore> = setup({
      listId: 'sprint-14',
      query: filteredQuery,
      groupQuery: { groupBy: 'status', query: filteredQuery },
    });
    TestBed.inject(OrganizationPin).set(organization().id);
    await settle();
    expect(store.rows()).toHaveLength(1);
    expect(store.groupCount('todo')).toBe(1);

    TestBed.inject(TaskStatusChangesStore).request(cad482, 'progress');
    await vi.advanceTimersByTimeAsync(800);
    await settle();
    expect(groups).toHaveBeenCalledTimes(1);

    matchesFilter = false;
    response.next({ ...cad482, status: 'progress', version: 4 });
    response.complete();
    await vi.advanceTimersByTimeAsync(1000);
    await settle();
    expect(store.rows()).toHaveLength(0);
    expect(store.groupCount('todo')).toBe(0);
    expect(groups).toHaveBeenCalledTimes(2);
  });

  it('moves the row immediately when reduced motion is requested', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true })),
    );
    try {
      const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
      await settle();
      TestBed.inject(TaskStatusChangesStore).request(cad482, 'progress');
      TestBed.tick();
      expect(rowOf(store, 'CAD-482')).toMatchObject({ status: 'progress', group: 'progress' });
      expect(store.groupCount('todo')).toBe(0);
      expect(store.groupCount('progress')).toBe(1);
      expect(changeStatus).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('brings the confirmed status back when the gateway refuses the change', async () => {
    changeStatus.mockReturnValue(throwError(() => new Error('503')));
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();
    const status: TaskStatusChangesInstance = TestBed.inject(TaskStatusChangesStore);

    status.request(cad482, 'progress');
    TestBed.tick();
    expect(rowOf(store, 'CAD-482')?.status).toBe('progress');

    await vi.advanceTimersByTimeAsync(460);
    await settle();

    expect(rowOf(store, 'CAD-482')).toMatchObject({ status: 'todo', group: 'todo' });
    const toasts: { error: Mock } = TestBed.inject(CwToastService) as unknown as { error: Mock };
    expect(toasts.error).toHaveBeenCalledWith('Could not change the status', expect.anything());
  });

  it('reads again on a realtime notice without overwriting an unconfirmed status change', async () => {
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();
    const status: TaskStatusChangesInstance = TestBed.inject(TaskStatusChangesStore);

    status.request(cad482, 'review');
    const notice: RealtimeChange | null = parseChange({
      id: '019a6000-0000-7000-8000-000000000001',
      type: 'task.updated.v1',
      at: '2026-11-08T09:00:00Z',
      version: 1,
      data: { taskId: '019a6000-0000-7000-8000-000000000002', changed: ['name'] },
    });
    expect(notice).not.toBeNull();
    if (notice) notices.next(notice);
    notices.next({
      id: 'n2',
      type: 'task.updated.v1',
      at: '2026-11-08T09:00:00Z',
      data: { listId: 'backlog', taskId: 'CAD-482' },
    });
    await vi.advanceTimersByTimeAsync(1000);
    await settle();

    expect(groups).toHaveBeenCalledTimes(2);
    expect(page).toHaveBeenCalledTimes(2);
    expect(rowOf(store, 'CAD-482')).toMatchObject({ status: 'review', group: 'review' });
  });

  it.each([
    ['task.updated.v1', { taskId: '019a6000-0000-7000-8000-000000000002', changed: ['name'] }],
    [
      'task.status-changed.v1',
      { taskId: '019a6000-0000-7000-8000-000000000002', changed: ['status'] },
    ],
    [
      'comment.created.v1',
      {
        taskId: '019a6000-0000-7000-8000-000000000002',
        commentId: '019a6000-0000-7000-8000-000000000003',
      },
    ],
    ['git.links-changed.v1', { taskId: '019a6000-0000-7000-8000-000000000002' }],
  ])('reloads for a parsed %s notice without a list id', async (type, data) => {
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();
    const notice: RealtimeChange | null = parseChange({
      id: '019a6000-0000-7000-8000-000000000001',
      type,
      at: '2026-11-08T09:00:00Z',
      version: 1,
      data,
    });
    expect(notice).not.toBeNull();
    if (notice) notices.next(notice);
    await vi.advanceTimersByTimeAsync(999);
    await settle();
    expect(page).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await settle();
    expect(page).toHaveBeenCalledTimes(2);
    expect(store.rows()).toHaveLength(1);
  });

  it('parses list.tasks-changed.v1 with its list id alone', () => {
    const packet: (data: unknown) => unknown = (data: unknown): unknown => ({
      id: '019a6000-0000-7000-8000-000000000001',
      type: 'list.tasks-changed.v1',
      at: '2026-11-08T09:00:00Z',
      version: 1,
      data,
    });

    expect(parseChange(packet({ listId: '019a6000-0000-7000-8000-000000000004' }))).not.toBeNull();
    for (const data of [
      { taskKey: 'CAD-482' },
      { listId: 'sprint-14' },
      { listId: '019a6000-0000-7000-8000-000000000004', taskKey: 'CAD-482' },
    ]) {
      expect(parseChange(packet(data))).toBeNull();
    }
  });

  it('reads the rows again while notices keep arriving faster than the refresh window', async () => {
    setup(flat);
    await settle();
    for (let sent: number = 0; sent < 25; sent++) {
      notices.next({
        id: `n${String(sent)}`,
        type: 'task.updated.v1',
        at: '2026-11-08T09:00:00Z',
        data: { taskId: '019a6000-0000-7000-8000-000000000002', changed: ['name'] },
      });
      await vi.advanceTimersByTimeAsync(100);
      await settle();
    }

    expect(page.mock.calls.length).toBeGreaterThan(2);
  });

  it('reads the rows again once a task detail closes over the view, without realtime', async () => {
    setup(flat);
    await settle();
    expect(page).toHaveBeenCalledTimes(1);

    detailClosings.next('CAD-482');
    await vi.advanceTimersByTimeAsync(1000);
    await settle();

    expect(page).toHaveBeenCalledTimes(2);
  });

  it('reads the rows again once an Undo of the detail restored a task', async () => {
    setup(flat);
    await settle();

    detailChanges.next('CAD-482');
    await vi.advanceTimersByTimeAsync(1000);
    await settle();

    expect(page).toHaveBeenCalledTimes(2);
  });

  it('ignores a notice that names a different list', async () => {
    setup(flat);
    await settle();
    notices.next({
      id: 'n1',
      type: 'task.updated.v1',
      at: '2026-11-08T09:00:00Z',
      data: { listId: 'backlog', taskId: 'CAD-482' },
    });
    await vi.advanceTimersByTimeAsync(1000);
    await settle();
    expect(page).toHaveBeenCalledTimes(1);
  });

  it('reloads for parsed notices about a loaded task and its subtask', async () => {
    const parentId: string = '019a6000-0000-7000-8000-000000000002';
    const childId: string = '019a6000-0000-7000-8000-000000000003';
    page.mockResolvedValue(
      pageOf([{ ...cad482, id: parentId, subtasks: { closed: 0, total: 1 } }]),
    );
    subtasks.mockResolvedValue([task('CAD-483', 'todo', { id: childId, parentKey: 'CAD-482' })]);
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();
    store.toggleSubtasks('CAD-482');
    await settle();

    for (const taskId of [parentId, childId]) {
      const notice: RealtimeChange | null = parseChange({
        id: '019a6000-0000-7000-8000-000000000001',
        type: 'task.updated.v1',
        at: '2026-11-08T09:00:00Z',
        version: 1,
        data: { taskId, changed: ['name'] },
      });
      expect(notice).not.toBeNull();
      if (notice) notices.next(notice);
      await vi.advanceTimersByTimeAsync(1000);
      await settle();
    }
    expect(page).toHaveBeenCalledTimes(3);
  });

  it('reloads for a notice that names the current list', async () => {
    setup(flat);
    await settle();
    notices.next({
      id: 'n1',
      type: 'task.updated.v1',
      at: '2026-11-08T09:00:00Z',
      data: { listId: 'sprint-14' },
    });
    await vi.advanceTimersByTimeAsync(1000);
    await settle();
    expect(page).toHaveBeenCalledTimes(2);
  });

  it('empties the rows at once when the organization switches and drops the late answer', async () => {
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();
    expect(store.rows()).toHaveLength(1);

    let finish: (value: ListTaskPage) => void = () => undefined;
    page.mockImplementationOnce(
      () =>
        new Promise<ListTaskPage>((resolve: (value: ListTaskPage) => void) => {
          finish = resolve;
        }),
    );
    organization.set({ id: 'org-studio', slug: 'studio' });
    await settle();

    expect(store.rows()).toEqual([]);
    expect(store.initialLoading()).toBe(true);
    finish(pageOf([task('STU-12', 'todo', { listId: 'sprint-14' })]));
    await settle();

    expect(store.rows().map((row: ListRow) => row.task.key)).toEqual(['STU-12']);
  });

  it('keeps the rows and offers Retry when a next page fails', async () => {
    const first: TaskSummary[] = Array.from(
      { length: LIST_PAGE_SIZE },
      (_: unknown, index: number) => task(`CAD-${String(400 + index)}`, 'todo'),
    );
    page
      .mockResolvedValueOnce(pageOf(first, 'cursor-2'))
      .mockRejectedValueOnce(new Error('503'))
      .mockResolvedValueOnce(pageOf([task('CAD-499', 'todo')]));
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();

    store.loadMore();
    await settle();
    expect(store.moreFailed()).toBe(true);
    expect(store.rows()).toHaveLength(LIST_PAGE_SIZE);
    store.loadMore();
    await settle();
    expect(page).toHaveBeenCalledTimes(2);

    store.retryMore();
    await settle();
    expect(store.moreFailed()).toBe(false);
    expect(page).toHaveBeenLastCalledWith(
      'sprint-14',
      query,
      null,
      'cursor-2',
      LIST_PAGE_SIZE,
      expect.any(AbortSignal),
    );
    expect(store.rows()).toHaveLength(LIST_PAGE_SIZE + 1);
  });

  it('fails the primary read so the route error boundary renders it, and reads again', async () => {
    page.mockRejectedValueOnce(new Error('503'));
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();

    expect(store.primary.error()).toBeDefined();
    expect(() => store.primary.value()).toThrow();

    store.primary.reload();
    await settle();
    expect(store.primary.error()).toBeUndefined();
    expect(store.rows().map((row: ListRow) => row.task.key)).toEqual(['CAD-482']);
  });

  it('keeps the snapshot when a background reload fails and retries it', async () => {
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();
    page.mockRejectedValueOnce(new Error('503'));

    store.reload();
    await settle();
    expect(store.hasCurrentSnapshot()).toBe(true);
    expect(store.primary.error()).toBeDefined();
    expect(store.rows().map((row: ListRow) => row.task.key)).toEqual(['CAD-482']);

    store.reload();
    await settle();
    expect(store.primary.error()).toBeUndefined();
    expect(store.rows()).toHaveLength(1);
  });

  it.each([
    [
      'access denied',
      (): Error =>
        new AccessDeniedRouteError({ kind: 'list', id: 'sprint-14', name: null, ownerName: null }),
    ],
    ['a 403', (): Error => new UnavailableRouteError(403, null)],
  ])('discards the snapshot and selection scope when a refresh answers %s', async (_, refusal) => {
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();
    expect(store.rows()).toHaveLength(1);
    expect(store.queryKey()).not.toBeNull();
    const denial: Error = refusal();
    page.mockRejectedValueOnce(denial);

    store.reload();
    await settle();

    expect(store.rows()).toEqual([]);
    expect(store.hasCurrentSnapshot()).toBe(false);
    expect(store.queryKey()).toBeNull();
    expect(store.initialLoading()).toBe(false);
    expect(store.empty()).toBe(false);
    expect(store.primary.error()).toBe(denial);
    expect(() => store.primary.value()).toThrow(expect.objectContaining({ cause: denial }));

    store.reload();
    await settle();

    expect(store.queryKey()).not.toBeNull();
    expect(store.rows().map((row: ListRow): string => row.id)).toEqual([cad482.key]);
  });

  it('does not count loaded folded rows toward the reload depth', async () => {
    const open: TaskSummary[] = Array.from({ length: LIST_PAGE_SIZE }, (_, index: number) =>
      task(`CAD-${String(index)}`, 'todo'),
    );
    groups.mockResolvedValue([
      { value: 'cancelled', count: 1 },
      { value: 'todo', count: 100 },
    ]);
    page.mockImplementation((_listId, _query, group, cursor) =>
      Promise.resolve(
        group?.value === 'cancelled'
          ? pageOf([task('CAD-closed', 'cancelled')])
          : pageOf(cursor ? [task('CAD-next', 'todo')] : open, cursor ? null : 'next'),
      ),
    );
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();
    page.mockClear();

    store.reload();
    await settle();

    expect(page.mock.calls.map((call: Parameters<PageRead>) => call[3])).toEqual([null, null]);
  });

  it('shows the subtasks of an opened task under it', async () => {
    page.mockResolvedValue(pageOf([{ ...cad482, subtasks: { closed: 1, total: 2 } }]));
    subtasks.mockResolvedValue([
      task('CAD-484', 'done', { parentKey: 'CAD-482' }),
      task('CAD-485', 'todo', { parentKey: 'CAD-482' }),
    ]);
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();
    expect(rowOf(store, 'CAD-482')).toMatchObject({ expandable: true, expanded: false });

    store.toggleSubtasks('CAD-482');
    await settle();

    expect(subtasks).toHaveBeenCalledExactlyOnceWith('CAD-482', expect.any(AbortSignal));
    expect(store.rows().map((row: ListRow) => [row.task.key, row.depth, row.group])).toEqual([
      ['CAD-482', 0, 'todo'],
      ['CAD-484', 1, 'todo'],
      ['CAD-485', 1, 'todo'],
    ]);
  });

  it('prunes folded parents and reloads only parents that remain visible', async () => {
    groups.mockResolvedValue([
      { value: 'todo', count: 1 },
      { value: 'progress', count: 1 },
    ]);
    page.mockImplementation((_listId, _query, group) =>
      Promise.resolve(
        pageOf([
          task(group?.value === 'todo' ? 'CAD-482' : 'CAD-483', group?.value as StatusKey, {
            subtasks: { closed: 0, total: 1 },
          }),
        ]),
      ),
    );
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();
    store.toggleSubtasks('CAD-482');
    store.toggleSubtasks('CAD-483');
    await settle();
    expect(subtasks).toHaveBeenCalledTimes(2);
    store.setCollapsed(['todo']);
    await settle();
    subtasks.mockClear();
    store.reload();
    await settle();
    expect(subtasks).toHaveBeenCalledExactlyOnceWith('CAD-483', expect.any(AbortSignal));
    store.setCollapsed([]);
    await settle();
    expect(subtasks).toHaveBeenCalledWith('CAD-482', expect.any(AbortSignal));
  });

  it('keeps a deleted subtask hidden after a read of the rows while its subtask read fails', async () => {
    const child: TaskSummary = task('CAD-486', 'todo', { parentKey: 'CAD-482' });
    page.mockResolvedValue(pageOf([{ ...cad482, subtasks: { closed: 0, total: 1 } }]));
    subtasks.mockResolvedValueOnce([child]);
    bulk.mockResolvedValueOnce({
      affected: 1,
      done: [{ taskKey: 'CAD-486', version: null, newTaskKey: null, trashEntryId: 'trash-486' }],
      failed: [],
      unknown: [],
      notSent: [],
    });
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();
    store.toggleSubtasks('CAD-482');
    await settle();
    expect(store.rows().map((row: ListRow) => row.task.key)).toEqual(['CAD-482', 'CAD-486']);

    subtasks.mockRejectedValue(new Error('unavailable'));
    await store.act([child], { type: 'trash' });
    await settle();
    expect(store.rows().map((row: ListRow) => row.task.key)).toEqual(['CAD-482']);

    const reads: number = subtasks.mock.calls.length;
    store.reload();
    await settle();
    expect(subtasks.mock.calls.length).toBeGreaterThan(reads);
    expect(store.rows().map((row: ListRow) => row.task.key)).toEqual(['CAD-482']);
  });

  it('shows the value a subtask refresh reads over a write on the subtask confirmed without a version', async () => {
    const child: TaskSummary = task('CAD-486', 'todo', { parentKey: 'CAD-482', priority: 'haute' });
    page.mockResolvedValue(pageOf([{ ...cad482, subtasks: { closed: 0, total: 1 } }]));
    subtasks
      .mockResolvedValueOnce([child])
      .mockResolvedValue([{ ...child, priority: 'basse', version: 5 }]);
    bulk.mockResolvedValueOnce({
      affected: 1,
      done: [{ taskKey: 'CAD-486', version: null, newTaskKey: null, trashEntryId: null }],
      failed: [],
      unknown: [],
      notSent: [],
    });
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();
    store.toggleSubtasks('CAD-482');
    await settle();
    await store.act([child], { type: 'priority', priority: 'urgente' });
    await settle();

    expect(subtasks).toHaveBeenCalledTimes(2);
    expect(rowOf(store, 'CAD-486')?.task.priority).toBe('basse');
  });

  describe('a refused subtask read', () => {
    /**
     * Function refreshWith
     *
     * @description
     * Opens CAD-482 and reads its subtask, then reads the rows again while the subtask read
     * fails with the given error; later subtask reads answer `then` when given.
     *
     * @param {Error} error - The failure of the subtask refresh.
     * @param {readonly TaskSummary[]} [then] - What later subtask reads answer.
     * @returns {Promise<InstanceType<typeof ListRowsStore>>} The store, once settled.
     */
    async function refreshWith(
      error: Error,
      then?: readonly TaskSummary[],
    ): Promise<InstanceType<typeof ListRowsStore>> {
      page.mockResolvedValue(pageOf([{ ...cad482, subtasks: { closed: 0, total: 1 } }]));
      subtasks.mockResolvedValueOnce([task('CAD-486', 'todo', { parentKey: 'CAD-482' })]);
      if (then) subtasks.mockRejectedValueOnce(error).mockResolvedValue(then);
      else subtasks.mockRejectedValue(error);
      const store: InstanceType<typeof ListRowsStore> = setup(flat);
      await settle();
      store.toggleSubtasks('CAD-482');
      await settle();
      expect(store.rows().map((row: ListRow) => row.task.key)).toEqual(['CAD-482', 'CAD-486']);
      store.reload();
      await settle();
      return store;
    }

    it('drops the subtasks on a 403, without Retry, and rechecks access with a read of the rows', async () => {
      const reads: number = page.mock.calls.length;
      const store: InstanceType<typeof ListRowsStore> = await refreshWith(
        new UnavailableRouteError(403, 'req-1'),
      );

      expect(subtasks).toHaveBeenCalledTimes(2);
      expect(page.mock.calls.length).toBeGreaterThan(reads + 2);
      expect(store.rows().map((row: ListRow) => row.task.key)).toEqual(['CAD-482']);
      expect(rowOf(store, 'CAD-482')?.childrenFailed).toBe(false);
    });

    it('reads a parent not found once more after the rows show it again, and shows its subtasks', async () => {
      const store: InstanceType<typeof ListRowsStore> = await refreshWith(
        new NotFoundRouteError(),
        [task('CAD-486', 'todo', { parentKey: 'CAD-482' })],
      );

      expect(page).toHaveBeenCalledTimes(3);
      expect(subtasks).toHaveBeenCalledTimes(3);
      expect(store.rows().map((row: ListRow) => row.task.key)).toEqual(['CAD-482', 'CAD-486']);
      expect(rowOf(store, 'CAD-482')?.childrenFailed).toBe(false);
    });

    it('offers Retry, not an empty parent, when the parent is not found again after the recheck', async () => {
      const store: InstanceType<typeof ListRowsStore> = await refreshWith(new NotFoundRouteError());

      expect(page).toHaveBeenCalledTimes(3);
      expect(subtasks).toHaveBeenCalledTimes(3);
      expect(store.rows().map((row: ListRow) => row.task.key)).toEqual(['CAD-482']);
      expect(rowOf(store, 'CAD-482')?.childrenFailed).toBe(true);
    });

    it('keeps the subtasks with Retry through a temporary failure', async () => {
      const store: InstanceType<typeof ListRowsStore> = await refreshWith(
        new UnavailableRouteError(503, 'req-1'),
      );

      expect(subtasks).toHaveBeenCalledTimes(2);
      expect(store.rows().map((row: ListRow) => row.task.key)).toEqual(['CAD-482', 'CAD-486']);
      expect(rowOf(store, 'CAD-482')?.childrenFailed).toBe(true);
      expect(page).toHaveBeenCalledTimes(2);
    });
  });

  it('discards a late child response after closing and reopening a parent', async () => {
    let resolveFirst: (tasks: readonly TaskSummary[]) => void = () => undefined;
    page.mockResolvedValue(pageOf([{ ...cad482, subtasks: { closed: 0, total: 1 } }]));
    subtasks
      .mockReturnValueOnce(new Promise((resolve) => (resolveFirst = resolve)))
      .mockResolvedValueOnce([task('CAD-new', 'todo', { parentKey: 'CAD-482' })]);
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();
    store.toggleSubtasks('CAD-482');
    await settle();
    store.toggleSubtasks('CAD-482');
    await settle();
    store.toggleSubtasks('CAD-482');
    await settle();
    resolveFirst([task('CAD-old', 'todo', { parentKey: 'CAD-482' })]);
    await settle();
    expect(store.rows().map((row: ListRow) => row.task.key)).toEqual(['CAD-482', 'CAD-new']);
    expect(subtasks).toHaveBeenCalledTimes(2);
  });

  it('sums the group counts and tells whether the tasks read have subtasks', async () => {
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    expect(store.summary()).toEqual({ visibleCount: null, hasSubtasks: null });
    await settle();

    expect(store.summary()).toEqual({ visibleCount: 1, hasSubtasks: false });

    page.mockResolvedValue(pageOf([{ ...cad482, subtasks: { closed: 0, total: 1 } }]));
    store.reload();
    await settle();

    expect(store.summary()).toEqual({ visibleCount: 1, hasSubtasks: true });
  });

  it('leaves the visible count unknown when grouped by assignee', async () => {
    groups.mockResolvedValue([
      { value: 'a', count: 1 },
      { value: 'b', count: 1 },
    ]);
    const store: InstanceType<typeof ListRowsStore> = setup({
      ...flat,
      groupQuery: { groupBy: 'assignee', query },
    });
    await settle();

    expect(store.summary().visibleCount).toBeNull();
  });

  it('uses each assignee group page order for tasks with multiple assignees', async () => {
    const shared: TaskSummary = task('CAD-shared', 'todo', { assigneeIds: ['a', 'b'] });
    const other: TaskSummary = task('CAD-other', 'todo', { assigneeIds: ['b'] });
    groups.mockResolvedValue([
      { value: 'a', count: 1 },
      { value: 'b', count: 2 },
    ]);
    page.mockImplementation((_list, _query, group) =>
      Promise.resolve(pageOf(group?.value === 'a' ? [shared] : [other, shared])),
    );
    const store: InstanceType<typeof ListRowsStore> = setup({
      ...flat,
      groupQuery: { groupBy: 'assignee', query },
    });
    await settle();
    expect(store.rows().map((row: ListRow) => row.id)).toEqual([
      'a/CAD-shared',
      'b/CAD-other',
      'b/CAD-shared',
    ]);
  });

  it('shows a bulk status at once, files the row 460 ms later and reads the rows again', async () => {
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();
    const reads: number = page.mock.calls.length;

    const done: Promise<TaskBulkOutcome> = store.act([cad482], { type: 'status', status: 'done' });

    expect(rowOf(store, 'CAD-482')).toMatchObject({ status: 'done', group: 'todo' });
    expect(bulk).toHaveBeenCalledWith(
      [{ taskKey: 'CAD-482', version: 3 }],
      { type: 'status', status: 'done' },
      expect.any(Function),
    );
    await vi.advanceTimersByTimeAsync(460);
    expect(rowOf(store, 'CAD-482')).toMatchObject({ status: 'done', group: 'done' });
    await done;
    await settle();
    expect(page.mock.calls.length).toBeGreaterThan(reads);
  });

  it('brings the confirmed values back when a bulk action is refused', async () => {
    bulk.mockResolvedValueOnce({
      affected: 0,
      done: [],
      failed: [{ taskKey: 'CAD-482', version: 3 }],
      unknown: [],
      notSent: [],
    });
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();

    const refused: Promise<TaskBulkOutcome> = store.act([cad482], {
      type: 'priority',
      priority: 'urgente',
    });
    expect(rowOf(store, 'CAD-482')?.task.priority).toBe('urgente');
    await refused;

    expect(rowOf(store, 'CAD-482')?.task.priority).toBe('haute');
  });

  it('hides a deleted row at once and shows it again when the deletion is refused', async () => {
    let answer: (outcome: TaskBulkOutcome) => void = () => undefined;
    bulk.mockReturnValueOnce(
      new Promise<TaskBulkOutcome>((resolve) => {
        answer = resolve;
      }),
    );
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();

    const deleted: Promise<TaskBulkOutcome> = store.act([cad482], { type: 'trash' });
    expect(rowOf(store, 'CAD-482')).toBeUndefined();
    answer({ affected: 0, done: [], failed: [], unknown: [], notSent: [{ taskKey: 'CAD-482' }] });
    await deleted;

    expect(rowOf(store, 'CAD-482')).toBeDefined();
  });

  it('only offers subtask creation within the known depth in separate mode', async () => {
    page.mockResolvedValue(
      pageOf([
        task('CAD-root', 'todo'),
        task('CAD-child', 'todo', { parentKey: 'CAD-root' }),
        task('CAD-grandchild', 'todo', { parentKey: 'CAD-child' }),
        task('CAD-unknown', 'todo', { parentKey: 'CAD-missing' }),
        task('CAD-full', 'todo', { subtasks: { closed: 0, total: 25 } }),
      ]),
    );
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    store.useSubtasks('separate');
    await settle();
    expect(store.rows().map((row: ListRow) => [row.task.key, row.canAddSubtask])).toEqual([
      ['CAD-root', true],
      ['CAD-child', true],
      ['CAD-grandchild', false],
      ['CAD-unknown', false],
      ['CAD-full', false],
    ]);
  });
  /**
   * Function deferred
   *
   * @description
   * Makes the next bulk call wait until its answer is given.
   *
   * @returns {(outcome: TaskBulkOutcome) => void} Gives the answer.
   */
  function deferred(): (outcome: TaskBulkOutcome) => void {
    let answer: (outcome: TaskBulkOutcome) => void = () => undefined;
    bulk.mockReturnValueOnce(
      new Promise<TaskBulkOutcome>((resolve) => {
        answer = resolve;
      }),
    );
    return (outcome: TaskBulkOutcome): void => {
      answer(outcome);
    };
  }

  /**
   * Function applied
   *
   * @description
   * A bulk answer that applied CAD-482 at a version.
   *
   * @param {number} version - The returned version.
   * @returns {TaskBulkOutcome} The answer.
   */
  function applied(version: number): TaskBulkOutcome {
    return {
      affected: 1,
      done: [{ taskKey: 'CAD-482', version, newTaskKey: null, trashEntryId: null }],
      failed: [],
      unknown: [],
      notSent: [],
    };
  }

  it('sends a second action on a task once the first is answered, at the version it returned', async () => {
    const answer: (outcome: TaskBulkOutcome) => void = deferred();
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();

    const first: Promise<ListActOutcome> = store.act([cad482], { type: 'status', status: 'done' });
    const second: Promise<ListActOutcome> = store.act([cad482], {
      type: 'priority',
      priority: 'urgente',
    });
    expect(bulk).toHaveBeenCalledOnce();
    expect(rowOf(store, 'CAD-482')).toMatchObject({ status: 'done' });
    expect(rowOf(store, 'CAD-482')?.task.priority).toBe('urgente');

    answer(applied(4));
    await first;
    await second;

    expect(bulk).toHaveBeenLastCalledWith(
      [{ taskKey: 'CAD-482', version: 4 }],
      { type: 'priority', priority: 'urgente' },
      expect.any(Function),
    );
  });

  it('sends only the latest of status changes that wait for the same task', async () => {
    const answer: (outcome: TaskBulkOutcome) => void = deferred();
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();

    const first: Promise<ListActOutcome> = store.act([cad482], {
      type: 'status',
      status: 'progress',
    });
    const replaced: Promise<ListActOutcome> = store.act([cad482], {
      type: 'status',
      status: 'review',
    });
    const latest: Promise<ListActOutcome> = store.act([cad482], {
      type: 'status',
      status: 'done',
    });
    expect(rowOf(store, 'CAD-482')).toMatchObject({ status: 'done' });
    answer(applied(4));
    await first;

    await expect(replaced).resolves.toMatchObject({ done: [], failed: [], notSent: [] });
    await latest;
    expect(bulk).toHaveBeenCalledTimes(2);
    expect(bulk).toHaveBeenLastCalledWith(
      [{ taskKey: 'CAD-482', version: 4 }],
      { type: 'status', status: 'done' },
      expect.any(Function),
    );
  });

  it('rolls back only the change of the refused action when actions overlap', async () => {
    const answer: (outcome: TaskBulkOutcome) => void = deferred();
    const store: InstanceType<typeof ListRowsStore> = setup(byStatus);
    await settle();

    const refused: Promise<ListActOutcome> = store.act([cad482], {
      type: 'priority',
      priority: 'urgente',
    });
    const later: Promise<ListActOutcome> = store.act([cad482], { type: 'status', status: 'done' });
    answer({
      affected: 0,
      done: [],
      failed: [{ taskKey: 'CAD-482', version: 3 }],
      unknown: [],
      notSent: [],
    });
    await refused;

    expect(rowOf(store, 'CAD-482')?.task.priority).toBe('haute');
    expect(rowOf(store, 'CAD-482')).toMatchObject({ status: 'done' });
    await later;
    expect(bulk).toHaveBeenLastCalledWith(
      [{ taskKey: 'CAD-482', version: 3 }],
      { type: 'status', status: 'done' },
      expect.any(Function),
    );
  });

  it('keeps a confirmed change over an older read and lets a read at its version replace it', async () => {
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();
    bulk.mockResolvedValueOnce(applied(4));
    page.mockResolvedValue(pageOf([cad482]));

    await store.act([cad482], { type: 'priority', priority: 'urgente' });
    await settle();
    expect(rowOf(store, 'CAD-482')?.task.priority).toBe('urgente');

    page.mockResolvedValue(pageOf([{ ...cad482, priority: 'basse', version: 4 }]));
    store.reload();
    await settle();
    expect(rowOf(store, 'CAD-482')?.task.priority).toBe('basse');
  });

  it('records the cancellation note so the next change can put it back', async () => {
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();
    bulk.mockResolvedValueOnce(applied(4)).mockResolvedValueOnce(applied(5));

    await store.act([cad482], {
      type: 'status',
      status: 'cancelled',
      cancelReason: 'duplicate',
      cancelNote: 'Replaced by CAD-490',
    });
    const reopened: ListActOutcome = await store.act([cad482], { type: 'status', status: 'todo' });

    expect(reopened.before['CAD-482']).toMatchObject({
      status: 'cancelled',
      cancelReason: 'duplicate',
      cancelNote: 'Replaced by CAD-490',
      version: 4,
    });
  });

  it('skips an Undo of a change a newer change of the task followed', async () => {
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();
    bulk.mockResolvedValueOnce(applied(4)).mockResolvedValueOnce(applied(5));

    const first: ListActOutcome = await store.act([cad482], {
      type: 'priority',
      priority: 'urgente',
    });
    await store.act([cad482], { type: 'priority', priority: 'basse' });
    await settle();
    const calls: number = bulk.mock.calls.length;
    const undone: ListActOutcome = await store.act(
      [first.before['CAD-482'] ?? cad482],
      { type: 'priority', priority: 'haute' },
      first.after,
    );
    await settle();

    expect(first.after).toEqual({ 'CAD-482': 4 });
    expect(bulk.mock.calls.length).toBe(calls);
    expect(undone.changed).toEqual([{ taskKey: 'CAD-482', version: 5 }]);
    expect(undone.done).toEqual([]);
    expect(rowOf(store, 'CAD-482')?.task.priority).toBe('basse');
  });

  it('skips an Undo once a read shows a newer version of the task', async () => {
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();
    bulk.mockResolvedValueOnce(applied(4));
    const first: ListActOutcome = await store.act([cad482], {
      type: 'priority',
      priority: 'urgente',
    });
    page.mockResolvedValue(pageOf([{ ...cad482, priority: 'moyenne', version: 5 }]));
    store.reload();
    await settle();
    const calls: number = bulk.mock.calls.length;

    const undone: ListActOutcome = await store.act(
      [first.before['CAD-482'] ?? cad482],
      { type: 'priority', priority: 'haute' },
      first.after,
    );

    expect(bulk.mock.calls.length).toBe(calls);
    expect(undone.changed).toEqual([{ taskKey: 'CAD-482', version: 5 }]);
    expect(rowOf(store, 'CAD-482')?.task.priority).toBe('moyenne');
  });

  it('sends an Undo at the version its action produced while the task kept it', async () => {
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();
    bulk.mockResolvedValueOnce(applied(4)).mockResolvedValueOnce(applied(5));
    const first: ListActOutcome = await store.act([cad482], {
      type: 'priority',
      priority: 'urgente',
    });

    const undone: ListActOutcome = await store.act(
      [first.before['CAD-482'] ?? cad482],
      { type: 'priority', priority: 'haute' },
      first.after,
    );

    expect(bulk).toHaveBeenLastCalledWith(
      [{ taskKey: 'CAD-482', version: 4 }],
      { type: 'priority', priority: 'haute' },
      expect.any(Function),
    );
    expect(undone.changed).toEqual([]);
    expect(undone.after).toEqual({ 'CAD-482': 5 });
  });

  it('skips an Undo when the change it follows is answered after the click', async () => {
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();
    bulk.mockResolvedValueOnce(applied(4));
    const first: ListActOutcome = await store.act([cad482], {
      type: 'priority',
      priority: 'urgente',
    });
    let answer: (outcome: TaskBulkOutcome) => void = () => undefined;
    bulk.mockReturnValueOnce(
      new Promise<TaskBulkOutcome>((resolve) => {
        answer = resolve;
      }),
    );
    const second: Promise<ListActOutcome> = store.act([cad482], {
      type: 'priority',
      priority: 'basse',
    });
    const undone: Promise<ListActOutcome> = store.act(
      [first.before['CAD-482'] ?? cad482],
      { type: 'priority', priority: 'haute' },
      first.after,
    );
    await settle();
    const calls: number = bulk.mock.calls.length;
    answer(applied(5));
    await second;

    expect((await undone).changed).toEqual([{ taskKey: 'CAD-482', version: 5 }]);
    expect(bulk.mock.calls.length).toBe(calls);
    expect(rowOf(store, 'CAD-482')?.task.priority).toBe('basse');
  });

  it('restores at most four trash entries at a time', async () => {
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();
    const { restore }: { restore: Mock<TaskActionsApi['restore']> } = TestBed.inject(
      TaskActionsApi,
    ) as unknown as { restore: Mock<TaskActionsApi['restore']> };
    let inFlight: number = 0;
    let peak: number = 0;
    restore.mockImplementation(async (): Promise<void> => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await Promise.resolve();
      inFlight--;
    });

    await expect(store.restore(['t-1', 't-2', 't-3', 't-4', 't-5', 't-6'])).resolves.toBe(true);
    expect(peak).toBe(4);
    expect(restore).toHaveBeenCalledTimes(6);
  });

  it('sends no queued restore once the view is gone', async () => {
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();
    const { restore }: { restore: Mock<TaskActionsApi['restore']> } = TestBed.inject(
      TaskActionsApi,
    ) as unknown as { restore: Mock<TaskActionsApi['restore']> };
    const releases: (() => void)[] = [];
    restore.mockImplementation(
      (): Promise<void> =>
        new Promise<void>((resolve: () => void) => {
          releases.push(resolve);
        }),
    );

    const restored: Promise<boolean> = store.restore(['t-1', 't-2', 't-3', 't-4', 't-5', 't-6']);
    await Promise.resolve();
    expect(restore).toHaveBeenCalledTimes(4);
    TestBed.resetTestingModule();
    for (const release of releases) release();

    await expect(restored).resolves.toBe(false);
    expect(restore).toHaveBeenCalledTimes(4);
  });

  it('sends no queued restore once the route store moved to another list', async () => {
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();
    const { restore }: { restore: Mock<TaskActionsApi['restore']> } = TestBed.inject(
      TaskActionsApi,
    ) as unknown as { restore: Mock<TaskActionsApi['restore']> };
    const releases: (() => void)[] = [];
    restore.mockImplementation(
      (): Promise<void> =>
        new Promise<void>((resolve: () => void) => {
          releases.push(resolve);
        }),
    );

    const restored: Promise<boolean> = store.restore(['t-1', 't-2', 't-3', 't-4', 't-5', 't-6']);
    await Promise.resolve();
    expect(restore).toHaveBeenCalledTimes(4);
    store.load({ ...flat, listId: 'another-list' });
    TestBed.tick();
    for (const release of releases) release();

    await expect(restored).resolves.toBe(false);
    expect(restore).toHaveBeenCalledTimes(4);
  });

  it('sends no queued restore after leaving its list and coming back', async () => {
    const store: InstanceType<typeof ListRowsStore> = setup(flat);
    await settle();
    const { restore }: { restore: Mock<TaskActionsApi['restore']> } = TestBed.inject(
      TaskActionsApi,
    ) as unknown as { restore: Mock<TaskActionsApi['restore']> };
    const releases: (() => void)[] = [];
    restore.mockImplementation(
      (): Promise<void> =>
        new Promise<void>((resolve: () => void) => {
          releases.push(resolve);
        }),
    );

    const restored: Promise<boolean> = store.restore(['t-1', 't-2', 't-3', 't-4', 't-5', 't-6']);
    await Promise.resolve();
    store.load({ ...flat, listId: 'another-list' });
    TestBed.tick();
    store.load(flat);
    TestBed.tick();
    for (const release of releases) release();

    await expect(restored).resolves.toBe(false);
    expect(restore).toHaveBeenCalledTimes(4);
  });
});
