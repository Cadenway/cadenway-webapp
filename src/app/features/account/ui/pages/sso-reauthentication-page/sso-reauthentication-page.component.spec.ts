import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { WORKSPACE_CONTEXT } from '@features/workspace/ports/workspace-context';

import { SsoReauthenticationWindows } from '../../../services/sso-reauthentication-window/sso-reauthentication-window.service';
import { SsoReauthenticationPage } from './sso-reauthentication-page.component';

describe('SsoReauthenticationPage', () => {
  let signalReturn: Mock<() => void>;

  beforeEach(() => {
    signalReturn = vi.fn();
    TestBed.configureTestingModule({
      imports: [SsoReauthenticationPage],
      providers: [
        provideRouter([]),
        { provide: SsoReauthenticationWindows, useValue: { signalReturn } },
        {
          provide: WORKSPACE_CONTEXT,
          useValue: {
            user: signal({ id: 'u-camille' }),
            organization: signal({ id: 'org-nord', slug: 'atelier-nord', name: 'Atelier Nord' }),
          },
        },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('signals the return once and finishes nothing itself', async () => {
    const fixture: ComponentFixture<SsoReauthenticationPage> =
      TestBed.createComponent(SsoReauthenticationPage);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(signalReturn).toHaveBeenCalledOnce();
  });

  it('says the window can be closed and links to Security and sign-in should it stay open', async () => {
    const fixture: ComponentFixture<SsoReauthenticationPage> =
      TestBed.createComponent(SsoReauthenticationPage);
    fixture.detectChanges();
    await fixture.whenStable();

    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[role="status"]')?.textContent).toContain(
      'You can close this window and go back to the page where you started.',
    );
    const link: HTMLAnchorElement | null = host.querySelector('a');
    expect(link?.textContent.trim()).toBe('Go to Security and sign-in');
    expect(link?.getAttribute('href')).toBe('/atelier-nord/account/security');
  });
});
