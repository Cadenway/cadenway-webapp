import { HttpErrorResponse } from '@angular/common/http';
import { signal, type WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { ReauthenticationApi } from '../../../data-access/services/reauthentication-api/reauthentication-api.service';
import type {
  ReauthenticationAnswer,
  ReauthenticationEmailDelivery,
  ReauthenticationMethod,
  ReauthenticationPrompt,
} from '../../../models/reauthentication/reauthentication.interface';
import { ReauthenticationCancelledError } from '../../../reauthentication/reauthentication-cancelled.error';
import { ReauthenticationService } from '../../../reauthentication/reauthentication.service';
import {
  type SsoReauthenticationPopup,
  type SsoReauthenticationPopupListener,
  SsoReauthenticationWindows,
} from '../../../services/sso-reauthentication-window/sso-reauthentication-window.service';
import { ReauthenticationDialog } from './reauthentication-dialog.component';

/**
 * Function dialog
 *
 * @description
 * The open reauthentication dialog.
 *
 * @returns {HTMLElement | null} The dialog, or null while closed.
 */
function dialog(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="dialog"]');
}

/**
 * Function button
 *
 * @description
 * A button of the dialog by its text.
 *
 * @param {string} text - Visible text.
 * @returns {HTMLButtonElement | undefined} The button.
 */
function button(text: string): HTMLButtonElement | undefined {
  return [...(dialog()?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
    (candidate: HTMLButtonElement) => candidate.textContent.trim() === text,
  );
}

/**
 * Function type
 *
 * @description
 * Types a password into the dialog's password field.
 *
 * @param {string} value - Typed text.
 */
function type(value: string): void {
  const field: HTMLInputElement | null =
    dialog()?.querySelector<HTMLInputElement>('input[type="password"]') ?? null;
  if (field === null) throw new Error('Expected the password field.');
  field.value = value;
  field.dispatchEvent(new Event('input'));
}

describe('ReauthenticationDialog', () => {
  let reauthenticate: Mock<(answer: ReauthenticationAnswer) => Promise<void>>;
  let fixture: ComponentFixture<ReauthenticationDialog>;
  let service: ReauthenticationService;

  beforeEach(async () => {
    reauthenticate = vi.fn(() => Promise.resolve());
    TestBed.configureTestingModule({
      providers: [
        provideCadenwayIcons(),
        ReauthenticationService,
        { provide: ReauthenticationApi, useValue: { reauthenticate } },
      ],
    });
    service = TestBed.inject(ReauthenticationService);
    fixture = TestBed.createComponent(ReauthenticationDialog);
    await fixture.whenStable();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  /**
   * Function ask
   *
   * @description
   * Runs an operation the gateway refuses once for want of a recent password authentication.
   *
   * @returns {Promise<string>} The operation's result.
   */
  async function ask(): Promise<string> {
    const operation: Mock<() => Promise<string>> = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(
        new HttpErrorResponse({
          status: 403,
          error: { code: 'auth.reauthentication-required', details: { methods: ['password'] } },
        }),
      )
      .mockResolvedValue('saved');
    const result: Promise<string> = service.run(operation);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(dialog()?.textContent).toContain("Confirm it's you");
    });
    return result;
  }

  it('shows the field error on an empty submit without calling the gateway', async () => {
    void ask().catch(() => undefined);
    await vi.waitFor(() => {
      expect(button('Confirm')).toBeDefined();
    });

    button('Confirm')?.click();
    await fixture.whenStable();

    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toContain(
      'Enter your password.',
    );
    expect(reauthenticate).not.toHaveBeenCalled();
  });

  it('confirms the password and lets the operation run again', async () => {
    const result: Promise<string> = ask();
    await vi.waitFor(() => {
      expect(button('Confirm')).toBeDefined();
    });

    type('correct horse battery');
    button('Confirm')?.click();

    await expect(result).resolves.toBe('saved');
    expect(reauthenticate).toHaveBeenCalledWith({ password: 'correct horse battery' });
    await fixture.whenStable();
    await vi.waitFor(() => {
      expect(dialog()).toBeNull();
    });
  });

  it('shows the attempts left after a wrong password', async () => {
    reauthenticate.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 422,
        error: { code: 'auth.password-incorrect', details: { remainingAttempts: 2 } },
      }),
    );
    void ask().catch(() => undefined);
    await vi.waitFor(() => {
      expect(button('Confirm')).toBeDefined();
    });

    type('wrong');
    button('Confirm')?.click();

    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(dialog()?.querySelector('[role="alert"]')?.textContent).toContain(
        'Incorrect password. Attempts left: 2.',
      );
    });
  });

  it('keeps Confirm focusable while checking, then focuses the field after a refusal', async () => {
    let refuse: (error: HttpErrorResponse) => void = (): void => undefined;
    reauthenticate.mockReturnValueOnce(
      new Promise<void>((_resolve: () => void, reject: (error: HttpErrorResponse) => void) => {
        refuse = reject;
      }),
    );
    void ask().catch(() => undefined);
    await vi.waitFor(() => {
      expect(button('Confirm')).toBeDefined();
    });

    type('wrong');
    button('Confirm')?.focus();
    button('Confirm')?.click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(button('Confirm')?.getAttribute('aria-busy')).toBe('true');
    });
    expect(button('Confirm')?.disabled).toBe(false);
    expect(document.activeElement).toBe(button('Confirm'));
    refuse(
      new HttpErrorResponse({
        status: 422,
        error: { code: 'auth.password-incorrect', details: {} },
      }),
    );

    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(document.activeElement).toBe(
        dialog()?.querySelector('input[type="password"]') ?? undefined,
      );
    });
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toContain('Incorrect password.');
  });

  it('cancels the waiting operation from Cancel', async () => {
    const result: Promise<string> = ask();
    await vi.waitFor(() => {
      expect(button('Cancel')).toBeDefined();
    });

    button('Cancel')?.click();

    await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
  });
});

describe('ReauthenticationDialog email verification', () => {
  let fixture: ComponentFixture<ReauthenticationDialog>;
  let prompt: WritableSignal<ReauthenticationPrompt | null>;
  let answer: Mock<(value: ReauthenticationAnswer) => Promise<void>>;
  let requestEmailCode: Mock<() => Promise<void>>;

  beforeEach(async () => {
    prompt = signal<ReauthenticationPrompt | null>({
      method: 'email-code',
      emailDelivery: null,
      pending: false,
      failure: null,
      remainingAttempts: null,
      resendAvailableAt: null,
      emailExpired: false,
      deliveryUncertain: false,
      ssoStage: 'start',
    });
    answer = vi.fn(() => Promise.resolve());
    requestEmailCode = vi.fn(() => {
      prompt.update((current) =>
        current === null
          ? null
          : {
              ...current,
              emailDelivery: {
                email: 'example@domain.example',
                expiresAt: Date.now() + 600_000,
                resendAvailableAt: Date.now(),
              },
            },
      );
      return Promise.resolve();
    });
    TestBed.configureTestingModule({
      providers: [
        provideCadenwayIcons(),
        {
          provide: ReauthenticationService,
          useValue: { prompt, answer, requestEmailCode, cancel: vi.fn() },
        },
      ],
    });
    fixture = TestBed.createComponent(ReauthenticationDialog);
    await fixture.whenStable();
  });

  afterEach(() => TestBed.resetTestingModule());

  /**
   * Function typeCode
   *
   * @description
   * Enters a verification code in the selected input.
   *
   * @param {string} id - The input's identifier.
   * @param {string} value - The verification code.
   */
  function typeCode(id: string, value: string): void {
    const field: HTMLInputElement | null | undefined = dialog()?.querySelector<HTMLInputElement>(
      `input#${id}`,
    );
    if (!field) throw new Error(`Missing ${id}`);
    field.value = value;
    field.dispatchEvent(new Event('input'));
  }

  it('sends and resends a code, then submits the email code', async () => {
    await vi.waitFor(() => {
      expect(button('Send code')).toBeDefined();
    });
    expect(dialog()?.querySelector('input[type="password"]')).toBeNull();
    button('Send code')?.click();
    await fixture.whenStable();
    expect(dialog()?.textContent).toContain('example@domain.example');
    expect(requestEmailCode).toHaveBeenCalledOnce();
    button('Resend code')?.click();
    await fixture.whenStable();
    expect(requestEmailCode).toHaveBeenCalledTimes(2);
    typeCode('reauthentication-email-code', '123456');
    button('Confirm')?.click();
    await vi.waitFor(() => {
      expect(answer).toHaveBeenCalledWith({ emailCode: '123456' });
    });
  });

  it('requires both codes when two-step verification is enabled', async () => {
    prompt.update((current) =>
      current === null
        ? null
        : {
            ...current,
            method: 'email-code-and-authenticator-app',
          },
    );
    await fixture.whenStable();
    button('Send code')?.click();
    await fixture.whenStable();
    typeCode('reauthentication-email-code', '123456');
    button('Confirm')?.click();
    await fixture.whenStable();
    expect(answer).not.toHaveBeenCalled();
    expect(dialog()?.querySelector('[role="alert"]')?.textContent).toContain('Enter the 6 digits');
    typeCode('reauthentication-code', '654321');
    button('Confirm')?.click();
    await vi.waitFor(() => {
      expect(answer).toHaveBeenCalledWith({ emailCode: '123456', code: '654321' });
    });
  });
});

/**
 * Constant EMAIL
 *
 * @description
 * The verified address of the account the receipts below were sent to.
 *
 * @type {string}
 */
const EMAIL: string = 'camille.martin@ateliernord.fr';

describe('ReauthenticationDialog resend countdown and refusals', () => {
  const start: Date = new Date('2026-11-08T13:00:00Z');
  let fixture: ComponentFixture<ReauthenticationDialog>;
  let prompt: WritableSignal<ReauthenticationPrompt | null>;
  let answer: Mock<(value: ReauthenticationAnswer) => Promise<void>>;
  let requestEmailCode: Mock<() => Promise<void>>;

  /**
   * Function question
   *
   * @description
   * A prompt of the given method, settled, with the given overrides.
   *
   * @param {ReauthenticationMethod} method - What the dialog asks for.
   * @param {Partial<ReauthenticationPrompt>} [overrides] - Members to replace.
   * @returns {ReauthenticationPrompt} The prompt.
   */
  function question(
    method: ReauthenticationMethod,
    overrides: Partial<ReauthenticationPrompt> = {},
  ): ReauthenticationPrompt {
    return {
      method,
      pending: false,
      failure: null,
      remainingAttempts: null,
      emailDelivery: null,
      resendAvailableAt: null,
      emailExpired: false,
      deliveryUncertain: false,
      ssoStage: 'start',
      ...overrides,
    };
  }

  /**
   * Function receipt
   *
   * @description
   * A receipt for a code requested now: it can be resent in `resendIn` seconds and lasts
   * `lifetime` seconds.
   *
   * @param {number} resendIn - Seconds before another code can be requested.
   * @param {number} lifetime - Seconds the code stays valid.
   * @returns {ReauthenticationEmailDelivery} The receipt.
   */
  function receipt(resendIn: number, lifetime: number): ReauthenticationEmailDelivery {
    return {
      email: EMAIL,
      resendAvailableAt: Date.now() + resendIn * 1000,
      expiresAt: Date.now() + lifetime * 1000,
    };
  }

  /**
   * Function mount
   *
   * @description
   * Shows the dialog on a prompt, with the clock fixed and ticking only when advanced.
   *
   * @param {ReauthenticationPrompt} initial - The prompt shown.
   * @returns {Promise<void>} Resolves once the dialog rendered.
   */
  async function mount(initial: ReauthenticationPrompt): Promise<void> {
    prompt = signal<ReauthenticationPrompt | null>(initial);
    TestBed.configureTestingModule({
      providers: [
        provideCadenwayIcons(),
        {
          provide: ReauthenticationService,
          useValue: { prompt, answer, requestEmailCode, cancel: vi.fn() },
        },
      ],
    });
    fixture = TestBed.createComponent(ReauthenticationDialog);
    await fixture.whenStable();
  }

  /**
   * Function elapse
   *
   * @description
   * Lets seconds pass on the fake clock and renders what changed.
   *
   * @param {number} seconds - The seconds that pass.
   * @returns {Promise<void>} Resolves once the dialog rendered.
   */
  async function elapse(seconds: number): Promise<void> {
    vi.advanceTimersByTime(seconds * 1000);
    await fixture.whenStable();
  }

  /**
   * Function field
   *
   * @description
   * One of the code inputs of the dialog.
   *
   * @param {string} id - The input's identifier.
   * @returns {HTMLInputElement} The input.
   */
  function field(id: string): HTMLInputElement {
    const input: HTMLInputElement | null | undefined = dialog()?.querySelector<HTMLInputElement>(
      `input#${id}`,
    );
    if (!input) throw new Error(`Missing ${id}`);
    return input;
  }

  /**
   * Function typeCode
   *
   * @description
   * Enters a code in one of the code inputs.
   *
   * @param {string} id - The input's identifier.
   * @param {string} value - The code.
   */
  function typeCode(id: string, value: string): void {
    const input: HTMLInputElement = field(id);
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  /**
   * Function alert
   *
   * @description
   * The text of the dialog's refusal, empty when it shows none.
   *
   * @returns {string} The text.
   */
  function alert(): string {
    return dialog()?.querySelector('[role="alert"]')?.textContent.trim() ?? '';
  }

  /**
   * Function throttleWait
   *
   * @description
   * The countdown the dialog shows under a throttling refusal, outside its live region.
   *
   * @returns {HTMLElement | null} The countdown, null when none shows.
   */
  function throttleWait(): HTMLElement | null {
    return (
      dialog()?.querySelector<HTMLElement>('[data-testid="reauthentication-throttle-wait"]') ?? null
    );
  }

  /**
   * Function refuseNext
   *
   * @description
   * Makes the next answer end the way the service shows a refusal: checking, then settled with
   * the failure.
   *
   * @param {Partial<ReauthenticationPrompt>} refusal - The settled prompt's failure members.
   */
  function refuseNext(refusal: Partial<ReauthenticationPrompt>): void {
    answer.mockImplementationOnce(async (): Promise<void> => {
      prompt.update((current) => (current === null ? null : { ...current, pending: true }));
      await fixture.whenStable();
      prompt.update((current) =>
        current === null ? null : { ...current, pending: false, ...refusal },
      );
    });
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(start);
    answer = vi.fn(() => Promise.resolve());
    requestEmailCode = vi.fn(() => Promise.resolve());
  });

  afterEach(() => {
    // jsdom runs its animation frames and focus fix-up on the global `setInterval`. Destroy the
    // tested code first, then run the fake clock dry: a frame loop left on a discarded fake clock
    // stops `requestAnimationFrame` for every later spec file of the worker.
    TestBed.resetTestingModule();
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it('counts down to resendAvailableAt, then lets the code be resent', async () => {
    const delivery: ReauthenticationEmailDelivery = receipt(30, 600);
    await mount(
      question('email-code', {
        emailDelivery: delivery,
        resendAvailableAt: delivery.resendAvailableAt,
      }),
    );

    expect(button('Resend code in 0:30')?.disabled).toBe(true);
    await elapse(1);
    expect(button('Resend code in 0:29')?.disabled).toBe(true);
    await elapse(28);
    expect(button('Resend code in 0:01')?.disabled).toBe(true);
    await elapse(1);

    expect(button('Resend code in 0:01')).toBeUndefined();
    expect(button('Resend code')?.disabled).toBe(false);
    button('Resend code')?.click();
    expect(requestEmailCode).toHaveBeenCalledOnce();
  });

  it('keeps the new wait of a throttled resend after the code expired, then offers Resend code', async () => {
    const delivery: ReauthenticationEmailDelivery = receipt(30, 60);
    await mount(
      question('email-code', {
        emailDelivery: delivery,
        resendAvailableAt: delivery.resendAvailableAt,
      }),
    );
    requestEmailCode.mockImplementationOnce((): Promise<void> => {
      prompt.update((current) =>
        current === null
          ? null
          : {
              ...current,
              failure: 'email-code-throttled',
              resendAvailableAt: Date.now() + 45_000,
            },
      );
      return Promise.resolve();
    });
    await elapse(60);
    expect(alert()).toContain('This email code has expired. Request a new code.');
    expect(button('Resend code')?.disabled).toBe(false);

    button('Resend code')?.click();
    await fixture.whenStable();

    expect(button('Resend code in 0:45')?.disabled).toBe(true);
    expect(alert()).toBe('A code was requested recently.');
    expect(throttleWait()?.textContent.trim()).toBe('Try again in 0:45.');
    await elapse(44);
    expect(button('Resend code in 0:01')?.disabled).toBe(true);
    await elapse(1);
    expect(button('Resend code')?.disabled).toBe(false);
    expect(alert()).toContain('This email code has expired. Request a new code.');
  });

  it('shows the expiry over the refusal of an earlier wrong code', async () => {
    const delivery: ReauthenticationEmailDelivery = receipt(0, 60);
    await mount(
      question('email-code', {
        emailDelivery: delivery,
        resendAvailableAt: delivery.resendAvailableAt,
      }),
    );
    typeCode('reauthentication-email-code', '123456');
    refuseNext({ failure: 'email-code-incorrect' });
    button('Confirm')?.click();
    await vi.waitFor(() => {
      expect(alert()).toContain('Incorrect or already used email code.');
    });

    await elapse(60);

    expect(alert()).toContain('This email code has expired. Request a new code.');
    expect(alert()).not.toContain('Incorrect');
  });

  it('shows the lockout over an expired code', async () => {
    const delivery: ReauthenticationEmailDelivery = receipt(0, 60);
    await mount(
      question('email-code', {
        emailDelivery: delivery,
        resendAvailableAt: delivery.resendAvailableAt,
      }),
    );
    typeCode('reauthentication-email-code', '123456');
    refuseNext({ failure: 'locked' });
    button('Confirm')?.click();
    await vi.waitFor(() => {
      expect(alert()).toContain('Too many attempts.');
    });

    await elapse(60);

    expect(alert()).toContain('Too many attempts.');
  });

  it('shows the generic throttling notice when a resend after the deadline gets no wait', async () => {
    const delivery: ReauthenticationEmailDelivery = receipt(30, 600);
    await mount(
      question('email-code', {
        emailDelivery: delivery,
        resendAvailableAt: delivery.resendAvailableAt,
      }),
    );
    requestEmailCode.mockImplementationOnce((): Promise<void> => {
      prompt.update((current) =>
        current === null
          ? null
          : { ...current, failure: 'email-code-throttled', resendAvailableAt: null },
      );
      return Promise.resolve();
    });
    await elapse(31);
    expect(alert()).toBe('');

    button('Resend code')?.click();
    await fixture.whenStable();

    expect(alert()).toContain('A code was requested recently. Try again in a moment.');
    await elapse(30);
    expect(alert()).toContain('A code was requested recently. Try again in a moment.');
    expect(button('Resend code')?.disabled).toBe(false);
  });

  it('shows the expiry over the validation message of a touched incomplete code', async () => {
    const delivery: ReauthenticationEmailDelivery = receipt(0, 60);
    await mount(
      question('email-code', {
        emailDelivery: delivery,
        resendAvailableAt: delivery.resendAvailableAt,
      }),
    );
    typeCode('reauthentication-email-code', '123');
    button('Confirm')?.click();
    await fixture.whenStable();
    expect(alert()).toContain('Enter the 6 digits of the code.');

    await elapse(60);

    expect(alert()).toContain('This email code has expired. Request a new code.');
    expect(alert()).not.toContain('Enter the 6 digits');
  });

  it('shows the throttling wait over the validation message, then the expiry Identity reported', async () => {
    const delivery: ReauthenticationEmailDelivery = receipt(0, 600);
    await mount(
      question('email-code', {
        emailDelivery: delivery,
        resendAvailableAt: delivery.resendAvailableAt,
      }),
    );
    typeCode('reauthentication-email-code', '123');
    button('Confirm')?.click();
    await fixture.whenStable();
    expect(alert()).toContain('Enter the 6 digits of the code.');
    prompt.update((current) =>
      current === null
        ? null
        : {
            ...current,
            failure: 'email-code-throttled',
            resendAvailableAt: Date.now() + 20_000,
            emailExpired: true,
          },
    );
    await fixture.whenStable();

    expect(alert()).toBe('A code was requested recently.');
    expect(throttleWait()?.textContent.trim()).toBe('Try again in 0:20.');
    await elapse(20);

    expect(alert()).toContain('This email code has expired. Request a new code.');
    expect(button('Resend code')?.disabled).toBe(false);
  });

  it('keeps Resend code disabled while a code is requested', async () => {
    const delivery: ReauthenticationEmailDelivery = receipt(0, 600);
    await mount(
      question('email-code', {
        emailDelivery: delivery,
        resendAvailableAt: delivery.resendAvailableAt,
      }),
    );
    expect(button('Resend code')?.disabled).toBe(false);

    prompt.update((current) => (current === null ? null : { ...current, pending: true }));
    await fixture.whenStable();

    expect(button('Resend code')?.disabled).toBe(true);
  });

  it('says the code expired once expiresAt passes and keeps Resend code available', async () => {
    const delivery: ReauthenticationEmailDelivery = receipt(30, 600);
    await mount(
      question('email-code', {
        emailDelivery: delivery,
        resendAvailableAt: delivery.resendAvailableAt,
      }),
    );
    expect(alert()).toBe('');

    await elapse(599);
    expect(alert()).toBe('');
    await elapse(1);

    expect(alert()).toContain('This email code has expired. Request a new code.');
    expect(button('Resend code')?.disabled).toBe(false);
  });

  it('offers Resend code once Identity refuses the code as expired and the wait is over', async () => {
    const delivery: ReauthenticationEmailDelivery = receipt(0, 600);
    await mount(
      question('email-code', {
        emailDelivery: delivery,
        resendAvailableAt: delivery.resendAvailableAt,
      }),
    );
    typeCode('reauthentication-email-code', '123456');
    refuseNext({ failure: 'email-code-expired', emailExpired: true });

    button('Confirm')?.click();
    await vi.waitFor(() => {
      expect(alert()).toContain('This email code has expired. Request a new code.');
    });

    expect(button('Resend code')?.disabled).toBe(false);
    expect(field('reauthentication-email-code').value).toBe('');
  });

  it('shows the precise wait of a throttled request and holds Send code until it ends', async () => {
    await mount(question('email-code'));
    prompt.set(
      question('email-code', {
        failure: 'email-code-throttled',
        resendAvailableAt: Date.now() + 27_000,
      }),
    );
    await fixture.whenStable();

    expect(alert()).toBe('A code was requested recently.');
    expect(throttleWait()?.textContent.trim()).toBe('Try again in 0:27.');
    expect(throttleWait()?.closest('[role="alert"]')).toBeNull();
    expect(button('Send code')?.disabled).toBe(true);
    await elapse(10);
    expect(alert()).toBe('A code was requested recently.');
    expect(throttleWait()?.textContent.trim()).toBe('Try again in 0:17.');
    await elapse(17);

    expect(alert()).toBe('');
    expect(throttleWait()).toBeNull();
    expect(button('Send code')?.disabled).toBe(false);
  });

  it('shows the code field and Confirm when the first request got no answer, and submits the code', async () => {
    await mount(question('email-code'));
    expect(button('Send code')).toBeDefined();
    prompt.set(
      question('email-code', { failure: 'email-code-unconfirmed', deliveryUncertain: true }),
    );
    await fixture.whenStable();

    expect(alert()).toContain('A new code may have been sent. Use the latest code you receive.');
    expect(button('Send code')).toBeUndefined();
    expect(button('Resend code')?.disabled).toBe(false);
    typeCode('reauthentication-email-code', '123456');
    button('Confirm')?.click();
    await fixture.whenStable();

    expect(answer).toHaveBeenCalledExactlyOnceWith({ emailCode: '123456' });
  });

  it('shows the uncertain resend instead of the expiry of the previous code', async () => {
    const delivery: ReauthenticationEmailDelivery = receipt(30, 60);
    await mount(
      question('email-code', {
        emailDelivery: delivery,
        resendAvailableAt: delivery.resendAvailableAt,
      }),
    );
    await elapse(60);
    expect(alert()).toContain('This email code has expired. Request a new code.');
    requestEmailCode.mockImplementationOnce(async (): Promise<void> => {
      prompt.update((current) => (current === null ? null : { ...current, pending: true }));
      await fixture.whenStable();
      prompt.update((current) =>
        current === null
          ? null
          : {
              ...current,
              pending: false,
              failure: 'email-code-unconfirmed',
              emailExpired: false,
              deliveryUncertain: true,
            },
      );
    });

    button('Resend code')?.click();
    await vi.waitFor(() => {
      expect(alert()).toContain('A new code may have been sent. Use the latest code you receive.');
    });

    expect(alert()).not.toContain('expired');
  });

  it('announces the refusal once while the countdown ticks outside the live region', async () => {
    await mount(question('email-code'));
    prompt.set(
      question('email-code', {
        failure: 'email-code-throttled',
        resendAvailableAt: Date.now() + 27_000,
      }),
    );
    await fixture.whenStable();
    const announced: Element | null = dialog()?.querySelector('[role="alert"]') ?? null;
    const before: string = announced?.textContent.trim() ?? '';
    const mutations: MutationRecord[] = [];
    const observer: MutationObserver = new MutationObserver((records: MutationRecord[]) => {
      mutations.push(...records);
    });
    if (announced)
      observer.observe(announced, { childList: true, characterData: true, subtree: true });

    await elapse(5);
    mutations.push(...observer.takeRecords());
    observer.disconnect();

    expect(throttleWait()?.textContent.trim()).toBe('Try again in 0:22.');
    expect(announced?.textContent.trim()).toBe(before);
    expect(mutations).toEqual([]);
  });

  it('empties the typed email code and says a new code may have been sent when a resend got no answer', async () => {
    const delivery: ReauthenticationEmailDelivery = receipt(0, 600);
    await mount(
      question('email-code', {
        emailDelivery: delivery,
        resendAvailableAt: delivery.resendAvailableAt,
      }),
    );
    typeCode('reauthentication-email-code', '123456');
    requestEmailCode.mockImplementationOnce(async (): Promise<void> => {
      prompt.update((current) => (current === null ? null : { ...current, pending: true }));
      await fixture.whenStable();
      prompt.update((current) =>
        current === null ? null : { ...current, pending: false, failure: 'email-code-unconfirmed' },
      );
    });

    button('Resend code')?.click();
    await vi.waitFor(() => {
      expect(alert()).toContain('A new code may have been sent. Use the latest code you receive.');
    });
    await fixture.whenStable();

    expect(field('reauthentication-email-code').value).toBe('');
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(field('reauthentication-email-code'));
    });
  });

  it('falls back to the generic throttling message when the gateway gives no wait', async () => {
    await mount(question('email-code', { failure: 'email-code-throttled' }));

    expect(alert()).toContain('A code was requested recently. Try again in a moment.');
    expect(button('Send code')?.disabled).toBe(false);
  });

  it('keeps the email code after a wrong authenticator code and focuses only that field', async () => {
    const delivery: ReauthenticationEmailDelivery = receipt(30, 600);
    await mount(
      question('email-code-and-authenticator-app', {
        emailDelivery: delivery,
        resendAvailableAt: delivery.resendAvailableAt,
      }),
    );
    typeCode('reauthentication-email-code', '123456');
    typeCode('reauthentication-code', '654321');
    refuseNext({ failure: 'code-incorrect', remainingAttempts: 4 });

    button('Confirm')?.click();
    await vi.waitFor(() => {
      expect(alert()).toContain('Incorrect or already used code. Attempts left: 4.');
    });
    await fixture.whenStable();

    expect(answer).toHaveBeenCalledWith({ emailCode: '123456', code: '654321' });
    expect(field('reauthentication-email-code').value).toBe('123456');
    expect(field('reauthentication-code').value).toBe('');
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(field('reauthentication-code'));
    });
  });

  it('clears only the email code after a wrong email code and focuses it', async () => {
    const delivery: ReauthenticationEmailDelivery = receipt(30, 600);
    await mount(
      question('email-code-and-authenticator-app', {
        emailDelivery: delivery,
        resendAvailableAt: delivery.resendAvailableAt,
      }),
    );
    typeCode('reauthentication-email-code', '123456');
    typeCode('reauthentication-code', '654321');
    refuseNext({ failure: 'email-code-incorrect' });

    button('Confirm')?.click();
    await vi.waitFor(() => {
      expect(alert()).toContain('Incorrect or already used email code.');
    });
    await fixture.whenStable();

    expect(field('reauthentication-email-code').value).toBe('');
    expect(field('reauthentication-code').value).toBe('654321');
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(field('reauthentication-email-code'));
    });
  });

  it('keeps the authenticator code when a resent email code arrives', async () => {
    const first: ReauthenticationEmailDelivery = receipt(0, 600);
    await mount(
      question('email-code-and-authenticator-app', {
        emailDelivery: first,
        resendAvailableAt: first.resendAvailableAt,
      }),
    );
    typeCode('reauthentication-email-code', '123456');
    typeCode('reauthentication-code', '654321');
    requestEmailCode.mockImplementationOnce(async (): Promise<void> => {
      prompt.update((current) => (current === null ? null : { ...current, pending: true }));
      await fixture.whenStable();
      const second: ReauthenticationEmailDelivery = receipt(30, 600);
      prompt.update((current) =>
        current === null
          ? null
          : {
              ...current,
              pending: false,
              emailDelivery: second,
              resendAvailableAt: second.resendAvailableAt,
            },
      );
    });

    button('Resend code')?.click();
    await vi.waitFor(() => {
      expect(button('Resend code in 0:30')).toBeDefined();
    });

    expect(field('reauthentication-email-code').value).toBe('');
    expect(field('reauthentication-code').value).toBe('654321');
  });

  it('clears the password after a wrong password and keeps nothing else to clear', async () => {
    await mount(question('password'));
    const input: HTMLInputElement | null =
      dialog()?.querySelector<HTMLInputElement>('input[type="password"]') ?? null;
    if (input === null) throw new Error('Expected the password field.');
    input.value = 'wrong';
    input.dispatchEvent(new Event('input'));
    refuseNext({ failure: 'password-incorrect', remainingAttempts: 2 });

    button('Confirm')?.click();
    await vi.waitFor(() => {
      expect(alert()).toContain('Incorrect password. Attempts left: 2.');
    });

    expect(input.value).toBe('');
    await vi.waitFor(() => {
      expect(document.activeElement).toBe(input);
    });
  });
});

/**
 * Interface Asked
 *
 * @description
 * An operation refused once for a confirmation at the company SSO, then answering `saved`, and
 * its result.
 */
interface Asked {
  // #region Properties
  /**
   * Property result
   *
   * @description
   * What `run` returns for the operation.
   *
   * @type {Promise<string>}
   * @readonly
   */
  readonly result: Promise<string>;

  /**
   * Property operation
   *
   * @description
   * The operation, to count its calls.
   *
   * @type {Mock<() => Promise<string>>}
   * @readonly
   */
  readonly operation: Mock<() => Promise<string>>;
  // #endregion
}
describe('ReauthenticationDialog with the company SSO', () => {
  let startSso: Mock<() => Promise<string>>;
  let finishSso: Mock<(code: string | null) => Promise<void>>;
  let open: Mock<() => SsoReauthenticationPopup | null>;
  let listener: SsoReauthenticationPopupListener | null;
  let popup: { navigate: Mock; begin: Mock; close: Mock };
  let fixture: ComponentFixture<ReauthenticationDialog>;
  let service: ReauthenticationService;

  beforeEach(async () => {
    startSso = vi.fn(() => Promise.resolve('https://sso.ateliernord.example/saml/sso'));
    finishSso = vi.fn(() => Promise.resolve());
    listener = null;
    popup = {
      navigate: vi.fn(),
      begin: vi.fn((given: SsoReauthenticationPopupListener) => {
        listener = given;
      }),
      close: vi.fn(),
    };
    open = vi.fn(() => popup);
    vi.stubGlobal('navigator', {
      locks: {
        request: (
          _name: string,
          _options: LockOptions,
          run: () => Promise<unknown>,
        ): Promise<unknown> => run(),
      },
    });
    TestBed.configureTestingModule({
      providers: [
        provideCadenwayIcons(),
        ReauthenticationService,
        { provide: ReauthenticationApi, useValue: { startSso, finishSso } },
        { provide: SsoReauthenticationWindows, useValue: { open } },
      ],
    });
    service = TestBed.inject(ReauthenticationService);
    fixture = TestBed.createComponent(ReauthenticationDialog);
    await fixture.whenStable();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  /**
   * Function askSso
   *
   * @description
   * Runs an operation the gateway refuses once for want of a confirmation at the company SSO.
   *
   * @param {string} method - The method of `details.methods`.
   * @returns {Promise<Asked>}
   * The operation and its result, once the dialog offers the company SSO.
   */
  async function askSso(method: string): Promise<Asked> {
    const operation: Mock<() => Promise<string>> = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(
        new HttpErrorResponse({
          status: 403,
          error: { code: 'auth.reauthentication-required', details: { methods: [method] } },
        }),
      )
      .mockResolvedValue('saved');
    const result: Promise<string> = service.run(operation);
    void result.catch(() => undefined);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(button('Continue with SSO')).toBeDefined();
    });
    return { result, operation };
  }

  /**
   * Function returned
   *
   * @description
   * Reports the provider's return as the window's continuation page would.
   */
  function returned(): void {
    if (listener === null) throw new Error('The attempt has not begun.');
    listener.returned();
  }

  /**
   * Function alert
   *
   * @description
   * The text of the dialog's alert, once rendered.
   *
   * @returns {Promise<string>} The text.
   */
  async function alert(): Promise<string> {
    await fixture.whenStable();
    return dialog()?.querySelector('[role="alert"]')?.textContent ?? '';
  }

  it('offers the company SSO without any field', async () => {
    await askSso('sso');

    expect(dialog()?.textContent).toContain(
      'For your security, confirm with your company SSO to continue.',
    );
    expect(dialog()?.querySelector('input')).toBeNull();
    expect(button('Confirm')).toBeUndefined();
  });

  it('says that the authenticator code follows for sso-and-authenticator-app', async () => {
    await askSso('sso-and-authenticator-app');

    expect(dialog()?.textContent).toContain(
      'You will then enter the 6-digit code from your authenticator app.',
    );
    expect(dialog()?.querySelector('input')).toBeNull();
  });

  it('opens the window from the click, then waits for it with Cancel available', async () => {
    await askSso('sso');

    button('Continue with SSO')?.click();
    expect(open).toHaveBeenCalledOnce();

    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(dialog()?.textContent).toContain('Finish confirming your identity in the SSO window.');
    });
    expect(popup.navigate).toHaveBeenCalledExactlyOnceWith(
      'https://sso.ateliernord.example/saml/sso',
    );
    expect(button('Cancel')?.disabled).toBe(false);
  });

  it('asks to allow pop-ups when the browser blocks the window', async () => {
    open.mockReturnValueOnce(null);
    await askSso('sso');

    button('Continue with SSO')?.click();

    await vi.waitFor(async () => {
      expect(await alert()).toContain(
        'Your browser blocked the SSO window. Allow pop-ups for this site, then try again.',
      );
    });
    expect(startSso).not.toHaveBeenCalled();
    expect(button('Continue with SSO')).toBeDefined();
  });

  it('offers to open the window again, saying the earlier one will no longer work', async () => {
    await askSso('sso');
    button('Continue with SSO')?.click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(button('Open the window again')).toBeDefined();
    });
    expect(dialog()?.textContent).toContain(
      "Can't find the window? Open it again. The window opened earlier will then no longer work.",
    );

    button('Open the window again')?.click();
    expect(open).toHaveBeenCalledTimes(2);

    await vi.waitFor(() => {
      expect(startSso).toHaveBeenCalledTimes(2);
    });
    expect(popup.close).toHaveBeenCalledOnce();
  });
  it('closes the window when the person cancels while it is open', async () => {
    const { result }: Asked = await askSso('sso');
    button('Continue with SSO')?.click();
    await vi.waitFor(() => {
      expect(service.prompt()?.ssoStage).toBe('waiting');
    });
    await fixture.whenStable();

    button('Cancel')?.click();

    await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
    expect(popup.close).toHaveBeenCalledOnce();
  });

  it('closes by itself and repeats the operation once the provider returned for sso', async () => {
    const { result, operation }: Asked = await askSso('sso');
    button('Continue with SSO')?.click();
    await vi.waitFor(() => {
      expect(service.prompt()?.ssoStage).toBe('waiting');
    });

    returned();

    await expect(result).resolves.toBe('saved');
    expect(finishSso).toHaveBeenCalledExactlyOnceWith(null);
    expect(operation).toHaveBeenCalledTimes(2);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(dialog()).toBeNull();
    });
  });

  it('asks for the authenticator code after the return, then finishes with it', async () => {
    const { result, operation }: Asked = await askSso('sso-and-authenticator-app');
    button('Continue with SSO')?.click();
    await vi.waitFor(() => {
      expect(service.prompt()?.ssoStage).toBe('waiting');
    });

    returned();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(dialog()?.querySelector('input#reauthentication-code')).not.toBeNull();
    });
    expect(dialog()?.textContent).toContain('Your company SSO confirmed you.');
    const field: HTMLInputElement | null =
      dialog()?.querySelector<HTMLInputElement>('input#reauthentication-code') ?? null;
    if (field === null) throw new Error('Expected the code field.');
    field.value = '675265';
    field.dispatchEvent(new Event('input'));
    button('Confirm')?.click();

    await expect(result).resolves.toBe('saved');
    expect(finishSso).toHaveBeenCalledExactlyOnceWith('675265');
    expect(operation).toHaveBeenCalledTimes(2);
  });

  it('asks to start again after a refused finish', async () => {
    finishSso.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 422,
        error: { code: 'auth.sso-reauthentication-failed', details: {} },
      }),
    );
    const { operation }: Asked = await askSso('sso');
    button('Continue with SSO')?.click();
    await vi.waitFor(() => {
      expect(service.prompt()?.ssoStage).toBe('waiting');
    });

    returned();

    await vi.waitFor(async () => {
      expect(await alert()).toContain('The confirmation with your SSO failed. Try again later.');
    });
    expect(button('Continue with SSO')).toBeDefined();
    expect(operation).toHaveBeenCalledOnce();
  });

  it('keeps asking to finish in the SSO window after a return no provider callback came with', async () => {
    finishSso.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 422,
        error: { code: 'auth.sso-reauthentication-expired', details: {} },
      }),
    );
    const { result }: Asked = await askSso('sso');
    button('Continue with SSO')?.click();
    await vi.waitFor(() => {
      expect(service.prompt()?.ssoStage).toBe('waiting');
    });

    returned();

    await vi.waitFor(() => {
      expect(finishSso).toHaveBeenCalledOnce();
      expect(service.prompt()?.pending).toBe(false);
    });
    await fixture.whenStable();
    expect(dialog()?.textContent).toContain('Finish confirming your identity in the SSO window.');
    expect(button('Open the window again')).toBeDefined();
    expect(popup.close).not.toHaveBeenCalled();

    returned();

    await expect(result).resolves.toBe('saved');
  });

  it('says another window took over the confirmation and offers to start again here', async () => {
    const { result }: Asked = await askSso('sso');
    button('Continue with SSO')?.click();
    await vi.waitFor(() => {
      expect(service.prompt()?.ssoStage).toBe('waiting');
    });

    listener?.superseded();

    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(dialog()?.textContent).toContain(
        'The confirmation was started in another window. Start again here to continue.',
      );
    });
    expect(button('Open the window again')).toBeUndefined();
    expect(button('Cancel')?.disabled).toBe(false);
    expect(popup.close).toHaveBeenCalledOnce();

    button('Continue with SSO')?.click();
    expect(open).toHaveBeenCalledTimes(2);
    await vi.waitFor(() => {
      expect(service.prompt()?.ssoStage).toBe('waiting');
    });
    expect(startSso).toHaveBeenCalledTimes(2);
    returned();

    await expect(result).resolves.toBe('saved');
    expect(finishSso).toHaveBeenCalledOnce();
  });

  it('keeps the dialog open with the reason when Identity refuses the start', async () => {
    startSso.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 422,
        error: { code: 'auth.sso-reauthentication-failed', details: {} },
      }),
    );
    await askSso('sso');

    button('Continue with SSO')?.click();

    await vi.waitFor(async () => {
      expect(await alert()).toContain('The confirmation with your SSO failed. Try again later.');
    });
    expect(popup.close).toHaveBeenCalledOnce();
    expect(popup.navigate).not.toHaveBeenCalled();
  });
});
