import { expect, test } from '@playwright/test';
import type { Locator, Page, Request, Route } from '@playwright/test';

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
const statusKeys = [
  ['triage', 'open'],
  ['backlog', 'open'],
  ['todo', 'open'],
  ['progress', 'active'],
  ['review', 'active'],
  ['testing', 'active'],
  ['waiting', 'active'],
  ['blocked', 'active'],
  ['done', 'closed'],
  ['cancelled', 'closed'],
] as const;
const product = {
  id: 'product',
  name: 'Product',
  prefix: 'CAD',
  description: null,
  icon: null,
  color: 'violet',
  visibility: 'organization',
  owner: { userId: user.id },
  statuses: Object.fromEntries(
    statusKeys.map(([key, category]) => [key, { category, name: null, hidden: false }]),
  ),
  nextKey: 'CAD-495',
  createdAt: '2026-11-01T10:00:00Z',
  version: 1,
};
const sprint14 = {
  id: 'sprint-14',
  spaceId: 'product',
  name: 'Sprint 14',
  icon: null,
  color: 'violet',
  sprint: { startDate: '2026-11-03', endDate: '2026-11-17', goal: null },
  createdAt: '2026-11-03T10:00:00Z',
  version: 1,
};

interface Gateway {
  /** Requests received, as `METHOD /path`. */
  readonly calls: string[];
  /** Bodies and idempotency keys of the creations. */
  readonly creations: { body: unknown; key: string | null }[];
  /** Bodies of the attachment upload reservations. */
  readonly uploads: unknown[];
  /** Number of files posted to the signed storage address. */
  readonly transfers: () => number;
}

/** Identifier of the attachment the upload stubs reserve. */
const attachmentId = '019a7004-3b2c-7d4e-8f5a-6b7c8d9e0f15';

function problem(status: number, code: string) {
  return { status, json: { type: 'about:blank', title: 'Never shown', status, code } };
}

/** Stubs `config.json` and the `/v1/**` routes of the shell and of the create dialog. */
async function stubGateway(page: Page, space = product, list = sprint14): Promise<Gateway> {
  const calls: string[] = [];
  const creations: { body: unknown; key: string | null }[] = [];
  const uploads: unknown[] = [];
  let transfers = 0;
  let created: Record<string, unknown> | null = null;

  await page.route('**/storage/upload', async (route: Route) => {
    transfers += 1;
    await route.fulfill({ status: 204, body: '' });
  });

  await page.route('**/config.json', async (route: Route) => {
    const origin = new URL(route.request().url()).origin;
    await route.fulfill({ json: { apiUrl: origin } });
  });

  await page.route('**/v1/**', async (route: Route) => {
    const request: Request = route.request();
    const url = new URL(request.url());
    const key = `${request.method()} ${url.pathname}`;
    calls.push(key);
    switch (key) {
      case 'GET /v1/me':
        await route.fulfill({ json: user });
        return;
      case 'GET /v1/organization':
        await route.fulfill({
          json: {
            ...atelierNord,
            description: null,
            website: null,
            defaultLanguage: 'en',
            createdAt: '2026-11-01T10:00:00Z',
            version: 1,
          },
        });
        return;
      case 'GET /v1/organizations':
        await route.fulfill({ json: { items: [atelierNord], nextCursor: null } });
        return;
      case 'GET /v1/inbox/unread-count':
        await route.fulfill({ json: { unreadCount: 0 } });
        return;
      case 'GET /v1/reminders':
        await route.fulfill({ json: { items: [], nextCursor: null, pendingCount: 0 } });
        return;
      case 'GET /v1/billing/subscription':
        await route.fulfill({
          json: {
            plan: 'team',
            seats: { used: 18, limit: 25 },
            guestCount: 2,
            storage: { attachmentBytesUsed: 1_000_000, limitBytes: 100_000_000_000 },
          },
        });
        return;
      case 'GET /v1/spaces':
        await route.fulfill({ json: { items: [space], nextCursor: null } });
        return;
      case 'GET /v1/spaces/product':
        await route.fulfill({ json: space });
        return;
      case 'GET /v1/spaces/product/lists':
        await route.fulfill({ json: { items: [list], nextCursor: null } });
        return;
      case 'GET /v1/spaces/product/overview':
        await route.fulfill({
          json: {
            spaceId: 'product',
            listCount: 1,
            taskCount: 0,
            items: [{ list, counts: { total: 0, open: 0, done: 0, cancelled: 0, late: 0 } }],
            nextCursor: null,
          },
        });
        return;
      case 'GET /v1/spaces/product/task-templates':
        await route.fulfill({ json: { items: [], nextCursor: null } });
        return;
      case 'GET /v1/members':
        await route.fulfill({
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
        return;
      case 'GET /v1/labels':
        await route.fulfill({ json: { items: [{ name: 'Front' }], nextCursor: null } });
        return;
      case 'POST /v1/lists/sprint-14/tasks': {
        const body = request.postDataJSON() as { name: string; status?: string };
        creations.push({ body, key: request.headers()['idempotency-key'] ?? null });
        created = {
          key: 'CAD-495',
          name: body.name,
          description: null,
          status: body.status ?? 'todo',
          cancelReason: null,
          cancelNote: null,
          priority: 'moyenne',
          assignees: [{ userId: user.id }],
          dueDate: null,
          startDate: null,
          estimateMinutes: null,
          labels: [],
          parentKey: null,
          listId: 'sprint-14',
          spaceId: 'product',
          subtaskCounts: { total: 0, closed: 0 },
          checklist: [],
          checklistCounts: { total: 0, done: 0 },
          completedAt: null,
          createdAt: '2026-11-08T09:00:00Z',
          createdBy: { userId: user.id },
          updatedAt: '2026-11-08T09:00:00Z',
          version: 1,
        };
        await route.fulfill({ status: 201, json: created });
        return;
      }
      case 'GET /v1/tasks/CAD-495/detail':
        await route.fulfill(
          created === null
            ? problem(404, 'task.not-found')
            : {
                json: {
                  task: created,
                  space,
                  list,
                  parent: null,
                  subtasks: [],
                  partial: [],
                },
              },
        );
        return;
      case 'GET /v1/tasks/CAD-495/watchers':
        await route.fulfill({
          json: { items: [], nextCursor: null, total: 0, callerFollows: false },
        });
        return;
      case 'GET /v1/tasks/CAD-495/reminder':
        await route.fulfill(problem(404, 'reminder.not-found'));
        return;
      case 'POST /v1/tasks/CAD-495/attachments': {
        const body = request.postDataJSON() as { fileName: string };
        uploads.push(body);
        await route.fulfill({
          status: 201,
          json: {
            id: attachmentId,
            method: 'POST',
            url: `${url.origin}/storage/upload`,
            fields: { 'Content-Type': 'image/png' },
            expiresAt: '2026-11-08T09:05:00Z',
          },
        });
        return;
      }
      case `POST /v1/tasks/CAD-495/attachments/${attachmentId}/completion`:
        await route.fulfill({
          json: {
            id: attachmentId,
            taskKey: 'CAD-495',
            fileName: 'capture.png',
            contentType: 'image/png',
            sizeBytes: 2048,
            authorUserId: user.id,
            uploadedAt: '2026-11-08T09:00:00Z',
            version: 1,
          },
        });
        return;
      default:
        await route.fulfill(workspaceRead(key) ?? problem(404, 'route.not-found'));
    }
  });

  return { calls, creations, uploads, transfers: () => transfers };
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.sessionStorage.clear();
  });
});

test('N opens the create dialog, a task is created and the toast offers Open', async ({ page }) => {
  const gateway = await stubGateway(page);
  await page.goto('atelier-nord');
  await expect(page.getByRole('heading', { name: 'Hello Camille' })).toBeVisible();

  await page.keyboard.press('n');

  const dialog = page.getByRole('dialog', { name: 'Create a task' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('task-create-destination')).toContainText('Sprint 14');
  await expect(dialog.getByTestId('task-create-next-key')).toHaveText('CAD-495');
  await expect(dialog.getByRole('button', { name: /Create the task/ })).toBeDisabled();

  await dialog.getByPlaceholder('Task name').fill('Prepare the sprint demo');
  await dialog.getByRole('button', { name: /Create the task/ }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByText('Task CAD-495 created')).toBeVisible();
  await expect(page.getByText('Sprint 14 · To do.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open' })).toBeVisible();
  expect(gateway.calls).toContain('POST /v1/lists/sprint-14/tasks');
  expect(gateway.creations[0].body).toMatchObject({
    name: 'Prepare the sprint demo',
    status: 'todo',
    priority: 'moyenne',
    assigneeIds: [user.id],
  });
  expect(gateway.creations[0].key).toMatch(/^[0-9a-f-]{36}$/);

  // `Open` shows the task's detail over the current page (`?task=<KEY>`).
  await page.getByRole('button', { name: 'Open' }).click();
  await expect(page).toHaveURL(/\/atelier-nord\?task=CAD-495$/);
  const detail = page.getByRole('dialog', { name: 'CAD-495' });
  await expect(detail.getByRole('textbox', { name: 'Title of the task' })).toHaveValue(
    'Prepare the sprint demo',
  );
});

test('long destination names fit the create dialog after its viewport narrows', async ({
  page,
}) => {
  const spaceName = 'W'.repeat(200);
  const listName = 'M'.repeat(200);
  await stubGateway(page, { ...product, name: spaceName }, { ...sprint14, name: listName });
  await page.setViewportSize({ width: 900, height: 760 });
  await page.goto('atelier-nord');
  await expect(page.getByRole('heading', { name: 'Hello Camille' })).toBeVisible();
  await page.keyboard.press('n');
  const dialog = page.getByRole('dialog', { name: 'Create a task' });
  const destination = dialog.getByTestId('task-create-destination');
  await expect(destination).toContainText(spaceName);
  await expect(destination).toContainText(listName);
  for (const width of [900, 450, 320]) {
    await page.setViewportSize({ width, height: 380 });
    for (const control of [destination, dialog.getByPlaceholder('Task name')]) {
      await expect
        .poll(() =>
          control.evaluate((element) => {
            const dialogBounds = element.closest('[role="dialog"]')?.getBoundingClientRect();
            const bounds = element.getBoundingClientRect();
            return (
              dialogBounds !== undefined &&
              bounds.left >= dialogBounds.left &&
              bounds.right <= dialogBounds.right + 1
            );
          }),
        )
        .toBe(true);
    }
  }
});

test('files dropped in the create dialog are attached to the created task', async ({ page }) => {
  const gateway = await stubGateway(page);
  await page.goto('atelier-nord');
  await expect(page.getByRole('heading', { name: 'Hello Camille' })).toBeVisible();
  await page.keyboard.press('n');
  const dialog = page.getByRole('dialog', { name: 'Create a task' });
  await expect(dialog.getByTestId('task-create-next-key')).toHaveText('CAD-495');

  const zone = dialog.getByTestId('task-create-files');
  await expect(zone).toContainText('Drag files here or browse');
  await expect(zone).toContainText('25 MB max per file');
  await zone.locator('input[type="file"]').setInputFiles({
    name: 'capture.png',
    mimeType: 'image/png',
    buffer: Buffer.alloc(2048),
  });
  const files = dialog.getByRole('list', { name: 'Files to attach' });
  await expect(files.getByRole('listitem')).toHaveText(['capture.png (2 KB)']);
  await expect(files.getByRole('button', { name: 'Remove capture.png (2 KB)' })).toBeVisible();

  await dialog.getByPlaceholder('Task name').fill('Fix the sign-in crash');
  await dialog.getByRole('button', { name: /Create the task/ }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByText('Task CAD-495 created')).toBeVisible();
  await expect
    .poll(() => gateway.calls)
    .toContain(`POST /v1/tasks/CAD-495/attachments/${attachmentId}/completion`);
  expect(gateway.uploads).toEqual([
    { fileName: 'capture.png', contentType: 'image/png', sizeBytes: 2048 },
  ]);
  expect(gateway.transfers()).toBe(1);
  await expect(page.getByText('Could not attach capture.png')).toBeHidden();
});

/**
 * Asserts that the status split button spans `cell`: the main part starts at its left edge and the
 * caret ends at its right edge.
 */
async function expectFullWidth(cell: Locator): Promise<void> {
  const box = await cell.boundingBox();
  const main = await cell.getByRole('button', { name: /^Status: / }).boundingBox();
  const caret = await cell.getByRole('button', { name: 'Choose a status' }).boundingBox();
  expect(box).not.toBeNull();
  expect(main).not.toBeNull();
  expect(caret).not.toBeNull();
  if (box === null || main === null || caret === null) return;
  expect(Math.abs(main.x - box.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(caret.x + caret.width - (box.x + box.width))).toBeLessThanOrEqual(2);
  expect(main.width).toBeGreaterThan(caret.width * 4);
}

test('status descriptions align with their labels beside a centered icon', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await stubGateway(page);
  await page.goto('atelier-nord');
  await expect(page.getByRole('heading', { name: 'Hello Camille' })).toBeVisible();
  await page.keyboard.press('n');
  await page.getByRole('button', { name: 'Choose a status' }).click();

  const option = page.getByRole('menuitem', { name: 'To do', exact: true });
  await expect(option).toHaveAccessibleDescription('Ready to start');
  // The overlay can move between frames as it settles. Measure all three boxes in one frame.
  const { label, hint, icon } = await option.evaluate((button) => {
    const label = button.querySelector('cw-status-icon + span');
    const hint = document.getElementById(button.getAttribute('aria-describedby') ?? '');
    const icon = button.querySelector('cw-status-icon');
    if (!label || !hint || !icon) throw new Error('The status option is incomplete.');
    const bounds = (element: Element) => {
      const { top, bottom, left, right } = element.getBoundingClientRect();
      return { top, bottom, left, right };
    };
    return {
      label: bounds(label),
      hint: bounds(hint),
      icon: bounds(icon),
    };
  });
  expect(Math.abs(label.left - hint.left)).toBeLessThanOrEqual(1);
  expect(hint.top).toBeGreaterThanOrEqual(label.bottom - 1);
  expect(icon.right).toBeLessThan(label.left);
  const center = (label.top + hint.bottom) / 2;
  expect(Math.abs((icon.top + icon.bottom) / 2 - center)).toBeLessThanOrEqual(1);
});

for (const motion of ['no-preference', 'reduce'] as const) {
  test(`changing a draft status respects the ${motion} motion preference`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await stubGateway(page);
    await page.goto('atelier-nord');
    await expect(page.getByRole('heading', { name: 'Hello Camille' })).toBeVisible();
    await page.keyboard.press('n');
    const dialog = page.getByRole('dialog', { name: 'Create a task' });
    const main = dialog.getByRole('button', { name: /^Status: To do/ });
    await expect(main).toBeVisible();
    const observed = await main.evaluate(async (button: HTMLButtonElement) => {
      const icon = button.querySelector('cw-status-icon');
      const label = icon?.nextElementSibling;
      if (!icon || !label) throw new Error('The rendered status icon or label is missing.');
      const frame = () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      await frame();
      await frame();
      button.click();
      await frame();
      await frame();
      const moving = (element: Element) =>
        element
          .getAnimations({ subtree: true })
          .some((animation) => Number(animation.effect?.getComputedTiming().duration) > 1);
      return { status: icon.getAttribute('data-status'), icon: moving(icon), label: moving(label) };
    });
    expect(observed).toEqual({
      status: 'progress',
      icon: motion === 'no-preference',
      label: motion === 'no-preference',
    });
  });
}

test('the status picker fills its column and the detail header follows its pending change', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await stubGateway(page);
  await page.goto('atelier-nord');
  await expect(page.getByRole('heading', { name: 'Hello Camille' })).toBeVisible();
  await page.keyboard.press('n');
  const dialog = page.getByRole('dialog', { name: 'Create a task' });
  await expect(dialog.getByTestId('task-create-next-key')).toHaveText('CAD-495');

  const properties = dialog.getByRole('group', { name: 'Task properties' });
  await expectFullWidth(properties);
  const priority = await properties.getByRole('button', { name: /Priority: Medium/ }).boundingBox();
  const column = await properties.boundingBox();
  expect(priority?.width).toBeCloseTo(column?.width ?? 0, 0);

  await dialog.getByPlaceholder('Task name').fill('Prepare the sprint demo');
  await dialog.getByRole('button', { name: /Create the task/ }).click();
  await page.getByRole('button', { name: 'Open' }).click();
  const detail = page.getByRole('dialog', { name: 'CAD-495' });
  const status = detail.getByTestId('task-property-status');
  await expectFullWidth(status);
  const displayed = await status
    .getByRole('button', { name: /^Status: To do/ })
    .evaluate(async (button: HTMLButtonElement) => {
      button.click();
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
      return button
        .closest('[role="dialog"]')
        ?.querySelector('[data-testid="task-detail-status"]')
        ?.textContent.trim();
    });
  expect(displayed).toBe('In progress');
});

test('Escape closes an open menu first, then the dialog', async ({ page }) => {
  await stubGateway(page);
  await page.goto('atelier-nord');
  await expect(page.getByRole('heading', { name: 'Hello Camille' })).toBeVisible();
  await page.keyboard.press('n');
  const dialog = page.getByRole('dialog', { name: 'Create a task' });
  await expect(dialog).toBeVisible();

  await dialog.getByRole('button', { name: /Priority: Medium/ }).click();
  await expect(page.getByRole('menu', { name: 'Priority' })).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(page.getByRole('menu', { name: 'Priority' })).toBeHidden();
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
