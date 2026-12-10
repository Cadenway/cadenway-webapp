import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideCadenwayIcons } from '@cadenway/icons';
import { provideCwInputOtpLabels } from '@cadenway/ui/components/input-otp';
import { CwToastService } from '@cadenway/ui/components/toast';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { WORKSPACE_CONTEXT } from '@features/workspace/ports/workspace-context';

import type {
  SsoReauthenticationOutcome,
  SsoReauthenticationReturn,
} from '../../../models/reauthentication/reauthentication.interface';
import { ReauthenticationService } from '../../../reauthentication/reauthentication.service';
import { SsoReauthenticationReturns } from '../../../services/sso-reauthentication-return/sso-reauthentication-return.service';
import { SsoReauthenticationPage } from './sso-reauthentication-page.component';

/**
 * Constant RETURN_URL
 *
 * @description
 * The API tokens of Atelier Nord, where the pending action was.
 *
 * @type {string}
 */
const RETURN_URL: string = '/atelier-nord/account/api-tokens';

describe('SsoReauthenticationPage', () => {
  let finishSso: Mock<(code: string | null) => Promise<SsoReauthenticationOutcome>>;
  let take: Mock<() => SsoReauthenticationReturn | null>;
  let success: Mock;
  let error: Mock;
  let navigateByUrl: Mock;
  let navigate: Mock;

  beforeEach(() => {
    finishSso = vi.fn(() => Promise.resolve<SsoReauthenticationOutcome>({ kind: 'confirmed' }));
    take = vi.fn(() => ({ returnUrl: RETURN_URL, method: 'sso', startedAt: Date.now() }));
    success = vi.fn();
    error = vi.fn();
    TestBed.configureTestingModule({
      imports: [SsoReauthenticationPage],
      providers: [
        provideRouter([]),
        provideCadenwayIcons(),
        provideCwInputOtpLabels(() => ({ ariaLabel: 'One-time code' })),
        { provide: ReauthenticationService, useValue: { finishSso } },
        { provide: SsoReauthenticationReturns, useValue: { take } },
        { provide: CwToastService, useValue: { success, error } },
        {
          provide: WORKSPACE_CONTEXT,
          useValue: {
            user: signal({ id: 'u-camille' }),
            organization: signal({ id: 'org-nord', slug: 'atelier-nord', name: 'Atelier Nord' }),
          },
        },
      ],
    });
    const router: Router = TestBed.inject(Router);
    navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true) as Mock;
    navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true) as Mock;
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  /**
   * Function open
   *
   * @description
   * Renders the page and lets its start settle.
   *
   * @returns {Promise<ComponentFixture<SsoReauthenticationPage>>} The fixture.
   */
  async function open(): Promise<ComponentFixture<SsoReauthenticationPage>> {
    const fixture: ComponentFixture<SsoReauthenticationPage> =
      TestBed.createComponent(SsoReauthenticationPage);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture;
  }

  it('finishes sso at once, then opens the pending action and says it can be finished', async () => {
    let answer: (value: SsoReauthenticationOutcome) => void = () => undefined;
    finishSso.mockReturnValueOnce(
      new Promise((resolve: (value: SsoReauthenticationOutcome) => void) => {
        answer = resolve;
      }),
    );
    const fixture: ComponentFixture<SsoReauthenticationPage> =
      TestBed.createComponent(SsoReauthenticationPage);
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      'Confirming your identity…',
    );
    expect(finishSso).toHaveBeenCalledExactlyOnceWith(null);
    expect(navigateByUrl).not.toHaveBeenCalled();

    answer({ kind: 'confirmed' });

    await vi.waitFor(() => {
      expect(success).toHaveBeenCalledExactlyOnceWith('Identity confirmed', {
        description: 'You can now finish your action.',
      });
    });
    expect(navigateByUrl).toHaveBeenCalledExactlyOnceWith(RETURN_URL, { replaceUrl: true });
  });

  it('asks for the authenticator code before finishing sso-and-authenticator-app', async () => {
    take.mockReturnValueOnce({
      returnUrl: RETURN_URL,
      method: 'sso-and-authenticator-app',
      startedAt: Date.now(),
    });
    const fixture: ComponentFixture<SsoReauthenticationPage> = await open();
    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    expect(finishSso).not.toHaveBeenCalled();

    const confirm: HTMLButtonElement | undefined = [
      ...host.querySelectorAll<HTMLButtonElement>('button'),
    ].find((candidate: HTMLButtonElement) => candidate.textContent.trim() === 'Confirm');
    confirm?.click();
    await fixture.whenStable();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      'Enter the 6 digits of the code.',
    );
    expect(finishSso).not.toHaveBeenCalled();

    const input: HTMLInputElement | null = host.querySelector('input');
    if (input === null) throw new Error('Expected the code field.');
    input.value = '675265';
    input.dispatchEvent(new Event('input'));
    confirm?.click();
    await vi.waitFor(() => {
      expect(finishSso).toHaveBeenCalledExactlyOnceWith('675265');
    });
    await fixture.whenStable();
    expect(navigateByUrl).toHaveBeenCalledWith(RETURN_URL, { replaceUrl: true });
  });

  it('goes back without finishing on Cancel', async () => {
    take.mockReturnValueOnce({
      returnUrl: RETURN_URL,
      method: 'sso-and-authenticator-app',
      startedAt: Date.now(),
    });
    const fixture: ComponentFixture<SsoReauthenticationPage> = await open();
    const host: HTMLElement = fixture.nativeElement as HTMLElement;

    [...host.querySelectorAll<HTMLButtonElement>('button')]
      .find((candidate: HTMLButtonElement) => candidate.textContent.trim() === 'Cancel')
      ?.click();
    await fixture.whenStable();

    expect(finishSso).not.toHaveBeenCalled();
    expect(navigateByUrl).toHaveBeenCalledExactlyOnceWith(RETURN_URL, { replaceUrl: true });
    expect(success).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it.each([
    ['expired', 'The confirmation expired. Start again.'],
    ['failed', 'The confirmation with your SSO failed. Try again later.'],
    ['code-incorrect', 'Incorrect or already used code. Start again.'],
    ['locked', 'Too many attempts. Try again in 15 minutes.'],
    ['unavailable', 'The service is unavailable. Try again in a moment.'],
  ] as const)('goes back and says why when the finish is refused as %s', async (reason, text) => {
    finishSso.mockResolvedValueOnce({ kind: 'refused', reason });

    await open();

    expect(navigateByUrl).toHaveBeenCalledExactlyOnceWith(RETURN_URL, { replaceUrl: true });
    expect(error).toHaveBeenCalledExactlyOnceWith('Your identity could not be confirmed', {
      description: text,
    });
  });

  it('opens sign-in with the pending action as next when the session ended', async () => {
    finishSso.mockResolvedValueOnce({ kind: 'signed-out' });

    await open();

    expect(navigate).toHaveBeenCalledExactlyOnceWith(['/login'], {
      queryParams: { next: RETURN_URL },
      replaceUrl: true,
    });
    expect(navigateByUrl).not.toHaveBeenCalled();
  });

  it('finishes nothing and opens the security section without a kept return', async () => {
    take.mockReturnValueOnce(null);

    await open();

    expect(finishSso).not.toHaveBeenCalled();
    expect(navigateByUrl).toHaveBeenCalledExactlyOnceWith('/atelier-nord/account/security', {
      replaceUrl: true,
    });
    expect(error).toHaveBeenCalledExactlyOnceWith('Your identity could not be confirmed', {
      description: 'The confirmation expired. Start again.',
    });
  });
});
