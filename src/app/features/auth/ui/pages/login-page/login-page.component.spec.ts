import { signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideCadenwayIcons } from '@cadenway/icons';
import { describe, expect, it, type Mock, vi } from 'vitest';

import type { SessionResult } from '../../../state/auth-flow/auth-flow.store';
import { AuthFlowStore } from '../../../state/auth-flow/auth-flow.store';
import { LoginPage } from './login-page.component';
import { PROVIDERS_READ_TIMEOUT, PROVIDERS_RETRY_DELAY } from './providers-read.token';

/**
 * Interface Rendered
 *
 * @description
 * A rendered login page with its fakes.
 */
interface Rendered {
  // #region Properties
  /**
   * Property host
   *
   * @description
   * The page element.
   *
   * @type {HTMLElement}
   * @readonly
   */
  readonly host: HTMLElement;

  /**
   * Property fixture
   *
   * @description
   * The page fixture.
   *
   * @type {ComponentFixture<LoginPage>}
   * @readonly
   */
  readonly fixture: ComponentFixture<LoginPage>;

  /**
   * Property navigate
   *
   * @description
   * Spy of the router navigation.
   *
   * @type {Mock}
   * @readonly
   */
  readonly navigate: Mock;

  /**
   * Property flow
   *
   * @description
   * The faked flow store.
   *
   * @type {Record<string, unknown>}
   * @readonly
   */
  readonly flow: Record<string, unknown>;
  // #endregion
}

/**
 * Function render
 *
 * @description
 * Renders the login page with a faked flow store whose password sign-in gives `result`.
 *
 * @param {SessionResult} result - The sign-in outcome.
 * @param {boolean} prefilled - Whether the address comes from a remembered account.
 * @param {(signal?: AbortSignal) => Promise<readonly string[]>} enabledProviders - The read of
 * the providers the deployment configures.
 * @returns {Promise<Rendered>} The page and its fakes.
 */
async function render(
  result: SessionResult,
  prefilled: boolean = false,
  enabledProviders: (signal?: AbortSignal) => Promise<readonly string[]> = () =>
    Promise.resolve(['google', 'github']),
): Promise<Rendered> {
  const flow: Record<string, unknown> = {
    email: signal(prefilled ? 'camille.martin@ateliernord.fr' : ''),
    prefilled: signal(prefilled),
    rememberMe: signal(true),
    federatedStarting: signal(false),
    enabledProviders: vi.fn(enabledProviders),
    setReturnUrl: vi.fn(),
    setEmail: vi.fn(),
    setRememberMe: vi.fn(),
    signInWithPassword: vi.fn(() => Promise.resolve(result)),
    startFederatedSignIn: vi.fn(() =>
      Promise.resolve({ ok: false, problem: { status: 503, code: null, remainingAttempts: null } }),
    ),
  };
  TestBed.configureTestingModule({
    imports: [LoginPage],
    providers: [
      provideRouter([]),
      provideCadenwayIcons(),
      { provide: AuthFlowStore, useValue: flow },
      { provide: PROVIDERS_RETRY_DELAY, useValue: 0 },
      { provide: PROVIDERS_READ_TIMEOUT, useValue: 20 },
    ],
  });
  const navigate: Mock = vi
    .spyOn(TestBed.inject(Router), 'navigateByUrl')
    .mockResolvedValue(true) as Mock;
  const fixture: ComponentFixture<LoginPage> = TestBed.createComponent(LoginPage);
  fixture.componentRef.setInput('next', '/invite/invitation-lumen');
  await fixture.whenStable();
  return { host: fixture.nativeElement as HTMLElement, fixture, navigate, flow };
}

/**
 * Function type
 *
 * @description
 * Types a value into an input.
 *
 * @param {HTMLElement} host - The page.
 * @param {string} selector - The input selector.
 * @param {string} value - The value.
 */
function type(host: HTMLElement, selector: string, value: string): void {
  const input: HTMLInputElement | null = host.querySelector(selector);
  if (input === null) throw new Error(`Expected ${selector}.`);
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

/**
 * Function signIn
 *
 * @description
 * Fills the form and submits it.
 *
 * @param {Rendered} page - The rendered page.
 * @returns {Promise<void>} Resolves once the page settled.
 */
async function signIn(page: Rendered): Promise<void> {
  type(page.host, '#login-email', 'camille.martin@ateliernord.fr');
  type(page.host, '#login-password', 'atelier-nord');
  await page.fixture.whenStable();
  page.host.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
  await page.fixture.whenStable();
}

describe('LoginPage', () => {
  it('shows the errors of an incomplete form on submit, then opens the destination', async () => {
    const page: Rendered = await render({ kind: 'signed-in', destination: '/atelier-nord' });
    const submit: HTMLButtonElement | null = page.host.querySelector('button[type="submit"]');

    expect(page.flow['setReturnUrl']).toHaveBeenCalledWith('/invite/invitation-lumen');
    expect(submit?.disabled).toBe(false);
    page.host.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await page.fixture.whenStable();

    expect(page.host.querySelector('#login-email-help')?.textContent).toContain(
      'Enter the email address of your account, for example camille.martin@ateliernord.fr.',
    );
    expect(page.host.querySelector('#login-password-help')?.textContent).toContain(
      'Enter your password.',
    );
    expect(document.activeElement?.id).toBe('login-email');
    expect(page.flow['signInWithPassword']).not.toHaveBeenCalled();
    await signIn(page);

    expect(page.flow['signInWithPassword']).toHaveBeenCalledWith(
      'camille.martin@ateliernord.fr',
      'atelier-nord',
    );
    expect(page.navigate).toHaveBeenCalledWith('/atelier-nord', { replaceUrl: true });
  });

  it('opens the two-step screen for a challenge', async () => {
    const page: Rendered = await render({ kind: 'challenge' });

    await signIn(page);

    expect(page.navigate).toHaveBeenCalledWith('/login/two-step', { replaceUrl: true });
  });

  it('shows the attempts left and marks the password after a wrong password', async () => {
    const page: Rendered = await render({
      kind: 'failed',
      problem: { status: 422, code: 'auth.invalid-credentials', remainingAttempts: 3 },
    });

    await signIn(page);

    const alert: string = page.host.querySelector('cw-alert')?.textContent ?? '';
    expect(alert).toContain('Wrong email or password.');
    expect(alert).toContain(
      'Check what you typed. You have 3 attempts left before the temporary lockout.',
    );
    expect(page.host.querySelector('#login-password-help')?.textContent).toContain(
      'Wrong password: check the capital letters.',
    );
    expect(page.navigate).not.toHaveBeenCalled();
  });

  it('shows the lockout with the reset link', async () => {
    const page: Rendered = await render({
      kind: 'failed',
      problem: { status: 429, code: 'auth.account-locked', remainingAttempts: null },
    });

    await signIn(page);

    expect(page.host.textContent).toContain('Account locked for 15 minutes.');
    expect(page.host.querySelector('cw-alert a')?.getAttribute('href')).toBe('/forgot');
  });

  it('separates the sign-up question from its link', async () => {
    const page: Rendered = await render({ kind: 'challenge' });

    expect(page.host.textContent).toContain('No account yet? Create an account');
  });

  it('says the address of a remembered account is prefilled', async () => {
    const page: Rendered = await render({ kind: 'challenge' }, true);

    expect(page.host.querySelector<HTMLInputElement>('#login-email')?.value).toBe(
      'camille.martin@ateliernord.fr',
    );
    expect(page.host.textContent).toContain(
      'Account remembered on this device: enter its password.',
    );
  });

  it('shows a refused provider redirect', async () => {
    const page: Rendered = await render({ kind: 'challenge' });

    Array.from(page.host.querySelectorAll('button'))
      .find((button: HTMLButtonElement) => button.textContent.includes('GitHub'))
      ?.click();
    await page.fixture.whenStable();

    expect(page.flow['startFederatedSignIn']).toHaveBeenCalledWith('github');
    expect(page.host.textContent).toContain('Sign-in is unavailable. Try again in a moment.');
  });

  it('offers only the providers the deployment configures, in the mockup order', async () => {
    const page: Rendered = await render({ kind: 'challenge' }, false, () =>
      Promise.resolve(['github', 'google']),
    );

    const labels: string[] = Array.from(
      page.host.querySelectorAll('[data-testid="provider-buttons"] button'),
    ).map((button: Element) => button.textContent.trim());
    expect(labels).toEqual(['Google', 'GitHub']);
    expect(page.host.textContent).not.toContain('Microsoft');
    expect(page.host.textContent).toContain('Continue with company SSO');
  });

  it('offers no provider and no error when none is configured', async () => {
    const page: Rendered = await render({ kind: 'challenge' }, false, () => Promise.resolve([]));

    expect(page.host.querySelector('[data-testid="provider-buttons"]')).toBeNull();
    expect(page.host.querySelector('[data-testid="providers-failed"]')).toBeNull();
    expect(page.host.textContent).toContain('Continue with company SSO');
  });

  it('reads the providers once more after a passing failure, without an error', async () => {
    let reads: number = 0;
    const page: Rendered = await render({ kind: 'challenge' }, false, () => {
      reads += 1;
      return reads === 1 ? Promise.reject(new Error('offline')) : Promise.resolve(['github']);
    });
    await expect
      .poll(async () => {
        await page.fixture.whenStable();
        return page.host.querySelector('[data-testid="provider-buttons"]')?.textContent.trim();
      })
      .toBe('GitHub');

    expect(page.flow['enabledProviders']).toHaveBeenCalledTimes(2);
    expect(page.host.querySelector('[data-testid="providers-failed"]')).toBeNull();
  });

  it('cancels a read that never answers, tries once more, then offers Retry', async () => {
    const signals: AbortSignal[] = [];
    const page: Rendered = await render(
      { kind: 'challenge' },
      false,
      (signal?: AbortSignal) =>
        new Promise<readonly string[]>((_resolve, reject: (reason: Error) => void) => {
          if (signal === undefined) return;
          signals.push(signal);
          signal.addEventListener('abort', () => {
            reject(new Error('The read was cancelled.'));
          });
        }),
    );
    await expect
      .poll(async () => {
        await page.fixture.whenStable();
        return page.host.querySelector('[data-testid="providers-failed"]')?.textContent ?? '';
      })
      .toContain('The other sign-in methods could not be loaded.');

    expect(page.flow['enabledProviders']).toHaveBeenCalledTimes(2);
    expect(signals.map((signal: AbortSignal) => signal.aborted)).toEqual([true, true]);
    expect(page.host.querySelector('[data-testid="providers-retry"]')).not.toBeNull();
    expect(page.host.querySelector<HTMLInputElement>('#login-email')?.disabled).toBe(false);
  });

  it('says the providers could not be loaded, keeps the password form usable and retries', async () => {
    let reads: number = 0;
    const page: Rendered = await render(
      { kind: 'signed-in', destination: '/atelier-nord' },
      false,
      () => {
        reads += 1;
        return reads <= 2 ? Promise.reject(new Error('offline')) : Promise.resolve(['github']);
      },
    );
    await expect
      .poll(async () => {
        await page.fixture.whenStable();
        return page.host.querySelector('[data-testid="providers-failed"]')?.textContent ?? '';
      })
      .toContain('The other sign-in methods could not be loaded.');
    expect(page.host.querySelector('[data-testid="provider-buttons"]')).toBeNull();

    await signIn(page);
    expect(page.flow['signInWithPassword']).toHaveBeenCalledWith(
      'camille.martin@ateliernord.fr',
      'atelier-nord',
    );

    page.host.querySelector<HTMLButtonElement>('[data-testid="providers-retry"]')?.click();
    await expect
      .poll(async () => {
        await page.fixture.whenStable();
        return page.host.querySelector('[data-testid="provider-buttons"]')?.textContent.trim();
      })
      .toBe('GitHub');
    expect(page.host.querySelector('[data-testid="providers-failed"]')).toBeNull();
    expect(page.flow['enabledProviders']).toHaveBeenCalledTimes(3);
  });
});
