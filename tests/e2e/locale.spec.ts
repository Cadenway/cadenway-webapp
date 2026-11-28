import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, test } from '@playwright/test';
import type { Page, Route } from '@playwright/test';

/** The French catalog the `fr` build is compiled with, so this spec holds no French text. */
const french = JSON.parse(
  readFileSync(resolve(__dirname, '../../src/locale/messages.fr.json'), 'utf8'),
) as { readonly translations: Readonly<Record<string, string>> };

/** Stubs `config.json` and answers every `/v1/**` call as signed out. */
async function stubSignedOut(page: Page): Promise<void> {
  await page.route('**/config.json', async (route: Route) => {
    const origin = new URL(route.request().url()).origin;
    await route.fulfill({ json: { apiUrl: origin } });
  });
  await page.route('**/v1/**', async (route: Route) => {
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

// The other locale build is on the same origin: nginx in the image, the dev server proxy locally.
test('a French choice remembered by the former build opens the French build once', async ({
  page,
  context,
}) => {
  await stubSignedOut(page);
  await page.goto('login?next=%2Fhome');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await context.clearCookies();
  await page.evaluate(() => {
    window.localStorage.setItem('cadenway-locale', 'fr');
  });

  await page.reload();

  await expect(page).toHaveURL(/\/fr\/login\?next=%2Fhome$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(
    page.getByRole('heading', { name: french.translations['auth.login.heading'] }),
  ).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem('cadenway-locale'))).toBeNull();
  expect((await context.cookies()).find((cookie) => cookie.name === 'cw_locale')?.value).toBe('fr');

  await page.reload();

  await expect(page).toHaveURL(/\/fr\/login\?next=%2Fhome$/);
});
