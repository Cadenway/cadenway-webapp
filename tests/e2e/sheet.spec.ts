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
  estimateMinutes: number | null;
  values: Record<string, number | string>;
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
    estimateMinutes: task.estimateMinutes,
    labels: ['Auth'],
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
async function stubGateway(page: Page): Promise<{ writes: { key: string; body: unknown }[] }> {
  const writes: { key: string; body: unknown }[] = [];
  const tasks: StubTask[] = [
    {
      key: 'CAD-482',
      name: 'Redesign the SSO sign-in screen',
      status: 'progress',
      estimateMinutes: 240,
      values: { [points]: 5, [client]: 'Lumen Cooperative' },
      version: 3,
    },
    {
      key: 'CAD-479',
      name: 'Organization quotas page',
      status: 'done',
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
    const taskPatch = /^PATCH \/v1\/tasks\/(CAD-\d+)$/u.exec(key);
    if (taskPatch) {
      const body = request.postDataJSON() as { name?: string };
      writes.push({ key, body });
      const task = tasks.find((item: StubTask) => item.key === taskPatch[1]);
      if (!task) return route.fulfill(problem(404, 'task.not-found'));
      if (body.name !== undefined) task.name = body.name;
      task.version += 1;
      return route.fulfill({ json: toTask(task) });
    }
    if (/^GET \/v1\/tasks\/CAD-\d+\/time-summary$/u.test(key)) {
      return route.fulfill({
        json: { totalMinutes: 90, estimateMinutes: null } satisfies TaskTimeSummary,
      });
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
      case `GET /v1/lists/${sprint14.id}`:
        return route.fulfill({ json: sprint14 });
      case `GET /v1/lists/${sprint14.id}/counts`:
        return route.fulfill({ json: { list: sprint14, counts } });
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
        return route.fulfill({ json: { items: [{ name: 'Auth' }], nextCursor: null } });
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

test.describe('at 375 px', () => {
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
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toBeHidden();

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
  await expect(page.getByRole('menuitem', { name: 'Status' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(open).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/task=CAD-482/u);
  expect(gateway.writes).toEqual([]);
});
