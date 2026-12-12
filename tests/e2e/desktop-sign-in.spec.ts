import { expect, test } from '@playwright/test';
import type { Page, Request, Route } from '@playwright/test';

// Synthetic values of the right shape: the RFC 7636 challenge, a state, a handoff code and a
// verifier. None is a credential.
const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
const state = 'ExampleOnlyState0123456789';
const handoffCode = 'ExampleOnlyHandoffCode000000000000000000000';
const verifier = 'ExampleOnlyVerifier00000000000000000000000000';
const password = 'atelier-nord-test-password';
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
const organization = {
  id: '019a5f3c-8d2e-7c4a-9b1f-3e5d7a9c1b2f',
  name: 'Atelier Nord',
  slug: 'atelier-nord',
  role: 'owner',
  memberCount: 18,
  plan: 'team',
  joinedAt: '2026-11-01T10:00:00Z',
  description: null,
  website: null,
  defaultLanguage: 'en',
  createdAt: '2026-11-01T10:00:00Z',
  version: 1,
};

interface Gateway {
  /** Requests received, as `METHOD /path`. */
  readonly calls: string[];
  /** Bodies received, by `METHOD /path`. */
  readonly bodies: Map<string, unknown[]>;
  /** The page's address when each redemption arrived. */
  readonly redeemedFrom: string[];
}

function problem(status: number, code: string, details?: Record<string, unknown>) {
  return { status, json: { type: 'about:blank', title: 'Never shown', status, code, details } };
}

/**
 * Stubs `config.json` and the `/v1/**` routes of the desktop sign-in. In the browser the person is
 * signed in; in the desktop window the session opens with the redemption, which answers
 * `redemption`.
 */
async function stubGateway(
  page: Page,
  options: { signedIn: boolean; redemption?: 'signed-in' | 'refused' },
): Promise<Gateway> {
  const calls: string[] = [];
  const bodies = new Map<string, unknown[]>();
  const redeemedFrom: string[] = [];
  let session = options.signedIn;

  await page.route('**/config.json', async (route: Route) => {
    const origin = new URL(route.request().url()).origin;
    await route.fulfill({ json: { apiUrl: origin, desktopScheme: 'cadenway-staging' } });
  });

  await page.route('**/v1/**', async (route: Route) => {
    const request: Request = route.request();
    const key = `${request.method()} ${new URL(request.url()).pathname}`;
    calls.push(key);
    if (request.method() !== 'GET') {
      bodies.set(key, [...(bodies.get(key) ?? []), request.postDataJSON()]);
    }
    switch (key) {
      case 'POST /v1/auth/desktop/handoffs': {
        const body = request.postDataJSON() as { approvalId?: string };
        if (body.approvalId === undefined) {
          await route.fulfill(
            problem(403, 'auth.reauthentication-required', { methods: ['password'] }),
          );
          return;
        }
        await route.fulfill({ json: { code: handoffCode, expiresAt: '2099-12-12T10:02:00Z' } });
        return;
      }
      case 'POST /v1/auth/desktop/handoffs/approvals':
        await route.fulfill({
          json: { approvalId: 'example-approval', expiresAt: '2099-12-12T10:05:00Z' },
        });
        return;
      case 'POST /v1/auth/desktop/handoffs/redemption':
        redeemedFrom.push(page.url());
        if (options.redemption === 'refused') {
          await route.fulfill(problem(422, 'auth.desktop-handoff-refused'));
          return;
        }
        session = true;
        await route.fulfill({
          json: {
            user,
            session: {
              id: '019a6a2e-4b1c-7d3e-8f5a-2c9b7e1d4a60',
              expiresAt: '2099-12-08T13:07:00Z',
            },
          },
        });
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
        await route.fulfill({ json: organization });
        return;
      case 'GET /v1/organizations':
        await route.fulfill({ json: { items: [organization], nextCursor: null } });
        return;
      default:
        await route.fulfill(problem(404, 'route.not-found'));
    }
  });

  return { calls, bodies, redeemedFrom };
}

/** Makes the page a Cadenway Desktop window whose shell hands over `held` once. */
async function asDesktopWindow(page: Page, held: string | null): Promise<void> {
  await page.addInitScript((value: string | null) => {
    let taken = false;
    Object.defineProperty(window, 'cadenwayDesktop', {
      value: Object.freeze({
        version: '1.0.0',
        capabilities: ['auth.take-verifier'],
        takeVerifier: (): Promise<string | null> => {
          const answer = taken ? null : value;
          taken = true;
          return Promise.resolve(answer);
        },
      }),
    });
  }, held);
}

test('the browser confirms a desktop sign-in and hands the code to the desktop window only', async ({
  page,
}) => {
  const gateway = await stubGateway(page, { signedIn: true });

  await page.goto(`auth/desktop/sign-in?challenge=${challenge}&state=${state}`);
  await expect(
    page.getByRole('heading', { name: 'Open Cadenway Desktop with this account' }),
  ).toBeVisible();
  await expect(page.getByTestId('confirmation-code')).toHaveText('BUUZWH');
  await page.getByRole('button', { name: "Yes, it's the same code" }).click();

  await expect(page.getByRole('heading', { name: 'Confirm your identity' })).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(password);
  const callback = page.waitForRequest((request: Request) =>
    request.url().startsWith('cadenway-staging://'),
  );
  await page.getByRole('button', { name: 'Confirm and open Cadenway Desktop' }).click();

  expect((await callback).url()).toBe(
    `cadenway-staging://auth/callback?code=${handoffCode}&state=${state}`,
  );
  expect(gateway.bodies.get('POST /v1/auth/desktop/handoffs/approvals')).toEqual([
    { codeChallenge: challenge, codeChallengeMethod: 'S256', password },
  ]);
  expect(gateway.bodies.get('POST /v1/auth/desktop/handoffs')).toEqual([
    { codeChallenge: challenge, codeChallengeMethod: 'S256' },
    { codeChallenge: challenge, codeChallengeMethod: 'S256', approvalId: 'example-approval' },
  ]);
  expect(page.url()).not.toContain(handoffCode);
  const stored = await page.evaluate(() =>
    JSON.stringify([Object.entries(sessionStorage), Object.entries(localStorage)]),
  );
  expect(stored).not.toContain(handoffCode);
});

test('a different confirmation code refuses the request without sending anything', async ({
  page,
}) => {
  const gateway = await stubGateway(page, { signedIn: true });

  await page.goto(`auth/desktop/sign-in?challenge=${challenge}&state=${state}`);
  await page.getByRole('button', { name: 'No, the code is different' }).click();

  await expect(page.getByRole('heading', { name: 'Request refused' })).toBeVisible();
  expect(gateway.calls.filter((call: string) => call.includes('/v1/auth/desktop'))).toEqual([]);
});

test('the desktop window redeems the code without it in the address, then opens the session', async ({
  page,
}) => {
  await asDesktopWindow(page, verifier);
  const gateway = await stubGateway(page, { signedIn: false });

  await page.goto(`auth/desktop/complete#code=${handoffCode}`);

  await expect(page).toHaveURL(/\/atelier-nord$/);
  expect(gateway.bodies.get('POST /v1/auth/desktop/handoffs/redemption')).toEqual([
    { code: handoffCode, codeVerifier: verifier },
  ]);
  expect(gateway.redeemedFrom).toHaveLength(1);
  expect(gateway.redeemedFrom[0]).toMatch(/\/auth\/desktop\/complete$/);
});

test('a refused code shows the expired link with a way to restart', async ({ page }) => {
  await asDesktopWindow(page, verifier);
  const gateway = await stubGateway(page, { signedIn: false, redemption: 'refused' });

  await page.goto(`auth/desktop/complete#code=${handoffCode}`);

  await expect(page.getByRole('heading', { name: 'The sign-in link has expired' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Restart sign-in' })).toBeVisible();
  expect(page.url()).not.toContain(handoffCode);
  expect(gateway.bodies.get('POST /v1/auth/desktop/handoffs/redemption')).toHaveLength(1);
});

// Only the image's nginx sends the header of the desktop sign-in pages.
test('the desktop sign-in page never sends a referrer', async ({ page }) => {
  test.skip(process.env['E2E_BASE_URL'] === undefined, 'needs the nginx headers of the image');
  const response = await page.request.get('auth/desktop/sign-in?challenge=c&state=s');

  expect(response.ok()).toBe(true);
  expect(response.headers()['referrer-policy']).toBe('no-referrer');
  expect(await response.text()).toContain('<cw-root');
});
