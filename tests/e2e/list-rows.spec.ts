import { expect, test } from '@playwright/test';
import type { Locator, Page, Request, Route } from '@playwright/test';

const user = {
  id: '019a5f3c-8d2e-7c4a-9b1f-3e5d7a9c1b30',
  name: 'Camille Martin',
  email: 'camille.martin@ateliernord.fr',
  language: 'en',
  displayName: null,
  jobTitle: null,
  timeZone: 'Europe/Paris',
  version: 2,
};
const atelierNord = {
  id: '019a5f3c-8d2e-7c4a-9b1f-3e5d7a9c1b2f',
  name: 'Atelier Nord',
  slug: 'atelier-nord',
  role: 'owner',
  memberCount: 18,
  plan: 'team',
  joinedAt: '2026-11-01T10:00:00Z',
};
const status = (name: string | null = null, hidden = false) => ({
  category: 'open',
  name,
  hidden,
});
const product = {
  id: '019a6000-0000-7000-8000-000000000001',
  name: 'Product',
  prefix: 'CAD',
  description: 'The Cadenway product.',
  icon: 'rocket',
  color: 'violet',
  visibility: 'organization',
  owner: { userId: user.id },
  statuses: {
    triage: status(null, true),
    backlog: status(),
    todo: status(),
    progress: status(),
    review: status(),
    testing: status(),
    waiting: status(),
    blocked: status(),
    done: status(),
    cancelled: status(),
  },
  nextKey: 'CAD-495',
  createdAt: '2026-01-05T10:00:00Z',
  version: 3,
};
const sprint14 = {
  id: '019a6000-0000-7000-8000-000000000101',
  spaceId: product.id,
  name: 'Sprint 14',
  icon: 'lightning',
  color: 'violet',
  sprint: {
    startDate: '2026-11-03',
    endDate: '2026-11-17',
    goal: 'Ship the SSO sign-in and the organization quotas page.',
  },
  createdAt: '2026-11-01T10:00:00Z',
  version: 4,
  callerRole: 'edit',
};
const counts = { total: 2, open: 2, done: 0, cancelled: 0, late: 0 };
const statusOrder = [
  'triage',
  'backlog',
  'todo',
  'progress',
  'review',
  'testing',
  'waiting',
  'blocked',
  'done',
  'cancelled',
];

interface StubTask {
  key: string;
  name: string;
  status: string;
  version: number;
}

/** A task of Sprint 14 as the gateway answers it. */
function toTask(task: StubTask) {
  return {
    key: task.key,
    name: task.name,
    description: null,
    status: task.status,
    cancelReason: null,
    cancelNote: null,
    priority: 'haute',
    assignees: [{ userId: user.id }],
    dueDate: null,
    startDate: null,
    estimateMinutes: null,
    labels: ['Auth'],
    parentKey: null,
    listId: sprint14.id,
    spaceId: product.id,
    subtaskCounts: { total: 0, closed: 0 },
    checklist: [],
    checklistCounts: { total: 0, done: 0 },
    completedAt: null,
    createdAt: '2026-11-03T09:00:00Z',
    createdBy: { userId: user.id },
    updatedAt: '2026-11-08T09:00:00Z',
    version: task.version,
  };
}

interface Gateway {
  /** Requests received, as `METHOD /path`. */
  readonly calls: string[];
  /** Bodies of the writes, in order. */
  readonly writes: { key: string; body: unknown }[];
}

function problem(statusCode: number, code: string) {
  return {
    status: statusCode,
    json: { type: 'about:blank', title: 'Never shown', status: statusCode, code },
  };
}

/** Stubs `config.json` and a gateway that keeps the tasks of Sprint 14 for a signed-in owner. */
async function stubGateway(
  page: Page,
  firstTaskName = 'Redesign the SSO sign-in screen',
): Promise<Gateway> {
  const calls: string[] = [];
  const writes: { key: string; body: unknown }[] = [];
  const tasks: StubTask[] = [
    { key: 'CAD-482', name: firstTaskName, status: 'todo', version: 3 },
    { key: 'CAD-483', name: 'Organization quotas page', status: 'todo', version: 2 },
  ];

  await page.route('**/config.json', async (route: Route) => {
    const origin = new URL(route.request().url()).origin;
    await route.fulfill({ json: { apiUrl: origin } });
  });

  await page.route('**/v1/**', async (route: Route) => {
    const request: Request = route.request();
    const url = new URL(request.url());
    const key = `${request.method()} ${url.pathname}`;
    calls.push(key);
    const taskPatch = /^PATCH \/v1\/tasks\/(CAD-\d+)$/u.exec(key);
    if (taskPatch) {
      const body = request.postDataJSON() as { status: string };
      writes.push({ key, body });
      const task = tasks.find((item: StubTask) => item.key === taskPatch[1]);
      if (!task) return route.fulfill(problem(404, 'task.not-found'));
      task.status = body.status;
      task.version += 1;
      return route.fulfill({ json: toTask(task) });
    }
    switch (key) {
      case 'GET /v1/me':
        return route.fulfill({ json: user });
      case 'GET /v1/organization':
        return route.fulfill({
          json: {
            ...atelierNord,
            description: null,
            website: null,
            defaultLanguage: 'en',
            createdAt: '2026-11-01T10:00:00Z',
            version: 1,
          },
        });
      case 'GET /v1/organizations':
        return route.fulfill({ json: { items: [atelierNord], nextCursor: null } });
      case 'GET /v1/inbox/unread-count':
        return route.fulfill({ json: { unreadCount: 0 } });
      case 'GET /v1/reminders':
        return route.fulfill({ json: { items: [], nextCursor: null, pendingCount: 0 } });
      case 'GET /v1/billing/subscription':
        return route.fulfill({
          json: {
            plan: 'team',
            seats: { used: 18, limit: 25 },
            guestCount: 2,
            storage: { attachmentBytesUsed: 1_000_000, limitBytes: 100_000_000_000 },
          },
        });
      case 'GET /v1/spaces':
        return route.fulfill({ json: { items: [product], nextCursor: null } });
      case `GET /v1/spaces/${product.id}`:
        return route.fulfill({ json: product });
      case `GET /v1/spaces/${product.id}/lists`:
        return route.fulfill({ json: { items: [sprint14], nextCursor: null } });
      case `GET /v1/spaces/${product.id}/task-templates`:
        return route.fulfill({ json: { items: [], nextCursor: null } });
      case `GET /v1/spaces/${product.id}/overview`:
        return route.fulfill({
          json: {
            spaceId: product.id,
            listCount: 1,
            taskCount: tasks.length,
            items: [{ list: sprint14, counts }],
            nextCursor: null,
          },
        });
      case `GET /v1/spaces/${product.id}/milestones`:
        return route.fulfill({ json: { items: [], nextCursor: null, total: 0 } });
      case 'GET /v1/me/favorites':
        return route.fulfill({ json: { items: [], nextCursor: null } });
      case `GET /v1/lists/${sprint14.id}`:
        return route.fulfill({ json: sprint14 });
      case `GET /v1/lists/${sprint14.id}/counts`:
        return route.fulfill({ json: { list: sprint14, counts } });
      case `GET /v1/lists/${sprint14.id}/grants`:
        return route.fulfill({ json: { items: [], nextCursor: null, total: 0 } });
      case `GET /v1/lists/${sprint14.id}/saved-views`:
        return route.fulfill({ json: { items: [], nextCursor: null } });
      case `GET /v1/lists/${sprint14.id}/task-groups`:
        return route.fulfill({
          json: {
            groupBy: 'status',
            items: statusOrder.map((value: string) => ({
              value,
              count: tasks.filter((task: StubTask) => task.status === value).length,
            })),
            nextCursor: null,
            total: tasks.length,
          },
        });
      case `QUERY /v1/lists/${sprint14.id}/tasks`: {
        const body = request.postDataJSON() as { status?: string[]; milestone?: boolean };
        if (body.milestone)
          return route.fulfill({ json: { items: [], nextCursor: null, total: 0 } });
        const items = tasks
          .filter((task: StubTask) => !body.status || body.status.includes(task.status))
          .map(toTask);
        return route.fulfill({ json: { items, nextCursor: null, total: items.length } });
      }
      case `POST /v1/lists/${sprint14.id}/tasks`: {
        const body = request.postDataJSON() as { name: string; status?: string };
        writes.push({ key, body });
        const created: StubTask = {
          key: 'CAD-495',
          name: body.name,
          status: body.status ?? 'todo',
          version: 1,
        };
        tasks.push(created);
        return route.fulfill({ status: 201, json: toTask(created) });
      }
      case 'POST /v1/tasks/bulk-actions': {
        const body = request.postDataJSON() as {
          selection: { taskKey: string }[];
          action: { type: string; status?: string };
        };
        writes.push({ key, body });
        for (const item of body.selection) {
          const task = tasks.find((entry: StubTask) => entry.key === item.taskKey);
          if (task && body.action.status) {
            task.status = body.action.status;
            task.version += 1;
          }
        }
        return route.fulfill({
          json: {
            results: body.selection.map((item: { taskKey: string }) => ({ taskKey: item.taskKey })),
            affectedCount: body.selection.length,
          },
        });
      }
      case 'GET /v1/members':
        return route.fulfill({
          json: {
            items: [
              {
                id: 'm1',
                userId: user.id,
                name: user.name,
                email: user.email,
                role: 'owner',
                joinedAt: '2026-11-01T10:00:00Z',
                version: 1,
              },
            ],
            nextCursor: null,
            total: 1,
            counts: { owner: 1, admin: 0, member: 0, guest: 0 },
          },
        });
      case 'GET /v1/labels':
        return route.fulfill({ json: { items: [{ name: 'Auth' }], nextCursor: null } });
      default:
        return route.fulfill(problem(404, 'route.not-found'));
    }
  });

  return { calls, writes };
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.sessionStorage.clear();
  });
});

test('the undated task list scrolls without moving the calendar beside it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 760 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.setFixedTime(new Date('2026-11-26T12:00:00Z'));
  await stubGateway(page);
  const tasks = Array.from({ length: 40 }, (_, index) =>
    toTask({
      key: `CAD-${(500 + index).toString()}`,
      name: `Undated task ${(index + 1).toString()}`,
      status: 'todo',
      version: 1,
    }),
  );
  const taskToSchedule = tasks[tasks.length - 1];
  let scheduledDueDate: string | null = null;
  await page.route(`**/v1/tasks/${taskToSchedule.key}`, (route: Route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    const { dueDate } = route.request().postDataJSON() as { dueDate: string };
    scheduledDueDate = dueDate;
    return route.fulfill({ json: { ...taskToSchedule, dueDate, version: 2 } });
  });
  await page.route(
    (url: URL): boolean => url.pathname === `/v1/lists/${sprint14.id}/tasks`,
    (route: Route) => {
      const { milestone } = route.request().postDataJSON() as { milestone?: boolean };
      if (milestone) return route.fallback();
      const items = scheduledDueDate
        ? [...tasks.slice(0, -1), { ...taskToSchedule, dueDate: scheduledDueDate, version: 2 }]
        : tasks;
      return route.fulfill({ json: { items, nextCursor: null, total: items.length } });
    },
  );

  await page.goto(`atelier-nord/l/${sprint14.id}/calendar`);
  const view = page.getByTestId('calendar-view');
  const calendar = view.locator('section');
  const monthTitle = calendar.getByRole('heading', { name: 'November 2026' });
  const sidebar = view.getByRole('complementary', { name: /No due date/ });
  const undatedCards = sidebar.getByTestId('calendar-undated').getByRole('button');
  await expect(undatedCards).toHaveCount(tasks.length);
  await expect(monthTitle).toBeInViewport();
  await expect(calendar.getByRole('radio', { name: 'Week', exact: true })).toBeInViewport();
  const titleTop = (await monthTitle.boundingBox())?.y;

  await sidebar.hover({ position: { x: 80, y: 120 } });
  await page.mouse.wheel(0, 900);
  await expect
    .poll(() => sidebar.evaluate((pane: HTMLElement) => pane.scrollTop))
    .toBeGreaterThan(0);
  expect((await monthTitle.boundingBox())?.y).toBe(titleTop);

  const day = calendar.getByRole('gridcell', { name: /^Tuesday, November 10, 2026/ });
  await undatedCards.last().hover();
  const dropPoint = await day.boundingBox();
  if (!dropPoint) throw new Error('Expected the target day to be visible');
  await page.mouse.down();
  await page.mouse.move(dropPoint.x + dropPoint.width / 2, dropPoint.y + dropPoint.height / 2, {
    steps: 20,
  });
  await page.mouse.up();
  await expect.poll(() => scheduledDueDate).toBe('2026-11-10');
  await expect(day.getByText(taskToSchedule.name, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();

  await calendar.getByRole('radio', { name: 'Week', exact: true }).click();
  await expect(calendar.getByRole('grid')).toBeInViewport();
  const sidebarTop = await sidebar.evaluate((pane: HTMLElement) => pane.scrollTop);
  await calendar.hover({ position: { x: 200, y: 175 } });
  await page.mouse.wheel(0, 650);
  await expect
    .poll(() => calendar.evaluate((pane: HTMLElement) => pane.scrollTop))
    .toBeGreaterThan(0);
  expect(await sidebar.evaluate((pane: HTMLElement) => pane.scrollTop)).toBe(sidebarTop);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(monthTitle).toBeInViewport();
  expect(await calendar.evaluate((pane: HTMLElement) => pane.scrollWidth)).toBeGreaterThan(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await undatedCards.last().scrollIntoViewIfNeeded();
  await expect(undatedCards.last()).toBeInViewport();
});

test('the Gantt draws the list dependencies, reads none while hidden and reads them again when shown', async ({
  page,
}) => {
  const { calls } = await stubGateway(page);
  await page.clock.setFixedTime(new Date('2026-11-26T12:00:00Z'));
  const dependencyCursors: (string | null)[] = [];
  let blockerDone = true;
  const first = {
    ...toTask({
      key: 'CAD-482',
      name: 'Redesign the SSO sign-in screen',
      status: 'todo',
      version: 3,
    }),
    dueDate: '2026-11-30',
    startDate: '2026-11-23',
  };
  const second = {
    ...toTask({ key: 'CAD-483', name: 'Organization quotas page', status: 'todo', version: 2 }),
    dueDate: '2026-12-01',
    startDate: '2026-11-30',
  };
  const milestone = {
    ...toTask({ key: 'CAD-490', name: 'Quota launch', status: 'todo', version: 1 }),
    dueDate: '2026-11-30',
    milestone: true,
  };
  await page.route(
    (url: URL): boolean => url.pathname === `/v1/lists/${sprint14.id}/tasks`,
    (route: Route) =>
      route.fulfill({
        json: {
          items: [
            {
              ...first,
              status: blockerDone ? 'done' : 'todo',
              completedAt: blockerDone ? '2026-11-26T09:00:00Z' : null,
            },
            second,
            milestone,
          ],
          nextCursor: null,
          total: 3,
        },
      }),
  );
  await page.route(`**/v1/lists/${sprint14.id}/dependencies*`, async (route: Route) => {
    const cursor: string | null = new URL(route.request().url()).searchParams.get('cursor');
    dependencyCursors.push(cursor);
    expect(route.request().headers()['if-organization-match']).toBe(atelierNord.id);
    await route.fulfill({
      json:
        cursor === null
          ? { items: [], nextCursor: 'page-2' }
          : {
              items: [
                {
                  id: '019a6000-0000-7000-8000-000000000230',
                  blockerKey: first.key,
                  blockedKey: second.key,
                },
                {
                  id: '019a6000-0000-7000-8000-000000000231',
                  blockerKey: second.key,
                  blockedKey: milestone.key,
                },
              ],
              nextCursor: null,
            },
    });
  });

  await page.goto(`atelier-nord/l/${sprint14.id}/gantt`);
  const chart = page.getByRole('treegrid', { name: /Gantt timeline/ });
  const toggle = page.getByRole('button', { name: 'Dependencies', exact: true });
  const taskLink = chart.locator('[data-dependency="CAD-482>CAD-483"]');
  const milestoneLink = chart.locator('[data-dependency="CAD-483>CAD-490"]');
  const successorBar = chart.locator('[data-bar-id="CAD-483"]');
  const stroke = (link: Locator): Promise<string> =>
    link.evaluate((element: Element) => getComputedStyle(element).stroke);
  await expect(chart).toBeVisible();
  await expect(successorBar).toBeVisible();
  await expect(successorBar).not.toHaveAttribute('data-conflict');
  await expect(milestoneLink).toBeVisible();
  const warningStroke = await stroke(milestoneLink);
  const plainStroke = await stroke(taskLink);
  expect(plainStroke).not.toBe(warningStroke);
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect(dependencyCursors).toEqual([null, 'page-2']);

  await toggle.click();
  await expect(taskLink).toHaveCount(0);
  await expect(milestoneLink).toHaveCount(0);
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(dependencyCursors).toEqual([null, 'page-2']);
  await toggle.click();
  await expect(taskLink).toHaveCount(1);
  await expect(milestoneLink).toHaveCount(1);
  expect(dependencyCursors).toEqual([null, 'page-2', null, 'page-2']);
  expect(calls.some((call) => /^GET \/v1\/tasks\/[^/]+\/dependencies$/u.test(call))).toBe(false);

  blockerDone = false;
  await page.reload();
  await expect(successorBar).toHaveAttribute('data-conflict', '');
  await expect.poll(() => stroke(taskLink)).toBe(warningStroke);
});

test('the Gantt folds subtasks of other statuses under their parent, with the List groups and count', async ({
  page,
}) => {
  await stubGateway(page);
  await page.clock.setFixedTime(new Date('2026-11-26T12:00:00Z'));
  const steps = ['backlog', 'review', 'testing', 'blocked', 'done'].map(
    (stepStatus: string, index: number) => ({
      ...toTask({
        key: `CAD-${(486 + index).toString()}`,
        name: `Rollout step ${(index + 1).toString()}`,
        status: stepStatus,
        version: 1,
      }),
      parentKey: 'CAD-482',
    }),
  );
  const parent = {
    ...toTask({
      key: 'CAD-482',
      name: 'Redesign the SSO sign-in screen',
      status: 'todo',
      version: 3,
    }),
    dueDate: '2026-11-30',
    startDate: '2026-11-23',
    subtaskCounts: { total: steps.length, closed: 1 },
  };
  await page.route(
    (url: URL): boolean => url.pathname === `/v1/lists/${sprint14.id}/tasks`,
    (route: Route) => {
      const { level } = route.request().postDataJSON() as { level?: string };
      const items = level === 'all' ? [parent, ...steps] : [parent];
      return route.fulfill({ json: { items, nextCursor: null, total: items.length } });
    },
  );
  const subtaskReads: string[] = [];
  await page.route(
    (url: URL): boolean => /^\/v1\/tasks\/[^/]+\/subtasks$/u.test(url.pathname),
    (route: Route) => {
      subtaskReads.push(new URL(route.request().url()).pathname);
      return route.fulfill({
        json: {
          items: route.request().url().includes('/CAD-482/') ? steps : [],
          nextCursor: null,
        },
      });
    },
  );
  const parentCounts = { ...counts, total: 1, open: 1 };
  await page.route(
    (url: URL): boolean => url.pathname === `/v1/lists/${sprint14.id}/counts`,
    (route: Route) => route.fulfill({ json: { list: sprint14, counts: parentCounts } }),
  );
  await page.route(`**/v1/spaces/${product.id}/overview`, (route: Route) =>
    route.fulfill({
      json: {
        spaceId: product.id,
        listCount: 1,
        taskCount: 1,
        items: [{ list: sprint14, counts: parentCounts }],
        nextCursor: null,
      },
    }),
  );
  await page.route(`**/v1/lists/${sprint14.id}/dependencies*`, (route: Route) =>
    route.fulfill({ json: { items: [], nextCursor: null } }),
  );

  await page.goto(`atelier-nord/l/${sprint14.id}/gantt`);
  const chart = page.getByRole('treegrid', { name: /Gantt timeline/ });
  const groups = chart.getByRole('row', { level: 1 });
  const expectGroups = async (): Promise<void> => {
    await expect(groups).toHaveCount(5);
    for (const [index, name] of ['To do', 'In progress', 'In review', 'Blocked', 'Done'].entries())
      await expect(groups.nth(index)).toContainText(name);
  };
  const nameCell = (task: { name: string; key: string }): Locator =>
    chart.getByRole('button', { name: `${task.name} ${task.key}`, exact: false });
  await expect(nameCell(parent)).toBeVisible();
  await expectGroups();
  await expect(chart.getByRole('button', { name: /^Rollout step/u })).toHaveCount(0);
  await expect(page.getByText(/No filter\s+·\s+1 task/u)).toBeVisible();
  expect(subtaskReads).toEqual([]);

  await chart.getByRole('button', { name: 'Show the 5 subtasks of CAD-482' }).click();
  for (const step of steps) await expect(nameCell(step)).toBeVisible();
  await expectGroups();
  expect(subtaskReads).toEqual(['/v1/tasks/CAD-482/subtasks']);

  await page
    .getByRole('region', { name: 'Active filters' })
    .getByRole('button', { name: 'Filter', exact: true })
    .click();
  await expect(page.getByText('1 of 1 task', { exact: true })).toBeVisible();
});

test('only clipped task labels reveal the full text on hover', async ({ page }) => {
  const name =
    'Redesign the SSO sign-in screen for organizations with multiple identity providers and a custom domain';
  await stubGateway(page, name);
  await page.goto(`atelier-nord/l/${sprint14.id}/list`);
  const grid = page.getByRole('grid', { name: 'Tasks of the list Sprint 14' });
  const label = grid.getByText(name, { exact: true });
  await expect(label).toBeVisible();
  await label.hover();
  await expect(label).toHaveAttribute('title', name);
  const key = grid.getByText('CAD-482', { exact: true });
  await key.hover();
  await expect(label).not.toHaveAttribute('title');
  await expect(key).not.toHaveAttribute('title');
});

test('a two-line board card reveals its entire task name on hover', async ({ page }) => {
  const name =
    'Prepare the release notes and verify the onboarding checklist for each organization before enabling single sign-on for all members';
  await stubGateway(page, name);
  await page.goto(`atelier-nord/l/${sprint14.id}/board`);
  const label = page.getByTestId('board-view').getByText(name, { exact: true });
  await expect(label).toBeVisible();
  await expect(label).not.toHaveAttribute('title');
  await label.hover();
  await expect(label).toHaveAttribute('title', name);
});

test('the list view shows the rows of Sprint 14 under their status', async ({ page }) => {
  const gateway = await stubGateway(page);
  await page.goto(`atelier-nord/l/${sprint14.id}/list`);

  const grid = page.getByRole('grid', { name: 'Tasks of the list Sprint 14' });
  await expect(grid).toBeVisible();
  await expect(grid.getByText('Redesign the SSO sign-in screen')).toBeVisible();
  await expect(grid.getByText('Organization quotas page')).toBeVisible();
  const task = grid.getByRole('button', { name: /Redesign the SSO sign-in screen/ });
  const group = grid.getByRole('button', { name: /^To do\b/u });
  await expect(task).toBeVisible();
  const taskStatusX = await task
    .locator('cw-status-icon')
    .evaluate((icon) => icon.getBoundingClientRect().left);
  const groupStatusX = await group
    .locator('cw-status-icon')
    .evaluate((icon) => icon.getBoundingClientRect().left);
  expect(taskStatusX).toBeGreaterThan(groupStatusX);
  expect(gateway.calls).toContain(`GET /v1/lists/${sprint14.id}/task-groups`);
  expect(gateway.calls).toContain(`QUERY /v1/lists/${sprint14.id}/tasks`);
});

test('the subtask progress and metadata fit the task detail at each width', async ({ page }) => {
  await stubGateway(page);
  const task = toTask({
    key: 'CAD-482',
    name: 'Redesign the SSO sign-in screen',
    status: 'todo',
    version: 3,
  });
  const subtask = {
    ...task,
    key: 'CAD-484',
    parentKey: task.key,
    name: 'Check the sign-in flow for every supported identity provider',
    dueDate: '2001-09-29',
  };
  await page.route('**/v1/tasks/CAD-482/detail', (route: Route) =>
    route.fulfill({
      json: {
        task: { ...task, subtaskCounts: { total: 1, closed: 0 } },
        space: product,
        list: sprint14,
        parent: null,
        subtasks: [subtask],
        partial: [],
      },
    }),
  );
  await page.goto(`atelier-nord/l/${sprint14.id}/list?task=CAD-482`);
  const detail = page.getByRole('dialog', { name: 'CAD-482' });
  await detail.getByRole('tab', { name: /Subtasks/ }).click();
  const panel = detail.getByRole('tabpanel', { name: /Subtasks/ });
  const row = panel.getByTestId('task-subtask');
  const bounds = (locator: Locator) =>
    locator.evaluate((element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return { left, right, top, bottom };
    });
  for (const width of [1440, 768, 375]) {
    await page.setViewportSize({ width, height: 900 });
    const date = row.getByText(/2001/u);
    const priority = row.getByTitle('High', { exact: true });
    await expect(date).toBeVisible();
    await expect(priority).toBeVisible();
    const dateBox = await bounds(date);
    const priorityBox = await bounds(priority);
    const rowBox = await bounds(row);
    expect(dateBox.right).toBeLessThan(priorityBox.left);
    expect(priorityBox.right).toBeLessThanOrEqual(rowBox.right);
    const progress = await bounds(panel.getByRole('progressbar', { name: 'Subtasks' }));
    const title = await bounds(panel.getByText('Subtasks', { exact: true }));
    expect(progress.top).toBeGreaterThanOrEqual(title.top);
    expect(progress.bottom).toBeLessThanOrEqual(title.bottom);
    expect(progress.right).toBeLessThanOrEqual(rowBox.right);
  }
});

test('the row status icon opens the task without changing its status', async ({ page }) => {
  const gateway = await stubGateway(page);
  await page.goto(`atelier-nord/l/${sprint14.id}/list`);
  const grid = page.getByRole('grid', { name: 'Tasks of the list Sprint 14' });
  await grid
    .getByRole('button', { name: /Redesign the SSO sign-in screen/ })
    .locator('cw-status-icon')
    .click();
  await expect(page).toHaveURL(/task=CAD-482/);
  expect(gateway.writes).toEqual([]);
});

test('Create a task creates in the list and the row shows', async ({ page }) => {
  const gateway = await stubGateway(page);
  await page.goto(`atelier-nord/l/${sprint14.id}/list`);
  const grid = page.getByRole('grid', { name: 'Tasks of the list Sprint 14' });
  await expect(grid.getByText('Redesign the SSO sign-in screen')).toBeVisible();

  await page.getByTestId('view-create-task').click();
  const dialog = page.getByRole('dialog', { name: 'Create a task' });
  await expect(dialog.getByTestId('task-create-destination')).toContainText('Sprint 14');
  await dialog.getByPlaceholder('Task name').fill('Prepare the sprint demo');
  await dialog.getByRole('button', { name: /Create the task/ }).click();

  await expect(dialog).toBeHidden();
  await expect(grid.getByText('Prepare the sprint demo')).toBeVisible();
  expect(gateway.calls).toContain(`POST /v1/lists/${sprint14.id}/tasks`);
});

test('the selection marks its tasks done through the bulk action', async ({ page }) => {
  const gateway = await stubGateway(page);
  await page.goto(`atelier-nord/l/${sprint14.id}/list`);
  const grid = page.getByRole('grid', { name: 'Tasks of the list Sprint 14' });
  await expect(grid.getByText('Redesign the SSO sign-in screen')).toBeVisible();

  await grid.getByRole('checkbox', { name: 'Select CAD-482' }).click();
  await grid.getByRole('checkbox', { name: 'Select CAD-483' }).click();
  const bar = page.getByTestId('bulk-bar');
  await expect(bar).toContainText('2 selected');
  await bar.getByRole('button', { name: 'Mark done' }).click();

  await expect(
    page.getByRole('region', { name: 'Notifications (F8)' }).getByText('2 tasks done'),
  ).toBeVisible();
  await expect(bar).toBeHidden();
  expect(gateway.writes).toContainEqual({
    key: 'POST /v1/tasks/bulk-actions',
    body: {
      selection: [
        { taskKey: 'CAD-482', version: 3 },
        { taskKey: 'CAD-483', version: 2 },
      ],
      action: { type: 'status', status: 'done' },
    },
  });
});

test('a task moved to another status group morphs in the new row', async ({ page }) => {
  await stubGateway(page);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(`atelier-nord/l/${sprint14.id}/list`);
  const grid = page.getByRole('grid', { name: 'Tasks of the list Sprint 14' });
  await grid.getByRole('checkbox', { name: 'Select CAD-482' }).click();
  const row = grid.locator('[data-task-row="CAD-482"]');
  await expect(row.locator('cw-status-icon')).toHaveAttribute('data-status', 'todo');
  const result = await row.evaluateHandle((before) => {
    const result = { morphedInNewRow: false };
    document.addEventListener('transitionrun', (event) => {
      if (!(event.target instanceof SVGElement)) return;
      const current = event.target.closest('[data-task-row="CAD-482"]');
      if (
        current &&
        current !== before &&
        event.target.closest('cw-status-icon[data-status="done"]')
      ) {
        result.morphedInNewRow = true;
      }
    });
    return result;
  });
  await page.getByTestId('bulk-bar').getByRole('button', { name: 'Mark done' }).click();
  await expect(row.locator('cw-status-icon')).toHaveAttribute('data-status', 'done');
  await expect.poll(() => result.evaluate((state) => state.morphedInNewRow)).toBe(true);
});

test('Escape from the focused group checkbox cancels its pending selection', async ({ page }) => {
  await stubGateway(page);
  const listApi = `**/v1/lists/${sprint14.id}`;
  await page.route(`${listApi}/task-groups**`, (route: Route) =>
    route.fulfill({
      json: {
        groupBy: 'status',
        items: [{ value: 'cancelled', count: 2 }],
        nextCursor: null,
        total: 2,
      },
    }),
  );
  let releaseNextPage!: () => void;
  const nextPage = new Promise<void>((resolve) => {
    releaseNextPage = resolve;
  });
  await page.route(`${listApi}/tasks`, async (route: Route) => {
    if (route.request().method() !== 'QUERY') return route.fallback();
    const body = route.request().postDataJSON() as { status?: string[]; cursor?: string };
    if (!body.status?.includes('cancelled')) return route.fallback();
    if (body.cursor) await nextPage;
    const key = body.cursor ? 'CAD-485' : 'CAD-484';
    await route.fulfill({
      json: {
        items: [toTask({ key, name: key, status: 'cancelled', version: 1 })],
        nextCursor: body.cursor ? null : 'more-cancelled-tasks',
        total: 2,
      },
    });
  });
  await page.goto(`atelier-nord/l/${sprint14.id}/list`);
  const group = page.getByRole('checkbox', { name: 'Select all tasks in Cancelled' });
  const busy = page.locator('cw-checkbox[aria-busy="true"]').filter({ has: group });
  await group.focus();
  try {
    await page.keyboard.press('Space');
    await expect(busy).toBeVisible();
    await expect(group).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(busy).toHaveCount(0);
    await expect(group).not.toBeChecked();
    await expect(page.getByTestId('bulk-bar')).toBeHidden();
  } finally {
    releaseNextPage();
  }
});

test('a group checkbox selects its tasks independently of the disclosure button', async ({
  page,
}) => {
  const gateway = await stubGateway(page);
  await page.goto(`atelier-nord/l/${sprint14.id}/list`);

  const grid = page.getByRole('grid', { name: 'Tasks of the list Sprint 14' });
  const group = grid.getByRole('checkbox', { name: 'Select all tasks in To do' });
  const disclosure = grid.getByRole('button', { name: /^To do/ });
  const first = grid.getByRole('checkbox', { name: 'Select CAD-482' });
  const second = grid.getByRole('checkbox', { name: 'Select CAD-483' });
  const bar = page.getByTestId('bulk-bar');

  await expect(group).toBeVisible();
  await expect(
    grid.getByRole('checkbox', { name: 'Select all tasks in In progress' }),
  ).toBeDisabled();
  await first.click();
  await expect(group).toHaveAttribute('aria-checked', 'mixed');
  await group.focus();
  await group.press('Space');
  await expect(group).toBeChecked();
  await expect(first).toBeChecked();
  await expect(second).toBeChecked();
  await expect(bar).toContainText('2 selected');
  await expect(disclosure).toHaveAttribute('aria-expanded', 'true');

  await disclosure.click();
  await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
  await expect(first).toBeHidden();
  await expect(group).toBeChecked();
  await group.click();
  await expect(group).not.toBeChecked();
  await expect(bar).toBeHidden();
  await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
  expect(gateway.writes).toEqual([]);
});

test('closing row actions restores the task button, and the ellipsis still opens the details', async ({
  page,
}) => {
  const gateway = await stubGateway(page);
  await page.goto(`atelier-nord/l/${sprint14.id}/list`);
  const grid = page.getByRole('grid', { name: 'Tasks of the list Sprint 14' });
  const title = grid.getByRole('button', { name: /Organization quotas page/ });
  await title.press('Shift+F10');
  const menu = page.getByRole('menu', { name: 'Task actions' });
  await expect(menu).toContainText('CAD-483');
  await expect.soft(menu.getByRole('menuitem', { name: 'Open' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(title).toBeFocused();
  await grid.getByRole('button', { name: 'Open CAD-483', exact: true }).press('Enter');
  await expect(page).toHaveURL(/task=CAD-483/);
  expect(gateway.writes).toEqual([]);
});

test.describe('row context menu on a touch screen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('holding cell padding opens just the task menu and lifting the finger keeps it open', async ({
    page,
    browserName,
  }) => {
    // A finger held on the screen is a trusted touch only the Chromium protocol can send: Playwright
    // offers WebKit a tap, which lifts at once. The hold itself is the brick's (`cwContextMenu`).
    test.skip(browserName !== 'chromium', 'a held touch needs the Chromium input protocol');
    const gateway = await stubGateway(page);
    await page.goto(`atelier-nord/l/${sprint14.id}/list`);
    const cell = page.getByRole('gridcell').filter({ hasText: 'Organization quotas page' });
    await cell.scrollIntoViewIfNeeded();
    const point = await cell.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      const x = Math.ceil(bounds.left) + 2;
      const y = Math.floor(bounds.top + bounds.height / 2);
      return { x, y, isPadding: document.elementFromPoint(x, y) === element };
    });
    expect(point.isPadding).toBe(true);

    const clicks = await page.evaluateHandle(() => {
      const seen = { count: 0 };
      document.addEventListener(
        'click',
        () => {
          seen.count++;
        },
        { capture: true, once: true },
      );
      return seen;
    });
    const touch = await page.context().newCDPSession(page);
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: point.x, y: point.y }],
    });
    const menu = page.getByRole('menu', { name: 'Task actions' });
    try {
      await expect(menu).toContainText('CAD-483');
    } finally {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await touch.detach();
    }
    await expect(menu.getByRole('menuitem', { name: 'Open' })).toBeVisible();
    await expect(page.getByRole('menu')).toHaveCount(1);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await clicks.evaluate((seen) => seen.count)).toBe(0);
    await menu.getByRole('menuitem', { name: 'Open' }).tap();
    await expect(page).toHaveURL(/task=CAD-483/);
    expect(gateway.writes).toEqual([]);
  });
});
