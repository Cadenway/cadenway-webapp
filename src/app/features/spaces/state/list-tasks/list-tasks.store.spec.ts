import { type Signal, signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { StatusKey } from '@cadenway/contracts';
import { CwToastService } from '@cadenway/ui/components/toast';
import { of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { type RealtimeChange, RealtimeConnection } from '@core/realtime';
import {
  type CreatedTask,
  TaskActionsApi,
  type TaskBulkAction,
  type TaskBulkOutcome,
  TaskCreate,
  TaskDetailOpener,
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

import {
  ListTasksApi,
  type TaskReadBack,
} from '../../data-access/services/list-tasks-api/list-tasks-api.service';
import type { ListTaskPage } from '../../models/list-rows/list-rows.interface';
import type { ListTaskItem, ListTasksRead } from '../../models/list-tasks/list-tasks.interface';
import type { ListTaskQuery } from '../../models/list-view-config/list-view-config.interface';
import type {
  TaskFieldWriteResult,
  ViewTaskOutcome,
} from '../../models/view-task-write/view-task-write.interface';
import { SUBTASK_READ_TIMEOUT_MS } from '../subtask-reads/subtask-reads.feature';
import {
  READ_BACK_TIMEOUT_MS,
  RECONCILE_DELAY_MS,
  RESEND_DELAYS_MS,
} from '../view-task-writes/view-task-writes.feature';
import {
  LIST_TASKS_CAP,
  LIST_TASKS_PAGE_SIZE,
  ListTasksStore,
  refreshWindowOf,
} from './list-tasks.store';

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
 * Constant cad482
 *
 * @description
 * CAD-482, `Redesign the SSO sign-in screen`, to do, from 23 to 27 November.
 *
 * @type {TaskSummary}
 */
const cad482: TaskSummary = task('CAD-482', {
  name: 'Redesign the SSO sign-in screen',
  start: '2026-11-23',
  due: '2026-11-27',
});

/**
 * Constant query
 *
 * @description
 * The default query of the views.
 *
 * @type {ListTaskQuery}
 */
const query: ListTaskQuery = { level: 'roots', sort: 'manual' };

/**
 * Constant sprint
 *
 * @description
 * Every task of Sprint 14.
 *
 * @type {ListTasksRead}
 */
const sprint: ListTasksRead = { listId: 'sprint-14', query };

/**
 * Function pageOf
 *
 * @description
 * A page of tasks.
 *
 * @param {readonly TaskSummary[]} items - The tasks.
 * @param {string | null} [nextCursor] - The next cursor.
 * @param {number} [total] - Tasks the query matches.
 * @returns {ListTaskPage} The page.
 */
function pageOf(
  items: readonly TaskSummary[],
  nextCursor: string | null = null,
  total: number = items.length,
): ListTaskPage {
  return { items, nextCursor, total };
}

/**
 * Function done
 *
 * @description
 * A bulk answer that applied CAD-482 at a version.
 *
 * @param {number} version - The returned version.
 * @returns {TaskBulkOutcome} The answer.
 */
function done(version: number): TaskBulkOutcome {
  return {
    affected: 1,
    done: [{ taskKey: 'CAD-482', version, newTaskKey: null, trashEntryId: null }],
    failed: [],
    unknown: [],
    notSent: [],
  };
}

/**
 * Function readBackOf
 *
 * @description
 * A task as a single read of it answers, without an estimate or custom fields.
 *
 * @param {TaskSummary} read - The task.
 * @returns {TaskReadBack} The read.
 */
function readBackOf(read: TaskSummary): TaskReadBack {
  return { task: read, estimateMinutes: null, cancelNote: null, customFieldValues: {} };
}

/**
 * Function resendsWait
 *
 * @description
 * Milliseconds until a given number of resends of a write without a certain outcome left.
 *
 * @param {number} count - Resends to wait for, all of them by default.
 * @returns {number} The total wait.
 */
function resendsWait(count: number = RESEND_DELAYS_MS.length): number {
  return RESEND_DELAYS_MS.slice(0, count).reduce((sum: number, ms: number) => sum + ms, 0);
}

/**
 * Constant lost
 *
 * @description
 * A bulk answer without a certain outcome for CAD-482 at version 3.
 *
 * @type {TaskBulkOutcome}
 */
const lost: TaskBulkOutcome = {
  affected: 0,
  done: [],
  failed: [],
  unknown: [{ taskKey: 'CAD-482', version: 3 }],
  notSent: [],
};

describe('ListTasksStore', () => {
  let page: Mock<ListTasksApi['page']>;
  let update: Mock<ListTasksApi['update']>;
  let setLabel: Mock<ListTasksApi['setLabel']>;
  let readBack: Mock<ListTasksApi['readBack']>;
  let subtasks: Mock<ListTasksApi['subtasks']>;
  let bulk: Mock<TaskActionsApi['bulk']>;
  let notices: Subject<RealtimeChange>;
  let detailClosings: Subject<string>;
  let created: Subject<CreatedTask>;
  let organization: WritableSignal<{ id: string; slug: string }>;

  /**
   * Function setup
   *
   * @description
   * Provides the store with the task stores, the faked data access, toasts and realtime.
   *
   * @param {ListTasksRead | Signal<ListTasksRead>} read - What it reads.
   * @returns {InstanceType<typeof ListTasksStore>} The store, loading.
   */
  function setup(read: ListTasksRead | Signal<ListTasksRead>): InstanceType<typeof ListTasksStore> {
    TestBed.configureTestingModule({
      providers: [
        TaskStatusChangesStore,
        ListTasksStore,
        {
          provide: ListTasksApi,
          useValue: { page, update, setLabel, readBack, groups: vi.fn(), subtasks },
        },
        {
          provide: TaskApi,
          useValue: {
            changeStatus: (key: string, version: number, status: StatusKey) =>
              of({ ...cad482, status, version: version + 1 }),
            read: vi.fn(),
          },
        },
        { provide: TaskActionsApi, useValue: { bulk, remind: vi.fn(), restore: vi.fn() } },
        {
          provide: CwToastService,
          useValue: { show: vi.fn(), error: vi.fn(), warning: vi.fn(), dismiss: vi.fn() },
        },
        { provide: RealtimeConnection, useValue: { watch: () => notices.asObservable() } },
        {
          provide: TaskDetailOpener,
          useValue: { closed: detailClosings.asObservable(), changed: new Subject<string>() },
        },
        { provide: TaskCreate, useValue: { created: created.asObservable() } },
        {
          provide: WORKSPACE_CONTEXT,
          useValue: { organization, user: () => ({ id: 'u-camille' }) },
        },
      ],
    });
    const store: InstanceType<typeof ListTasksStore> = TestBed.inject(ListTasksStore);
    store.load(read);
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
   * Function itemOf
   *
   * @description
   * The item of a task.
   *
   * @param {InstanceType<typeof ListTasksStore>} store - The store.
   * @param {string} key - Task key.
   * @returns {ListTaskItem | undefined} The item.
   */
  function itemOf(
    store: InstanceType<typeof ListTasksStore>,
    key: string,
  ): ListTaskItem | undefined {
    return store.items().find((item: ListTaskItem): boolean => item.task.key === key);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    notices = new Subject<RealtimeChange>();
    detailClosings = new Subject<string>();
    created = new Subject<CreatedTask>();
    organization = signal({ id: 'org-atelier-nord', slug: 'atelier-nord' });
    page = vi.fn<ListTasksApi['page']>(() => Promise.resolve(pageOf([cad482])));
    update = vi.fn<ListTasksApi['update']>(() =>
      Promise.resolve<TaskFieldWriteResult>({ kind: 'done', version: 4 }),
    );
    setLabel = vi.fn<ListTasksApi['setLabel']>(() =>
      Promise.resolve<TaskFieldWriteResult>({ kind: 'done', version: 4 }),
    );
    readBack = vi.fn<ListTasksApi['readBack']>(() => Promise.resolve(null));
    subtasks = vi.fn<ListTasksApi['subtasks']>(() => Promise.resolve([]));
    bulk = vi.fn<TaskActionsApi['bulk']>(() => Promise.resolve(done(4)));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads every page with the view query and the due window, its count left unknown', async () => {
    page
      .mockResolvedValueOnce(pageOf([cad482], 'p2', 2))
      .mockResolvedValueOnce(pageOf([task('CAD-483', { parentKey: 'CAD-482' })], null, 2));
    const store: InstanceType<typeof ListTasksStore> = setup({
      ...sprint,
      due: { from: '2026-10-26', to: '2026-12-06' },
    });
    expect(store.summary()).toEqual({ visibleCount: null, hasSubtasks: null });
    await settle();

    expect(page.mock.calls.map((call) => [call[3], call[4], call[6]])).toEqual([
      [null, LIST_TASKS_PAGE_SIZE, { from: '2026-10-26', to: '2026-12-06' }],
      ['p2', LIST_TASKS_PAGE_SIZE, { from: '2026-10-26', to: '2026-12-06' }],
    ]);
    expect(store.items().map((item: ListTaskItem) => item.task.key)).toEqual([
      'CAD-482',
      'CAD-483',
    ]);
    expect(store.summary()).toEqual({ visibleCount: null, hasSubtasks: true });
    expect(store.truncated()).toBe(false);
  });

  it("publishes the gateway's total without a due window", async () => {
    page.mockResolvedValueOnce(pageOf([cad482], null, 1));
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    expect(store.summary()).toEqual({ visibleCount: 1, hasSubtasks: false });
  });

  it('aborts the read a new query or due window of the same list supersedes', async () => {
    const signals: AbortSignal[] = [];
    page.mockImplementation((_listId, _query, _group, _cursor, _limit, abort) => {
      if (abort) signals.push(abort);
      return new Promise<ListTaskPage>(() => undefined);
    });
    const read: WritableSignal<ListTasksRead> = signal<ListTasksRead>(sprint);
    setup(read);
    await settle();

    read.set({ ...sprint, query: { ...query, search: 'SSO' } });
    await settle();
    read.set({
      ...sprint,
      query: { ...query, search: 'SSO' },
      due: { from: '2026-11-01', to: '2026-11-30' },
    });
    await settle();

    expect(signals.map((item: AbortSignal) => item.aborted)).toEqual([true, true, false]);
  });

  it('empties the tasks and forgets the writes when the list changes', async () => {
    let answer: (outcome: TaskBulkOutcome) => void = () => undefined;
    bulk.mockImplementationOnce(
      () =>
        new Promise<TaskBulkOutcome>((resolve: (outcome: TaskBulkOutcome) => void) => {
          answer = resolve;
        }),
    );
    const read: WritableSignal<ListTasksRead> = signal<ListTasksRead>(sprint);
    const store: InstanceType<typeof ListTasksStore> = setup(read);
    await settle();
    const first: Promise<ViewTaskOutcome> = store.act([cad482], {
      type: 'priority',
      priority: 'urgente',
    });
    const queued: Promise<ViewTaskOutcome> = store.update(cad482, { name: 'Sign-in' });
    let finish: (value: ListTaskPage) => void = () => undefined;
    page.mockImplementationOnce(
      () =>
        new Promise<ListTaskPage>((resolve: (value: ListTaskPage) => void) => {
          finish = resolve;
        }),
    );

    read.set({ listId: 'backlog', query });
    await settle();
    expect(store.items()).toEqual([]);

    answer(done(4));
    await first;
    const outcome: ViewTaskOutcome = await queued;
    expect(update).not.toHaveBeenCalled();
    expect(outcome.notSent).toEqual([{ taskKey: 'CAD-482', version: 3 }]);

    finish(pageOf([cad482]));
    await settle();
    expect(itemOf(store, 'CAD-482')?.task).toMatchObject({
      priority: 'haute',
      name: 'Redesign the SSO sign-in screen',
    });
  });

  it('queues a reload asked while a read runs and reads once it ends', async () => {
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();
    let finish: (value: ListTaskPage) => void = () => undefined;
    page.mockImplementationOnce(
      () =>
        new Promise<ListTaskPage>((resolve: (value: ListTaskPage) => void) => {
          finish = resolve;
        }),
    );
    store.reload();
    await settle();
    expect(page).toHaveBeenCalledTimes(2);

    store.reload();
    await settle();
    expect(page).toHaveBeenCalledTimes(2);

    finish(pageOf([cad482]));
    await settle();
    expect(page).toHaveBeenCalledTimes(3);
  });

  it('widens the refresh window of a large read', async () => {
    expect(refreshWindowOf(1, false)).toBe(1000);
    expect(refreshWindowOf(3, false)).toBe(1000);
    expect(refreshWindowOf(6, false)).toBe(2000);
    expect(refreshWindowOf(40, false)).toBe(5000);
    expect(refreshWindowOf(2, true)).toBe(5000);

    let read: number = 0;
    page.mockImplementation(() => {
      read++;
      return Promise.resolve(
        pageOf([task(`CAD-${read.toString()}`)], read % 6 === 0 ? null : 'more', 6),
      );
    });
    setup(sprint);
    await settle();
    expect(page).toHaveBeenCalledTimes(6);

    notices.next({
      id: 'n1',
      type: 'list.tasks-changed.v1',
      at: '',
      data: { listId: 'sprint-14' },
    });
    await vi.advanceTimersByTimeAsync(1000);
    await settle();
    expect(page).toHaveBeenCalledTimes(6);
    await vi.advanceTimersByTimeAsync(1000);
    await settle();
    expect(page).toHaveBeenCalledTimes(12);
  });

  it('reads the followed subtasks four at a time, once each, then once per refresh window', async () => {
    const parents: readonly TaskSummary[] = Array.from(
      { length: 10 },
      (_: unknown, index: number) =>
        task(`CAD-${String(500 + index)}`, { subtasks: { closed: 0, total: 1 } }),
    );
    page.mockResolvedValue(pageOf([...parents, task('CAD-600')]));
    let inFlight: number = 0;
    let most: number = 0;
    subtasks.mockImplementation((taskKey: string): Promise<readonly TaskSummary[]> => {
      inFlight++;
      most = Math.max(most, inFlight);
      return new Promise<readonly TaskSummary[]>((resolve) => {
        setTimeout(() => {
          inFlight--;
          resolve([task(`${taskKey}-1`, { parentKey: taskKey, name: `Step of ${taskKey}` })]);
        }, 10);
      });
    });
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    const followed: WritableSignal<readonly string[]> = signal<readonly string[]>([]);
    TestBed.runInInjectionContext(() => {
      store.followSubtasks(followed);
    });
    await settle();
    expect(subtasks).not.toHaveBeenCalled();

    followed.set(parents.map((parent: TaskSummary): string => parent.key));
    await settle();
    expect(subtasks).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(100);
    await settle();
    expect(subtasks).toHaveBeenCalledTimes(10);
    expect(most).toBe(4);
    expect(subtasks.mock.calls.map((call) => call[0])).toEqual(
      parents.map((parent: TaskSummary): string => parent.key),
    );
    expect(store.subtasks()['CAD-500']?.status).toBe('loaded');
    expect(
      store
        .subtasks()
        ['CAD-500']?.items.map((item: ListTaskItem) => [item.task.key, item.task.parentKey]),
    ).toEqual([['CAD-500-1', 'CAD-500']]);
    expect(store.taskOf('CAD-500-1')?.name).toBe('Step of CAD-500');

    for (let notice: number = 0; notice < 5; notice++) {
      notices.next({ id: `n${String(notice)}`, type: 'task.updated.v1', at: '', data: {} });
    }
    await vi.advanceTimersByTimeAsync(1000);
    await settle();
    await vi.advanceTimersByTimeAsync(100);
    await settle();
    expect(page).toHaveBeenCalledTimes(2);
    expect(subtasks).toHaveBeenCalledTimes(20);
    expect(most).toBe(4);

    followed.set(['CAD-500']);
    await settle();
    expect(Object.keys(store.subtasks())).toEqual(['CAD-500']);
    expect(store.taskOf('CAD-501-1')).toBeUndefined();
  });

  it('keeps the subtasks last read after a failed read and reads them again on Retry', async () => {
    page.mockResolvedValue(pageOf([task('CAD-482', { subtasks: { closed: 0, total: 1 } })]));
    subtasks.mockRejectedValueOnce(new Error('unavailable'));
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();
    TestBed.runInInjectionContext(() => {
      store.followSubtasks(['CAD-482']);
    });
    await settle();
    expect(store.subtasks()['CAD-482']).toEqual({ status: 'failed', items: [] });

    subtasks.mockResolvedValueOnce([task('CAD-486', { parentKey: 'CAD-482' })]);
    store.retrySubtasks('CAD-482');
    await settle();
    expect(subtasks).toHaveBeenCalledTimes(2);
    expect(store.subtasks()['CAD-482']?.items.map((item: ListTaskItem) => item.task.key)).toEqual([
      'CAD-486',
    ]);
  });

  describe('a subtask deleted through a read back', () => {
    const parent: TaskSummary = task('CAD-482', { subtasks: { closed: 0, total: 1 } });
    const child: TaskSummary = task('CAD-486', { parentKey: 'CAD-482' });

    /**
     * Function shownChildren
     *
     * @description
     * The keys of the subtasks shown under CAD-482.
     *
     * @param {InstanceType<typeof ListTasksStore>} store - The store.
     * @returns {readonly string[] | undefined} The keys.
     */
    function shownChildren(
      store: InstanceType<typeof ListTasksStore>,
    ): readonly string[] | undefined {
      return store.subtasks()['CAD-482']?.items.map((item: ListTaskItem) => item.task.key);
    }

    /**
     * Function trashChild
     *
     * @description
     * Follows CAD-482, reads its subtask, then deletes it with a lost answer that a read back
     * finds in the trash; the read back settles it and reads the view's tasks again.
     *
     * @returns {Promise<InstanceType<typeof ListTasksStore>>} The store, once settled.
     */
    async function trashChild(): Promise<InstanceType<typeof ListTasksStore>> {
      page.mockResolvedValue(pageOf([parent]));
      subtasks.mockResolvedValueOnce([child]);
      bulk.mockResolvedValueOnce({ ...lost, unknown: [{ taskKey: 'CAD-486', version: 3 }] });
      readBack.mockResolvedValue('trashed');
      const store: InstanceType<typeof ListTasksStore> = setup(sprint);
      await settle();
      TestBed.runInInjectionContext(() => {
        store.followSubtasks(['CAD-482']);
      });
      await settle();
      expect(shownChildren(store)).toEqual(['CAD-486']);

      const outcome: ViewTaskOutcome = await store.act([child], { type: 'trash' });
      expect(outcome.unknown).toEqual([{ taskKey: 'CAD-486', version: 3 }]);
      expect(shownChildren(store)).toEqual([]);
      return store;
    }

    it('stays hidden after a read of the tasks whose subtask refresh fails', async () => {
      const store: InstanceType<typeof ListTasksStore> = await trashChild();
      subtasks.mockRejectedValueOnce(new Error('unavailable'));

      await vi.advanceTimersByTimeAsync(RECONCILE_DELAY_MS);
      await settle();
      expect(readBack).toHaveBeenCalledWith('CAD-486', expect.any(AbortSignal));
      expect(page).toHaveBeenCalledTimes(2);
      expect(subtasks).toHaveBeenCalledTimes(2);
      expect(store.subtasks()['CAD-482']?.status).toBe('failed');
      expect(shownChildren(store)).toEqual([]);
    });

    it('stays hidden until a delayed subtask refresh lands without it', async () => {
      let finish: (tasks: readonly TaskSummary[]) => void = () => undefined;
      const store: InstanceType<typeof ListTasksStore> = await trashChild();
      subtasks.mockImplementationOnce(
        () =>
          new Promise<readonly TaskSummary[]>((resolve) => {
            finish = resolve;
          }),
      );

      await vi.advanceTimersByTimeAsync(RECONCILE_DELAY_MS);
      await settle();
      expect(page).toHaveBeenCalledTimes(2);
      expect(subtasks).toHaveBeenCalledTimes(2);
      expect(store.subtasks()['CAD-482']?.status).toBe('loading');
      expect(shownChildren(store)).toEqual([]);

      finish([]);
      await settle();
      expect(store.subtasks()['CAD-482']?.status).toBe('loaded');
      expect(shownChildren(store)).toEqual([]);
    });
  });

  describe('a write on a followed subtask', () => {
    const parent: TaskSummary = task('CAD-482', { subtasks: { closed: 0, total: 1 } });
    const child: TaskSummary = task('CAD-486', { parentKey: 'CAD-482', priority: 'haute' });

    /**
     * Function prioritizeChild
     *
     * @description
     * Follows CAD-482, reads its subtask, then sets the subtask's priority to `urgente`, the
     * gateway confirming it at a version or without one; later subtask reads answer `read`.
     *
     * @param {number | null} version - The version the gateway returns.
     * @param {() => Promise<readonly TaskSummary[]>} read - The later subtask reads.
     * @returns {Promise<InstanceType<typeof ListTasksStore>>} The store, once settled.
     */
    async function prioritizeChild(
      version: number | null,
      read: () => Promise<readonly TaskSummary[]>,
    ): Promise<InstanceType<typeof ListTasksStore>> {
      page.mockResolvedValue(pageOf([parent]));
      subtasks.mockResolvedValueOnce([child]).mockImplementation(read);
      bulk.mockResolvedValueOnce({
        affected: 1,
        done: [{ taskKey: 'CAD-486', version, newTaskKey: null, trashEntryId: null }],
        failed: [],
        unknown: [],
        notSent: [],
      });
      const store: InstanceType<typeof ListTasksStore> = setup(sprint);
      await settle();
      TestBed.runInInjectionContext(() => {
        store.followSubtasks(['CAD-482']);
      });
      await settle();
      await store.act([child], { type: 'priority', priority: 'urgente' });
      await settle();
      return store;
    }

    /**
     * Function childPriority
     *
     * @description
     * The priority CAD-486 shows under CAD-482.
     *
     * @param {InstanceType<typeof ListTasksStore>} store - The store.
     * @returns {string | undefined} The priority.
     */
    function childPriority(store: InstanceType<typeof ListTasksStore>): string | undefined {
      return store
        .subtasks()
        ['CAD-482']?.items.find((item: ListTaskItem): boolean => item.task.key === 'CAD-486')?.task
        .priority;
    }

    it('confirmed without a version gives way to the subtask refresh that read it again', async () => {
      const store: InstanceType<typeof ListTasksStore> = await prioritizeChild(null, () =>
        Promise.resolve([{ ...child, priority: 'basse', version: 5 }]),
      );

      expect(page).toHaveBeenCalledTimes(2);
      expect(subtasks).toHaveBeenCalledTimes(2);
      expect(store.subtasks()['CAD-482']?.status).toBe('loaded');
      expect(childPriority(store)).toBe('basse');
    });

    it('confirmed without a version gives way to the Retry that read it again after a failed read', async () => {
      const store: InstanceType<typeof ListTasksStore> = await prioritizeChild(null, () =>
        Promise.reject(new Error('unavailable')),
      );
      notices.next({ id: 'n1', type: 'task.updated.v1', at: '', data: {} });
      await vi.advanceTimersByTimeAsync(1000);
      await settle();
      expect(store.subtasks()['CAD-482']?.status).toBe('failed');
      expect(childPriority(store)).toBe('urgente');

      subtasks.mockResolvedValueOnce([{ ...child, priority: 'basse', version: 5 }]);
      store.retrySubtasks('CAD-482');
      await settle();
      expect(childPriority(store)).toBe('basse');
    });

    it('confirmed at a version gives way to the subtask read that reaches it', async () => {
      const store: InstanceType<typeof ListTasksStore> = await prioritizeChild(4, () =>
        Promise.resolve([{ ...child, priority: 'basse', version: 4 }]),
      );

      expect(page).toHaveBeenCalledTimes(2);
      expect(subtasks).toHaveBeenCalledTimes(2);
      expect(childPriority(store)).toBe('basse');
    });
  });

  it('keeps a subtask write without a version over a subtask read begun before it, after a fold and a read of the tasks', async () => {
    const parent: TaskSummary = task('CAD-482', { subtasks: { closed: 0, total: 1 } });
    const child: TaskSummary = task('CAD-486', { parentKey: 'CAD-482', priority: 'haute' });
    page.mockResolvedValue(pageOf([parent]));
    const answers: ((tasks: readonly TaskSummary[]) => void)[] = [];
    subtasks.mockResolvedValueOnce([child]).mockImplementation(
      () =>
        new Promise<readonly TaskSummary[]>((resolve) => {
          answers.push(resolve);
        }),
    );
    let confirm: (outcome: TaskBulkOutcome) => void = () => undefined;
    bulk.mockImplementationOnce(
      () =>
        new Promise<TaskBulkOutcome>((resolve) => {
          confirm = resolve;
        }),
    );
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();
    const followed: WritableSignal<readonly string[]> = signal<readonly string[]>(['CAD-482']);
    TestBed.runInInjectionContext(() => {
      store.followSubtasks(followed);
    });
    await settle();
    const written: Promise<ViewTaskOutcome> = store.act([child], {
      type: 'priority',
      priority: 'urgente',
    });
    await settle();

    followed.set([]);
    await settle();
    followed.set(['CAD-482']);
    await settle();
    expect(answers).toHaveLength(1);
    confirm({
      affected: 1,
      done: [{ taskKey: 'CAD-486', version: null, newTaskKey: null, trashEntryId: null }],
      failed: [],
      unknown: [],
      notSent: [],
    });
    await written;
    await settle();
    notices.next({ id: 'n1', type: 'task.updated.v1', at: '', data: {} });
    await vi.advanceTimersByTimeAsync(1000);
    await settle();
    expect(page.mock.calls.length).toBeGreaterThan(1);

    answers[0]([child]);
    await settle();
    const priority: () => string | undefined = () =>
      store
        .subtasks()
        ['CAD-482']?.items.find((item: ListTaskItem): boolean => item.task.key === 'CAD-486')?.task
        .priority;
    expect(priority()).toBe('urgente');

    expect(answers).toHaveLength(2);
    answers[1]([{ ...child, priority: 'basse', version: 5 }]);
    await settle();
    expect(priority()).toBe('basse');
  });

  describe('a refused subtask read', () => {
    const parent: TaskSummary = task('CAD-482', { subtasks: { closed: 0, total: 1 } });
    const child: TaskSummary = task('CAD-486', { parentKey: 'CAD-482' });

    /**
     * Function refreshWith
     *
     * @description
     * Follows CAD-482 and reads its subtask, then refreshes the tasks while the subtask read
     * fails with the given error; later subtask reads answer `then` when given, and the read of
     * the tasks after the refresh answers `recheck` when given.
     *
     * @param {Error} error - The failure of the subtask refresh.
     * @param {readonly TaskSummary[]} [then] - What later subtask reads answer.
     * @param {readonly TaskSummary[]} [recheck] - What the next read of the tasks answers.
     * @returns {Promise<InstanceType<typeof ListTasksStore>>} The store, once settled.
     */
    async function refreshWith(
      error: Error,
      then?: readonly TaskSummary[],
      recheck?: readonly TaskSummary[],
    ): Promise<InstanceType<typeof ListTasksStore>> {
      page.mockResolvedValue(pageOf([parent]));
      if (recheck) {
        page
          .mockResolvedValueOnce(pageOf([parent]))
          .mockResolvedValueOnce(pageOf([parent]))
          .mockResolvedValueOnce(pageOf([...recheck]));
      }
      subtasks.mockResolvedValueOnce([child]);
      if (then) subtasks.mockRejectedValueOnce(error).mockResolvedValue(then);
      else subtasks.mockRejectedValue(error);
      const store: InstanceType<typeof ListTasksStore> = setup(sprint);
      await settle();
      TestBed.runInInjectionContext(() => {
        store.followSubtasks(['CAD-482']);
      });
      await settle();
      expect(store.subtasks()['CAD-482']?.items.map((item: ListTaskItem) => item.task.key)).toEqual(
        ['CAD-486'],
      );
      notices.next({ id: 'n1', type: 'task.updated.v1', at: '', data: {} });
      await vi.advanceTimersByTimeAsync(1000);
      await settle();
      return store;
    }

    it('drops the subtasks on a 403, without Retry, and rechecks access with a read of the tasks', async () => {
      const store: InstanceType<typeof ListTasksStore> = await refreshWith(
        new UnavailableRouteError(403, 'req-1'),
      );

      expect(subtasks).toHaveBeenCalledTimes(2);
      expect(store.subtasks()['CAD-482']?.items ?? []).toEqual([]);
      expect(store.subtasks()['CAD-482']?.status).not.toBe('failed');
      expect(store.taskOf('CAD-486')).toBeUndefined();
      expect(page).toHaveBeenCalledTimes(3);
      expect(store.items().map((item: ListTaskItem) => item.task.key)).toEqual(['CAD-482']);
    });

    it('reads a parent not found once more after the tasks show it again, and shows its subtasks', async () => {
      const store: InstanceType<typeof ListTasksStore> = await refreshWith(
        new NotFoundRouteError(),
        [child],
      );

      expect(page).toHaveBeenCalledTimes(3);
      expect(subtasks).toHaveBeenCalledTimes(3);
      expect(store.subtasks()['CAD-482']?.status).toBe('loaded');
      expect(store.subtasks()['CAD-482']?.items.map((item: ListTaskItem) => item.task.key)).toEqual(
        ['CAD-486'],
      );
    });

    it('offers Retry, not an empty parent, when the parent is not found again after the recheck', async () => {
      const store: InstanceType<typeof ListTasksStore> = await refreshWith(
        new NotFoundRouteError(),
      );

      expect(page).toHaveBeenCalledTimes(3);
      expect(subtasks).toHaveBeenCalledTimes(3);
      expect(store.subtasks()['CAD-482']).toEqual({ status: 'failed', items: [] });
      expect(store.taskOf('CAD-486')).toBeUndefined();
    });

    it('shows nothing of a parent not found that the tasks no longer show after the recheck', async () => {
      const store: InstanceType<typeof ListTasksStore> = await refreshWith(
        new NotFoundRouteError(),
        [child],
        [],
      );

      expect(page).toHaveBeenCalledTimes(3);
      expect(subtasks).toHaveBeenCalledTimes(2);
      expect(store.items()).toEqual([]);
      expect(store.subtasks()['CAD-482']).toEqual({ status: 'refused', items: [] });
      expect(store.taskOf('CAD-486')).toBeUndefined();
    });

    it('keeps the subtasks with Retry through a temporary failure, without reading the tasks again', async () => {
      const store: InstanceType<typeof ListTasksStore> = await refreshWith(
        new UnavailableRouteError(503, 'req-1'),
      );

      expect(subtasks).toHaveBeenCalledTimes(2);
      expect(store.subtasks()['CAD-482']?.status).toBe('failed');
      expect(store.subtasks()['CAD-482']?.items.map((item: ListTaskItem) => item.task.key)).toEqual(
        ['CAD-486'],
      );
      expect(page).toHaveBeenCalledTimes(2);
    });
  });

  it('reads a parent once more after a burst of refreshes during its slow read, never aborting it', async () => {
    const parent: TaskSummary = task('CAD-482', { subtasks: { closed: 0, total: 1 } });
    page.mockResolvedValue(pageOf([parent]));
    subtasks.mockResolvedValue([task('CAD-486', { parentKey: 'CAD-482' })]);
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();
    TestBed.runInInjectionContext(() => {
      store.followSubtasks(['CAD-482']);
    });
    await settle();
    expect(subtasks).toHaveBeenCalledTimes(1);

    const signals: AbortSignal[] = [];
    let finish: (tasks: readonly TaskSummary[]) => void = () => undefined;
    subtasks.mockImplementationOnce(
      (_taskKey: string, abort?: AbortSignal): Promise<readonly TaskSummary[]> => {
        if (abort) signals.push(abort);
        return new Promise<readonly TaskSummary[]>((resolve) => {
          finish = resolve;
        });
      },
    );
    for (let window: number = 0; window < 4; window++) {
      notices.next({ id: `n${String(window)}`, type: 'task.updated.v1', at: '', data: {} });
      await vi.advanceTimersByTimeAsync(1000);
      await settle();
    }
    expect(page).toHaveBeenCalledTimes(5);
    expect(subtasks).toHaveBeenCalledTimes(2);
    expect(signals.map((item: AbortSignal) => item.aborted)).toEqual([false]);
    expect(store.subtasks()['CAD-482']?.status).toBe('loading');

    finish([task('CAD-486', { parentKey: 'CAD-482', name: 'Plan the rollout' })]);
    await settle();
    expect(subtasks).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(SUBTASK_READ_TIMEOUT_MS);
    await settle();
    expect(subtasks).toHaveBeenCalledTimes(3);
    expect(store.subtasks()['CAD-482']?.status).toBe('loaded');
  });

  it('aborts the subtask reads of folded parents, freeing their slots for the next parent', async () => {
    const signals: Map<string, AbortSignal> = new Map<string, AbortSignal>();
    subtasks.mockImplementation(
      (taskKey: string, abort?: AbortSignal): Promise<readonly TaskSummary[]> => {
        if (abort) signals.set(taskKey, abort);
        return new Promise<readonly TaskSummary[]>(() => undefined);
      },
    );
    const stalled: readonly string[] = ['CAD-501', 'CAD-502', 'CAD-503', 'CAD-504'];
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();
    const followed: WritableSignal<readonly string[]> = signal<readonly string[]>(stalled);
    TestBed.runInInjectionContext(() => {
      store.followSubtasks(followed);
    });
    await settle();
    followed.set([...stalled, 'CAD-505']);
    await settle();
    expect(subtasks).toHaveBeenCalledTimes(4);
    expect(store.subtasks()['CAD-505']?.status).toBe('loading');

    followed.set(['CAD-505']);
    await settle();
    expect(stalled.map((key: string) => signals.get(key)?.aborted)).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(subtasks.mock.calls.map((call) => call[0])).toEqual([...stalled, 'CAD-505']);
    expect(signals.get('CAD-505')?.aborted).toBe(false);
  });

  it('fails a stalled subtask read after its timeout, freeing its slot, and reads it again on Retry', async () => {
    const signals: AbortSignal[] = [];
    subtasks.mockImplementation(
      (_taskKey: string, abort?: AbortSignal): Promise<readonly TaskSummary[]> => {
        if (abort) signals.push(abort);
        return new Promise<readonly TaskSummary[]>(() => undefined);
      },
    );
    const stalled: readonly string[] = ['CAD-501', 'CAD-502', 'CAD-503', 'CAD-504'];
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();
    TestBed.runInInjectionContext(() => {
      store.followSubtasks([...stalled, 'CAD-505']);
    });
    await settle();
    expect(subtasks).toHaveBeenCalledTimes(4);

    await vi.advanceTimersByTimeAsync(SUBTASK_READ_TIMEOUT_MS - 1);
    await settle();
    expect(store.subtasks()['CAD-501']?.status).toBe('loading');
    expect(subtasks).toHaveBeenCalledTimes(4);

    await vi.advanceTimersByTimeAsync(1);
    await settle();
    expect(stalled.map((key: string) => store.subtasks()[key]?.status)).toEqual([
      'failed',
      'failed',
      'failed',
      'failed',
    ]);
    expect(signals.slice(0, 4).every((item: AbortSignal) => item.aborted)).toBe(true);
    expect(subtasks.mock.calls.map((call) => call[0])).toEqual([...stalled, 'CAD-505']);

    subtasks.mockResolvedValueOnce([task('CAD-501-1', { parentKey: 'CAD-501' })]);
    store.retrySubtasks('CAD-501');
    await settle();
    expect(subtasks).toHaveBeenCalledTimes(6);
    expect(store.subtasks()['CAD-501']).toMatchObject({ status: 'loaded' });
    expect(store.subtasks()['CAD-501']?.items.map((item: ListTaskItem) => item.task.key)).toEqual([
      'CAD-501-1',
    ]);
  });

  it('aborts the subtask reads when the list or organization changes and reads the same parents there', async () => {
    const signals: AbortSignal[] = [];
    subtasks.mockImplementation(
      (_taskKey: string, abort?: AbortSignal): Promise<readonly TaskSummary[]> => {
        if (abort) signals.push(abort);
        return new Promise<readonly TaskSummary[]>(() => undefined);
      },
    );
    const read: WritableSignal<ListTasksRead> = signal<ListTasksRead>(sprint);
    const store: InstanceType<typeof ListTasksStore> = setup(read);
    await settle();
    TestBed.runInInjectionContext(() => {
      store.followSubtasks(['CAD-482']);
    });
    await settle();
    expect(subtasks).toHaveBeenCalledTimes(1);

    read.set({ listId: 'backlog', query });
    await settle();
    expect(signals.map((item: AbortSignal) => item.aborted)).toEqual([true, false]);
    expect(subtasks.mock.calls.map((call) => call[0])).toEqual(['CAD-482', 'CAD-482']);
    expect(store.subtasks()['CAD-482']?.status).toBe('loading');

    organization.set({ id: 'org-studio', slug: 'studio' });
    await settle();
    expect(signals.map((item: AbortSignal) => item.aborted)).toEqual([true, true, false]);
    expect(subtasks).toHaveBeenCalledTimes(3);
  });

  it('keeps a pending change over a realtime read, then until a read reaches its version', async () => {
    let answer: (outcome: TaskBulkOutcome) => void = () => undefined;
    bulk.mockImplementationOnce(
      () =>
        new Promise<TaskBulkOutcome>((resolve: (outcome: TaskBulkOutcome) => void) => {
          answer = resolve;
        }),
    );
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();
    const pending: Promise<ViewTaskOutcome> = store.act([cad482], {
      type: 'priority',
      priority: 'urgente',
    });

    notices.next({ id: 'n1', type: 'task.updated.v1', at: '', data: { taskId: 't-1' } });
    await vi.advanceTimersByTimeAsync(1000);
    await settle();
    expect(itemOf(store, 'CAD-482')?.task.priority).toBe('urgente');

    answer(done(4));
    await pending;
    await settle();
    expect(itemOf(store, 'CAD-482')?.task.priority).toBe('urgente');

    page.mockResolvedValueOnce(pageOf([{ ...cad482, priority: 'basse', version: 4 }]));
    store.reload();
    await settle();
    expect(itemOf(store, 'CAD-482')?.task.priority).toBe('basse');
  });

  it('stops at the cap and says tasks were left out', async () => {
    let read: number = 0;
    page.mockImplementation(() => {
      read++;
      return Promise.resolve(
        pageOf(
          Array.from({ length: LIST_TASKS_PAGE_SIZE }, (_: unknown, index: number) =>
            task(`CAD-${(read * 1000 + index).toString()}`),
          ),
          'more',
          5000,
        ),
      );
    });
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    expect(page).toHaveBeenCalledTimes(LIST_TASKS_CAP / LIST_TASKS_PAGE_SIZE);
    expect(store.items()).toHaveLength(LIST_TASKS_CAP);
    expect(store.truncated()).toBe(true);
  });

  it('tells a successful empty read from a failed one, and reads again', async () => {
    page.mockResolvedValueOnce(pageOf([]));
    const empty: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();
    expect(empty.empty()).toBe(true);
    expect(empty.primary.error()).toBeUndefined();

    TestBed.resetTestingModule();
    page.mockRejectedValueOnce(new Error('unavailable'));
    const failed: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();
    expect(failed.primary.error()).toBeDefined();
    expect(failed.empty()).toBe(false);

    failed.reload();
    await settle();
    expect(failed.primary.error()).toBeUndefined();
    expect(failed.items()).toHaveLength(1);
  });

  it('keeps the previous tasks through a temporary error and refreshes them on retry', async () => {
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();
    page.mockRejectedValueOnce(new Error('503'));

    store.reload();
    await settle();
    expect(store.hasCurrentSnapshot()).toBe(true);
    expect(store.empty()).toBe(false);
    expect(store.items().map((item: ListTaskItem): string => item.task.key)).toEqual([cad482.key]);

    store.reload();
    await settle();
    expect(store.primary.error()).toBeUndefined();
    expect(store.hasCurrentSnapshot()).toBe(true);
  });

  it.each([
    [
      'access denied',
      (): Error =>
        new AccessDeniedRouteError({
          kind: 'list',
          id: sprint.listId,
          name: null,
          ownerName: null,
        }),
    ],
    ['a 403', (): Error => new UnavailableRouteError(403, null)],
  ])('loses the previous list immediately when its refresh answers %s', async (_, refusal) => {
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();
    const denial: Error = refusal();
    page.mockRejectedValueOnce(denial);

    store.reload();
    await settle();

    expect(store.items()).toEqual([]);
    expect(store.taskOf(cad482.key)).toBeUndefined();
    expect(store.hasCurrentSnapshot()).toBe(false);
    expect(store.empty()).toBe(false);
    expect(store.initialLoading()).toBe(false);
    expect(store.summary().visibleCount).toBeNull();
    expect(() => store.primary.value()).toThrow(expect.objectContaining({ cause: denial }));

    store.reload();
    await settle();
    expect(store.primary.error()).toBeUndefined();
    expect(store.taskOf(cad482.key)).toEqual(cad482);
  });

  it('reads again 1 s after the first notice of the list, and ignores another list', async () => {
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();
    notices.next({ id: 'n1', type: 'list.tasks-changed.v1', at: '', data: { listId: 'backlog' } });
    await vi.advanceTimersByTimeAsync(1000);
    await settle();
    expect(page).toHaveBeenCalledTimes(1);

    notices.next({
      id: 'n2',
      type: 'list.tasks-changed.v1',
      at: '',
      data: { listId: 'sprint-14' },
    });
    notices.next({ id: 'n3', type: 'task.updated.v1', at: '', data: { taskId: 't-1' } });
    await vi.advanceTimersByTimeAsync(999);
    await settle();
    expect(page).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await settle();
    expect(page).toHaveBeenCalledTimes(2);
    expect(store.items()).toHaveLength(1);
  });

  it('reads again once a detail closes over the view and when a task is created in the list', async () => {
    setup(sprint);
    await settle();

    detailClosings.next('CAD-482');
    await vi.advanceTimersByTimeAsync(1000);
    await settle();
    expect(page).toHaveBeenCalledTimes(2);

    created.next({ key: 'CAD-490', listId: 'sprint-14' } as CreatedTask);
    await settle();
    expect(page).toHaveBeenCalledTimes(3);
  });

  it('empties the tasks at once when the organization switches and drops the late answer', async () => {
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();
    let finish: (value: ListTaskPage) => void = () => undefined;
    page.mockImplementationOnce(
      () =>
        new Promise<ListTaskPage>((resolve: (value: ListTaskPage) => void) => {
          finish = resolve;
        }),
    );

    organization.set({ id: 'org-studio', slug: 'studio' });
    await settle();
    expect(store.items()).toEqual([]);
    expect(store.initialLoading()).toBe(true);

    finish(pageOf([task('STU-12')]));
    await settle();
    expect(store.items().map((item: ListTaskItem) => item.task.key)).toEqual(['STU-12']);
  });

  it('shows a status at once and restores the confirmed one when the gateway refuses it', async () => {
    bulk.mockResolvedValueOnce({
      affected: 0,
      done: [],
      failed: [{ taskKey: 'CAD-482', version: 3 }],
      unknown: [],
      notSent: [],
    });
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    const refused: Promise<ViewTaskOutcome> = store.act([cad482], {
      type: 'status',
      status: 'done',
    });
    expect(itemOf(store, 'CAD-482')?.status).toBe('done');
    expect(store.shownStatus(cad482)).toBe('done');
    await refused;
    await settle();

    expect(itemOf(store, 'CAD-482')?.status).toBe('todo');
    expect(page).toHaveBeenCalledTimes(2);
  });

  it('rolls back only the refused label when another label edit is queued', async () => {
    let answer: (result: TaskFieldWriteResult) => void = () => undefined;
    setLabel.mockImplementationOnce(
      () =>
        new Promise<TaskFieldWriteResult>((resolve: (result: TaskFieldWriteResult) => void) => {
          answer = resolve;
        }),
    );
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    const first: Promise<ViewTaskOutcome> = store.setLabel(cad482, {
      name: 'Frontend',
      selected: true,
    });
    const second: Promise<ViewTaskOutcome> = store.setLabel(cad482, {
      name: 'Review',
      selected: true,
    });
    expect(itemOf(store, cad482.key)?.task.labels).toEqual(['Frontend', 'Review']);
    expect(setLabel).toHaveBeenCalledTimes(1);

    answer({ kind: 'refused', stale: false });
    expect((await first).failed).toEqual([{ taskKey: cad482.key, version: 3 }]);
    expect((await second).before[cad482.key]?.labels).toEqual([]);
    await settle();

    expect(setLabel).toHaveBeenNthCalledWith(2, cad482.key, 3, {
      name: 'Review',
      selected: true,
    });
    expect(itemOf(store, cad482.key)?.task.labels).toEqual(['Review']);
  });

  it('records the confirmed label when a queued edit removes it again', async () => {
    setLabel
      .mockResolvedValueOnce({ kind: 'done', version: 4 })
      .mockResolvedValueOnce({ kind: 'done', version: 5 });
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    const added: Promise<ViewTaskOutcome> = store.setLabel(cad482, {
      name: 'Frontend',
      selected: true,
    });
    const removed: Promise<ViewTaskOutcome> = store.setLabel(cad482, {
      name: 'frontend',
      selected: false,
    });
    expect(itemOf(store, cad482.key)?.task.labels).toEqual([]);
    expect(setLabel).toHaveBeenCalledTimes(1);

    expect((await added).before[cad482.key]?.labels).toEqual([]);
    const outcome: ViewTaskOutcome = await removed;
    expect(outcome.before[cad482.key]?.labels).toEqual(['Frontend']);
    expect(outcome.after[cad482.key]).toBe(5);
    expect(setLabel).toHaveBeenNthCalledWith(2, cad482.key, 4, {
      name: 'frontend',
      selected: false,
    });
  });

  it('reschedules at once, moving the start with the due date, and puts the dates back on refusal', async () => {
    let answer: (result: TaskFieldWriteResult) => void = () => undefined;
    update.mockImplementationOnce(
      () =>
        new Promise<TaskFieldWriteResult>((resolve: (result: TaskFieldWriteResult) => void) => {
          answer = resolve;
        }),
    );
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    const pending: Promise<ViewTaskOutcome> = store.update(cad482, { dueDate: '2026-12-01' });
    await settle();
    expect(itemOf(store, 'CAD-482')?.task).toMatchObject({
      due: '2026-12-01',
      start: '2026-11-27',
    });
    expect(update).toHaveBeenCalledWith('CAD-482', 3, { dueDate: '2026-12-01' });

    answer({ kind: 'refused', stale: false });
    const outcome: ViewTaskOutcome = await pending;
    await settle();
    expect(outcome.failed).toEqual([{ taskKey: 'CAD-482', version: 3 }]);
    expect(itemOf(store, 'CAD-482')?.task).toMatchObject({
      due: '2026-11-27',
      start: '2026-11-23',
    });
    expect(page).toHaveBeenCalledTimes(1);
  });

  it('reads the tasks again after a field write refused on a version it had not read', async () => {
    update.mockResolvedValueOnce({ kind: 'refused', stale: true });
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    const outcome: ViewTaskOutcome = await store.update(cad482, { name: 'Sign-in' });
    await settle();

    expect(outcome.failed).toHaveLength(1);
    expect(page).toHaveBeenCalledTimes(2);
  });

  it('removes the start with the due date when the write gives no start', async () => {
    let answer: (result: TaskFieldWriteResult) => void = () => undefined;
    update.mockImplementationOnce(
      () =>
        new Promise<TaskFieldWriteResult>((resolve: (result: TaskFieldWriteResult) => void) => {
          answer = resolve;
        }),
    );
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    const pending: Promise<ViewTaskOutcome> = store.update(cad482, { dueDate: null });
    await settle();
    expect(itemOf(store, 'CAD-482')?.task).toMatchObject({ due: null, start: null });

    answer({ kind: 'done', version: 4 });
    await pending;
  });

  it('sends a field write again at the same version after a lost answer, and applies its success', async () => {
    update
      .mockResolvedValueOnce({ kind: 'unknown' })
      .mockResolvedValueOnce({ kind: 'done', version: 4 });
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    const pending: Promise<ViewTaskOutcome> = store.update(cad482, { name: 'Sign-in' });
    await settle();
    expect(update).toHaveBeenCalledTimes(1);
    expect(page).toHaveBeenCalledTimes(1);
    expect(itemOf(store, 'CAD-482')?.task.name).toBe('Sign-in');

    await vi.advanceTimersByTimeAsync(resendsWait(1));
    const outcome: ViewTaskOutcome = await pending;

    expect(update).toHaveBeenNthCalledWith(2, 'CAD-482', 3, { name: 'Sign-in' });
    expect(outcome.done).toEqual([
      { taskKey: 'CAD-482', version: 4, newTaskKey: null, trashEntryId: null },
    ]);
    expect(outcome.unknown).toEqual([]);
    expect(outcome.after).toEqual({ 'CAD-482': 4 });
  });

  it('keeps the written fields over a read that answers before the lost write commits', async () => {
    update
      .mockResolvedValueOnce({ kind: 'unknown' })
      .mockResolvedValueOnce({ kind: 'done', version: 4 })
      .mockResolvedValueOnce({ kind: 'done', version: 5 });
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();
    const pending: Promise<ViewTaskOutcome> = store.update(cad482, { name: 'Sign-in' });
    await settle();

    store.reload();
    await settle();
    expect(page).toHaveBeenCalledTimes(2);
    expect(itemOf(store, 'CAD-482')?.task.name).toBe('Sign-in');

    page.mockResolvedValue(pageOf([{ ...cad482, name: 'Sign-in', version: 4 }]));
    await vi.advanceTimersByTimeAsync(resendsWait(1));
    await pending;
    await settle();
    expect(page).toHaveBeenCalledTimes(3);
    expect(itemOf(store, 'CAD-482')?.task).toMatchObject({ name: 'Sign-in', version: 4 });

    await store.update(cad482, { dueDate: '2026-12-01' });
    expect(update).toHaveBeenLastCalledWith('CAD-482', 4, { dueDate: '2026-12-01' });
  });

  it('counts a resend refused on a moved version as applied, without an Undo, when the task reads back written', async () => {
    update
      .mockResolvedValueOnce({ kind: 'unknown' })
      .mockResolvedValueOnce({ kind: 'refused', stale: true });
    readBack.mockResolvedValueOnce(readBackOf({ ...cad482, name: 'Sign-in', version: 4 }));
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    const pending: Promise<ViewTaskOutcome> = store.update(cad482, { name: 'Sign-in' });
    await vi.advanceTimersByTimeAsync(resendsWait(1));
    const outcome: ViewTaskOutcome = await pending;

    expect(readBack).toHaveBeenCalledWith('CAD-482', expect.any(AbortSignal));
    expect(outcome.done).toEqual([
      { taskKey: 'CAD-482', version: 4, newTaskKey: null, trashEntryId: null },
    ]);
    expect(outcome.failed).toEqual([]);
    expect(outcome.before).toEqual({});
    expect(outcome.after).toEqual({});
    expect(itemOf(store, 'CAD-482')?.task.name).toBe('Sign-in');
  });

  it('counts a resend refused on a moved version as refused when the task reads back otherwise', async () => {
    update
      .mockResolvedValueOnce({ kind: 'unknown' })
      .mockResolvedValueOnce({ kind: 'refused', stale: true });
    const renamed: TaskSummary = { ...cad482, name: 'Login screen', version: 4 };
    readBack.mockResolvedValueOnce(readBackOf(renamed));
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    const pending: Promise<ViewTaskOutcome> = store.update(cad482, { name: 'Sign-in' });
    page.mockResolvedValue(pageOf([renamed]));
    await vi.advanceTimersByTimeAsync(resendsWait(1));
    const outcome: ViewTaskOutcome = await pending;
    await settle();

    expect(outcome.failed).toEqual([{ taskKey: 'CAD-482', version: 3 }]);
    expect(outcome.done).toEqual([]);
    expect(page).toHaveBeenCalledTimes(2);
    expect(itemOf(store, 'CAD-482')?.task.name).toBe('Login screen');
  });

  it('holds the next action of a task whose write stays uncertain until a read of it settles it', async () => {
    update.mockResolvedValue({ kind: 'unknown' });
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    const first: Promise<ViewTaskOutcome> = store.update(cad482, { name: 'Sign-in' });
    const second: Promise<ViewTaskOutcome> = store.act([cad482], {
      type: 'priority',
      priority: 'urgente',
    });
    await vi.advanceTimersByTimeAsync(resendsWait());
    const outcome: ViewTaskOutcome = await first;

    expect(update).toHaveBeenCalledTimes(1 + RESEND_DELAYS_MS.length);
    expect(outcome.unknown).toEqual([{ taskKey: 'CAD-482', version: 3 }]);
    expect(page).toHaveBeenCalledTimes(1);
    expect(bulk).not.toHaveBeenCalled();
    expect(itemOf(store, 'CAD-482')?.task).toMatchObject({
      name: 'Sign-in',
      priority: 'urgente',
    });

    readBack.mockResolvedValue(readBackOf({ ...cad482, name: 'Sign-in', version: 4 }));
    await vi.advanceTimersByTimeAsync(RECONCILE_DELAY_MS);
    await settle();
    await second;

    expect(readBack).toHaveBeenCalledWith('CAD-482', expect.any(AbortSignal));
    expect(bulk).toHaveBeenCalledWith(
      [{ taskKey: 'CAD-482', version: 4 }],
      { type: 'priority', priority: 'urgente' },
      expect.any(Function),
    );
  });

  it('keeps resending after a refused retry while the task reads at the version sent', async () => {
    update
      .mockResolvedValueOnce({ kind: 'unknown' })
      .mockResolvedValueOnce({ kind: 'refused', stale: false })
      .mockResolvedValueOnce({ kind: 'done', version: 4 });
    readBack.mockResolvedValueOnce(readBackOf(cad482));
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    let answered: boolean = false;
    const pending: Promise<ViewTaskOutcome> = store
      .update(cad482, { name: 'Sign-in' })
      .then((outcome: ViewTaskOutcome): ViewTaskOutcome => {
        answered = true;
        return outcome;
      });
    await vi.advanceTimersByTimeAsync(resendsWait(1));
    await settle();

    expect(update).toHaveBeenCalledTimes(2);
    expect(readBack).toHaveBeenCalledTimes(1);
    expect(answered).toBe(false);
    expect(itemOf(store, 'CAD-482')?.task.name).toBe('Sign-in');

    await vi.advanceTimersByTimeAsync(resendsWait(2) - resendsWait(1));
    const outcome: ViewTaskOutcome = await pending;
    expect(update).toHaveBeenLastCalledWith('CAD-482', 3, { name: 'Sign-in' });
    expect(outcome.done).toEqual([
      { taskKey: 'CAD-482', version: 4, newTaskKey: null, trashEntryId: null },
    ]);
  });

  it('releases a field write a read finds not applied, and refuses the next one once the original commits', async () => {
    update.mockResolvedValue({ kind: 'unknown' });
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();
    const pending: Promise<ViewTaskOutcome> = store.update(cad482, { name: 'Sign-in' });
    await vi.advanceTimersByTimeAsync(resendsWait());
    await pending;

    readBack.mockResolvedValueOnce(readBackOf(cad482));
    await vi.advanceTimersByTimeAsync(RECONCILE_DELAY_MS);
    await settle();
    expect(itemOf(store, 'CAD-482')?.task.name).toBe('Redesign the SSO sign-in screen');
    const reads: number = page.mock.calls.length;

    update.mockResolvedValueOnce({ kind: 'refused', stale: true });
    const next: ViewTaskOutcome = await store.update(cad482, { dueDate: '2026-12-01' });
    await settle();

    expect(update).toHaveBeenLastCalledWith('CAD-482', 3, { dueDate: '2026-12-01' });
    expect(next.failed).toEqual([{ taskKey: 'CAD-482', version: 3 }]);
    expect(page.mock.calls.length).toBeGreaterThan(reads);
  });

  it('does not release a subtask the reads of the view do not contain', async () => {
    const subtask: TaskSummary = task('CAD-490', { parentKey: 'CAD-482', name: 'Draft' });
    update.mockResolvedValue({ kind: 'unknown' });
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();
    const first: Promise<ViewTaskOutcome> = store.update(subtask, { name: 'Wireframe' });
    const second: Promise<ViewTaskOutcome> = store.act([subtask], {
      type: 'priority',
      priority: 'urgente',
    });
    await vi.advanceTimersByTimeAsync(resendsWait() + RECONCILE_DELAY_MS);
    await first;

    store.reload();
    await settle();
    expect(page).toHaveBeenCalledTimes(2);
    expect(readBack).toHaveBeenCalledWith('CAD-490', expect.any(AbortSignal));
    expect(bulk).not.toHaveBeenCalled();

    readBack.mockResolvedValue(readBackOf({ ...subtask, name: 'Wireframe', version: 4 }));
    await vi.advanceTimersByTimeAsync(RECONCILE_DELAY_MS * 2);
    await settle();
    await second;
    expect(bulk).toHaveBeenCalledWith(
      [{ taskKey: 'CAD-490', version: 4 }],
      { type: 'priority', priority: 'urgente' },
      expect.any(Function),
    );
  });

  it('counts a resent cancellation as applied only when the task reads back with its note', async () => {
    const cancel: TaskBulkAction = {
      type: 'status',
      status: 'cancelled',
      cancelReason: 'duplicate',
      cancelNote: 'Same as CAD-470',
    };
    const cancelled: TaskSummary = {
      ...cad482,
      status: 'cancelled',
      cancelReason: 'duplicate',
      version: 4,
    };
    const refused: TaskBulkOutcome = {
      affected: 0,
      done: [],
      failed: [{ taskKey: 'CAD-482', version: 3 }],
      unknown: [],
      notSent: [],
    };
    bulk.mockResolvedValueOnce(lost).mockResolvedValueOnce(refused);
    readBack.mockResolvedValueOnce(readBackOf(cancelled));
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    const unsaved: Promise<ViewTaskOutcome> = store.act([cad482], cancel);
    await vi.advanceTimersByTimeAsync(resendsWait(1));
    const without: ViewTaskOutcome = await unsaved;
    await settle();
    expect(without.done).toEqual([]);
    expect(without.failed).toEqual([{ taskKey: 'CAD-482', version: 3 }]);
    expect(itemOf(store, 'CAD-482')?.task.status).toBe('cancelled');
    const after: ViewTaskOutcome = await store.act([cad482], {
      type: 'priority',
      priority: 'basse',
    });
    expect(after.before['CAD-482']).toMatchObject({ status: 'cancelled', cancelNote: null });

    bulk
      .mockResolvedValueOnce({ ...lost, unknown: [{ taskKey: 'CAD-482', version: 4 }] })
      .mockResolvedValueOnce({ ...refused, failed: [{ taskKey: 'CAD-482', version: 4 }] });
    readBack.mockResolvedValueOnce({
      ...readBackOf({ ...cancelled, version: 6 }),
      cancelNote: 'Same as CAD-470',
    });
    const saved: Promise<ViewTaskOutcome> = store.act([cad482], cancel);
    await vi.advanceTimersByTimeAsync(resendsWait(1));
    const withNote: ViewTaskOutcome = await saved;
    await settle();
    expect(withNote.done.map((item) => item.taskKey)).toEqual(['CAD-482']);

    const next: ViewTaskOutcome = await store.act([cad482], {
      type: 'priority',
      priority: 'urgente',
    });
    expect(next.before['CAD-482']).toMatchObject({
      status: 'cancelled',
      cancelNote: 'Same as CAD-470',
    });
  });

  it('decides and snapshots the next write on a read back applied in full, never on its version alone', async () => {
    update
      .mockResolvedValueOnce({ kind: 'unknown' })
      .mockResolvedValueOnce({ kind: 'refused', stale: true });
    readBack.mockResolvedValueOnce(
      readBackOf({
        ...cad482,
        name: 'Sign-in',
        due: '2026-12-04',
        start: '2026-11-30',
        version: 5,
      }),
    );
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    const pending: Promise<ViewTaskOutcome> = store.update(cad482, { name: 'Sign-in' });
    await vi.advanceTimersByTimeAsync(resendsWait(1));
    await pending;
    await settle();
    expect(itemOf(store, 'CAD-482')?.task).toMatchObject({ name: 'Sign-in', due: '2026-12-04' });

    update.mockResolvedValueOnce({ kind: 'done', version: 6 });
    const next: ViewTaskOutcome = await store.update(cad482, { dueDate: '2026-12-10' });

    expect(update).toHaveBeenLastCalledWith('CAD-482', 5, { dueDate: '2026-12-10' });
    expect(next.before['CAD-482']).toMatchObject({ due: '2026-12-04', version: 5 });
  });

  it('records the note of a held cancellation a read back settles', async () => {
    bulk.mockResolvedValue(lost);
    readBack.mockResolvedValue({
      ...readBackOf({ ...cad482, status: 'cancelled', cancelReason: 'duplicate', version: 4 }),
      cancelNote: 'Same as CAD-470',
    });
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    const pending: Promise<ViewTaskOutcome> = store.act([cad482], {
      type: 'status',
      status: 'cancelled',
      cancelReason: 'duplicate',
      cancelNote: 'Same as CAD-470',
    });
    await vi.advanceTimersByTimeAsync(resendsWait());
    const held: ViewTaskOutcome = await pending;
    expect(held.unknown).toEqual([{ taskKey: 'CAD-482', version: 3 }]);
    await vi.advanceTimersByTimeAsync(RECONCILE_DELAY_MS);
    await settle();

    bulk.mockResolvedValue(done(5));
    const reopened: ViewTaskOutcome = await store.act([cad482], { type: 'status', status: 'todo' });
    expect(reopened.before['CAD-482']).toMatchObject({
      status: 'cancelled',
      cancelReason: 'duplicate',
      cancelNote: 'Same as CAD-470',
      version: 4,
    });
  });

  it('releases a lost deletion still readable at the version sent once the reads reach their longest wait', async () => {
    bulk.mockResolvedValueOnce(lost);
    readBack.mockResolvedValue(readBackOf(cad482));
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    const trashed: ViewTaskOutcome = await store.act([cad482], { type: 'trash' });
    const next: Promise<ViewTaskOutcome> = store.act([cad482], {
      type: 'priority',
      priority: 'urgente',
    });
    expect(trashed.unknown).toEqual([{ taskKey: 'CAD-482', version: 3 }]);
    expect(itemOf(store, 'CAD-482')).toBeUndefined();

    await vi.advanceTimersByTimeAsync(2_000 + 4_000 + 8_000 + 16_000);
    await settle();
    expect(bulk).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(30_000);
    await settle();
    await next;
    expect(bulk).toHaveBeenLastCalledWith(
      [{ taskKey: 'CAD-482', version: 3 }],
      { type: 'priority', priority: 'urgente' },
      expect.any(Function),
    );
    expect(itemOf(store, 'CAD-482')?.task.priority).toBe('urgente');
  });

  it('releases each held task as its own read answers while another read hangs, then times that one out', async () => {
    const cad483: TaskSummary = task('CAD-483');
    const cad484: TaskSummary = task('CAD-484');
    const lostAll: TaskBulkOutcome = {
      ...lost,
      unknown: [cad482, cad483, cad484].map((item: TaskSummary) => ({
        taskKey: item.key,
        version: 3,
      })),
    };
    bulk.mockResolvedValue(lostAll);
    readBack.mockImplementation((key: string): Promise<TaskReadBack | 'trashed' | null> =>
      key === 'CAD-482'
        ? new Promise<TaskReadBack | 'trashed' | null>(() => undefined)
        : Promise.resolve(readBackOf(task(key, { version: 4 }))),
    );
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    const first: Promise<ViewTaskOutcome> = store.act([cad482, cad483, cad484], {
      type: 'priority',
      priority: 'urgente',
    });
    await vi.advanceTimersByTimeAsync(resendsWait());
    await first;
    bulk.mockResolvedValue(done(5));
    const blocked: Promise<ViewTaskOutcome> = store.act([cad482], {
      type: 'priority',
      priority: 'basse',
    });
    const freed: Promise<ViewTaskOutcome> = store.act([cad483, cad484], {
      type: 'priority',
      priority: 'basse',
    });
    const sends: number = bulk.mock.calls.length;

    await vi.advanceTimersByTimeAsync(RECONCILE_DELAY_MS);
    await freed;
    expect(bulk).toHaveBeenCalledTimes(sends + 1);
    expect(bulk).toHaveBeenLastCalledWith(
      [
        { taskKey: 'CAD-483', version: 4 },
        { taskKey: 'CAD-484', version: 4 },
      ],
      { type: 'priority', priority: 'basse' },
      expect.any(Function),
    );

    await vi.advanceTimersByTimeAsync(READ_BACK_TIMEOUT_MS);
    await settle();
    expect(bulk).toHaveBeenCalledTimes(sends + 1);
    expect(readBack.mock.calls.filter((call) => call[0] === 'CAD-482')).toHaveLength(1);
    readBack.mockResolvedValue(readBackOf(task('CAD-482', { version: 4 })));
    await vi.advanceTimersByTimeAsync(RECONCILE_DELAY_MS * 2);
    await blocked;
    expect(bulk).toHaveBeenCalledTimes(sends + 2);
  });

  it('stops reading back and applies nothing stale once the scope changes during a hung read', async () => {
    let answer: (read: TaskReadBack | 'trashed' | null) => void = () => undefined;
    update.mockResolvedValue({ kind: 'unknown' });
    readBack.mockImplementation(
      () =>
        new Promise<TaskReadBack | 'trashed' | null>(
          (resolve: (read: TaskReadBack | 'trashed' | null) => void) => {
            answer = resolve;
          },
        ),
    );
    const read: WritableSignal<ListTasksRead> = signal<ListTasksRead>(sprint);
    const store: InstanceType<typeof ListTasksStore> = setup(read);
    await settle();
    const pending: Promise<ViewTaskOutcome> = store.update(cad482, { name: 'Sign-in' });
    await vi.advanceTimersByTimeAsync(resendsWait() + RECONCILE_DELAY_MS);
    await pending;
    expect(readBack).toHaveBeenCalledTimes(1);

    read.set({ listId: 'backlog', query });
    await settle();
    update.mockResolvedValueOnce({ kind: 'done', version: 4 });
    const next: ViewTaskOutcome = await store.update(cad482, { dueDate: '2026-12-01' });
    expect(update).toHaveBeenLastCalledWith('CAD-482', 3, { dueDate: '2026-12-01' });
    expect(next.done.map((item) => item.taskKey)).toEqual(['CAD-482']);

    answer(readBackOf({ ...cad482, name: 'Sign-in', version: 4 }));
    await settle();
    expect(itemOf(store, 'CAD-482')?.task.name).toBe('Redesign the SSO sign-in screen');
    await vi.advanceTimersByTimeAsync(120_000);
    await settle();
    expect(readBack).toHaveBeenCalledTimes(1);
  });

  it('sends a status change again after a lost answer', async () => {
    bulk.mockResolvedValueOnce(lost).mockResolvedValueOnce(done(4));
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    const pending: Promise<ViewTaskOutcome> = store.act([cad482], {
      type: 'status',
      status: 'done',
    });
    await vi.advanceTimersByTimeAsync(resendsWait(1));
    const changed: ViewTaskOutcome = await pending;

    expect(bulk).toHaveBeenNthCalledWith(
      2,
      [{ taskKey: 'CAD-482', version: 3 }],
      { type: 'status', status: 'done' },
      expect.any(Function),
    );
    expect(changed.done.map((item) => item.taskKey)).toEqual(['CAD-482']);
  });

  it('releases the source of a lost copy at once and reads the view once a little later', async () => {
    bulk.mockResolvedValueOnce(lost);
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    const copied: ViewTaskOutcome = await store.act([cad482], { type: 'duplicate' });
    const next: ViewTaskOutcome = await store.act([cad482], {
      type: 'priority',
      priority: 'urgente',
    });

    expect(copied.unknown).toEqual([{ taskKey: 'CAD-482', version: 3 }]);
    expect(bulk).toHaveBeenCalledTimes(2);
    expect(next.done.map((item) => item.taskKey)).toEqual(['CAD-482']);
    expect(readBack).not.toHaveBeenCalled();

    await settle();
    const reads: number = page.mock.calls.length;
    await vi.advanceTimersByTimeAsync(RECONCILE_DELAY_MS);
    await settle();
    expect(page).toHaveBeenCalledTimes(reads + 1);
    await vi.advanceTimersByTimeAsync(60_000);
    await settle();
    expect(page).toHaveBeenCalledTimes(reads + 1);
    expect(bulk).toHaveBeenCalledTimes(2);
  });

  it('shows a write released at the version sent once a later read finds the original committed', async () => {
    update.mockResolvedValue({ kind: 'unknown' });
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();
    const pending: Promise<ViewTaskOutcome> = store.update(cad482, { name: 'Sign-in' });
    await vi.advanceTimersByTimeAsync(resendsWait());
    await pending;

    readBack.mockResolvedValueOnce(readBackOf(cad482));
    await vi.advanceTimersByTimeAsync(RECONCILE_DELAY_MS);
    await settle();
    expect(itemOf(store, 'CAD-482')?.task.name).toBe('Redesign the SSO sign-in screen');
    const reads: number = page.mock.calls.length;

    readBack.mockResolvedValue(readBackOf({ ...cad482, name: 'Sign-in', version: 4 }));
    await vi.advanceTimersByTimeAsync(10_000);
    await settle();

    expect(itemOf(store, 'CAD-482')?.task.name).toBe('Sign-in');
    expect(page).toHaveBeenCalledTimes(reads + 1);
    update.mockResolvedValueOnce({ kind: 'done', version: 5 });
    await store.update(cad482, { dueDate: '2026-12-01' });
    expect(update).toHaveBeenLastCalledWith('CAD-482', 4, { dueDate: '2026-12-01' });
  });

  it('sends a field write after an earlier action of the task, at the version it returned', async () => {
    let answer: (outcome: TaskBulkOutcome) => void = () => undefined;
    bulk.mockImplementationOnce(
      () =>
        new Promise<TaskBulkOutcome>((resolve: (outcome: TaskBulkOutcome) => void) => {
          answer = resolve;
        }),
    );
    update.mockResolvedValueOnce({ kind: 'done', version: 8 });
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();

    const first: Promise<ViewTaskOutcome> = store.act([cad482], {
      type: 'priority',
      priority: 'urgente',
    });
    const second: Promise<ViewTaskOutcome> = store.update(cad482, { name: 'Sign-in screen' });
    await settle();
    expect(update).not.toHaveBeenCalled();
    expect(itemOf(store, 'CAD-482')?.task).toMatchObject({
      priority: 'urgente',
      name: 'Sign-in screen',
    });

    answer(done(7));
    await first;
    const outcome: ViewTaskOutcome = await second;
    expect(update).toHaveBeenCalledWith('CAD-482', 7, { name: 'Sign-in screen' });
    expect(outcome.after).toEqual({ 'CAD-482': 8 });
  });

  it('does not send an Undo of a write the task changed since', async () => {
    update
      .mockResolvedValueOnce({ kind: 'done', version: 4 })
      .mockResolvedValueOnce({ kind: 'done', version: 5 });
    const store: InstanceType<typeof ListTasksStore> = setup(sprint);
    await settle();
    const moved: ViewTaskOutcome = await store.update(cad482, { dueDate: '2026-12-01' });
    await store.update(cad482, { dueDate: '2026-12-04' });

    const undo: ViewTaskOutcome = await store.update(
      cad482,
      { dueDate: '2026-11-27' },
      moved.after,
    );

    expect(update).toHaveBeenCalledTimes(2);
    expect(undo.changed.map((item) => item.taskKey)).toEqual(['CAD-482']);
  });
});
