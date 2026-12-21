import type { Home } from '@cadenway/api-client';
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
const lumen = {
  id: '019a5f3c-8d2e-7c4a-9b1f-3e5d7a9c1c40',
  name: 'Lumen Cooperative',
  slug: 'lumen',
  role: 'member',
  memberCount: 42,
  plan: 'enterprise',
  joinedAt: '2026-10-01T10:00:00Z',
};
const mention = {
  id: '019a7000-1a2b-7c3d-8e4f-5a6b7c8d9e11',
  kind: 'mention',
  actor: { userId: '019a7000-1a2b-7c3d-8e4f-5a6b7c8d9e02', name: 'Nora Robert' },
  task: { taskKey: 'CAD-482', name: 'SSO flow review' },
  excerpt: '@Camille can you review the SSO flow before the Thursday demo?',
  status: null,
  createdAt: '2026-11-08T08:48:00Z',
  archivedAt: null,
  version: 1,
};

interface Gateway {
  /** Requests received, as `METHOD /path`. */
  readonly calls: string[];
}

function problem(status: number, code: string) {
  return { status, json: { type: 'about:blank', title: 'Never shown', status, code } };
}

/** Stubs `config.json` and every `/v1/**` route the workspace shell calls, for a signed-in owner. */
async function stubGateway(page: Page): Promise<Gateway> {
  const calls: string[] = [];
  let session = true;
  let current: typeof atelierNord | typeof lumen = atelierNord;
  let read = false;

  await page.route('**/config.json', async (route: Route) => {
    const origin = new URL(route.request().url()).origin;
    await route.fulfill({ json: { apiUrl: origin } });
  });

  await page.route('**/v1/**', async (route: Route) => {
    const request: Request = route.request();
    const url = new URL(request.url());
    const key = `${request.method()} ${url.pathname}`;
    calls.push(key);
    if (key === 'POST /v1/auth/sign-out') {
      session = false;
      await route.fulfill({ status: 204 });
      return;
    }
    if (!session) {
      await route.fulfill(problem(401, 'auth.session-expired'));
      return;
    }
    switch (key) {
      case 'GET /v1/me':
        await route.fulfill({ json: user });
        return;
      case 'GET /v1/organization':
        await route.fulfill({
          json: {
            ...current,
            description: null,
            website: null,
            defaultLanguage: 'en',
            createdAt: '2026-11-01T10:00:00Z',
            version: 1,
          },
        });
        return;
      case 'GET /v1/organizations':
        await route.fulfill({ json: { items: [atelierNord, lumen], nextCursor: null } });
        return;
      case 'PUT /v1/session/organization': {
        const { organizationId } = request.postDataJSON() as { organizationId: string };
        current = organizationId === lumen.id ? lumen : atelierNord;
        await route.fulfill({ json: { organizationId, role: current.role } });
        return;
      }
      case 'GET /v1/inbox/unread-count':
        await route.fulfill({ json: { unreadCount: read ? 0 : 1 } });
        return;
      case 'GET /v1/inbox/notifications':
        await route.fulfill({
          json: {
            items: [{ ...mention, readAt: read ? '2026-11-08T09:00:00Z' : null }],
            nextCursor: null,
            unreadCount: read ? 0 : 1,
          },
        });
        return;
      case 'POST /v1/inbox/notifications/read-all':
        read = true;
        await route.fulfill({ json: { markedRead: 1, unreadCount: 0 } });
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
            storage: { attachmentBytesUsed: 92_400_000_000, limitBytes: 100_000_000_000 },
          },
        });
        return;
      case 'GET /v1/search':
        await route.fulfill({
          json: {
            items:
              url.searchParams.get('q') === 'sso'
                ? [
                    {
                      kind: 'task',
                      taskKey: 'CAD-482',
                      name: 'SSO flow review',
                      status: 'review',
                    },
                  ]
                : [],
            nextCursor: null,
          },
        });
        return;
      default:
        await route.fulfill(workspaceRead(key) ?? problem(404, 'route.not-found'));
    }
  });

  return { calls };
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.sessionStorage.clear();
  });
});

test('the first navigation shows a loading state until the session resolves', async ({ page }) => {
  await stubGateway(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  let releaseSession: () => void = (): void => undefined;
  const session = new Promise<void>((resolve) => {
    releaseSession = resolve;
  });
  await page.route('**/v1/me', async (route: Route) => {
    await session;
    await route.fallback();
  });

  await page.goto('atelier-nord');
  const loading = page.getByRole('status', { name: 'Loading', exact: true });
  try {
    await expect(loading).toBeVisible();
    await expect(loading).toHaveAttribute('aria-busy', 'true');
    const placeholder = loading.locator('[data-animation="pulse"]').first();
    await expect(placeholder).toBeVisible();
    await expect(placeholder).toHaveCSS('animation-name', 'none');
  } finally {
    releaseSession();
  }
  await expect(page.getByRole('heading', { name: 'Hello Camille' })).toBeVisible();
  await expect(loading).toHaveCount(0);
});

test('the shell renders its rail, sidebar and banner', async ({ page }) => {
  const gateway = await stubGateway(page);

  await page.goto('atelier-nord');

  const rail = page.getByRole('navigation', { name: 'Applications' });
  await expect(rail.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  await expect(rail.getByRole('button', { name: /Inbox/ })).toBeVisible();
  await expect(rail.getByRole('button', { name: /Search/ })).toBeVisible();
  await expect(
    rail.getByRole('button', { name: 'Account of Camille Martin', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Team plan · 18 / 25 seats' })).toBeVisible();
  await expect(page.getByText('Storage nearly full')).toBeVisible();
  expect(gateway.calls.filter((call) => call === 'GET /v1/billing/subscription')).toHaveLength(1);
});

test('a full home activity feed leaves the list shortcuts beside it', async ({ page }) => {
  const longName = 'InternationalMerchantFulfillment'.repeat(3);
  const home: Home = {
    stats: { assigned: 0, late: 0, dueToday: 0, done: 0 },
    priorities: [],
    sprints: [],
    lists: [
      {
        list: {
          id: '019a6000-0000-7000-8000-000000000101',
          spaceId: '019a6000-0000-7000-8000-000000000001',
          name: longName,
          icon: 'flag',
          color: 'violet',
          sprint: null,
          createdAt: '2026-11-01T10:00:00Z',
          version: 1,
          callerRole: 'edit',
        },
        counts: { total: 12, open: 12, done: 0, cancelled: 0, late: 0 },
      },
    ],
  };
  const items = Array.from({ length: 30 }, (_, index) => ({
    ...mention,
    id: `019a7000-1a2b-7c3d-8e4f-${String(index).padStart(12, '0')}`,
    actor: { ...mention.actor, name: longName },
    task: { ...mention.task, name: longName },
    excerpt: longName,
    readAt: null,
  }));
  await stubGateway(page);
  await page.route(
    (url: URL) => url.pathname === '/v1/inbox/notifications',
    (route: Route) =>
      route.fulfill({ json: { items, nextCursor: null, unreadCount: items.length } }),
  );
  await page.route(
    (url: URL) => url.pathname === '/v1/me/home',
    (route: Route) => route.fulfill({ json: home }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('atelier-nord');

  const priorities = page.getByRole('region', { name: 'My priorities' });
  const lists = page.getByRole('region', { name: 'Lists', exact: true });
  const activity = page.getByRole('region', { name: 'Mentions and activity' });
  const feed = activity.getByTestId('inbox-digest');
  const rows = feed.getByTestId('notification-row');
  await expect(rows).toHaveCount(items.length);
  await expect(lists).toBeInViewport();
  await expect(lists.getByRole('link')).toHaveAccessibleName(new RegExp(longName, 'u'));
  expect((await activity.boundingBox())?.x).toBeGreaterThan(
    (await priorities.boundingBox())?.x ?? 0,
  );
  expect((await lists.boundingBox())?.x).toBe((await priorities.boundingBox())?.x);
  await expect(rows.last()).not.toBeInViewport();
  await rows.last().focus();
  await expect(rows.last()).toBeInViewport();
  expect(await feed.evaluate((list: HTMLElement) => list.scrollTop)).toBeGreaterThan(0);

  for (const width of [1024, 390]) {
    await page.setViewportSize({ width, height: 900 });
    expect((await activity.boundingBox())?.y).toBeGreaterThan((await lists.boundingBox())?.y ?? 0);
    expect((await activity.boundingBox())?.x).toBe((await priorities.boundingBox())?.x);
    expect(await feed.evaluate((list: HTMLElement) => list.scrollWidth - list.clientWidth)).toBe(0);
  }
});

for (const width of [1440, 1024]) {
  test(`the sidebar search spans the sidebar header below the organization row at ${String(width)} px`, async ({
    page,
  }) => {
    await stubGateway(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('atelier-nord');

    const search = page.getByTestId('search-button');
    await expect(search).toBeVisible();
    const widths = await search.evaluate((button: HTMLElement) => {
      const header = button.closest<HTMLElement>('cw-sidebar-header');
      if (header === null) return { button: 0, content: -1 };
      const style = getComputedStyle(header);
      return {
        button: button.getBoundingClientRect().width,
        content:
          header.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      };
    });
    expect(Math.abs(widths.button - widths.content)).toBeLessThanOrEqual(1);
    const collapse = await page.getByTestId('app-shell-sidebar-collapse').boundingBox();
    const box = await search.boundingBox();
    expect(box?.y ?? 0).toBeGreaterThanOrEqual((collapse?.y ?? 0) + (collapse?.height ?? 0));
  });
}

test('sidebar search ripples on press unless motion is reduced and opens the palette in both cases', async ({
  page,
}) => {
  await stubGateway(page);
  for (const reducedMotion of ['reduce', 'no-preference'] as const) {
    await page.emulateMedia({ reducedMotion });
    await page.goto('atelier-nord');
    const search = page.getByTestId('search-button');
    await search.click();
    await expect(search).toHaveCSS('overflow', 'hidden');
    if (reducedMotion === 'reduce') {
      await expect(search).not.toHaveAttribute('data-ripple');
    } else {
      await expect(search).toHaveAttribute('data-ripple');
    }
    await expect(page.getByRole('dialog', { name: 'Command palette' })).toBeVisible();
  }
});

test('Ctrl K opens the palette and a search shows its results', async ({ page }) => {
  const gateway = await stubGateway(page);
  await page.goto('atelier-nord');
  await expect(page.getByRole('heading', { name: 'Hello Camille' })).toBeVisible();

  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  await expect(palette).toBeVisible();
  await expect(palette.getByText('Enter', { exact: true })).toBeVisible();
  await palette.getByRole('combobox').fill('sso');

  await expect(palette.getByRole('option', { name: /SSO flow review/ })).toBeVisible();
  expect(gateway.calls).toContain('GET /v1/search');
  await palette.getByRole('combobox').fill('nowhere');
  await expect(palette.getByText('No results for “nowhere”.')).toBeVisible();
});

test('the inbox marks everything read and its badge clears', async ({ page }) => {
  await stubGateway(page);
  await page.goto('atelier-nord');
  const inbox = page.getByTestId('inbox-rail-item');
  await expect(inbox).toContainText('1');

  await inbox.click();
  const popover = page.getByTestId('inbox-popover');
  await expect(popover.getByText('Nora Robert')).toBeVisible();
  await expect(inbox).toHaveAttribute('aria-expanded', 'true');
  const tint = (element: Element): string[] => {
    const style: CSSStyleDeclaration = getComputedStyle(element);
    return [style.backgroundColor, style.color];
  };
  const current: string[] = await page
    .getByRole('navigation')
    .locator('[aria-current="page"]')
    .first()
    .evaluate(tint);
  await expect.poll(() => inbox.evaluate(tint)).toEqual(current);
  await expect(popover.getByRole('img', { name: 'Unread' })).toBeVisible();
  await popover.getByRole('button', { name: 'Mark all as read' }).click();

  await expect(popover.getByRole('img', { name: 'Unread' })).toHaveCount(0);
  await expect(popover.getByRole('button', { name: 'Mark all as read' })).toBeDisabled();
  await expect(inbox).not.toContainText('1');
});

test('the account menu signs out to the signed-out screen', async ({ page }) => {
  await stubGateway(page);
  await page.goto('atelier-nord');

  await page.getByRole('button', { name: /Account of Camille Martin/ }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();

  await expect(page).toHaveURL(/\/logged-out\?reason=signed-out$/);
  await expect(page.getByRole('heading', { name: 'You are signed out' })).toBeVisible();
});

test('the question mark key opens the keyboard shortcuts', async ({ page }) => {
  await stubGateway(page);
  await page.goto('atelier-nord');
  await expect(page.getByRole('heading', { name: 'Hello Camille' })).toBeVisible();

  await page.keyboard.press('?');

  const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Everywhere' })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Editing' })).toBeVisible();
});

test('the organizations menu switches to another organization', async ({ page }) => {
  const gateway = await stubGateway(page);
  await page.goto('atelier-nord');

  await page.getByRole('button', { name: /^Atelier Nord/ }).click();
  await expect(page.getByRole('menuitemradio', { name: /Atelier Nord/ })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.getByRole('menuitemradio', { name: /Lumen Cooperative/ }).click();

  await expect(page).toHaveURL(/\/lumen$/);
  await expect(page.getByRole('button', { name: /^Lumen Cooperative/ })).toBeVisible();
  expect(gateway.calls).toContain('PUT /v1/session/organization');
});
