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

/** What the faked shell recorded, read back from the page. */
interface ShellCalls {
  readonly setPreferences: unknown[];
  readonly restartToUpdate: number;
  readonly checkForUpdates: number;
}

/**
 * Stubs `config.json` and the `/v1/**` reads of the shell and of Account › Preferences; signed
 * out, every `/v1/**` route answers `401`.
 */
async function stubGateway(page: Page, signedIn = true): Promise<void> {
  await page.route('**/config.json', async (route: Route) => {
    const origin = new URL(route.request().url()).origin;
    await route.fulfill({ json: { apiUrl: origin } });
  });
  await page.route('**/v1/**', async (route: Route) => {
    const request: Request = route.request();
    const key = `${request.method()} ${new URL(request.url()).pathname}`;
    if (!signedIn) {
      await route.fulfill({
        status: 401,
        json: {
          type: 'about:blank',
          title: 'Never shown',
          status: 401,
          code: 'auth.session-expired',
        },
      });
      return;
    }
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
}

/**
 * Defines a desktop shell offering its settings and the update capabilities before the
 * application starts. Its commands record their calls on the window; `__readyUpdate(version)`
 * announces a downloaded update to the listener the application registered.
 */
async function asDesktopWindow(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const calls = { setPreferences: [] as unknown[], restartToUpdate: 0, checkForUpdates: 0 };
    let settings = { notifications: true, badge: true, closeToTray: false, globalShortcut: false };
    let ready: ((update: unknown) => void) | null = null;
    Object.assign(window, {
      __shellCalls: calls,
      __readyUpdate: (version: string): void => {
        ready?.({ version });
      },
      cadenwayDesktop: {
        version: '1.2.0',
        capabilities: [
          'preferences.read',
          'preferences.write',
          'update.on-ready',
          'update.restart',
          'update.check',
        ],
        getPreferences: () => Promise.resolve(settings),
        setPreferences: (patch: Record<string, boolean>) => {
          calls.setPreferences.push(patch);
          settings = { ...settings, ...patch };
          return Promise.resolve(settings);
        },
        onUpdateReady: (listener: (update: unknown) => void) => {
          ready = listener;
          return (): void => {
            ready = null;
          };
        },
        restartToUpdate: () => {
          calls.restartToUpdate += 1;
          return Promise.resolve();
        },
        checkForUpdates: () => {
          calls.checkForUpdates += 1;
          return Promise.resolve('up-to-date');
        },
      },
    });
  });
}

/** The calls the faked shell recorded. */
function shellCalls(page: Page): Promise<ShellCalls> {
  return page.evaluate(() => (window as unknown as { __shellCalls: ShellCalls }).__shellCalls);
}

test('the Desktop app settings are absent from a browser', async ({ page }) => {
  await stubGateway(page);
  await page.goto('atelier-nord/account/preferences');

  await expect(page.getByRole('heading', { name: 'Preferences' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Desktop app' })).toHaveCount(0);
});

test('the desktop window changes its settings and checks for updates', async ({ page }) => {
  await asDesktopWindow(page);
  await stubGateway(page);
  await page.goto('atelier-nord/account/preferences');

  const card = page.getByRole('region', { name: 'Desktop app' });
  await expect(card).toBeVisible();
  await expect(card.getByRole('switch', { name: 'Global shortcut' })).toBeVisible();
  await expect(card.getByRole('switch', { name: 'Launch when the computer starts' })).toHaveCount(
    0,
  );
  const badge = card.getByRole('switch', { name: 'Badge on the icon' });
  await expect(badge).toBeChecked();

  await badge.click();
  await expect(badge).not.toBeChecked();
  await expect
    .poll(async () => (await shellCalls(page)).setPreferences)
    .toEqual([{ badge: false }]);

  await card.getByRole('button', { name: 'Check for updates' }).click();
  await expect(
    card.getByText('Cadenway Desktop 1.2.0 · you have the latest version.'),
  ).toBeVisible();
  expect((await shellCalls(page)).checkForUpdates).toBe(1);
});

test('the update notice is usable on the sign-in screen too', async ({ page }) => {
  await asDesktopWindow(page);
  await stubGateway(page, false);
  await page.goto('login');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByTestId('auth-layout-toasts')).toBeAttached();

  await page.evaluate(() => {
    (window as unknown as { __readyUpdate: (version: string) => void }).__readyUpdate('1.3.0');
  });

  await expect(page.getByText('Update ready')).toBeVisible();
  await page.getByRole('button', { name: 'Restart' }).click();
  await expect.poll(async () => (await shellCalls(page)).restartToUpdate).toBe(1);
});

test('a downloaded update shows its notice, whose Restart restarts the shell', async ({ page }) => {
  await asDesktopWindow(page);
  await stubGateway(page);
  await page.goto('atelier-nord/account/preferences');
  await expect(page.getByRole('region', { name: 'Desktop app' })).toBeVisible();

  await page.evaluate(() => {
    (window as unknown as { __readyUpdate: (version: string) => void }).__readyUpdate('1.3.0');
  });

  await expect(page.getByText('Update ready')).toBeVisible();
  await expect(
    page.getByText('Cadenway Desktop 1.3.0 will be installed at the next restart.'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Restart' }).click();
  await expect.poll(async () => (await shellCalls(page)).restartToUpdate).toBe(1);
  await expect(page.getByText('Update ready')).toHaveCount(0);
});
