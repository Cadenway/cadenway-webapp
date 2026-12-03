import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, test } from '@playwright/test';
import type { Page, Route } from '@playwright/test';

/** The French catalog the `fr` build is compiled with, so this spec holds no French text. */
const french = JSON.parse(
  readFileSync(resolve(__dirname, '../../src/locale/messages.fr.json'), 'utf8'),
) as { readonly translations: Readonly<Record<string, string>> };

/**
 * Stubs `config.json`, the configured providers (GitHub), a provider start, and answers every
 * other `/v1/**` call as signed out.
 */
async function stubSignedOut(page: Page): Promise<void> {
  await page.route('**/config.json', async (route: Route) => {
    const origin = new URL(route.request().url()).origin;
    await route.fulfill({ json: { apiUrl: origin } });
  });
  await page.route('**/v1/**', async (route: Route) => {
    if (new URL(route.request().url()).pathname === '/v1/auth/sign-in/federated/start') {
      await route.fulfill({
        json: { authorizationUrl: 'https://oauth.provider.example/authorize?state=synthetic' },
      });
      return;
    }
    if (new URL(route.request().url()).pathname === '/v1/auth/sign-in-providers') {
      await route.fulfill({ json: { providers: [{ provider: 'github' }] } });
      return;
    }
    await route.fulfill({
      status: 401,
      json: {
        type: 'about:blank',
        title: 'Never shown',
        status: 401,
        code: 'auth.session-expired',
      },
    });
  });
}

test('the French build serves the sign-in page in French below /fr/', async ({ page }) => {
  await stubSignedOut(page);

  await page.goto('login');

  await expect(page).toHaveURL(/\/fr\/login$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(
    page.getByRole('heading', { name: french.translations['auth.login.heading'] }),
  ).toBeVisible();
});

test('a provider sign-in comes back to the French build', async ({ page, context, baseURL }) => {
  await stubSignedOut(page);
  // The gateway returns to `/auth/federated/continue`, without a locale segment: the image's
  // nginx sends it below the cw_locale cookie's locale. The dev server serves only below the
  // segment, so there the provider stub returns below it directly.
  const back: string =
    process.env['E2E_BASE_URL'] === undefined
      ? new URL('auth/federated/continue', baseURL).href
      : new URL('/auth/federated/continue', baseURL).href;
  await page.route('https://oauth.provider.example/**', async (route: Route) => {
    await route.fulfill({ status: 302, headers: { location: back } });
  });
  await page.goto('login');
  await context.addCookies([
    { name: 'cw_locale', value: 'en', url: new URL(baseURL ?? '').origin },
  ]);

  await page.getByRole('button', { name: 'GitHub' }).click();

  await page.waitForURL(/\/fr\/auth\/federated\/continue$/);
  expect((await context.cookies()).find((cookie) => cookie.name === 'cw_locale')?.value).toBe('fr');
});

test('the French build signs up in French', async ({ page }) => {
  await stubSignedOut(page);
  const bodies: unknown[] = [];
  await page.route('**/v1/auth/sign-up', async (route: Route) => {
    bodies.push(route.request().postDataJSON());
    await route.fulfill({
      status: 202,
      json: {
        email: 'camille.martin@ateliernord.fr',
        expiresAt: '2099-12-08T13:07:00Z',
        resendAvailableAt: '2099-12-08T13:07:00Z',
      },
    });
  });

  await page.goto('signup');
  await page.getByLabel(french.translations['auth.signup.name'] ?? '').fill('Camille Martin');
  await page
    .getByLabel(french.translations['auth.signup.email'] ?? '')
    .fill('camille.martin@ateliernord.fr');
  await page
    .getByLabel(french.translations['auth.signup.password'] ?? '', { exact: true })
    .fill('atelier-nord-2026');
  await page.getByRole('checkbox').click();
  await page.getByRole('button', { name: french.translations['auth.signup.submit'] }).click();

  await expect(page).toHaveURL(/\/fr\/signup\/verify$/);
  // The account and the email that carries its code are in the language of the build.
  expect(bodies).toEqual([
    {
      name: 'Camille Martin',
      email: 'camille.martin@ateliernord.fr',
      password: 'atelier-nord-2026',
      acceptTerms: true,
      language: 'fr',
    },
  ]);
});
