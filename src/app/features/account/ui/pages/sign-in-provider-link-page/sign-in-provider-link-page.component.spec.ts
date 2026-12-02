import { signal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import { WORKSPACE_CONTEXT } from '@features/workspace/ports/workspace-context';

import { SignInProviderLinkOutcome } from '../../../services/sign-in-provider-link-outcome/sign-in-provider-link-outcome.service';
import { SignInProviderLinkPage } from './sign-in-provider-link-page.component';

describe('SignInProviderLinkPage', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('finishes the link once, then opens the security section in its place', async () => {
    let answer: (value: unknown) => void = () => undefined;
    const finish: Mock = vi.fn(
      () =>
        new Promise((resolve: (value: unknown) => void) => {
          answer = resolve;
        }),
    );
    TestBed.configureTestingModule({
      imports: [SignInProviderLinkPage],
      providers: [
        provideRouter([]),
        { provide: SignInProviderLinkOutcome, useValue: { finish } },
        {
          provide: WORKSPACE_CONTEXT,
          useValue: {
            user: signal({ id: 'u-camille' }),
            organization: signal({ id: 'org-nord', slug: 'atelier-nord', name: 'Atelier Nord' }),
          },
        },
      ],
    });
    const navigate: Mock = vi
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true) as Mock;
    const fixture: ComponentFixture<SignInProviderLinkPage> =
      TestBed.createComponent(SignInProviderLinkPage);
    fixture.detectChanges();

    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Linking the provider…');
    expect(finish).toHaveBeenCalledExactlyOnceWith('u-camille');
    expect(navigate).not.toHaveBeenCalled();

    answer({ kind: 'linked', provider: 'github' });
    await fixture.whenStable();
    expect(navigate).toHaveBeenCalledWith(['/', 'atelier-nord', 'account', 'security'], {
      replaceUrl: true,
    });
  });
});
