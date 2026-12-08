import { signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideCadenwayIcons } from '@cadenway/icons';
import { describe, expect, it, type Mock, vi } from 'vitest';

import { RuntimeConfigStore } from '@core/config';

import { AuthFlowStore } from '../../../state/auth-flow/auth-flow.store';
import { SignupPage } from './signup-page.component';

/**
 * Function render
 *
 * @description
 * Renders the sign-up page with a faked sign-up outcome.
 *
 * @param {unknown} result - What the flow store's `signUp` resolves to.
 * @param {string | null} [returnUrl] - The path kept for after sign-in.
 * @param {() => Promise<readonly string[]>} [enabledSignUpProviders] - Providers returned by discovery.
 * @returns {Promise<{ host: HTMLElement; fixture: ComponentFixture<SignupPage>; navigate: Mock; signUp: Mock }>}
 * The page and its fakes.
 */
async function render(
  result: unknown,
  returnUrl: string | null = null,
  enabledSignUpProviders: () => Promise<readonly string[]> = () => Promise.resolve([]),
): Promise<{
  host: HTMLElement;
  fixture: ComponentFixture<SignupPage>;
  navigate: Mock;
  signUp: Mock;
  startFederatedSignUp: Mock;
}> {
  const signUp: Mock = vi.fn(() => Promise.resolve(result));
  const startFederatedSignUp: Mock = vi.fn(() =>
    Promise.resolve({ ok: false, problem: { status: 503, code: null, remainingAttempts: null } }),
  );
  TestBed.configureTestingModule({
    imports: [SignupPage],
    providers: [
      provideRouter([]),
      provideCadenwayIcons(),
      {
        provide: AuthFlowStore,
        useValue: {
          federatedStarting: signal(false),
          signUp,
          enabledSignUpProviders: vi.fn(enabledSignUpProviders),
          startFederatedSignUp,
          returnUrl: () => returnUrl,
        },
      },
      {
        provide: RuntimeConfigStore,
        useValue: {
          config: signal({ apiUrl: 'http://api.localhost', siteUrl: 'https://cadenway.example' }),
        },
      },
    ],
  });
  const navigate: Mock = vi
    .spyOn(TestBed.inject(Router), 'navigateByUrl')
    .mockResolvedValue(true) as Mock;
  const fixture: ComponentFixture<SignupPage> = TestBed.createComponent(SignupPage);
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement as HTMLElement;
  for (const [selector, value] of [
    ['#su-name', 'Camille Martin'],
    ['#su-email', 'camille.martin@ateliernord.fr'],
    ['#su-password', 'atelier-nord-2026'],
  ] as const) {
    const input: HTMLInputElement | null = host.querySelector(selector);
    if (input === null) throw new Error(`Expected ${selector}.`);
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }
  await fixture.whenStable();
  return { host, fixture, navigate, signUp, startFederatedSignUp };
}

/**
 * Function acceptAndSubmit
 *
 * @description
 * Ticks the terms and submits the form.
 *
 * @param {HTMLElement} host - The page.
 * @param {ComponentFixture<SignupPage>} fixture - Its fixture.
 * @returns {Promise<void>} Resolves once settled.
 */
async function acceptAndSubmit(
  host: HTMLElement,
  fixture: ComponentFixture<SignupPage>,
): Promise<void> {
  host.querySelector<HTMLButtonElement>('#su-terms')?.click();
  await fixture.whenStable();
  host.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
  await fixture.whenStable();
}

describe('SignupPage', () => {
  it('shows the terms error on submit, then opens the verification', async () => {
    const { host, fixture, navigate, signUp }: Awaited<ReturnType<typeof render>> = await render({
      ok: true,
      value: undefined,
    });
    const submit: HTMLButtonElement | null = host.querySelector('button[type="submit"]');

    expect(submit?.disabled).toBe(false);
    expect(host.querySelector('cw-password-strength')).not.toBeNull();
    host.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    expect(host.querySelector('#su-terms-help')?.textContent).toContain(
      'Accept the terms to create your account.',
    );
    expect(signUp).not.toHaveBeenCalled();

    await acceptAndSubmit(host, fixture);

    expect(signUp).toHaveBeenCalledWith({
      name: 'Camille Martin',
      email: 'camille.martin@ateliernord.fr',
      password: 'atelier-nord-2026',
      acceptTerms: true,
    });
    expect(navigate).toHaveBeenCalledWith('/signup/verify');
  });

  it('names the separator before the email form with its visible text', async () => {
    const { host }: Awaited<ReturnType<typeof render>> = await render(
      { ok: true, value: undefined },
      null,
      () => Promise.resolve(['github']),
    );
    const separator: HTMLElement | null = host.querySelector('[role="separator"]');
    const labelledBy: string | null = separator?.getAttribute('aria-labelledby') ?? null;

    expect(labelledBy).not.toBeNull();
    expect(host.querySelector(`#${labelledBy ?? ''}`)?.textContent.trim()).toBe(
      'or with your email address',
    );
  });

  it('links the terms and the privacy policy on the public site, in a new tab', async () => {
    const { host }: Awaited<ReturnType<typeof render>> = await render({
      ok: true,
      value: undefined,
    });
    const links: HTMLAnchorElement[] = Array.from(
      host.querySelectorAll<HTMLAnchorElement>('label[for="su-terms"] a'),
    );

    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://cadenway.example/terms',
      'https://cadenway.example/privacy',
    ]);
    for (const link of links) {
      expect(link.target).toBe('_blank');
      expect(link.rel).toBe('noopener');
    }
  });

  it('asks for a work address when the address is not valid', async () => {
    const { host, fixture, signUp }: Awaited<ReturnType<typeof render>> = await render({
      ok: true,
      value: undefined,
    });
    const input: HTMLInputElement | null = host.querySelector('#su-email');
    if (input === null) throw new Error('Expected the address.');
    input.value = 'camille';
    input.dispatchEvent(new Event('input'));
    await acceptAndSubmit(host, fixture);

    expect(host.querySelector('#su-email-help')?.textContent).toContain(
      'Enter a valid work email address.',
    );
    expect(document.activeElement).toBe(input);
    expect(signUp).not.toHaveBeenCalled();
  });

  it('sends one sign-up when the form is submitted twice before the answer', async () => {
    const { host, fixture, navigate, signUp }: Awaited<ReturnType<typeof render>> = await render({
      ok: true,
      value: undefined,
    });
    let answer: (value: unknown) => void = () => undefined;
    signUp.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    host.querySelector<HTMLButtonElement>('#su-terms')?.click();
    await fixture.whenStable();
    const form: HTMLFormElement | null = host.querySelector('form');

    form?.dispatchEvent(new Event('submit', { cancelable: true }));
    form?.dispatchEvent(new Event('submit', { cancelable: true }));
    await expect.poll(() => signUp.mock.calls.length).toBe(1);
    answer({ ok: true, value: undefined });
    await fixture.whenStable();

    expect(signUp).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('says the address is taken, with a link to sign in', async () => {
    const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render({
      ok: false,
      problem: { status: 409, code: 'auth.email-taken', remainingAttempts: null },
    });

    await acceptAndSubmit(host, fixture);

    expect(host.querySelector('#su-email-help')?.textContent).toContain(
      'An account already uses this address: sign in.',
    );
    expect(host.querySelector('#su-email-help a')?.getAttribute('href')).toBe('/login');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('asks to sign up again after a replaced sign-up', async () => {
    const { host, fixture }: Awaited<ReturnType<typeof render>> = await render({
      ok: true,
      value: undefined,
    });
    fixture.componentRef.setInput('reason', 'sign-up-replaced');
    await fixture.whenStable();

    expect(host.querySelector('cw-alert')?.textContent).toContain(
      'A newer sign-up replaced this one',
    );
  });

  it('keeps the invitation link as the destination of its sign-in link', async () => {
    const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
      { ok: false, problem: { status: 409, code: 'auth.email-taken', remainingAttempts: null } },
      '/invite/link',
    );

    await acceptAndSubmit(host, fixture);

    expect(host.querySelector('#su-email-help a')?.getAttribute('href')).toBe(
      '/login?next=%2Finvite%2Flink',
    );
  });

  it('offers no provider when sign-up providers cannot be read', async () => {
    const { host }: Awaited<ReturnType<typeof render>> = await render(
      {
        ok: true,
        value: undefined,
      },
      null,
      () => Promise.reject(new Error('Unavailable')),
    );

    expect(host.querySelector('cw-provider-buttons')).toBeNull();
    for (const brand of ['Google', 'GitHub', 'Microsoft', 'GitLab']) {
      expect(host.textContent).not.toContain(brand);
    }
    expect(host.textContent).not.toContain('or with your email address');
  });

  it('requires terms before starting GitHub without validating the email fields', async () => {
    const { host, fixture, startFederatedSignUp }: Awaited<ReturnType<typeof render>> =
      await render({ ok: true, value: undefined }, null, () =>
        Promise.resolve(['github', 'google']),
      );
    for (const selector of ['#su-name', '#su-email', '#su-password']) {
      const input: HTMLInputElement | null = host.querySelector(selector);
      if (input === null) throw new Error(`Expected ${selector}.`);
      input.value = '';
      input.dispatchEvent(new Event('input'));
    }
    const button: HTMLButtonElement | undefined = Array.from(
      host.querySelectorAll<HTMLButtonElement>('cw-provider-buttons button'),
    ).find((element) => element.textContent.includes('GitHub'));
    expect(button).toBeDefined();
    expect(host.querySelector('cw-provider-buttons')?.textContent).not.toContain('Google');
    button?.click();
    await fixture.whenStable();
    expect(startFederatedSignUp).not.toHaveBeenCalled();
    expect(host.querySelector('#su-terms-help')?.textContent).toContain(
      'Accept the terms to create your account.',
    );
    expect(document.activeElement?.id).toBe('su-terms');
    expect(host.querySelector('#su-name-help')).toBeNull();

    host.querySelector<HTMLButtonElement>('#su-terms')?.click();
    await fixture.whenStable();
    button?.click();
    await fixture.whenStable();
    expect(startFederatedSignUp).toHaveBeenCalledTimes(1);
    expect(startFederatedSignUp).toHaveBeenCalledWith(true);
    expect(host.querySelector('cw-alert[role="alert"]')?.textContent).toContain(
      'Sign-in is unavailable.',
    );
  });
});
