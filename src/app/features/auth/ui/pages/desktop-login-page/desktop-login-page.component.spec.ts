import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideCadenwayIcons } from '@cadenway/icons';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import { type DesktopBridge, DESKTOP_BRIDGE } from '@core/desktop';

import { AuthFlowStore } from '../../../state/auth-flow/auth-flow.store';
import { DesktopLoginPage } from './desktop-login-page.component';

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
 * The state the shell picked.
 *
 * @type {string}
 */
const STATE: string = 'r4nd0m-St4te_0123456789';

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
   * @type {ComponentFixture<DesktopLoginPage>}
   */
  fixture: ComponentFixture<DesktopLoginPage>;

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
   * Property beginSignIn
   *
   * @description
   * The faked sign-in start.
   *
   * @type {Mock}
   */
  beginSignIn: Mock;

  /**
   * Property openExternal
   *
   * @description
   * The faked browser opening.
   *
   * @type {Mock}
   */
  openExternal: Mock;

  /**
   * Property setReturnUrl
   *
   * @description
   * The flow store's return path keeper.
   *
   * @type {Mock}
   */
  setReturnUrl: Mock;
  // #endregion
}

/**
 * Function render
 *
 * @description
 * Renders the desktop sign-in screen with a faked shell.
 *
 * @param {Mock} [beginSignIn] - The faked sign-in start.
 * @param {Mock} [openExternal] - The faked browser opening.
 * @param {string} [next] - The `?next=` query parameter.
 * @returns {Promise<Rendered>} The page and its fakes.
 */
async function render(
  beginSignIn: Mock = vi.fn(() => Promise.resolve({ codeChallenge: CHALLENGE, state: STATE })),
  openExternal: Mock = vi.fn(() => Promise.resolve()),
  next?: string,
): Promise<Rendered> {
  const bridge: Partial<DesktopBridge> = { beginSignIn, openExternal };
  const setReturnUrl: Mock = vi.fn();
  TestBed.configureTestingModule({
    imports: [DesktopLoginPage],
    providers: [
      provideRouter([]),
      provideCadenwayIcons(),
      { provide: DESKTOP_BRIDGE, useValue: bridge },
      { provide: AuthFlowStore, useValue: { setReturnUrl } },
    ],
  });
  const fixture: ComponentFixture<DesktopLoginPage> = TestBed.createComponent(DesktopLoginPage);
  if (next !== undefined) fixture.componentRef.setInput('next', next);
  await fixture.whenStable();
  return {
    fixture,
    host: fixture.nativeElement as HTMLElement,
    beginSignIn,
    openExternal,
    setReturnUrl,
  };
}

/**
 * Function button
 *
 * @description
 * The button whose text contains a label.
 *
 * @param {HTMLElement} host - The page.
 * @param {string} label - Part of its text.
 * @returns {HTMLButtonElement} The button.
 */
function button(host: HTMLElement, label: string): HTMLButtonElement {
  const found: HTMLButtonElement | undefined = Array.from(host.querySelectorAll('button')).find(
    (item: HTMLButtonElement) => item.textContent.includes(label),
  );
  if (found === undefined) throw new Error(`No button "${label}".`);
  return found;
}

/**
 * Function settle
 *
 * @description
 * Lets the page's promises and rendering settle.
 *
 * @param {ComponentFixture<DesktopLoginPage>} fixture - The page.
 * @returns {Promise<void>} Resolves once stable.
 */
async function settle(fixture: ComponentFixture<DesktopLoginPage>): Promise<void> {
  await new Promise<void>((resolve: () => void) => {
    setTimeout(resolve);
  });
  await fixture.whenStable();
}

describe('DesktopLoginPage', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('opens the browser page of a started sign-in and shows the code to compare', async () => {
    const { fixture, host, beginSignIn, openExternal }: Rendered = await render();
    expect(host.textContent).toContain('you sign in in your browser');

    button(host, 'Continue in the browser').click();
    await settle(fixture);

    const url: string = `${location.origin}/auth/desktop/sign-in?challenge=${CHALLENGE}&state=${STATE}`;
    await vi.waitFor(() => {
      expect(openExternal).toHaveBeenCalledExactlyOnceWith(url);
    });
    await fixture.whenStable();
    expect(beginSignIn).toHaveBeenCalledOnce();
    expect(host.querySelector('[data-testid="confirmation-code"]')?.textContent).toBe('BUUZWH');
    expect(host.textContent).toContain('Waiting for your browser…');

    button(host, 'Reopen the page in the browser').click();
    await settle(fixture);
    expect(openExternal).toHaveBeenLastCalledWith(url);
    expect(openExternal).toHaveBeenCalledTimes(2);

    button(host, 'Cancel').click();
    await settle(fixture);
    // The cancelled attempt is replaced in the shell; its answer is never shown nor opened.
    expect(beginSignIn).toHaveBeenCalledTimes(2);
    expect(openExternal).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain('Continue in the browser');
    expect(host.querySelector('[data-testid="confirmation-code"]')).toBeNull();
  });

  it('shows a sign-in the shell could not start, or a malformed one', async () => {
    const { fixture, host, openExternal }: Rendered = await render(
      vi
        .fn()
        .mockRejectedValueOnce(new Error('refused'))
        .mockResolvedValueOnce({ codeChallenge: 'bad', state: STATE }),
    );

    button(host, 'Continue in the browser').click();
    await settle(fixture);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      'The sign-in could not start. Try again.',
    );

    button(host, 'Continue in the browser').click();
    await settle(fixture);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      'The sign-in could not start. Try again.',
    );
    expect(openExternal).not.toHaveBeenCalled();
  });

  it('shows a browser that did not open', async () => {
    const { fixture, host }: Rendered = await render(
      undefined,
      vi.fn(() => Promise.reject(new Error('refused'))),
    );

    button(host, 'Continue in the browser').click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(host.querySelector('[role="alert"]')?.textContent).toContain(
        'Your browser could not be opened. Try again.',
      );
    });
  });

  it('opens account creation in the browser', async () => {
    const { fixture, host, openExternal }: Rendered = await render();

    button(host, 'Account creation also opens in your browser.').click();
    await settle(fixture);

    expect(openExternal).toHaveBeenCalledExactlyOnceWith(`${location.origin}/signup`);
  });

  it('still leaves the waiting screen when the shell refuses to replace the attempt', async () => {
    const beginSignIn: Mock = vi
      .fn()
      .mockResolvedValueOnce({ codeChallenge: CHALLENGE, state: STATE })
      .mockRejectedValueOnce(new Error('refused'));
    const { fixture, host }: Rendered = await render(beginSignIn);
    button(host, 'Continue in the browser').click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(host.textContent).toContain('Waiting for your browser…');
    });

    button(host, 'Cancel').click();
    await settle(fixture);

    expect(beginSignIn).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain('Continue in the browser');
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it('keeps the return path of the link, or forgets an older one', async () => {
    const kept: Rendered = await render(undefined, undefined, '/atelier-nord/tasks/42');
    expect(kept.setReturnUrl).toHaveBeenCalledExactlyOnceWith('/atelier-nord/tasks/42');
    TestBed.resetTestingModule();

    const cleared: Rendered = await render();
    expect(cleared.setReturnUrl).toHaveBeenCalledExactlyOnceWith(undefined);
  });
});
