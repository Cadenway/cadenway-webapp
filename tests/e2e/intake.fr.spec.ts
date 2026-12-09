import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, test } from '@playwright/test';
import type { Page, Route } from '@playwright/test';

/** The French catalog the `fr` build is compiled with, so this spec holds no French text. */
const french = JSON.parse(
  readFileSync(resolve(__dirname, '../../src/locale/messages.fr.json'), 'utf8'),
) as { readonly translations: Readonly<Record<string, string>> };

/** Stubs `config.json` and the public form of `key-1`, which asks for a due date. */
async function stubPublicForm(page: Page): Promise<void> {
  await page.route('**/config.json', async (route: Route) => {
    const origin = new URL(route.request().url()).origin;
    await route.fulfill({ json: { apiUrl: origin } });
  });
  await page.route('**/v1/intake-forms/key-1', async (route: Route) => {
    await route.fulfill({
      json: {
        title: 'Request for “Sprint 14”',
        description: null,
        fields: {
          description: 'optional',
          priority: 'optional',
          dueDate: 'optional',
          contactEmail: 'required',
        },
      },
    });
  });
}

// The public form renders without a layout, so its route gives the bricks the build's locale:
// the calendar of its date picker names the months in French below /fr/.
test('the public request form dates in the French locale below /fr/', async ({ page }) => {
  await stubPublicForm(page);
  const month = new Intl.DateTimeFormat('fr-FR', { month: 'long' }).format(new Date());

  await page.goto('f/key-1');
  await page.getByRole('button', { name: french.translations['intake.field.due-date'] }).click();

  await expect(page.getByText(new RegExp(month, 'iu')).first()).toBeVisible();
  await expect(
    page.getByRole('button', { name: french.translations['intake.calendar.next-month'] }),
  ).toBeVisible();
});
