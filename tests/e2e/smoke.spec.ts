import { expect, test } from '@playwright/test';

// Pipeline check of the bootstrap, not a mockup flow, and deliberately without a `config.json`
// stub: the build below `/en/` must fetch the file from the site root and start with it.
test('the application starts and loads its runtime configuration from the site root', async ({
  page,
}) => {
  const config = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/config.json',
  );

  await page.goto('./');

  const answer = await config;
  expect(answer.status()).toBe(200);
  expect(await answer.json()).toHaveProperty('apiUrl');
  await expect(page).toHaveTitle(/Cadenway$/u);
  await expect(page.locator('cw-root')).not.toBeEmpty();
});
