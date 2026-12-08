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

interface StoredMessage {
  readonly icon: string;
  readonly text: string;
  readonly clearAfter: string;
  readonly clearsAt: string | null;
}

interface Gateway {
  /** Writes received, as `METHOD /path If-Match`. */
  readonly writes: string[];
}

/** Stubs `config.json` and the `/v1/**` routes of the shell and of the status message. */
async function stubGateway(page: Page): Promise<Gateway> {
  const writes: string[] = [];
  let message: StoredMessage | null = null;
  let version = 4;

  await page.route('**/config.json', async (route: Route) => {
    const origin = new URL(route.request().url()).origin;
    await route.fulfill({ json: { apiUrl: origin } });
  });

  await page.route('**/v1/**', async (route: Route) => {
    const request: Request = route.request();
    const url = new URL(request.url());
    const key = `${request.method()} ${url.pathname}`;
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
      case 'GET /v1/me/status-message':
        await route.fulfill({
          json: { statusMessage: message, version },
          headers: { ETag: `"${String(version)}"` },
        });
        return;
      case 'PUT /v1/me/status-message': {
        writes.push(`${key} ${request.headers()['if-match'] ?? ''}`);
        const body = request.postDataJSON() as { icon: string; text: string; clearAfter: string };
        version += 1;
        message = {
          ...body,
          clearsAt: new Date(Date.now() + 3_600_000).toISOString(),
        };
        await route.fulfill({
          json: { statusMessage: message, version },
          headers: { ETag: `"${String(version)}"` },
        });
        return;
      }
      case 'DELETE /v1/me/status-message':
        writes.push(`${key} ${request.headers()['if-match'] ?? ''}`);
        version += 1;
        message = null;
        await route.fulfill({ status: 204, headers: { ETag: `"${String(version)}"` } });
        return;
      default:
        await route.fulfill(
          workspaceRead(key) ?? {
            status: 404,
            json: {
              type: 'about:blank',
              title: 'Never shown',
              status: 404,
              code: 'route.not-found',
            },
          },
        );
    }
  });

  return { writes };
}

/**
 * Function iconGridLayout
 *
 * @description
 * Measures how the options of an open icon picker are laid out: whether they wrap into several
 * rows, share one size, keep clear of each other on a row and stay inside the picker.
 *
 * @param {Locator} picker - The open Message icon listbox.
 * @returns {Promise<{ perRow: number; total: number; uniform: boolean; apart: boolean; fits: boolean }>} The layout.
 */
async function iconGridLayout(
  picker: Locator,
): Promise<{ perRow: number; total: number; uniform: boolean; apart: boolean; fits: boolean }> {
  return picker.evaluate((element: HTMLElement) => {
    const boxes: DOMRect[] = [...element.querySelectorAll('[role="option"]')].map(
      (option: Element) => option.getBoundingClientRect(),
    );
    const first: DOMRect = boxes[0];
    const row: DOMRect[] = boxes.filter((box: DOMRect) => box.top === first.top);
    return {
      perRow: row.length,
      total: boxes.length,
      uniform: boxes.every(
        (box: DOMRect) => box.width === first.width && box.height === first.height,
      ),
      apart: row.every(
        (box: DOMRect, index: number) => index === 0 || box.left > row[index - 1].right,
      ),
      fits: element.scrollWidth <= element.clientWidth,
    };
  });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.sessionStorage.clear();
  });
});

test('sets a status message for 1 hour, shows it in the menu and clears it', async ({ page }) => {
  const gateway = await stubGateway(page);
  await page.goto('atelier-nord');
  const account = page.getByRole('button', { name: /^Account of Camille Martin/ });
  await expect(account).toHaveAccessibleName('Account of Camille Martin');

  await account.click();
  await page.getByRole('menuitem', { name: 'Set a status message' }).click();
  const dialog = page.getByRole('dialog', { name: 'Status message' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('0 / 80')).toBeVisible();
  const field = dialog.getByRole('combobox', { name: 'Message' });
  await field.fill('meet');
  const suggestions = page.getByRole('listbox', { name: 'Suggestions' });
  await expect(suggestions.getByRole('option')).toHaveText(['In a meeting']);
  await suggestions.getByRole('option', { name: 'In a meeting' }).click();
  await expect(field).toHaveValue('In a meeting');
  await expect(suggestions).toBeHidden();
  await expect(dialog.getByText('12 / 80')).toBeVisible();
  await dialog.getByRole('button', { name: 'Message icon: Meeting. Change' }).click();
  const icons = page.getByRole('listbox', { name: 'Message icon' });
  await expect(icons.getByRole('option')).toHaveCount(30);
  const layout = await iconGridLayout(icons);
  expect(layout).toMatchObject({ total: 30, uniform: true, apart: true, fits: true });
  expect(layout.perRow).toBeGreaterThan(1);
  expect(layout.perRow).toBeLessThan(30);
  await icons.getByRole('option', { name: 'Celebration' }).click();
  await expect(
    dialog.getByRole('button', { name: 'Message icon: Celebration. Change' }),
  ).toBeVisible();
  await dialog.getByRole('radio', { name: '1 h' }).click();
  const saved = page.waitForRequest(
    (request) =>
      request.method() === 'PUT' && new URL(request.url()).pathname === '/v1/me/status-message',
  );
  await dialog.getByRole('button', { name: 'Save' }).click();
  expect((await saved).postDataJSON()).toMatchObject({ icon: 'trophy' });

  await expect(dialog).toBeHidden();
  await expect(page.getByText('Status message set')).toBeVisible();
  await expect(page.getByText('In a meeting · cleared after 1 h')).toBeVisible();
  expect(gateway.writes).toEqual(['PUT /v1/me/status-message "4"']);
  await expect(account).toHaveAccessibleName('Account of Camille Martin — In a meeting');

  await account.click();
  const menu = page.getByRole('menu', { name: 'Account' });
  await expect(menu.getByRole('menuitem', { name: 'In a meeting' })).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Clear the status message' }).click();

  await expect(page.getByText('Status message cleared')).toBeVisible();
  expect(gateway.writes).toEqual([
    'PUT /v1/me/status-message "4"',
    'DELETE /v1/me/status-message "5"',
  ]);
  await expect(account).toHaveAccessibleName('Account of Camille Martin');
  await account.click();
  await expect(page.getByRole('menuitem', { name: 'Set a status message' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'In a meeting' })).toHaveCount(0);
});

test('the status icon picker fits in the profile on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await stubGateway(page);
  await page.goto('atelier-nord/account/profile');

  await page.getByTestId('status-message-icon').getByRole('button').click();
  const icons = page.getByRole('listbox', { name: 'Message icon' });
  await expect(icons).toBeInViewport({ ratio: 1 });
  await expect(icons.getByRole('option')).toHaveCount(30);
  const layout = await iconGridLayout(icons);
  expect(layout).toMatchObject({ total: 30, uniform: true, apart: true, fits: true });
  expect(layout.perRow).toBeGreaterThan(3);
  expect(layout.perRow).toBeLessThan(30);
});
