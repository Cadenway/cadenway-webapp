import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { CwToastService } from '@cadenway/ui/components/toast';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { WORKSPACE_CONTEXT } from '@features/workspace/ports/workspace-context';

import { SsoReauthenticationWindows } from '../../../services/sso-reauthentication-window/sso-reauthentication-window.service';
import { SsoReauthenticationPage } from './sso-reauthentication-page.component';

describe('SsoReauthenticationPage', () => {
  let signalReturn: Mock<() => boolean>;
  let error: Mock;
  let navigateByUrl: Mock;

  beforeEach(() => {
    signalReturn = vi.fn(() => true);
    error = vi.fn();
    TestBed.configureTestingModule({
      imports: [SsoReauthenticationPage],
      providers: [
        provideRouter([]),
        { provide: SsoReauthenticationWindows, useValue: { signalReturn } },
        { provide: CwToastService, useValue: { error } },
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

  it('signals the return to its opener when it is the provider window, and finishes nothing', async () => {
    const fixture: ComponentFixture<SsoReauthenticationPage> = await open();

    expect(signalReturn).toHaveBeenCalledOnce();
    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      'Your company SSO confirmed you. You can close this window.',
    );
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it('says the confirmation expired and opens Security and sign-in on a direct visit', async () => {
    signalReturn.mockReturnValue(false);

    const fixture: ComponentFixture<SsoReauthenticationPage> = await open();

    expect(navigateByUrl).toHaveBeenCalledExactlyOnceWith('/atelier-nord/account/security', {
      replaceUrl: true,
    });
    await vi.waitFor(() => {
      expect(error).toHaveBeenCalledExactlyOnceWith('Your identity could not be confirmed', {
        description: 'The confirmation expired. Start again.',
      });
    });
    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[data-testid="sso-reauthentication-returned"]')).toBeNull();
  });
});
