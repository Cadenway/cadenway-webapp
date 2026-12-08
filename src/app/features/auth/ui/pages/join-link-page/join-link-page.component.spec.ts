import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, type Route, type Routes } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { AUTH_ROUTES } from '../../../auth.routes';
import { AuthApi } from '../../../data-access/services/auth-api/auth-api.service';
import { OrganizationApi } from '../../../data-access/services/organization-api/organization-api.service';
import type { InvitationLinkPreview } from '../../../models/organization/organization.interface';
import { JoinLinkPage } from './join-link-page.component';

/**
 * Component Elsewhere
 *
 * @description
 * Stands for the screens the join page opens.
 */
@Component({ selector: 'cw-elsewhere', template: 'elsewhere' })
class Elsewhere {}

/**
 * Constant PREVIEW
 *
 * @description
 * Atelier Nord's link, kept to @ateliernord.fr addresses.
 *
 * @type {InvitationLinkPreview}
 */
const PREVIEW: InvitationLinkPreview = {
  organizationId: 'org-nord',
  organizationName: 'Atelier Nord',
  description: 'Design studio in Lille.',
  memberCount: 18,
  role: 'member',
  allowedEmailDomain: 'ateliernord.fr',
  expiresAt: '2026-11-15T09:00:00Z',
};

/**
 * Function byTestId
 *
 * @description
 * Finds an element of the page by its test id.
 *
 * @param {RouterTestingHarness} harness - The harness.
 * @param {string} id - The test id.
 * @returns {HTMLElement | null} The element.
 */
function byTestId(harness: RouterTestingHarness, id: string): HTMLElement | null {
  harness.detectChanges();
  return harness.routeNativeElement?.querySelector<HTMLElement>(`[data-testid="${id}"]`) ?? null;
}

/**
 * Function standardAuthRoutes
 *
 * @description
 * Reads the shared auth screens in their declared order so this harness exercises the production
 * invitation route precedence with its other destinations stubbed.
 *
 * @returns {Routes} The child routes.
 */
function standardAuthRoutes(): Routes {
  return AUTH_ROUTES[0].children?.find((route: Route) => route.path === '')?.children ?? [];
}

describe('JoinLinkPage', () => {
  let organizations: Record<'inspectLink' | 'acceptLink' | 'choose', Mock>;
  let auth: { currentAccount: Mock };

  beforeEach(() => {
    organizations = {
      inspectLink: vi.fn(() => Promise.resolve(PREVIEW)),
      acceptLink: vi.fn(() =>
        Promise.resolve({
          id: 'org-nord',
          name: 'Atelier Nord',
          slug: 'atelier-nord',
          role: 'member',
          memberCount: 19,
          plan: 'team',
        }),
      ),
      choose: vi.fn(() => Promise.resolve()),
    };
    auth = {
      currentAccount: vi.fn(() =>
        Promise.resolve({ name: 'Marc Roux', email: 'marc.roux@ateliernord.fr' }),
      ),
    };
    TestBed.configureTestingModule({
      providers: [
        provideCadenwayIcons(),
        provideRouter([
          ...standardAuthRoutes().filter(
            (route: Route) => route.path?.startsWith('invite/') === true,
          ),
          { path: 'login', component: Elsewhere },
          { path: 'signup', component: Elsewhere },
          { path: 'organizations', component: Elsewhere },
          { path: 'atelier-nord', component: Elsewhere },
        ]),
        { provide: OrganizationApi, useValue: organizations },
        { provide: AuthApi, useValue: auth },
      ],
    });
  });

  afterEach(() => {
    sessionStorage.clear();
  });

  it('declares the join page before the e-mail invitations, which take an id', () => {
    const paths: (string | undefined)[] = standardAuthRoutes().map((route: Route) => route.path);

    expect(paths.indexOf('invite/link')).toBeGreaterThanOrEqual(0);
    expect(paths.indexOf('invite/link')).toBeLessThan(paths.indexOf('invite/:invitationId'));
  });

  it('opens the join page for the link and removes the token from the address', async () => {
    const harness: RouterTestingHarness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/invite/link#token=an-7Kq2fPan-7Kq2fPan-7Kq2fP', JoinLinkPage);
    await expect.poll(() => TestBed.inject(Router).url).toBe('/invite/link');

    await expect
      .poll(() => byTestId(harness, 'join-link-organization')?.textContent.trim())
      .toBe('Atelier Nord');
    expect(organizations.inspectLink).toHaveBeenCalledWith('an-7Kq2fPan-7Kq2fPan-7Kq2fP');
    expect(auth.currentAccount).toHaveBeenCalledTimes(1);
    expect(byTestId(harness, 'join-link-details')?.textContent.trim()).toBe(
      '18 members · you join as Member',
    );
    expect(byTestId(harness, 'join-link-description')?.textContent.trim()).toBe(
      'Design studio in Lille.',
    );
  });

  it('offers a signed-out visitor to sign in or sign up, and comes back after', async () => {
    auth.currentAccount.mockRejectedValue(new HttpErrorResponse({ status: 401 }));
    const harness: RouterTestingHarness = await RouterTestingHarness.create('/invite/link#token=t');
    await expect.poll(() => byTestId(harness, 'join-link-sign-in') !== null).toBe(true);
    expect(byTestId(harness, 'join-link-join')).toBeNull();

    byTestId(harness, 'join-link-sign-up')?.click();

    await expect.poll(() => TestBed.inject(Router).url).toBe('/signup');
    expect(sessionStorage.getItem('cadenway-sign-in-return')).toBe('/invite/link');
    expect(sessionStorage.getItem('cadenway-invitation-link-token')).toBe('t');
  });

  it('signs in with the join page as the path to open after', async () => {
    auth.currentAccount.mockRejectedValue(new HttpErrorResponse({ status: 401 }));
    const harness: RouterTestingHarness = await RouterTestingHarness.create('/invite/link#token=t');
    await expect.poll(() => byTestId(harness, 'join-link-sign-in') !== null).toBe(true);

    byTestId(harness, 'join-link-sign-in')?.click();

    await expect.poll(() => TestBed.inject(Router).url).toBe('/login?next=%2Finvite%2Flink');
  });

  it('joins and opens the organization', async () => {
    const harness: RouterTestingHarness = await RouterTestingHarness.create('/invite/link#token=t');
    await expect.poll(() => byTestId(harness, 'join-link-join') !== null).toBe(true);
    expect(byTestId(harness, 'join-link-join')?.textContent.trim()).toBe('Join Atelier Nord');

    byTestId(harness, 'join-link-join')?.click();

    await expect.poll(() => TestBed.inject(Router).url).toBe('/atelier-nord');
    expect(organizations.acceptLink).toHaveBeenCalledWith('t');
  });

  it('warns an address outside the domain, and shows the refusal', async () => {
    auth.currentAccount.mockResolvedValue({ name: 'Lucie', email: 'lucie@example.com' });
    organizations.acceptLink.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 403,
        error: {
          code: 'invitation-link.email-domain-mismatch',
          details: { allowedEmailDomain: 'ateliernord.fr' },
        },
      }),
    );
    const harness: RouterTestingHarness = await RouterTestingHarness.create('/invite/link#token=t');
    await expect.poll(() => byTestId(harness, 'join-link-mismatch') !== null).toBe(true);
    expect(byTestId(harness, 'join-link-mismatch')?.textContent.trim()).toBe(
      'You are signed in as lucie@example.com: this link is reserved for @ateliernord.fr addresses.',
    );

    byTestId(harness, 'join-link-join')?.click();

    await expect.poll(() => byTestId(harness, 'join-link-join-failed') !== null).toBe(true);
    expect(byTestId(harness, 'join-link-join-failed')?.textContent).toContain(
      'This link is not for your address',
    );
  });

  it('says an expired link has expired, with its date', async () => {
    organizations.inspectLink.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 409,
        error: { code: 'invitation-link.expired', details: { expiresAt: '2026-11-08T09:00:00Z' } },
      }),
    );
    const harness: RouterTestingHarness = await RouterTestingHarness.create('/invite/link#token=t');

    await expect.poll(() => byTestId(harness, 'join-link-failure') !== null).toBe(true);
    expect(byTestId(harness, 'join-link-failure')?.textContent).toContain(
      'This invitation link has expired',
    );
    expect(byTestId(harness, 'join-link-failure')?.textContent).toContain('Nov 8, 2026');
    expect(byTestId(harness, 'join-link-retry')).toBeNull();
  });

  it('retries a link the gateway could not read', async () => {
    organizations.inspectLink.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    const harness: RouterTestingHarness = await RouterTestingHarness.create('/invite/link#token=t');
    await expect.poll(() => byTestId(harness, 'join-link-retry') !== null).toBe(true);

    byTestId(harness, 'join-link-retry')?.click();

    await expect
      .poll(() => byTestId(harness, 'join-link-organization')?.textContent.trim())
      .toBe('Atelier Nord');
    expect(organizations.inspectLink).toHaveBeenCalledTimes(2);
  });

  it('opens nothing when the person left before the acceptance answered', async () => {
    let answer: (joined: unknown) => void = (): void => undefined;
    organizations.acceptLink.mockReturnValueOnce(
      new Promise<unknown>((resolve: (joined: unknown) => void) => {
        answer = resolve;
      }),
    );
    const harness: RouterTestingHarness = await RouterTestingHarness.create('/invite/link#token=t');
    await expect.poll(() => byTestId(harness, 'join-link-join') !== null).toBe(true);

    byTestId(harness, 'join-link-join')?.click();
    await harness.navigateByUrl('/organizations');
    answer({
      id: 'org-nord',
      name: 'Atelier Nord',
      slug: 'atelier-nord',
      role: 'member',
      memberCount: 19,
      plan: 'team',
    });
    await new Promise<void>((resolve: () => void) => {
      setTimeout(resolve, 0);
    });

    expect(organizations.choose).not.toHaveBeenCalled();
    expect(TestBed.inject(Router).url).toBe('/organizations');
  });
});
