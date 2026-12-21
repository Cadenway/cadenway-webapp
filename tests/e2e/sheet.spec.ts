import type { CustomFieldDefinitionPage, TaskTimeSummary } from '@cadenway/api-client';
import { expect, test } from '@playwright/test';
import type { Page, Request, Route } from '@playwright/test';

import { workspaceRead } from './workspace-reads';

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
const backlog = {
  ...sprint14,
  id: '019a6000-0000-7000-8000-000000000102',
  name: 'Backlog',
  sprint: null,
};
const counts = { total: 2, open: 1, done: 1, cancelled: 0, late: 0 };
const points = '019a6000-0000-7000-8000-000000000201';
const client = '019a6000-0000-7000-8000-000000000202';
const customFields: CustomFieldDefinitionPage = {
  items: [
    {
      id: points,
      spaceId: product.id,
      name: 'Points',
      type: 'number',
      position: 0,
      sprintPoints: true,
      version: 1,
    },
    {
      id: client,
      spaceId: product.id,
      name: 'Client',
      type: 'text',
      position: 1,
      sprintPoints: false,
      version: 1,
    },
  ],
  nextCursor: null,
};

interface StubTask {
  key: string;
  name: string;
  status: string;
  dueDate?: string | null;
  labels?: string[];
  estimateMinutes: number | null;
  values: Record<string, number | string>;
  version: number;
  milestone?: boolean;
}

/** A task of Sprint 14 as the gateway answers it. */
function toTask(task: StubTask) {
  return {
    key: task.key,
    name: task.name,
    description: null,
    status: task.status,
    milestone: task.milestone ?? false,
    cancelReason: null,
    cancelNote: null,
    priority: 'haute',
    assignees: [{ userId: user.id }],
    dueDate: task.dueDate ?? null,
    startDate: null,
    estimateMinutes: task.estimateMinutes,
    labels: task.labels ?? ['Auth'],
    parentKey: null,
    listId: sprint14.id,
    spaceId: product.id,
    subtaskCounts: { total: 0, closed: 0 },
    checklist: [],
    checklistCounts: { total: 0, done: 0 },
    customFieldValues: task.values,
    completedAt: null,
    createdAt: '2026-11-03T09:00:00Z',
    createdBy: { userId: user.id },
    updatedAt: '2026-11-08T09:00:00Z',
    version: task.version,
  };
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
  options: {
    milestone?: boolean;
    secondList?: boolean;
    timeDetail?: boolean;
    firstTaskLabels?: string[];
    readOnly?: boolean;
  } = {},
): Promise<{ writes: { key: string; body: unknown }[] }> {
  const writes: { key: string; body: unknown }[] = [];
  const list = options.readOnly ? { ...sprint14, callerRole: 'view' } : sprint14;
  const tasks: StubTask[] = [
    {
      key: 'CAD-482',
      name: 'Redesign the SSO sign-in screen',
      labels: options.firstTaskLabels,
      status: 'progress',
      estimateMinutes: 240,
      values: { [points]: 5, [client]: 'Lumen Cooperative' },
      version: 3,
    },
    {
      key: 'CAD-479',
      name: 'Organization quotas page',
      status: 'done',
      milestone: options.milestone === true,
      estimateMinutes: 60,
      values: { [points]: 3 },
      version: 2,
    },
  ];

  await page.route('**/config.json', async (route: Route) => {
    const origin = new URL(route.request().url()).origin;
    await route.fulfill({ json: { apiUrl: origin } });
  });

  await page.route('**/v1/**', async (route: Route) => {
    const request: Request = route.request();
    const url = new URL(request.url());
    const key = `${request.method()} ${url.pathname}`;
    const taskLabel = /^POST \/v1\/tasks\/(CAD-\d+)\/labels\/(add|remove)$/u.exec(key);
    if (taskLabel) {
      const body = request.postDataJSON() as { name: string };
      writes.push({ key, body });
      const task = tasks.find((item: StubTask) => item.key === taskLabel[1]);
      if (!task) return route.fulfill(problem(404, 'task.not-found'));
      const labels = task.labels ?? ['Auth'];
      task.labels =
        taskLabel[2] === 'add'
          ? [...labels, body.name]
          : labels.filter((label: string) => label !== body.name);
      task.version += 1;
      return route.fulfill({ json: toTask(task) });
    }
    const taskPatch = /^PATCH \/v1\/tasks\/(CAD-\d+)$/u.exec(key);
    if (taskPatch) {
      const body = request.postDataJSON() as {
        name?: string;
        dueDate?: string | null;
      };
      writes.push({ key, body });
      const task = tasks.find((item: StubTask) => item.key === taskPatch[1]);
      if (!task) return route.fulfill(problem(404, 'task.not-found'));
      if (body.name !== undefined) task.name = body.name;
      if (body.dueDate !== undefined) task.dueDate = body.dueDate;
      task.version += 1;
      return route.fulfill({ json: toTask(task) });
    }
    if (/^GET \/v1\/tasks\/CAD-\d+\/time-summary$/u.test(key)) {
      return route.fulfill({
        json: { totalMinutes: 90, estimateMinutes: null } satisfies TaskTimeSummary,
      });
    }
    switch (key) {
      case 'POST /v1/tasks/bulk-actions': {
        const body = request.postDataJSON() as {
          selection: { taskKey: string }[];
          action: { type: 'status'; status: string };
        };
        writes.push({ key, body });
        const results = body.selection.map(({ taskKey }) => {
          const task = tasks.find((item: StubTask) => item.key === taskKey);
          if (!task) return { taskKey, status: 404 };
          task.status = body.action.status;
          task.version += 1;
          return { taskKey, version: task.version };
        });
        return route.fulfill({ json: { results, affectedCount: results.length } });
      }
      case 'GET /v1/tasks/CAD-482/detail':
        return route.fulfill(
          options.timeDetail
            ? {
                json: {
                  task: toTask(tasks[0]),
                  space: product,
                  list,
                  parent: null,
                  subtasks: [],
                  partial: [],
                },
              }
            : problem(404, 'task.not-found'),
        );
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
        return route.fulfill({
          json: { items: options.secondList ? [list, backlog] : [list], nextCursor: null },
        });
      case `GET /v1/spaces/${product.id}/task-templates`:
        return route.fulfill({ json: { items: [], nextCursor: null } });
      case `GET /v1/spaces/${product.id}/overview`:
        return route.fulfill({
          json: {
            spaceId: product.id,
            listCount: options.secondList ? 2 : 1,
            taskCount: tasks.length,
            items: options.secondList
              ? [
                  { list, counts },
                  { list: backlog, counts },
                ]
              : [{ list, counts }],
            nextCursor: null,
          },
        });
      case `GET /v1/spaces/${product.id}/milestones`:
        return route.fulfill({ json: { items: [], nextCursor: null, total: 0 } });
      case `GET /v1/lists/${sprint14.id}`:
        return route.fulfill({ json: list });
      case `GET /v1/lists/${sprint14.id}/counts`:
        return route.fulfill({ json: { list, counts } });
      case `GET /v1/lists/${sprint14.id}/grants`:
        return route.fulfill({ json: { items: [], nextCursor: null, total: 0 } });
      case `GET /v1/lists/${sprint14.id}/saved-views`:
        return route.fulfill({ json: { items: [], nextCursor: null } });
      case `GET /v1/lists/${sprint14.id}/custom-fields`:
        return route.fulfill({ json: customFields });
      case `QUERY /v1/lists/${sprint14.id}/tasks`: {
        const body = request.postDataJSON() as { milestone?: boolean };
        const items = body.milestone ? [] : tasks.map(toTask);
        return route.fulfill({ json: { items, nextCursor: null, total: items.length } });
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
        return route.fulfill({
          json: { items: [{ name: 'Auth' }, { name: 'Design' }], nextCursor: null },
        });
      default:
        return route.fulfill(workspaceRead(key) ?? problem(404, 'route.not-found'));
    }
  });

  return { writes };
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    window.sessionStorage.clear();
  });
});

test('the sheet shows a flat grid of Sprint 14 with its hint, custom fields and totals', async ({
  page,
}) => {
  await stubGateway(page);
  await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);

  const sheet = page.getByTestId('sheet-view');
  await expect(sheet.getByTestId('sheet-title')).toHaveText('2 tasks · 5 h · 8 points');
  await expect(
    sheet.getByText('Click a cell to edit it · arrows to move · Enter validates, Esc cancels.'),
  ).toBeVisible();
  const grid = page.getByRole('grid', { name: 'Sheet of the tasks of Sprint 14' });
  await expect(grid.getByText('Redesign the SSO sign-in screen')).toBeVisible();
  await expect(grid.getByRole('columnheader', { name: 'Points' })).toBeVisible();
  await expect(grid.getByRole('columnheader', { name: 'Client' })).toBeVisible();
  await expect(grid.getByText('Lumen Cooperative')).toBeVisible();
  // The header, one row per task and the footer: no group row, no selection column.
  await expect(grid.getByRole('row')).toHaveCount(4);
  await expect(page.getByRole('button', { name: /^Group/ })).toHaveCount(0);
  await expect(grid.getByRole('checkbox')).toHaveCount(0);
  await expect(grid.getByText('1 done')).toBeVisible();
  await expect(grid.getByText('Σ 8')).toBeVisible();
});

test('a click edits a cell, Enter validates and Escape cancels', async ({ page }) => {
  const gateway = await stubGateway(page);
  await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
  const grid = page.getByRole('grid', { name: 'Sheet of the tasks of Sprint 14' });

  await grid.getByText('Organization quotas page').click();
  const quotas = grid.getByRole('textbox', { name: 'Name of CAD-479' });
  await expect(quotas).toBeFocused();
  await quotas.fill('Quotas page draft');
  await quotas.press('Escape');
  await expect(quotas).toBeHidden();
  await expect(grid.getByText('Organization quotas page')).toBeVisible();
  expect(gateway.writes).toEqual([]);

  await grid.getByText('Redesign the SSO sign-in screen').click();
  const name = grid.getByRole('textbox', { name: 'Name of CAD-482' });
  await name.fill('Redesign the SSO screen');
  await name.press('Enter');
  await expect(name).toBeHidden();
  await expect(grid.getByText('Redesign the SSO screen')).toBeVisible();
  await expect
    .poll(() => gateway.writes)
    .toContainEqual({
      key: 'PATCH /v1/tasks/CAD-482',
      body: { name: 'Redesign the SSO screen' },
    });
});

test('a status cell opens its choices on one click and saves the chosen status', async ({
  page,
}) => {
  const gateway = await stubGateway(page);
  await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
  const grid = page.getByRole('grid', { name: 'Sheet of the tasks of Sprint 14' });
  const row = grid.getByRole('row').filter({ hasText: 'Redesign the SSO sign-in screen' });
  const statusCell = row.getByRole('gridcell').nth(1);

  await expect(statusCell).toContainText('In progress');
  await statusCell.click({ position: { x: 135, y: 18 } });
  const menu = page.getByRole('menu', { name: 'Status' });
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: /^To do/u }).click();
  await expect(menu).toBeHidden();
  await expect(statusCell).toContainText('To do');
  await expect
    .poll(() => gateway.writes)
    .toContainEqual({
      key: 'POST /v1/tasks/bulk-actions',
      body: {
        selection: [{ taskKey: 'CAD-482', version: 3 }],
        action: { type: 'status', status: 'todo' },
      },
    });
});

test('a milestone status cell offers milestone choices', async ({ page }) => {
  const gateway = await stubGateway(page, { milestone: true });
  await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
  const grid = page.getByRole('grid', { name: 'Sheet of the tasks of Sprint 14' });
  const row = grid.getByRole('row').filter({ hasText: 'Organization quotas page' });

  await row.getByRole('gridcell').nth(1).click();
  const menu = page.getByRole('menu', { name: 'Status' });
  await expect(menu.getByRole('menuitem', { name: /^At risk/u })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: /^Reached/u })).toBeVisible();
  await page.keyboard.press('Escape');
  expect(gateway.writes).toEqual([]);
});

test('the status selector scrolls while all row actions fit in their menu', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const gateway = await stubGateway(page);
  await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
  const grid = page.getByRole('grid', { name: 'Sheet of the tasks of Sprint 14' });
  const row = grid.getByRole('row').filter({ hasText: 'Redesign the SSO sign-in screen' });

  await row.getByRole('gridcell').nth(1).click();
  const choices = page.getByRole('menu', { name: 'Status' });
  await expect(choices).toBeVisible();
  await expect
    .poll(() => choices.evaluate((menu) => menu.scrollHeight - menu.clientHeight))
    .toBeGreaterThan(0);
  await page.keyboard.press('End');
  await expect(choices.getByRole('menuitem').last()).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(choices).toBeHidden();

  await row.getByRole('gridcell').first().click({ button: 'right' });
  const actions = page.getByRole('menu', { name: 'Task actions' });
  await expect(actions).toBeVisible();
  await expect
    .poll(() => actions.evaluate((menu) => menu.scrollHeight - menu.clientHeight))
    .toBeLessThanOrEqual(1);
  await expect(actions.getByRole('menuitem').last()).toBeInViewport();
  expect(gateway.writes).toEqual([]);
});

test('Enter and F2 open a status cell and Escape returns focus to the grid', async ({ page }) => {
  const gateway = await stubGateway(page);
  await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
  const grid = page.getByRole('grid', { name: 'Sheet of the tasks of Sprint 14' });
  const row = grid.getByRole('row').filter({ hasText: 'Redesign the SSO sign-in screen' });
  const statusCell = row.getByRole('gridcell').nth(1);

  for (const key of ['Enter', 'F2']) {
    await statusCell.focus();
    await page.keyboard.press(key);
    await expect(page.getByRole('menu', { name: 'Status' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu', { name: 'Status' })).toBeHidden();
    await expect(statusCell).toBeFocused();
  }
  expect(gateway.writes).toEqual([]);
});

test('priority and assignees open their choices directly from the cells', async ({ page }) => {
  const gateway = await stubGateway(page);
  await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
  const grid = page.getByRole('grid', { name: 'Sheet of the tasks of Sprint 14' });
  const row = grid.getByRole('row').filter({ hasText: 'Redesign the SSO sign-in screen' });

  await row.getByRole('gridcell').nth(2).click();
  const priority = page.getByRole('menu', { name: 'Priority' });
  await expect(priority.getByRole('menuitem', { name: 'Urgent' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(priority).toBeHidden();

  await row.getByRole('gridcell').nth(3).click();
  const assignees = page.getByRole('menu', { name: 'Assign' });
  await expect(assignees.getByRole('menuitemcheckbox', { name: /Camille Martin/u })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(assignees).toBeHidden();
  expect(gateway.writes).toEqual([]);
});

test('label choices stay open while a label is added to the task', async ({ page }) => {
  const gateway = await stubGateway(page);
  await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
  const grid = page.getByRole('grid', { name: 'Sheet of the tasks of Sprint 14' });
  const row = grid.getByRole('row').filter({ hasText: 'Redesign the SSO sign-in screen' });

  await row.getByRole('gridcell').nth(7).click();
  const menu = page.getByRole('menu');
  const auth = menu.getByRole('menuitemcheckbox', { name: 'Auth' });
  const design = menu.getByRole('menuitemcheckbox', { name: 'Design' });
  await expect(auth).toBeChecked();
  await expect(design).not.toBeChecked();
  await design.click();
  await expect(menu).toBeVisible();
  await expect(design).toBeChecked();
  await expect
    .poll(() => gateway.writes)
    .toContainEqual({
      key: 'POST /v1/tasks/CAD-482/labels/add',
      body: { name: 'Design' },
    });
  await expect(row.getByText('Design', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
});

test('a list cell offers another list as a destination', async ({ page }) => {
  const gateway = await stubGateway(page, { secondList: true });
  await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
  const grid = page.getByRole('grid', { name: 'Sheet of the tasks of Sprint 14' });
  const row = grid.getByRole('row').filter({ hasText: 'Redesign the SSO sign-in screen' });

  await row.getByRole('gridcell').nth(8).click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: 'Sprint 14' })).toHaveAttribute(
    'aria-current',
    'true',
  );
  await expect(menu.getByRole('menuitem', { name: /Backlog/u })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  expect(gateway.writes).toEqual([]);
});

test('a due date cell opens the calendar with shortcuts and Escape keeps the value', async ({
  page,
}) => {
  const gateway = await stubGateway(page);
  await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
  const grid = page.getByRole('grid', { name: 'Sheet of the tasks of Sprint 14' });
  const row = grid.getByRole('row').filter({ hasText: 'Redesign the SSO sign-in screen' });
  const dueCell = row.getByRole('gridcell').nth(4);

  await dueCell.click();
  const calendar = page.getByRole('dialog', { name: 'Due date of CAD-482' });
  await expect(calendar).toBeVisible();
  const today = calendar.getByRole('button', { name: 'Today' });
  await expect(today).toBeVisible();
  await expect(calendar.getByRole('button', { name: 'Clear' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(calendar).toBeHidden();
  await expect(dueCell).toBeFocused();
  expect(gateway.writes).toEqual([]);
});

test('the due date calendar lets Tab and Shift + Tab move freely and Escape returns to the cell', async ({
  page,
}) => {
  const gateway = await stubGateway(page);
  await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
  const grid = page.getByRole('grid', { name: 'Sheet of the tasks of Sprint 14' });
  const row = grid.getByRole('row').filter({ hasText: 'Redesign the SSO sign-in screen' });
  const dueCell = row.getByRole('gridcell').nth(4);

  await dueCell.focus();
  await page.keyboard.press('Enter');
  const calendar = page.getByRole('dialog', { name: 'Due date of CAD-482' });
  await expect(calendar).toBeVisible();
  const previous = calendar.getByRole('button', { name: 'Previous month' });
  const next = calendar.getByRole('button', { name: 'Next month' });
  const day = calendar
    .getByRole('grid')
    .getByRole('button')
    .and(calendar.locator('[tabindex="0"]'));
  await expect(day).toBeFocused();
  const today = calendar.getByRole('button', { name: 'Today' });

  await day.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(next).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(previous).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(next).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(day).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(today).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(day).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(calendar).toBeHidden();
  await expect(dueCell).toBeFocused();
  expect(gateway.writes).toEqual([]);
});

test('Tab crosses the property cells without opening them, and Enter, F2 or a click opens one', async ({
  page,
}) => {
  const gateway = await stubGateway(page);
  await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
  const grid = page.getByRole('grid', { name: 'Sheet of the tasks of Sprint 14' });
  const row = grid.getByRole('row').filter({ hasText: 'Redesign the SSO sign-in screen' });
  const statusMenu = page.getByRole('menu', { name: 'Status' });
  const priorityMenu = page.getByRole('menu', { name: 'Priority' });
  const assigneesMenu = page.getByRole('menu', { name: 'Assign' });
  const calendar = page.getByRole('dialog', { name: 'Due date of CAD-482' });

  await grid.getByText('Redesign the SSO sign-in screen').click();
  await expect(grid.getByRole('textbox', { name: 'Name of CAD-482' })).toBeFocused();
  await page.keyboard.press('Tab');
  const status = row.getByRole('button', { name: 'Status of CAD-482' });
  await expect(status).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(row.getByRole('button', { name: 'Priority of CAD-482' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(row.getByRole('button', { name: 'Assignees of CAD-482' })).toBeFocused();
  await page.keyboard.press('Tab');
  const due = row.getByRole('button', { name: 'Due date of CAD-482' });
  await expect(due).toBeFocused();
  await expect(statusMenu).toBeHidden();
  await expect(priorityMenu).toBeHidden();
  await expect(assigneesMenu).toBeHidden();
  await expect(calendar).toBeHidden();

  await page.keyboard.press('F2');
  await expect(calendar).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(calendar).toBeHidden();
  await expect(row.getByRole('gridcell').nth(4)).toBeFocused();

  await row.getByRole('gridcell').nth(2).focus();
  await page.keyboard.press('Enter');
  await expect(priorityMenu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(priorityMenu).toBeHidden();
  await expect(row.getByRole('gridcell').nth(2)).toBeFocused();

  await row.getByRole('gridcell').nth(1).click();
  await expect(statusMenu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(statusMenu).toBeHidden();
  await expect(row.getByRole('gridcell').nth(1)).toBeFocused();

  await grid.getByText('Redesign the SSO sign-in screen').click();
  await expect(grid.getByRole('textbox', { name: 'Name of CAD-482' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(status).toBeFocused();
  await expect(statusMenu).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(statusMenu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(statusMenu).toBeHidden();
  await expect(row.getByRole('gridcell').nth(1)).toBeFocused();
  expect(gateway.writes).toEqual([]);
});

test('choosing Today in the due date cell saves a date', async ({ page }) => {
  const gateway = await stubGateway(page);
  await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
  const grid = page.getByRole('grid', { name: 'Sheet of the tasks of Sprint 14' });
  const row = grid.getByRole('row').filter({ hasText: 'Redesign the SSO sign-in screen' });

  await row.getByRole('gridcell').nth(4).click();
  const calendar = page.getByRole('dialog', { name: 'Due date of CAD-482' });
  await calendar.getByRole('button', { name: 'Today' }).click();
  await expect(calendar).toBeHidden();
  await expect
    .poll(() => gateway.writes)
    .toContainEqual({
      key: 'PATCH /v1/tasks/CAD-482',
      body: { dueDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/u) },
    });
});

test('a time spent cell opens the time panel in task detail', async ({ page }) => {
  await stubGateway(page, { timeDetail: true });
  await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
  const grid = page.getByRole('grid', { name: 'Sheet of the tasks of Sprint 14' });
  const row = grid.getByRole('row').filter({ hasText: 'Redesign the SSO sign-in screen' });
  await row.locator('[data-cw-col="estimate"]').click();
  await expect(row.getByRole('textbox', { name: 'Estimate of CAD-482' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(row.getByRole('button', { name: 'Labels of CAD-482' })).toBeFocused();
  await expect(page.getByRole('menu', { name: 'Labels' })).toBeHidden();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu', { name: 'Labels' })).toBeVisible();
  await expect(page).not.toHaveURL(/[?&]task=CAD-482/u);
  await page.keyboard.press('Escape');
  await expect(row.locator('[data-cw-col="labels"]')).toBeFocused();

  const timeButton = row.getByRole('button', { name: 'Time spent of CAD-482' });
  await page.keyboard.press('ArrowLeft');
  await expect(row.locator('[data-cw-col="spent"]')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(timeButton).toBeFocused();
  await expect(page).not.toHaveURL(/[?&]task=CAD-482/u);
  await timeButton.press('Enter');
  await expect(page).toHaveURL(/[?&]task=CAD-482/u);
  const timePanel = page.getByRole('dialog', { name: 'Add time spent' });
  await expect(timePanel).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(timePanel).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page).not.toHaveURL(/[?&]task=CAD-482/u);
  await expect(timeButton).toBeFocused();
});

test('a reader can navigate the sheet without opening editors or writing', async ({ page }) => {
  const gateway = await stubGateway(page, { readOnly: true, timeDetail: true });
  await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
  const grid = page.getByRole('grid', { name: 'Sheet of the tasks of Sprint 14' });
  const row = grid.getByRole('row').filter({ hasText: 'Redesign the SSO sign-in screen' });
  const statusCell = row.getByRole('gridcell').nth(1);

  await statusCell.click();
  await expect(page.getByRole('menu', { name: 'Status' })).toBeHidden();
  await statusCell.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu', { name: 'Status' })).toBeHidden();
  await expect(page).toHaveURL(/[?&]task=CAD-482/u);
  await expect(page.getByRole('dialog', { name: /CAD-482/u })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).not.toHaveURL(/[?&]task=CAD-482/u);

  await row.getByRole('gridcell').nth(2).click();
  await expect(page.getByRole('menu', { name: 'Priority' })).toBeHidden();
  await expect(row.getByRole('gridcell').nth(6)).toContainText('1 h 30');
  await expect(row.getByRole('button', { name: 'Time spent of CAD-482' })).toHaveCount(0);
  await row.getByText('Redesign the SSO sign-in screen').click();
  await expect(grid.getByRole('textbox', { name: 'Name of CAD-482' })).toBeHidden();
  expect(gateway.writes).toEqual([]);
});

test.describe('at 375 px', () => {
  test('long labels and their overflow count fit inside the labels cell', async ({ page }) => {
    const labels = ['W'.repeat(32), 'M'.repeat(32), 'Release'];
    await page.setViewportSize({ width: 375, height: 812 });
    await stubGateway(page, { firstTaskLabels: labels });
    await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
    const cell = page.getByRole('gridcell').filter({ hasText: labels[0] });
    const counter = cell.getByTitle('Release');
    await counter.scrollIntoViewIfNeeded();
    await expect(cell.getByTitle(labels[0])).toBeVisible();
    await expect(cell.getByTitle(labels[1])).toBeVisible();
    await expect(counter.locator('[aria-hidden="true"]')).toHaveText('+1');
    expect(await counter.ariaSnapshot()).toContain('Release');
    const content = await cell.locator('cw-task-label-chips').evaluate((element) => ({
      available: element.clientWidth,
      occupied: element.scrollWidth,
    }));
    expect(content.occupied).toBeLessThanOrEqual(content.available);
  });

  test('the status cell opens with a click and keyboard and Escape closes it', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const gateway = await stubGateway(page);
    await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
    const grid = page.getByRole('grid', { name: 'Sheet of the tasks of Sprint 14' });
    const row = grid.getByRole('row').filter({ hasText: 'Redesign the SSO sign-in screen' });
    const status = row.getByRole('gridcell').nth(1);
    const menu = page.getByRole('menu', { name: 'Status' });

    await status.click();
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(status).toBeFocused();

    const name = row.getByRole('gridcell').first();
    await name.focus();
    await page.keyboard.press('ArrowRight');
    await expect(status).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(status).toBeFocused();
    expect(gateway.writes).toEqual([]);
  });

  test('the grid scrolls sideways with every column, opens the task and the task menu', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const gateway = await stubGateway(page);
    await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
    const grid = page.getByRole('grid', { name: 'Sheet of the tasks of Sprint 14' });
    const row = grid.getByRole('row').filter({ hasText: 'Redesign the SSO sign-in screen' });

    await expect(row.getByTestId('sheet-name-status')).toBeHidden();
    await expect(grid.getByRole('columnheader', { name: 'Status' })).toHaveCount(1);
    await expect(grid.getByRole('columnheader', { name: 'Client' })).toHaveCount(1);

    await row.getByRole('button', { name: 'Actions on CAD-482' }).click();
    await expect(page.getByRole('menu', { name: 'Task actions' })).toBeVisible();
    await page.keyboard.press('Escape');
    // A submenu opened by the resting pointer closes along with the menu: wait until no menu is left.
    await expect(page.getByRole('menu')).toHaveCount(0);

    await row.getByText('Redesign the SSO sign-in screen').click();
    const name = grid.getByRole('textbox', { name: 'Name of CAD-482' });
    await expect(name).toBeFocused();
    await name.press('Escape');
    await expect(name).toBeHidden();

    await row.getByRole('button', { name: 'Open CAD-482' }).click();
    await expect(page).toHaveURL(/task=CAD-482/u);
    expect(gateway.writes).toEqual([]);
  });
});

test('at 1440 px the status icon stays in its column and the row button is absent', async ({
  page,
}) => {
  await stubGateway(page);
  await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
  const grid = page.getByRole('grid', { name: 'Sheet of the tasks of Sprint 14' });
  const row = grid.getByRole('row').filter({ hasText: 'Redesign the SSO sign-in screen' });
  await expect(row.getByText('Redesign the SSO sign-in screen')).toBeVisible();
  await expect(row.getByTestId('sheet-name-status')).toBeHidden();
  await expect(row.getByTestId('sheet-actions')).toBeHidden();
  await expect(grid.getByRole('columnheader', { name: 'Status' })).toBeVisible();
});

test('the keyboard alone opens a task: Tab to its open button, or Shift + F10 then Open', async ({
  page,
}) => {
  const gateway = await stubGateway(page);
  await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
  const grid = page.getByRole('grid', { name: 'Sheet of the tasks of Sprint 14' });
  await expect(grid.getByText('Redesign the SSO sign-in screen')).toBeVisible();

  await page.getByRole('button', { name: 'Columns' }).focus();
  await page.keyboard.press('Tab');
  const nameCell = grid
    .getByRole('gridcell')
    .filter({ hasText: 'Redesign the SSO sign-in screen' });
  await expect(nameCell).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(grid.getByRole('button', { name: 'Open CAD-482' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/task=CAD-482/u);

  await page.goto(`atelier-nord/l/${sprint14.id}/sheet`);
  await expect(grid.getByText('Redesign the SSO sign-in screen')).toBeVisible();
  await page.getByRole('button', { name: 'Columns' }).focus();
  await page.keyboard.press('Tab');
  await expect(nameCell).toBeFocused();
  await page.keyboard.press('Shift+F10');
  const open = page.getByRole('menu').getByRole('menuitem', { name: /^Open/u });
  await expect(open).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/task=CAD-482/u);
  expect(gateway.writes).toEqual([]);
});
