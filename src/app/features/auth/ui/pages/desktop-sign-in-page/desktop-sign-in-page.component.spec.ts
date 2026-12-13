import { HttpErrorResponse, HttpHeaders, provideHttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import { LocaleService } from '@core/locale';

import { RuntimeConfigStore } from '@core/config';

import { DesktopHandoffApi } from '../../../data-access/services/desktop-handoff-api/desktop-handoff-api.service';
import { AuthFlowStore } from '../../../state/auth-flow/auth-flow.store';
import { DESKTOP_PAGE_EXIT } from '../../../state/desktop-handoff/desktop-page-exit.token';
import { DesktopSignInPage } from './desktop-sign-in-page.component';

/**
 * Constant CHALLENGE
 *
 * @description
 * The `S256` challenge of RFC 7636, appendix B.
 *
 * @type {string}
 */
const CHALLENGE: string = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

/**
 * Constant STATE
 *
 * @description
 * The state the desktop window gave.
 *
 * @type {string}
 */
const STATE: string = 'r4nd0m-St4te_0123456789';

/**
 * Constant HANDOFF_CODE
 *
 * @description
 * The code the gateway issues.
 *
 * @type {string}
 */
const HANDOFF_CODE: string = 'SPLxlOBeZQQYbYS6WxSbIA7xTd2RPa8mW0bCoQ-VbA0';

/**
 * Constant PAGE
 *
 * @description
 * The page's address for the challenge and state.
 *
 * @type {string}
 */
const PAGE: string = `/auth/desktop/sign-in?challenge=${CHALLENGE}&state=${STATE}`;

/**
 * Function refusal
 *
 * @description
 * A gateway refusal as the generated client rejects it.
 *
 * @param {number} status - HTTP status.
 * @param {string} code - Problem code.
 * @param {Record<string, unknown>} [details] - Problem details.
 * @returns {HttpErrorResponse} The failure.
 */
function refusal(
  status: number,
  code: string,
  details?: Record<string, unknown>,
): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    error: details === undefined ? { code } : { code, details },
    headers: new HttpHeaders(),
  });
}

/**
 * Interface Rendered
 *
 * @description
 * The page and its fakes.
 */
interface Rendered {
  // #region Properties
  /**
   * Property harness
   *
   * @description
   * The router harness.
   *
   * @type {RouterTestingHarness}
   */
  harness: RouterTestingHarness;

  /**
   * Property api
   *
   * @description
   * The faked data-access calls.
   *
   * @type {Record<string, Mock>}
   */
  api: Record<string, Mock>;

  /**
   * Property exit
   *
   * @description
   * The faked page exit.
   *
   * @type {Mock}
   */
  exit: Mock;

  /**
   * Property remember
   *
   * @description
   * The faked language memory.
   *
   * @type {Mock}
   */
  remember: Mock;

  /**
   * Property signOut
   *
   * @description
   * The faked sign-out.
   *
   * @type {Mock}
   */
  signOut: Mock;
  // #endregion
}

/**
 * Function render
 *
 * @description
 * Opens the page at an address with faked calls.
 *
 * @param {string} url - The address.
 * @param {Record<string, Mock>} [api] - The faked data-access calls.
 * @returns {Promise<Rendered>} The page and its fakes.
 */
async function render(url: string, api: Record<string, Mock> = {}): Promise<Rendered> {
  const calls: Record<string, Mock> = {
    issue: vi.fn(),
    approve: vi.fn(),
    requestEmailCode: vi.fn(),
    startSso: vi.fn(),
    finishSso: vi.fn(),
    ...api,
  };
  const exit: Mock = vi.fn();
  const remember: Mock = vi.fn();
  const signOut: Mock = vi.fn(() => Promise.resolve({ ok: true, value: undefined }));
  TestBed.configureTestingModule({
    providers: [
      {
        provide: RuntimeConfigStore,
        useValue: { config: () => ({ apiUrl: 'https://api.cadenway.test' }) },
      },
      provideHttpClient(),
      provideRouter([
        { path: 'auth/desktop/sign-in', component: DesktopSignInPage },
        { path: 'login', children: [] },
      ]),
      provideCadenwayIcons(),
      {
        provide: DesktopHandoffApi,
        useFactory: (): DesktopHandoffApi => Object.assign(new DesktopHandoffApi(), calls),
      },
      { provide: DESKTOP_PAGE_EXIT, useValue: exit },
      { provide: LocaleService, useValue: { remember } },
      {
        provide: AuthFlowStore,
        useValue: {
          account: signal({
            id: 'account-camille',
            name: 'Camille Martin',
            email: 'camille.martin@ateliernord.fr',
          }),
          signOut,
        },
      },
    ],
  });
  const harness: RouterTestingHarness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  await settle(harness);
  // The confirmation code is a real SHA-256, computed off the page's render.
  await vi.waitFor(async () => {
    await harness.fixture.whenStable();
    const text: string = host(harness).textContent;
    expect(
      text.includes('This link cannot be used') ||
        host(harness).querySelector('[data-testid="confirmation-code"]') !== null,
    ).toBe(true);
  });
  return { harness, api: calls, exit, remember, signOut };
}

/**
 * Function settle
 *
 * @description
 * Lets the page's promises and rendering settle.
 *
 * @param {RouterTestingHarness} harness - The router harness.
 * @returns {Promise<void>} Resolves once stable.
 */
async function settle(harness: RouterTestingHarness): Promise<void> {
  for (let round: number = 0; round < 3; round += 1) {
    await new Promise<void>((resolve: () => void) => {
      setTimeout(resolve);
    });
    await harness.fixture.whenStable();
  }
}

/**
 * Function host
 *
 * @description
 * The rendered page.
 *
 * @param {RouterTestingHarness} harness - The router harness.
 * @returns {HTMLElement} The page's element.
 */
function host(harness: RouterTestingHarness): HTMLElement {
  return harness.routeNativeElement ?? document.body;
}

/**
 * Function click
 *
 * @description
 * Clicks the button whose text contains a label, then settles.
 *
 * @param {RouterTestingHarness} harness - The router harness.
 * @param {string} label - Part of its text.
 * @returns {Promise<void>} Resolves once settled.
 */
async function click(harness: RouterTestingHarness, label: string): Promise<void> {
  const found: HTMLButtonElement | undefined = Array.from(
    host(harness).querySelectorAll('button'),
  ).find((item: HTMLButtonElement) => item.textContent.includes(label));
  if (found === undefined) throw new Error(`No button "${label}".`);
  found.click();
  await settle(harness);
}

/**
 * Function typePassword
 *
 * @description
 * Types a password and submits the form.
 *
 * @param {RouterTestingHarness} harness - The router harness.
 * @param {string} value - The password.
 * @returns {Promise<void>} Resolves once settled.
 */
async function typePassword(harness: RouterTestingHarness, value: string): Promise<void> {
  const input: HTMLInputElement | null = host(harness).querySelector('#desktop-password');
  if (input === null) throw new Error('No password field.');
  input.value = value;
  input.dispatchEvent(new Event('input'));
  await settle(harness);
  host(harness)
    .querySelector('form')
    ?.dispatchEvent(new Event('submit', { cancelable: true }));
  await settle(harness);
}

describe('DesktopSignInPage', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    sessionStorage.clear();
  });

  it('shows a malformed link as unusable and sends nothing', async () => {
    const { harness, api }: Rendered = await render(
      `/auth/desktop/sign-in?challenge=bad&state=${STATE}`,
    );

    expect(host(harness).textContent).toContain('This link cannot be used');
    expect(api['issue']).not.toHaveBeenCalled();
  });

  it('refuses a different code without sending anything', async () => {
    const { harness, api }: Rendered = await render(PAGE);
    expect(host(harness).textContent).toContain('Open Cadenway Desktop with this account');
    expect(host(harness).textContent).toContain('camille.martin@ateliernord.fr');
    expect(host(harness).querySelector('[data-testid="confirmation-code"]')?.textContent).toBe(
      'BUUZWH',
    );

    await click(harness, 'No, the code is different');

    expect(host(harness).textContent).toContain('Request refused');
    expect(api['issue']).not.toHaveBeenCalled();
  });

  it('confirms with the password and hands the code to the desktop window only', async () => {
    const issue: Mock = vi
      .fn()
      .mockRejectedValueOnce(
        refusal(403, 'auth.reauthentication-required', { methods: ['password'] }),
      )
      .mockResolvedValueOnce(HANDOFF_CODE);
    const approve: Mock = vi.fn(() =>
      Promise.resolve({ approvalId: 'approval-1', expiresAt: Date.now() + 300_000 }),
    );
    const { harness, exit }: Rendered = await render(PAGE, { issue, approve });

    await click(harness, "Yes, it's the same code");
    expect(host(harness).textContent).toContain('Confirm your identity');
    await typePassword(harness, 'secret');

    expect(approve).toHaveBeenCalledExactlyOnceWith(CHALLENGE, { password: 'secret' });
    expect(issue).toHaveBeenLastCalledWith(CHALLENGE, 'approval-1');
    expect(exit).toHaveBeenCalledExactlyOnceWith(
      `cadenway://auth/callback?code=${HANDOFF_CODE}&state=${STATE}`,
    );
    expect(host(harness).textContent).toContain('Cadenway Desktop is connected');
    expect(TestBed.inject(Router).url).not.toContain(HANDOFF_CODE);
    expect(JSON.stringify(sessionStorage)).not.toContain(HANDOFF_CODE);
    expect(JSON.stringify(localStorage)).not.toContain(HANDOFF_CODE);
  });

  it('shows a wrong password with the attempts left and empties the field', async () => {
    const issue: Mock = vi
      .fn()
      .mockRejectedValueOnce(
        refusal(403, 'auth.reauthentication-required', { methods: ['password'] }),
      );
    const approve: Mock = vi
      .fn()
      .mockRejectedValue(refusal(422, 'auth.password-incorrect', { remainingAttempts: 2 }));
    const { harness, exit }: Rendered = await render(PAGE, { issue, approve });

    await click(harness, "Yes, it's the same code");
    await typePassword(harness, 'wrong');

    expect(host(harness).querySelector('[role="alert"]')?.textContent).toContain(
      'Incorrect password. Attempts left: 2.',
    );
    expect(host(harness).querySelector<HTMLInputElement>('#desktop-password')?.value).toBe('');
    expect(issue).toHaveBeenCalledTimes(1);
    expect(exit).not.toHaveBeenCalled();
  });

  it('offers to retry an issue that issued nothing', async () => {
    const issue: Mock = vi
      .fn()
      .mockRejectedValueOnce(
        refusal(403, 'auth.reauthentication-required', { methods: ['password'] }),
      )
      .mockRejectedValueOnce(refusal(503, 'upstream.unavailable'))
      .mockResolvedValueOnce(HANDOFF_CODE);
    const approve: Mock = vi.fn(() =>
      Promise.resolve({ approvalId: 'approval-1', expiresAt: Date.now() + 300_000 }),
    );
    const { harness, exit }: Rendered = await render(PAGE, { issue, approve });

    await click(harness, "Yes, it's the same code");
    await typePassword(harness, 'secret');
    expect(host(harness).textContent).toContain('Cadenway Desktop cannot be opened right now');
    expect(exit).not.toHaveBeenCalled();

    await click(harness, 'Try again');

    expect(issue).toHaveBeenLastCalledWith(CHALLENGE, 'approval-1');
    expect(approve).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledOnce();
  });

  it('leaves for the company SSO after remembering the language', async () => {
    const issue: Mock = vi
      .fn()
      .mockRejectedValueOnce(refusal(403, 'auth.reauthentication-required', { methods: ['sso'] }));
    const startSso: Mock = vi.fn(() =>
      Promise.resolve('https://sso.ateliernord.example/saml?SAMLRequest=abc'),
    );
    const { harness, exit, remember }: Rendered = await render(PAGE, { issue, startSso });

    await click(harness, "Yes, it's the same code");
    await click(harness, 'Continue with the company SSO');

    expect(remember).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledExactlyOnceWith(
      'https://sso.ateliernord.example/saml?SAMLRequest=abc',
    );
    expect(remember.mock.invocationCallOrder[0]).toBeLessThan(
      exit.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('requests an e-mail code before asking for it', async () => {
    const issue: Mock = vi
      .fn()
      .mockRejectedValueOnce(
        refusal(403, 'auth.reauthentication-required', { methods: ['email-code'] }),
      );
    const requestEmailCode: Mock = vi.fn(() =>
      Promise.resolve({ email: 'camille.martin@ateliernord.fr' }),
    );
    const { harness }: Rendered = await render(PAGE, { issue, requestEmailCode });

    await click(harness, "Yes, it's the same code");
    expect(host(harness).querySelector('#desktop-email-code')).toBeNull();
    await click(harness, 'Send the code');

    expect(requestEmailCode).toHaveBeenCalledOnce();
    expect(host(harness).textContent).toContain(
      'A verification code was sent to camille.martin@ateliernord.fr.',
    );
    expect(host(harness).querySelector('#desktop-email-code')).not.toBeNull();
  });

  it('signs in again when the session ended, back to this page', async () => {
    const issue: Mock = vi.fn().mockRejectedValue(refusal(401, 'auth.unauthenticated'));
    const { harness }: Rendered = await render(PAGE, { issue });

    await click(harness, "Yes, it's the same code");

    const router: Router = TestBed.inject(Router);
    expect(router.url.startsWith('/login?next=')).toBe(true);
    expect(router.parseUrl(router.url).queryParams['next']).toBe(PAGE);
  });

  it('changes account by closing this session first', async () => {
    const { harness, signOut }: Rendered = await render(PAGE);

    await click(harness, 'Change account');

    expect(signOut).toHaveBeenCalledOnce();
    expect(TestBed.inject(Router).parseUrl(TestBed.inject(Router).url).queryParams['next']).toBe(
      PAGE,
    );
  });
});
