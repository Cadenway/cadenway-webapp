import { HttpErrorResponse, HttpHeaders, provideHttpClient } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideCadenwayIcons } from '@cadenway/icons';
import { afterEach, describe, expect, it, type Mock, type MockInstance, vi } from 'vitest';

import { RuntimeConfigStore } from '@core/config';

import { DesktopHandoffApi } from '../../../data-access/services/desktop-handoff-api/desktop-handoff-api.service';
import { DESKTOP_PAGE_EXIT } from '../../../state/desktop-handoff/desktop-page-exit.token';
import { ssoReturnRecord } from '../../../utils/desktop-handoff/desktop-handoff.util';
import { DesktopApprovalContinuePage } from './desktop-approval-continue-page.component';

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
 * Constant KEY
 *
 * @description
 * The `sessionStorage` key of the record.
 *
 * @type {string}
 */
const KEY: string = 'cadenway-desktop-sso-return';

/**
 * Interface Rendered
 *
 * @description
 * The page and its fakes.
 */
interface Rendered {
  // #region Properties
  /**
   * Property fixture
   *
   * @description
   * The rendered page.
   *
   * @type {ComponentFixture<DesktopApprovalContinuePage>}
   */
  fixture: ComponentFixture<DesktopApprovalContinuePage>;

  /**
   * Property host
   *
   * @description
   * The page's element.
   *
   * @type {HTMLElement}
   */
  host: HTMLElement;

  /**
   * Property exit
   *
   * @description
   * The faked page exit.
   *
   * @type {Mock}
   */
  exit: Mock;
  // #endregion
}

/**
 * Function keep
 *
 * @description
 * Keeps the record the sign-in page leaves before the company SSO.
 *
 * @param {'sso' | 'sso-and-authenticator-app'} method - The method.
 */
function keep(method: 'sso' | 'sso-and-authenticator-app'): void {
  sessionStorage.setItem(
    KEY,
    ssoReturnRecord({
      challenge: CHALLENGE,
      state: STATE,
      methods: [method],
      startedAt: Date.now(),
    }),
  );
}

/**
 * Function render
 *
 * @description
 * Renders the page with faked calls.
 *
 * @param {Record<string, Mock>} api - The faked data-access calls.
 * @returns {Promise<Rendered>} The page and its fakes.
 */
async function render(api: Record<string, Mock>): Promise<Rendered> {
  const exit: Mock = vi.fn();
  TestBed.configureTestingModule({
    imports: [DesktopApprovalContinuePage],
    providers: [
      {
        provide: RuntimeConfigStore,
        useValue: { config: () => ({ apiUrl: 'https://api.cadenway.test' }) },
      },
      provideHttpClient(),
      provideRouter([]),
      provideCadenwayIcons(),
      {
        provide: DesktopHandoffApi,
        useFactory: (): DesktopHandoffApi => Object.assign(new DesktopHandoffApi(), api),
      },
      { provide: DESKTOP_PAGE_EXIT, useValue: exit },
    ],
  });
  const fixture: ComponentFixture<DesktopApprovalContinuePage> = TestBed.createComponent(
    DesktopApprovalContinuePage,
  );
  await settle(fixture);
  return { fixture, host: fixture.nativeElement as HTMLElement, exit };
}

/**
 * Function settle
 *
 * @description
 * Lets the page's promises and rendering settle.
 *
 * @param {ComponentFixture<DesktopApprovalContinuePage>} fixture - The page.
 * @returns {Promise<void>} Resolves once stable.
 */
async function settle(fixture: ComponentFixture<DesktopApprovalContinuePage>): Promise<void> {
  for (let round: number = 0; round < 3; round += 1) {
    await new Promise<void>((resolve: () => void) => {
      setTimeout(resolve);
    });
    await fixture.whenStable();
  }
}

describe('DesktopApprovalContinuePage', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    sessionStorage.clear();
  });

  it('shows the expired state without a record and finishes nothing', async () => {
    const finishSso: Mock = vi.fn();
    const { host }: Rendered = await render({ finishSso, issue: vi.fn() });

    expect(host.textContent).toContain('This confirmation has expired');
    expect(finishSso).not.toHaveBeenCalled();
  });

  it('finishes once, issues and hands the code to the desktop window', async () => {
    keep('sso');
    const finishSso: Mock = vi.fn(() =>
      Promise.resolve({ approvalId: 'approval-2', expiresAt: Date.now() + 300_000 }),
    );
    const issue: Mock = vi.fn(() => Promise.resolve(HANDOFF_CODE));
    const { host, exit }: Rendered = await render({ finishSso, issue });

    expect(finishSso).toHaveBeenCalledExactlyOnceWith(null);
    expect(issue).toHaveBeenCalledExactlyOnceWith(CHALLENGE, 'approval-2');
    expect(exit).toHaveBeenCalledExactlyOnceWith(
      `cadenway://auth/callback?code=${HANDOFF_CODE}&state=${STATE}`,
    );
    expect(host.textContent).toContain('Cadenway Desktop is connected');
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });

  it('asks the authenticator code first, and offers to confirm again after a refusal', async () => {
    keep('sso-and-authenticator-app');
    const finishSso: Mock = vi.fn().mockRejectedValue(
      new HttpErrorResponse({
        status: 422,
        error: { code: 'auth.two-step-code-invalid', details: { remainingAttempts: 4 } },
        headers: new HttpHeaders(),
      }),
    );
    const { fixture, host, exit }: Rendered = await render({ finishSso, issue: vi.fn() });
    expect(finishSso).not.toHaveBeenCalled();
    expect(host.querySelector('#desktop-sso-code')).not.toBeNull();

    const field: HTMLInputElement | null = host.querySelector('#desktop-sso-code');
    if (field === null) throw new Error('No code field.');
    field.value = '000000';
    field.dispatchEvent(new Event('input'));
    await settle(fixture);
    host.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle(fixture);

    expect(finishSso).toHaveBeenCalledExactlyOnceWith('000000');
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Attempts left: 4.');
    expect(host.querySelector('a')?.getAttribute('href')).toBe(
      `/auth/desktop/sign-in?challenge=${CHALLENGE}&state=${STATE}`,
    );
    expect(sessionStorage.getItem(KEY)).toBeNull();
    expect(exit).not.toHaveBeenCalled();
  });

  it('sends nothing while the record cannot be removed, then tries again', async () => {
    keep('sso');
    const removeItem: MockInstance<Storage['removeItem']> = vi
      .spyOn(Storage.prototype, 'removeItem')
      .mockImplementation((): void => {
        throw new DOMException('Storage is blocked.', 'SecurityError');
      });
    const finishSso: Mock = vi.fn(() =>
      Promise.resolve({ approvalId: 'approval-2', expiresAt: Date.now() + 300_000 }),
    );
    const issue: Mock = vi.fn(() => Promise.resolve(HANDOFF_CODE));
    const { fixture, host, exit }: Rendered = await render({ finishSso, issue });

    expect(finishSso).not.toHaveBeenCalled();
    expect(host.querySelector('[role="alert"]')).not.toBeNull();

    removeItem.mockRestore();
    const retry: HTMLButtonElement | undefined = Array.from(host.querySelectorAll('button')).find(
      (item: HTMLButtonElement) => item.textContent.includes('Try again'),
    );
    retry?.click();
    await settle(fixture);

    expect(finishSso).toHaveBeenCalledExactlyOnceWith(null);
    expect(exit).toHaveBeenCalledExactlyOnceWith(
      `cadenway://auth/callback?code=${HANDOFF_CODE}&state=${STATE}`,
    );
  });
});
