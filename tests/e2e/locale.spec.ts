import { expect, test } from '@playwright/test';
import type { BrowserContext, Page, Route } from '@playwright/test';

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

/** The value of the `cw_locale` cookie, if any. */
async function localeCookie(context: BrowserContext): Promise<string | undefined> {
  return (await context.cookies()).find((cookie) => cookie.name === 'cw_locale')?.value;
}

/** Remembers `fr` the way the former single build did, without any cookie. */
async function rememberLegacyFrench(page: Page, context: BrowserContext): Promise<void> {
  await context.clearCookies();
  await page.evaluate(() => {
    window.localStorage.setItem('cadenway-locale', 'fr');
  });
}

test('a choice remembered by the former build becomes the cookie, and this load stays', async ({
  page,
  context,
}) => {
  await stubSignedOut(page);
  await page.goto('login?next=%2Fhome');
  await rememberLegacyFrench(page, context);

  await page.reload();

  await expect(page).toHaveURL(/\/en\/login\?next=%2Fhome$/);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  expect(await page.evaluate(() => window.localStorage.getItem('cadenway-locale'))).toBeNull();
  expect(await localeCookie(context)).toBe('fr');
});

// Only the image's nginx answers an address without a locale segment.
test('an explicit ?lang= beats the choice remembered by the former build', async ({
  page,
  context,
  baseURL,
}) => {
  test.skip(process.env['E2E_BASE_URL'] === undefined, 'needs the nginx redirects of the image');
  await stubSignedOut(page);
  await page.goto('login');
  await rememberLegacyFrench(page, context);

  await page.goto(new URL('/login?lang=en', baseURL).href);

  await expect(page).toHaveURL(/\/en\/login$/);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  expect(await localeCookie(context)).toBe('en');
  expect(await page.evaluate(() => window.localStorage.getItem('cadenway-locale'))).toBeNull();
});
