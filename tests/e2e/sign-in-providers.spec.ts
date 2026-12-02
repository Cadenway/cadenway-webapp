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
  passwordChangedAt: '2026-08-12T09:00:00Z',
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
const providerUrl = 'https://oauth.provider.example/authorize?state=synthetic-link';

interface Gateway {
  /** Writes received, as `METHOD /path`. */
  readonly writes: string[];
}

function problem(status: number, code: string, details?: Record<string, unknown>) {
  return { status, json: { type: 'about:blank', title: 'Never shown', status, code, details } };
}

/**
 * Stubs `config.json` and the `/v1/**` routes of the shell and of `Security and sign-in`, with
 * GitHub the only configured provider, not linked until a link finishes. The first removal is
 * refused as the last sign-in method.
 */
async function stubGateway(page: Page): Promise<Gateway> {
  const writes: string[] = [];
  let linked = false;
  let removals = 0;

  await page.route('**/config.json', async (route: Route) => {
    const origin = new URL(route.request().url()).origin;
    await route.fulfill({ json: { apiUrl: origin } });
  });

  await page.route('**/v1/**', async (route: Route) => {
    const request: Request = route.request();
    const key = `${request.method()} ${new URL(request.url()).pathname}`;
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
      case 'GET /v1/me/two-step-verification':
        await route.fulfill({
          json: {
            enabled: false,
            primaryMethod: null,
            methods: [],
            authenticatorApp: null,
            securityKeys: [],
            backupCodes: null,
            requiredBy: [],
          },
        });
        return;
      case 'GET /v1/sessions':
        await route.fulfill({
          json: {
            items: [
              {
                id: '019a6a2e-4b1c-7d3e-8f5a-2c9b7e1d4a60',
                current: true,
                device: {
                  type: 'desktop',
                  browser: 'Firefox',
                  browserVersion: '132',
                  os: 'Windows',
                  osVersion: '11',
                },
                ipAddress: '192.0.2.14',
                signedInAt: '2026-11-01T08:00:00Z',
                lastActiveAt: new Date().toISOString(),
                expiresAt: '2099-12-01T08:00:00Z',
                inactivityTimeoutMinutes: 720,
              },
            ],
            nextCursor: null,
          },
        });
        return;
      case 'GET /v1/auth/sign-in-providers':
        await route.fulfill({ json: { providers: [{ provider: 'github' }] } });
        return;
      case 'GET /v1/me/sign-in-providers':
        await route.fulfill({
          json: {
            items: linked
              ? [
                  {
                    provider: 'github',
                    accountLabel: '@cmartin',
                    enabled: true,
                    linkedAt: '2026-11-09T13:24:00Z',
                    lastUsedAt: null,
                  },
                ]
              : [],
            hasPassword: true,
          },
        });
        return;
      case 'POST /v1/me/sign-in-providers/linking':
        writes.push(key);
        await route.fulfill({ json: { authorizationUrl: providerUrl } });
        return;
      case 'POST /v1/me/sign-in-providers/linking/finish':
        writes.push(key);
        linked = true;
        await route.fulfill({
          status: 201,
          json: {
            provider: 'github',
            accountLabel: '@cmartin',
            enabled: true,
            linkedAt: '2026-11-09T13:24:00Z',
            lastUsedAt: null,
          },
        });
        return;
      case 'DELETE /v1/me/sign-in-providers/github':
        writes.push(key);
        removals += 1;
        if (removals === 1) {
          await route.fulfill(problem(409, 'auth.last-sign-in-method', { provider: 'github' }));
          return;
        }
        linked = false;
        await route.fulfill({ status: 204 });
        return;
      default:
        await route.fulfill(workspaceRead(key) ?? problem(404, 'route.not-found'));
    }
  });

  return { writes };
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.sessionStorage.clear();
  });
});

test('links GitHub through the provider, then unlinks it unless it is the last method', async ({
  page,
  context,
  baseURL,
}) => {
  const gateway = await stubGateway(page);
  // The gateway returns to the slug-less `/account/security/sign-in-providers/continue`, which the
  // web server sends below the chosen locale (`deploy/nginx.conf`); the dev server serves only
  // below it, so the provider stub returns there directly.
  await page.route('https://oauth.provider.example/**', async (route: Route) => {
    await route.fulfill({
      status: 302,
      headers: {
        location: new URL('account/security/sign-in-providers/continue', baseURL).href,
      },
    });
  });

  await page.goto('atelier-nord/account/security');
  const card = page.getByRole('region', { name: 'Sign-in providers' });
  await expect(
    card.getByText('Keep at least one method: password or linked provider.'),
  ).toBeVisible();
  await expect(card.getByText('Not linked')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Link Google' })).toHaveCount(0);

  await card.getByRole('button', { name: 'Link GitHub' }).click();

  await expect(page).toHaveURL(/\/atelier-nord\/account\/security$/);
  await expect(page.getByText('GitHub linked')).toBeVisible();
  await expect(page.getByText('You can now sign in with GitHub.')).toBeVisible();
  await expect(card.getByText('Linked · @cmartin')).toBeVisible();
  expect(gateway.writes).toEqual([
    'POST /v1/me/sign-in-providers/linking',
    'POST /v1/me/sign-in-providers/linking/finish',
  ]);
  // Written before leaving for the provider, so the unprefixed return opens the same locale.
  expect((await context.cookies()).find((cookie) => cookie.name === 'cw_locale')?.value).toBe('en');

  await card.getByRole('button', { name: 'Unlink GitHub' }).click();
  await expect(page.getByText('GitHub could not be unlinked')).toBeVisible();
  await expect(card.getByText('Linked · @cmartin')).toBeVisible();

  await card.getByRole('button', { name: 'Unlink GitHub' }).click();
  await expect(page.getByText('GitHub unlinked')).toBeVisible();
  await expect(card.getByText('Not linked')).toBeVisible();
});
