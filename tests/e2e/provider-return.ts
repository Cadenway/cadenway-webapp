import type { Page, Route } from '@playwright/test';

/**
 * Stands in for the identity provider: a request to it comes straight back to `back`, as the
 * provider's redirect to the gateway's return address would. The stub answers with a page that
 * replaces itself with that address, not with a 302, because WebKit cannot fulfill an intercepted
 * request with a redirect status; `location.replace` keeps the provider out of the history, as a
 * redirect does.
 *
 * @param {Page} page - Page whose provider requests are answered.
 * @param {string} back - Absolute address the provider returns to.
 */
export async function returnFromProvider(page: Page, back: string): Promise<void> {
  await page.route('https://oauth.provider.example/**', async (route: Route) => {
    await route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><script>location.replace(${JSON.stringify(back)});</script>`,
    });
  });
}
