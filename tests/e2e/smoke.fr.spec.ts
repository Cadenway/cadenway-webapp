import { expect, test } from '@playwright/test';

// The French build's bootstrap, without a `config.json` stub: below `/fr/`, it must fetch the
// file from the site root too.
test('the French build loads its runtime configuration from the site root', async ({ page }) => {
  const config = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/config.json',
  );

  await page.goto('./');

  const answer = await config;
  expect(answer.status()).toBe(200);
  expect(await answer.json()).toHaveProperty('apiUrl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.locator('cw-root')).not.toBeEmpty();
});
