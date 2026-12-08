import { Component, input, type InputSignal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  provideRouter,
  Router,
  withComponentInputBinding,
  withErrorBoundaries,
  withRouterConfig,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import type { StatusKey } from '@cadenway/contracts';
import { provideCadenwayIcons } from '@cadenway/icons';
import { provideCwStatusLabels } from '@cadenway/ui/components/status-icon';
import { type CwDependency, CwTimeline } from '@cadenway/ui/components/timeline';
import { CwToastService } from '@cadenway/ui/components/toast';
import { provideCwLocale } from '@cadenway/ui/core';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { RealtimeConnection } from '@core/realtime';
import { TaskActionsApi, type TaskSummary } from '@features/task';
import { TaskApi } from '@features/task/data-access/services/task-api/task-api.service';
import { WORKSPACE_CONTEXT } from '@features/workspace/ports/workspace-context';
import { isRouteError, UnavailableRouteError } from '@shared/route-errors';

import { statusLabels } from '../../../constants/view-labels/view-labels.constants';
import { ListDependenciesApi } from '../../../data-access/services/list-dependencies-api/list-dependencies-api.service';
import { ListTasksApi } from '../../../data-access/services/list-tasks-api/list-tasks-api.service';
import type { ListTaskPage } from '../../../models/list-rows/list-rows.interface';
import type { ListTaskQuery } from '../../../models/list-view-config/list-view-config.interface';
import type { SpaceStatusOption } from '../../../models/space/space.interface';
import { GANTT_VIEW_PROVIDERS } from '../../../state/gantt-view/gantt-view.providers';
import { GanttViewStore } from '../../../state/gantt-view/gantt-view.store';
import { ListTasksStore } from '../../../state/list-tasks/list-tasks.store';
import { ListPageStore } from '../../../state/list-page/list-page.store';
import { ListViewStore } from '../../../state/list-view/list-view.store';
import { SpacesNavigationStore } from '../../../state/spaces-navigation/spaces-navigation.store';
import { GanttViewPage } from './gantt-view-page.component';

/**
 * Component FakeBoundary
 *
 * @description
 * Stands in for the error boundary: shows the kind of the typed route error it receives.
 */
@Component({
  selector: 'cw-fake-boundary',
  template: '<p data-testid="error">{{ kindOf(error()) }}</p>',
})
class FakeBoundary {
  // #region Properties
  /**
   * Property error
   *
   * @description
   * The error the router caught.
   *
   * @type {InputSignal<unknown>}
   * @readonly
   */
  public readonly error: InputSignal<unknown> = input<unknown>();
  // #endregion

  // #region Methods
  /**
   * Method kindOf
   *
   * @description
   * The kind of a typed route error, following the `cause` chain; `other` for any other error.
   *
   * @param {unknown} error - The caught error.
   * @returns {string} The kind.
   */
  protected kindOf(error: unknown): string {
    let current: unknown = error;
    while (current instanceof Error) {
      if (isRouteError(current)) return current.kind;
      current = current.cause;
    }
    return 'other';
  }
  // #endregion
}

/**
 * Function task
 *
 * @description
 * A task of Sprint 14 in the `Product` space of Atelier Nord.
 *
 * @param {string} key - Task key.
 * @param {string} name - Task name.
 * @param {Partial<TaskSummary>} [changes] - Other members.
 * @returns {TaskSummary} The task.
 */
function task(key: string, name: string, changes: Partial<TaskSummary> = {}): TaskSummary {
  return {
    id: key,
    key,
    name,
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
 * Constant sprintTasks
 *
 * @description
 * The tasks of Sprint 14: two dated tasks, the sprint review milestone and an undated task.
 *
 * @type {readonly TaskSummary[]}
 */
const sprintTasks: readonly TaskSummary[] = [
  task('CAD-482', 'Redesign the SSO sign-in screen', {
    status: 'progress',
    start: '2026-11-23',
    due: '2026-11-27',
  }),
  task('CAD-483', 'Organization quotas page', { start: '2026-11-30', due: '2026-12-02' }),
  task('CAD-490', 'Sprint 14 review', { milestone: true, due: '2026-12-04' }),
  task('CAD-485', 'Audit log export'),
];

/**
 * Function ready
 *
 * @description
 * A resource that has answered with a value.
 *
 * @param {unknown} value - The value.
 * @returns {object} The resource.
 */
function ready(value: unknown): object {
  return {
    hasValue: () => true,
    value: () => value,
    error: () => undefined,
    isLoading: () => false,
    reload: vi.fn(),
  };
}

describe('GanttViewPage', () => {
  let readDependencies: Mock<ListDependenciesApi['read']>;
  let page: Mock<ListTasksApi['page']>;
  let subtasks: Mock<ListTasksApi['subtasks']>;
  let update: Mock<ListTasksApi['update']>;
  let toasts: Record<string, Mock>;
  let spaceStatuses: readonly SpaceStatusOption[];

  /**
   * Function serve
   *
   * @description
   * Answers the reads as the gateway does: a read of the top-level tasks (`level: 'roots'`) or of
   * every level, kept by the query, and the subtasks of a parent (`listSubtasks`) unfiltered. Each
   * task counts the subtasks the list holds for it.
   *
   * @param {readonly TaskSummary[]} tasks - Every task of the list.
   * @param {(task: TaskSummary, query: ListTaskQuery) => boolean} [matches] - Whether the query
   * keeps a task.
   */
  function serve(
    tasks: readonly TaskSummary[],
    matches: (task: TaskSummary, query: ListTaskQuery) => boolean = () => true,
  ): void {
    const counted: readonly TaskSummary[] = tasks.map((shown: TaskSummary): TaskSummary => ({
      ...shown,
      subtasks: {
        closed: 0,
        total: tasks.filter((other: TaskSummary): boolean => other.parentKey === shown.key).length,
      },
    }));
    page.mockImplementation((_listId: string, query: ListTaskQuery): Promise<ListTaskPage> => {
      const items: readonly TaskSummary[] = counted.filter(
        (shown: TaskSummary): boolean =>
          (query.level === 'all' || shown.parentKey === null) && matches(shown, query),
      );
      return Promise.resolve({ items, nextCursor: null, total: items.length });
    });
    subtasks.mockImplementation((taskKey: string): Promise<readonly TaskSummary[]> =>
      Promise.resolve(counted.filter((shown: TaskSummary): boolean => shown.parentKey === taskKey)),
    );
  }

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 10, 26, 10, 30), toFake: ['Date'] });
    readDependencies = vi.fn<ListDependenciesApi['read']>(() =>
      Promise.resolve({ edges: [], truncated: false }),
    );
    page = vi.fn<ListTasksApi['page']>((): Promise<ListTaskPage> =>
      Promise.resolve({ items: sprintTasks, nextCursor: null, total: sprintTasks.length }),
    );
    subtasks = vi.fn<ListTasksApi['subtasks']>(() => Promise.resolve([]));
    spaceStatuses = [];
    update = vi.fn<ListTasksApi['update']>(() => Promise.resolve({ kind: 'done', version: 4 }));
    toasts = {
      show: vi.fn(() => 'toast-1'),
      error: vi.fn(),
      warning: vi.fn(),
      info: vi.fn(),
      dismiss: vi.fn(),
      toasts: vi.fn(() => []),
    };
    TestBed.configureTestingModule({
      providers: [
        provideCadenwayIcons(),
        provideCwLocale(() => 'en-US'),
        provideCwStatusLabels(statusLabels),
        provideRouter(
          [
            {
              path: 'l/:listId/gantt',
              providers: [
                ...GANTT_VIEW_PROVIDERS,
                { provide: ListDependenciesApi, useValue: { read: readDependencies } },
                { provide: ListTasksApi, useValue: { page, subtasks, update } },
              ],
              component: GanttViewPage,
            },
          ],
          withComponentInputBinding(),
          withErrorBoundaries({ defaultErrorComponent: FakeBoundary }),
          withRouterConfig({ onSameUrlNavigation: 'reload' }),
        ),
        ListViewStore,
        {
          provide: ListPageStore,
          useValue: {
            listId: () => 'sprint-14',
            list: ready({ id: 'sprint-14', name: 'Sprint 14', spaceId: 'product', canEdit: true }),
            space: { ...ready(null), value: () => ({ id: 'product', statuses: spaceStatuses }) },
            organizationMembers: ready([{ userId: 'u-ines', name: 'Inès Robert' }]),
            refreshCounts: vi.fn(),
          },
        },
        {
          provide: SpacesNavigationStore,
          useValue: {
            request: vi.fn(),
            spaces: ready([]),
            overviews: ready({}),
            openDialog: vi.fn(),
          },
        },
        { provide: TaskActionsApi, useValue: { bulk: vi.fn(), restore: vi.fn(), remind: vi.fn() } },
        { provide: TaskApi, useValue: { changeStatus: vi.fn(() => of()), read: vi.fn() } },
        { provide: CwToastService, useValue: toasts },
        {
          provide: RealtimeConnection,
          useValue: {
            watch: () => of(),
            joined: () => of(),
            status: signal('disabled'),
            reconnected: of(),
          },
        },
        {
          provide: WORKSPACE_CONTEXT,
          useValue: {
            organization: signal({ id: 'org-atelier-nord', slug: 'atelier-nord' }),
            user: () => ({ id: 'u-camille' }),
          },
        },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /**
   * Function open
   *
   * @description
   * Opens the `Gantt` view of Sprint 14 and waits until its skeleton is gone.
   *
   * @returns {Promise<RouterTestingHarness>} The harness.
   */
  async function open(): Promise<RouterTestingHarness> {
    const harness: RouterTestingHarness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/l/sprint-14/gantt');
    await settle(harness);
    return harness;
  }

  /**
   * Function settle
   *
   * @description
   * Waits until the view no longer shows its skeleton and its writes have run.
   *
   * @param {RouterTestingHarness} harness - The harness.
   * @returns {Promise<void>} Resolves once settled.
   */
  async function settle(harness: RouterTestingHarness): Promise<void> {
    await expect
      .poll(() => {
        harness.detectChanges();
        return harness.routeNativeElement?.querySelector('[aria-busy="true"]') ?? null;
      })
      .toBeNull();
    for (let tick: number = 0; tick < 10; tick++) await Promise.resolve();
    harness.detectChanges();
  }

  /**
   * Function hostOf
   *
   * @description
   * The element of the routed view.
   *
   * @param {RouterTestingHarness} harness - The harness.
   * @returns {HTMLElement} The view.
   */
  function hostOf(harness: RouterTestingHarness): HTMLElement {
    const host: HTMLElement | null = harness.routeNativeElement;
    if (!host) throw new Error('Expected the routed view.');
    return host;
  }

  /**
   * Function barOf
   *
   * @description
   * The bar of a task.
   *
   * @param {RouterTestingHarness} harness - The harness.
   * @param {string} key - The task key.
   * @returns {HTMLElement} The bar.
   */
  function barOf(harness: RouterTestingHarness, key: string): HTMLElement {
    const bar: HTMLElement | null = hostOf(harness).querySelector<HTMLElement>(
      `[role="button"][data-bar-id="${key}"]`,
    );
    if (!bar) throw new Error(`Expected the bar of ${key}.`);
    return bar;
  }

  /**
   * Function titleOf
   *
   * @description
   * The period title, its spaces made plain (the locale's range uses thin spaces).
   *
   * @param {HTMLElement} host - The view.
   * @returns {string} The title.
   */
  function titleOf(host: HTMLElement): string {
    return (host.querySelector('h2')?.textContent ?? '').replace(/\s+/gu, ' ').trim();
  }

  /**
   * Function button
   *
   * @description
   * The button of an accessible name in the document (menus render outside the view).
   *
   * @param {string} name - Its `aria-label` or text.
   * @returns {HTMLButtonElement | undefined} The button.
   */
  function button(name: string): HTMLButtonElement | undefined {
    return [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (element: HTMLButtonElement): boolean =>
        (element.getAttribute('aria-label') ?? element.textContent.trim()) === name,
    );
  }

  /**
   * Function key
   *
   * @description
   * Presses a key on an element.
   *
   * @param {HTMLElement} element - The element.
   * @param {string} name - The key.
   * @param {boolean} [shiftKey] - Whether Shift is held.
   */
  function key(
    element: HTMLElement,
    name: string,
    modifiers: { readonly shiftKey?: boolean; readonly altKey?: boolean } = {},
  ): void {
    element.dispatchEvent(
      new KeyboardEvent('keydown', { key: name, ...modifiers, bubbles: true, cancelable: true }),
    );
  }

  /**
   * Function rowsOf
   *
   * @description
   * The task rows drawn, with their depth under their parents.
   *
   * @param {RouterTestingHarness} harness - The harness.
   * @returns {[string | null, string | null][]} The task keys and depths.
   */
  function rowsOf(harness: RouterTestingHarness): [string | null, string | null][] {
    return [...hostOf(harness).querySelectorAll('[data-task-row]')].map(
      (element: Element): [string | null, string | null] => [
        element.getAttribute('data-task-row'),
        element.getAttribute('data-depth'),
      ],
    );
  }

  it('shows the tasks by status with their key and duration, the milestone line and the period', async () => {
    const harness: RouterTestingHarness = await open();
    const host: HTMLElement = hostOf(harness);

    expect(host.querySelector('section')?.getAttribute('aria-label')).toBe('Gantt chart');
    expect(titleOf(host)).toBe('Nov 23 – Dec 13, 2026');
    expect(host.querySelector('[role="treegrid"]')?.getAttribute('aria-label')).toBe(
      'Gantt timeline: Ctrl + wheel or Ctrl +/− to zoom',
    );
    const text: string = host.textContent;
    expect(text).toContain('To do');
    expect(text).toContain('In progress');
    expect(text).toContain('Redesign the SSO sign-in screen');
    expect(text).toContain('CAD-482');
    expect(text).toContain('5 d');
    expect(text).toContain('Duration');
    expect(
      [...host.querySelectorAll('[role="img"]')].map((element: Element) =>
        element.getAttribute('aria-label')?.replace(/\s+/gu, ' '),
      ),
    ).toContain('Milestone Sprint 14 review, Dec 4');
    expect(button('Schedule')).toBeDefined();
    expect(page).toHaveBeenCalledWith(
      'sprint-14',
      expect.objectContaining({ level: 'roots' }),
      null,
      null,
      100,
      expect.any(AbortSignal),
      null,
    );
    expect(TestBed.inject(ListViewStore).rows().visibleCount).toBe(4);
  });

  it('shows dependencies between the displayed tasks and toggles them without another read', async () => {
    readDependencies.mockResolvedValue({
      edges: [
        { from: 'CAD-482', to: 'CAD-483' },
        { from: 'CAD-483', to: 'CAD-490' },
        { from: 'CAD-482', to: 'CAD-491' },
      ],
      truncated: false,
    });

    const harness: RouterTestingHarness = await open();
    const timeline: CwTimeline | undefined = harness.routeDebugElement
      ?.query(By.directive(CwTimeline))
      .injector.get(CwTimeline);
    await expect
      .poll(() => timeline?.dependencies())
      .toEqual([
        { from: 'CAD-482', to: 'CAD-483' },
        { from: 'CAD-483', to: 'CAD-490' },
      ]);

    const toggle: HTMLButtonElement | undefined = button('Dependencies');
    expect(toggle?.getAttribute('aria-pressed')).toBe('true');
    toggle?.click();
    await settle(harness);
    expect(toggle?.getAttribute('aria-pressed')).toBe('false');
    expect(timeline?.showDependencies()).toBe(false);
    expect(readDependencies).toHaveBeenCalledTimes(1);
    expect(readDependencies).toHaveBeenCalledWith('sprint-14', expect.any(AbortSignal));
  });

  it.each(['done', 'cancelled'] as const)(
    'keeps a %s blocker linked and checks overlaps again after it reopens',
    async (status) => {
      const incoming: CwDependency = { from: 'CAD-482', to: 'CAD-483' };
      const outgoing: CwDependency = { from: 'CAD-483', to: 'CAD-490' };
      readDependencies.mockResolvedValue({ edges: [incoming, outgoing], truncated: false });
      page.mockResolvedValueOnce({
        items: sprintTasks.map((task) => (task.key === 'CAD-483' ? { ...task, status } : task)),
        nextCursor: null,
        total: sprintTasks.length,
      });

      const harness: RouterTestingHarness = await open();
      harness.routeDebugElement?.injector.get(GanttViewStore).setCollapsed('status', []);
      await settle(harness);
      const timeline: CwTimeline | undefined = harness.routeDebugElement
        ?.query(By.directive(CwTimeline))
        .injector.get(CwTimeline);
      await expect
        .poll(() => timeline?.dependencies())
        .toEqual([incoming, { ...outgoing, checkOverlap: false }]);

      harness.routeDebugElement?.injector.get(ListTasksStore).reload();
      await expect
        .poll(() => {
          harness.detectChanges();
          return timeline?.dependencies();
        })
        .toEqual([incoming, outgoing]);
      expect(readDependencies).toHaveBeenCalledTimes(1);
    },
  );

  it('keeps task bars available when the links fail and retries the links alone', async () => {
    readDependencies.mockRejectedValueOnce(new Error('Could not read the dependency page.'));

    const harness: RouterTestingHarness = await open();
    const host: HTMLElement = hostOf(harness);
    await expect
      .poll(() => host.querySelector('[role="alert"]')?.textContent)
      .toContain('Could not load dependencies.');
    expect(barOf(harness, 'CAD-482')).not.toBeNull();
    expect(host.querySelector('[data-testid="error"]')).toBeNull();

    button('Retry')?.click();
    await settle(harness);
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(readDependencies).toHaveBeenCalledTimes(2);
    expect(page).toHaveBeenCalledTimes(1);
  });

  it('uses one unfolded row for the link from a reached milestone with multiple assignees', async () => {
    const items: readonly TaskSummary[] = [
      task('CAD-490', 'Sprint 14 review', {
        milestone: true,
        status: 'done',
        due: '2026-12-04',
        assigneeIds: ['u-ines', 'u-camille'],
      }),
      task('CAD-483', 'Organization quotas page', {
        start: '2026-11-30',
        due: '2026-12-02',
        assigneeIds: ['u-camille'],
      }),
    ];
    page.mockResolvedValue({
      items,
      nextCursor: null,
      total: items.length,
    });
    readDependencies.mockResolvedValue({
      edges: [{ from: 'CAD-490', to: 'CAD-483' }],
      truncated: false,
    });

    const harness: RouterTestingHarness = await open();
    TestBed.inject(ListViewStore).setGroupBy('assignee');
    await settle(harness);
    const timeline: CwTimeline | undefined = harness.routeDebugElement
      ?.query(By.directive(CwTimeline))
      .injector.get(CwTimeline);
    expect(timeline?.dependencies()).toEqual([
      { from: 'CAD-490|u-ines', to: 'CAD-483|u-camille', checkOverlap: false },
    ]);

    harness.routeDebugElement?.injector.get(GanttViewStore).setCollapsed('assignee', ['u-ines']);
    await settle(harness);
    expect(timeline?.dependencies()).toEqual([
      { from: 'CAD-490|u-camille', to: 'CAD-483|u-camille', checkOverlap: false },
    ]);
    expect(readDependencies).toHaveBeenCalledTimes(1);
  });

  it('gives a remounted timeline row its previous status when its task moves to another status group', async () => {
    const harness: RouterTestingHarness = await open();
    TestBed.inject(ListViewStore).setGroupBy('status');
    await settle(harness);
    const timeline: CwTimeline | undefined = harness.routeDebugElement
      ?.query(By.directive(CwTimeline))
      .injector.get(CwTimeline);
    const firstRow: HTMLElement = barOf(harness, 'CAD-482');
    expect(timeline?.items().find((item) => item.id === 'CAD-482')).not.toHaveProperty(
      'previousStatus',
    );

    page.mockResolvedValue({
      items: sprintTasks.map((task) =>
        task.key === 'CAD-482' ? { ...task, status: 'done', version: task.version + 1 } : task,
      ),
      total: sprintTasks.length,
      nextCursor: null,
    });
    harness.routeDebugElement?.injector.get(ListTasksStore).reload();
    await expect
      .poll(() => {
        harness.detectChanges();
        return timeline?.items().find((item) => item.id === 'CAD-482');
      })
      .toMatchObject({ group: 'done', status: 'done', previousStatus: 'progress' });
    expect(barOf(harness, 'CAD-482')).not.toBe(firstRow);
  });

  it('says Milestone and a dash in the duration column and names the assignees beside their avatars', async () => {
    page.mockResolvedValue({
      items: [
        task('CAD-482', 'Redesign the SSO sign-in screen', {
          status: 'progress',
          start: '2026-11-23',
          due: '2026-11-27',
          assigneeIds: ['u-ines'],
        }),
        task('CAD-490', 'Sprint 14 review', { milestone: true, due: '2026-12-04' }),
        task('CAD-485', 'Audit log export'),
      ],
      nextCursor: null,
      total: 3,
    });

    const harness: RouterTestingHarness = await open();
    const host: HTMLElement = hostOf(harness);
    const rowOf: (name: string) => HTMLElement = (name: string): HTMLElement => {
      const row: HTMLElement | undefined = [
        ...host.querySelectorAll<HTMLElement>('[role="row"]'),
      ].find((element: HTMLElement): boolean => element.textContent.includes(name));
      if (!row) throw new Error(`Expected the row of ${name}.`);
      return row;
    };

    expect(rowOf('Sprint 14 review').textContent).toContain('Milestone');
    expect(rowOf('Sprint 14 review').textContent).not.toContain('1 d');
    expect(rowOf('Audit log export').textContent).toContain('—');
    const cell: HTMLElement | null = host.querySelector<HTMLElement>('[data-task-row="CAD-482"]');
    expect(cell?.textContent).toContain('Assigned to Inès Robert');
    expect(host.querySelector('[data-task-row="CAD-485"]')?.textContent).not.toContain(
      'Assigned to',
    );
    const avatar: Element | undefined = [...host.querySelectorAll('cw-avatar')].find(
      (element: Element): boolean => element.textContent.includes('IR'),
    );
    expect(avatar).toBeDefined();
    expect(avatar?.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('shows its empty state after a read without a task, with Clear filters once narrowed', async () => {
    page.mockResolvedValue({ items: [], nextCursor: null, total: 0 });

    const harness: RouterTestingHarness = await open();
    const empty: () => HTMLElement | null = (): HTMLElement | null =>
      hostOf(harness).querySelector<HTMLElement>('[data-testid="gantt-empty"]');

    expect(empty()?.textContent).toContain('No task in this list');
    expect(button('Create a task')).toBeDefined();
    expect(hostOf(harness).querySelector('[data-testid="error"]')).toBeNull();

    const view: InstanceType<typeof ListViewStore> = TestBed.inject(ListViewStore);
    view.setSearch('audit');
    await settle(harness);
    expect(empty()?.textContent).toContain('No task matches the search or the filters.');

    button('Clear filters')?.click();
    await settle(harness);
    expect(view.search()).toBe('');
    expect(empty()?.textContent).toContain('No task in this list');
  });

  it('renders the route boundary on a failed read, and reads again on Retry', async () => {
    page.mockRejectedValueOnce(new UnavailableRouteError(503, 'req-7'));

    const harness: RouterTestingHarness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/l/sprint-14/gantt');
    await expect
      .poll(() => {
        harness.detectChanges();
        return harness.routeNativeElement?.textContent.trim();
      })
      .toBe('unavailable');

    await harness.navigateByUrl('/l/sprint-14/gantt');
    await settle(harness);
    await expect
      .poll(() => {
        harness.detectChanges();
        return harness.routeNativeElement?.textContent ?? '';
      })
      .toContain('Redesign the SSO sign-in screen');
    expect(page).toHaveBeenCalledTimes(2);
  });

  it('moves a bar by its due date alone, the gateway moving its start, with its toast', async () => {
    const harness: RouterTestingHarness = await open();

    key(barOf(harness, 'CAD-482'), 'ArrowRight');
    await settle(harness);

    expect(update).toHaveBeenCalledWith('CAD-482', 3, { dueDate: '2026-11-28' });
    expect(toasts['show']).toHaveBeenCalledWith(
      'CAD-482 rescheduled',
      expect.objectContaining({ description: 'From November 24 to November 28.' }),
    );
    expect(hostOf(harness).textContent).toContain('5 d');
  });

  it('resizes a bar by the edge that changed, keeping the start of a resized end', async () => {
    const harness: RouterTestingHarness = await open();

    key(barOf(harness, 'CAD-482'), 'ArrowLeft', { altKey: true });
    await settle(harness);
    expect(update).toHaveBeenLastCalledWith('CAD-482', 3, { startDate: '2026-11-22' });

    key(barOf(harness, 'CAD-483'), 'ArrowRight', { shiftKey: true });
    await settle(harness);
    expect(update).toHaveBeenLastCalledWith('CAD-483', 3, {
      startDate: '2026-11-30',
      dueDate: '2026-12-03',
    });
  });

  it('moves a milestone with a start and a task without one by their due date alone', async () => {
    page.mockResolvedValue({
      items: [
        task('CAD-491', 'Release 2.4', { milestone: true, start: '2026-12-01', due: '2026-12-04' }),
        task('CAD-492', 'Write the changelog', { due: '2026-11-27' }),
      ],
      nextCursor: null,
      total: 2,
    });
    const harness: RouterTestingHarness = await open();

    key(barOf(harness, 'CAD-491'), 'ArrowRight');
    await settle(harness);
    expect(update).toHaveBeenLastCalledWith('CAD-491', 3, { dueDate: '2026-12-05' });

    key(barOf(harness, 'CAD-492'), 'ArrowRight');
    await settle(harness);
    expect(update).toHaveBeenLastCalledWith('CAD-492', 3, { dueDate: '2026-11-28' });
    expect(toasts['show']).toHaveBeenLastCalledWith(
      'CAD-492 rescheduled',
      expect.objectContaining({ description: 'On November 28.' }),
    );
  });

  it('keeps a milestone on one day and schedules an undated task over three days', async () => {
    const harness: RouterTestingHarness = await open();

    key(barOf(harness, 'CAD-490'), 'ArrowRight', { shiftKey: true });
    await settle(harness);
    expect(update).toHaveBeenCalledWith('CAD-490', 3, { dueDate: '2026-12-05' });
    expect(toasts['show']).toHaveBeenCalledWith(
      'CAD-490 rescheduled',
      expect.objectContaining({ description: 'On December 5.' }),
    );

    button('Schedule')?.click();
    await settle(harness);
    expect(update).toHaveBeenCalledWith('CAD-485', 3, {
      startDate: '2026-11-26',
      dueDate: '2026-11-28',
    });
  });

  it('opens the task menu from a bar and the chart menu from a group row', async () => {
    const harness: RouterTestingHarness = await open();

    barOf(harness, 'CAD-482').dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true }),
    );
    await settle(harness);
    expect(document.body.textContent).toContain('CAD-482 · Redesign the SSO sign-in screen');
    expect(button('Go to today')).toBeUndefined();
    key(document.activeElement as HTMLElement, 'Escape');
    await settle(harness);

    const group: Element | null | undefined = [
      ...hostOf(harness).querySelectorAll('[role="row"][aria-level="1"]'),
    ].find((row: Element) => row.textContent.includes('In progress'));
    group?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await settle(harness);
    expect(button('Go to today')).toBeDefined();
  });

  it('changes the scale and the period, and says when there is nothing to fit', async () => {
    page.mockResolvedValue({ items: [sprintTasks[3]], nextCursor: null, total: 1 });
    const harness: RouterTestingHarness = await open();
    const host: HTMLElement = hostOf(harness);

    const scale: HTMLElement | null = host.querySelector('[role="radiogroup"]');
    expect(scale?.getAttribute('aria-label')).toBe('Time scale');
    button('Week')?.click();
    harness.detectChanges();
    expect(button('Week')?.getAttribute('role')).toBe('radio');
    expect(button('Week')?.getAttribute('aria-checked')).toBe('true');
    expect(scale?.querySelectorAll('[role="radio"][aria-checked="true"]')).toHaveLength(1);
    expect(titleOf(host)).toBe('Nov 9, 2026 – Jan 31, 2027');
    expect(button('Previous period')).toBeDefined();

    button('Next period')?.click();
    harness.detectChanges();
    expect(titleOf(host)).toBe('Dec 7, 2026 – Feb 28, 2027');

    button('Fit')?.click();
    expect(toasts['info']).toHaveBeenCalledWith('Nothing to fit', {
      description: 'No dated task in this list.',
    });
  });

  it('keeps the chart under an inline error when a refresh fails, and reads again on Retry', async () => {
    const harness: RouterTestingHarness = await open();
    page.mockRejectedValueOnce(new UnavailableRouteError(503, 'req-8'));

    harness.routeDebugElement?.injector.get(ListTasksStore).reload();
    await expect
      .poll(() => {
        harness.detectChanges();
        return hostOf(harness).querySelector('[role="alert"]')?.textContent ?? '';
      })
      .toContain('The tasks could not be refreshed.');
    expect(hostOf(harness).textContent).toContain('Redesign the SSO sign-in screen');

    button('Retry')?.click();
    await expect
      .poll(() => {
        harness.detectChanges();
        return hostOf(harness).querySelector('[role="alert"]');
      })
      .toBeNull();
    expect(page).toHaveBeenCalledTimes(3);
    expect(hostOf(harness).textContent).toContain('Redesign the SSO sign-in screen');
  });

  it('says only the first tasks are shown when the read stops at the cap', async () => {
    spaceStatuses = [{ key: 'triage', name: null, hidden: true }];
    let read: number = 0;
    page.mockImplementation((): Promise<ListTaskPage> => {
      const first: number = read * 100;
      read++;
      return Promise.resolve({
        items: Array.from({ length: 100 }, (_: unknown, index: number) =>
          task(`CAD-${String(first + index + 1)}`, `Task ${String(first + index + 1)}`, {
            status: first + index === 0 ? 'todo' : 'triage',
          }),
        ),
        nextCursor: 'more',
        total: 2500,
      });
    });

    const harness: RouterTestingHarness = await open();
    await expect
      .poll(() => {
        harness.detectChanges();
        return hostOf(harness).querySelector('[role="status"]')?.textContent.trim();
      })
      .toBe('Only the first 2,000 tasks are shown.');
    expect(rowsOf(harness)).toEqual([['CAD-1', '0']]);
    expect(TestBed.inject(ListViewStore).rows().visibleCount).toBe(2500);
    expect(button('Fit')?.getAttribute('title')).toBe('Fit to the 0 dated tasks shown');

    button('Fit')?.click();
    expect(toasts['info']).toHaveBeenCalledWith('Nothing to fit', {
      description: 'No dated task among the tasks shown.',
    });
  });

  it('reads the top-level tasks, then the subtasks of a parent once its chevron unfolds it', async () => {
    serve([
      sprintTasks[0],
      sprintTasks[1],
      task('CAD-486', 'Plan the SSO rollout', {
        parentKey: 'CAD-482',
        status: 'progress',
        start: '2026-11-24',
        due: '2026-11-25',
      }),
      task('CAD-487', 'Sign-off', {
        parentKey: 'CAD-482',
        status: 'progress',
        milestone: true,
        due: '2026-11-26',
      }),
    ]);

    const harness: RouterTestingHarness = await open();

    expect(page).toHaveBeenCalledWith(
      'sprint-14',
      expect.objectContaining({ level: 'roots' }),
      null,
      null,
      100,
      expect.any(AbortSignal),
      null,
    );
    expect(rowsOf(harness)).toEqual([
      ['CAD-483', '0'],
      ['CAD-482', '0'],
    ]);
    expect(subtasks).not.toHaveBeenCalled();
    const chevron: HTMLButtonElement | undefined = button('Show the 2 subtasks of CAD-482');
    expect(chevron?.getAttribute('aria-expanded')).toBe('false');

    chevron?.click();
    await settle(harness);
    expect(subtasks.mock.calls.map((call) => call[0])).toEqual(['CAD-482']);
    expect(rowsOf(harness)).toEqual([
      ['CAD-483', '0'],
      ['CAD-482', '0'],
      ['CAD-486', '1'],
      ['CAD-487', '1'],
    ]);
    expect(button('Hide the 2 subtasks of CAD-482')?.getAttribute('aria-expanded')).toBe('true');
    expect(
      [...hostOf(harness).querySelectorAll('[role="img"]')].map((element: Element) =>
        element.getAttribute('aria-label')?.replace(/\s+/gu, ' '),
      ),
    ).toContain('Milestone Sign-off, Nov 26');
  });

  it('keeps subtasks of other statuses folded under their parent, with the List view groups and count', async () => {
    const statuses: readonly StatusKey[] = ['triage', 'backlog', 'review', 'testing', 'blocked'];
    serve([
      task('CAD-482', 'Redesign the SSO sign-in screen'),
      ...statuses.map((status: StatusKey, index: number): TaskSummary =>
        task(`CAD-${String(486 + index)}`, `Step ${String(index + 1)}`, {
          parentKey: 'CAD-482',
          status,
        }),
      ),
    ]);
    const groupRows: (harness: RouterTestingHarness) => string[] = (harness) =>
      [...hostOf(harness).querySelectorAll('[role="row"][aria-level="1"]')].map(
        (row: Element): string => row.textContent.replace(/\s+/gu, ' ').trim(),
      );

    const harness: RouterTestingHarness = await open();

    expect(rowsOf(harness)).toEqual([['CAD-482', '0']]);
    expect(groupRows(harness).map((text: string): string => text.replace(/\s*\d+$/u, ''))).toEqual([
      'To do',
      'In progress',
      'In review',
      'Blocked',
      'Done',
    ]);
    expect(TestBed.inject(ListViewStore).rows().visibleCount).toBe(1);

    button('Show the 5 subtasks of CAD-482')?.click();
    await settle(harness);
    expect(rowsOf(harness)).toEqual([
      ['CAD-482', '0'],
      ['CAD-486', '1'],
      ['CAD-487', '1'],
      ['CAD-488', '1'],
      ['CAD-489', '1'],
      ['CAD-490', '1'],
    ]);
    expect(groupRows(harness)).toHaveLength(5);
  });

  it('keeps every subtask of a parent the search matches, as the List view reads them', async () => {
    serve(
      [
        task('CAD-482', 'Redesign the SSO sign-in screen', { due: '2026-11-27' }),
        task('CAD-486', 'Draft the plan', { parentKey: 'CAD-482', due: '2026-11-25' }),
        task('CAD-487', 'Sign-off', { parentKey: 'CAD-482', milestone: true, due: '2026-11-26' }),
        task('CAD-483', 'Organization quotas page'),
      ],
      (shown: TaskSummary, query: ListTaskQuery): boolean =>
        !query.search || shown.name.includes(query.search),
    );
    const harness: RouterTestingHarness = await open();
    const view: InstanceType<typeof ListViewStore> = TestBed.inject(ListViewStore);

    view.setSearch('SSO');
    await settle(harness);
    await expect.poll(() => view.rows().visibleCount).toBe(1);
    button('Show the 2 subtasks of CAD-482')?.click();
    await settle(harness);

    expect(rowsOf(harness)).toEqual([
      ['CAD-482', '0'],
      ['CAD-486', '1'],
      ['CAD-487', '1'],
    ]);
    expect(subtasks.mock.calls.map((call) => call[0])).toEqual(['CAD-482']);
  });

  it('never draws a subtask of a parent the capped and filtered read left out', async () => {
    const matching: (shown: TaskSummary) => boolean = (shown: TaskSummary): boolean =>
      shown.name.startsWith('Rollout');
    let read: number = 0;
    page.mockImplementation((_listId: string, query: ListTaskQuery): Promise<ListTaskPage> => {
      const first: number = read * 100;
      read++;
      const items: TaskSummary[] = Array.from({ length: 100 }, (_: unknown, index: number) =>
        task(`CAD-${String(first + index + 1)}`, `Rollout ${String(first + index + 1)}`, {
          status: first + index === 0 ? 'todo' : 'triage',
          subtasks: { closed: 0, total: first + index === 0 ? 1 : 0 },
        }),
      );
      // A matching subtask of a parent the search leaves out, which only a read of every level
      // returns.
      const orphan: TaskSummary = task('CAD-9001', 'Rollout checklist', { parentKey: 'CAD-5000' });
      return Promise.resolve({
        items: query.level === 'all' ? [orphan, ...items] : items.filter(matching),
        nextCursor: 'more',
        total: 2500,
      });
    });
    spaceStatuses = [{ key: 'triage', name: null, hidden: true }];
    subtasks.mockImplementation((taskKey: string) =>
      Promise.resolve(
        taskKey === 'CAD-1' ? [task('CAD-8000', 'Audit export', { parentKey: 'CAD-1' })] : [],
      ),
    );
    TestBed.inject(ListViewStore).setSearch('Rollout');
    const harness: RouterTestingHarness = await open();
    await expect
      .poll(() => {
        harness.detectChanges();
        return hostOf(harness).querySelector('[role="status"]')?.textContent.trim();
      })
      .toBe('Only the first 2,000 tasks are shown.');

    expect(new Set(page.mock.calls.map((call) => call[1].level))).toEqual(new Set(['roots']));
    expect(rowsOf(harness)).toEqual([['CAD-1', '0']]);
    expect(subtasks).not.toHaveBeenCalled();

    button('Show the 1 subtasks of CAD-1')?.click();
    await settle(harness);
    expect(rowsOf(harness)).toEqual([
      ['CAD-1', '0'],
      ['CAD-8000', '1'],
    ]);
  });
  it('shows no subtask matched by the search under a parent that does not match, as the List view', async () => {
    serve(
      [...sprintTasks, task('CAD-486', 'Plan the SSO rollout', { parentKey: 'CAD-482' })],
      (shown: TaskSummary, query: ListTaskQuery): boolean =>
        !query.search || shown.name.includes(query.search),
    );
    const harness: RouterTestingHarness = await open();
    const view: InstanceType<typeof ListViewStore> = TestBed.inject(ListViewStore);

    view.setSearch('rollout');
    await settle(harness);
    await expect.poll(() => view.rows().visibleCount).toBe(0);
    expect(rowsOf(harness)).toEqual([]);
    expect(hostOf(harness).querySelector('[data-testid="gantt-empty"]')?.textContent).toContain(
      'No task matches the search or the filters.',
    );
  });

  it('shows the top-level milestones only with Milestones, as the List view', async () => {
    serve(
      [
        ...sprintTasks,
        task('CAD-487', 'Sign-off', { parentKey: 'CAD-482', milestone: true, due: '2026-11-26' }),
      ],
      (shown: TaskSummary, query: ListTaskQuery): boolean => !query.milestone || shown.milestone,
    );
    const harness: RouterTestingHarness = await open();
    const view: InstanceType<typeof ListViewStore> = TestBed.inject(ListViewStore);

    view.toggleMilestones();
    await settle(harness);
    await expect.poll(() => view.rows().visibleCount).toBe(1);
    expect(rowsOf(harness)).toEqual([['CAD-490', '0']]);
  });

  it('says when the subtasks of a parent could not be read, and reads them again on Retry', async () => {
    serve([
      sprintTasks[0],
      task('CAD-486', 'Plan the SSO rollout', { parentKey: 'CAD-482', due: '2026-11-25' }),
    ]);
    subtasks.mockRejectedValueOnce(new Error('unavailable'));
    const harness: RouterTestingHarness = await open();

    button('Show the 1 subtasks of CAD-482')?.click();
    await settle(harness);
    const alert: Element | undefined = [...hostOf(harness).querySelectorAll('[role="alert"]')].find(
      (element: Element): boolean => element.textContent.includes('Subtasks not loaded.'),
    );
    expect(alert).toBeDefined();
    expect(rowsOf(harness)).toEqual([['CAD-482', '0']]);

    button('Retry')?.click();
    await settle(harness);
    expect(subtasks).toHaveBeenCalledTimes(2);
    expect(rowsOf(harness)).toEqual([
      ['CAD-482', '0'],
      ['CAD-486', '1'],
    ]);
    expect(hostOf(harness).textContent).not.toContain('Subtasks not loaded.');
  });

  it('folds and unfolds the subtasks of a parent from its keyboard menu', async () => {
    serve([
      sprintTasks[0],
      task('CAD-486', 'Plan the SSO rollout', {
        parentKey: 'CAD-482',
        status: 'progress',
        due: '2026-11-25',
      }),
    ]);
    const harness: RouterTestingHarness = await open();
    const menuItem: (name: string) => HTMLElement | undefined = (name: string) =>
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
        (element: HTMLElement): boolean => element.textContent.trim() === name,
      );

    key(barOf(harness, 'CAD-482'), 'F10', { shiftKey: true });
    await settle(harness);
    expect(menuItem('Task actions')).toBeDefined();
    menuItem('Show the 1 subtasks of CAD-482')?.click();
    await settle(harness);

    expect(rowsOf(harness)).toEqual([
      ['CAD-482', '0'],
      ['CAD-486', '1'],
    ]);
    key(barOf(harness, 'CAD-482'), 'F10', { shiftKey: true });
    await settle(harness);
    menuItem('Hide the 1 subtasks of CAD-482')?.click();
    await settle(harness);
    expect(rowsOf(harness)).toEqual([['CAD-482', '0']]);
  });

  it('reads the subtasks of a parent again from its keyboard menu after a failed read', async () => {
    serve([
      sprintTasks[0],
      task('CAD-486', 'Plan the SSO rollout', { parentKey: 'CAD-482', due: '2026-11-25' }),
    ]);
    subtasks.mockRejectedValueOnce(new Error('unavailable'));
    const harness: RouterTestingHarness = await open();
    const menuItem: (name: string) => HTMLElement | undefined = (name: string) =>
      [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
        (element: HTMLElement): boolean => element.textContent.trim() === name,
      );

    key(barOf(harness, 'CAD-482'), 'F10', { shiftKey: true });
    await settle(harness);
    expect(menuItem('Retry the subtasks')).toBeUndefined();
    menuItem('Show the 1 subtasks of CAD-482')?.click();
    await settle(harness);
    expect(hostOf(harness).textContent).toContain('Subtasks not loaded.');

    key(barOf(harness, 'CAD-482'), 'F10', { shiftKey: true });
    await settle(harness);
    menuItem('Retry the subtasks')?.click();
    await settle(harness);
    expect(subtasks).toHaveBeenCalledTimes(2);
    expect(rowsOf(harness)).toEqual([
      ['CAD-482', '0'],
      ['CAD-486', '1'],
    ]);
    expect(hostOf(harness).textContent).not.toContain('Subtasks not loaded.');
  });

  it('schedules an undated task over three days from its keyboard menu', async () => {
    const harness: RouterTestingHarness = await open();
    const row: Element | null | undefined = hostOf(harness)
      .querySelector('[data-task-row="CAD-485"]')
      ?.closest('[role="row"]');

    row?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true }),
    );
    await settle(harness);
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
      .find((element: HTMLElement): boolean => element.textContent.trim() === 'Schedule')
      ?.click();
    await settle(harness);

    expect(update).toHaveBeenCalledWith('CAD-485', 3, {
      startDate: '2026-11-26',
      dueDate: '2026-11-28',
    });
  });

  it('opens an undated task on Enter and schedules nothing', async () => {
    const harness: RouterTestingHarness = await open();
    const row: Element | null | undefined = hostOf(harness)
      .querySelector('[data-task-row="CAD-485"]')
      ?.closest('[role="row"]');

    row?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    await settle(harness);

    await expect.poll(() => TestBed.inject(Router).url).toContain('task=CAD-485');
    expect(update).not.toHaveBeenCalled();
  });

  it('shows every subtask under its parent when the view unfolds them', async () => {
    TestBed.inject(ListViewStore).setSubtasks('expanded');
    serve([
      task('CAD-482', 'Redesign the SSO sign-in screen', { due: '2026-11-27' }),
      task('CAD-486', 'Plan the SSO rollout', { parentKey: 'CAD-482', due: '2026-11-25' }),
      task('CAD-488', 'Draft the plan', { parentKey: 'CAD-486', due: '2026-11-24' }),
    ]);

    const harness: RouterTestingHarness = await open();

    await expect
      .poll(() => {
        harness.detectChanges();
        return rowsOf(harness);
      })
      .toEqual([
        ['CAD-482', '0'],
        ['CAD-486', '1'],
        ['CAD-488', '2'],
      ]);
    button('Hide the 1 subtasks of CAD-482')?.click();
    harness.detectChanges();
    expect(rowsOf(harness)).toEqual([['CAD-482', '0']]);
  });

  it('draws subtasks as tasks of their own when the view shows them apart', async () => {
    TestBed.inject(ListViewStore).setSubtasks('separate');
    page.mockResolvedValue({
      items: [
        task('CAD-486', 'Plan the SSO rollout', { parentKey: 'CAD-482', due: '2026-11-25' }),
        task('CAD-482', 'Redesign the SSO sign-in screen', { due: '2026-11-27' }),
      ],
      nextCursor: null,
      total: 2,
    });

    const harness: RouterTestingHarness = await open();

    expect(
      [...hostOf(harness).querySelectorAll('[data-task-row]')].map((element: Element) => [
        element.getAttribute('data-task-row'),
        element.getAttribute('data-depth'),
      ]),
    ).toEqual([
      ['CAD-486', '0'],
      ['CAD-482', '0'],
    ]);
  });
});
