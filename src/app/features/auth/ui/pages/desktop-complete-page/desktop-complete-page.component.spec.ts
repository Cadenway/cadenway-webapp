import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import { type DesktopBridge, type DesktopCapability, DESKTOP_BRIDGE } from '@core/desktop';

import { AuthFlowStore, type DesktopCompletion } from '../../../state/auth-flow/auth-flow.store';
import { DESKTOP_REDEEM_WAIT } from '../../../state/desktop-handoff/desktop-redeem-wait.token';
import { DesktopCompletePage } from './desktop-complete-page.component';

/**
 * Constant CODE
 *
 * @description
 * A well-formed handoff code.
 *
 * @type {string}
 */
const CODE: string = 'SPLxlOBeZQQYbYS6WxSbIA7xTd2RPa8mW0bCoQ-VbA0';

/**
 * Constant VERIFIER
 *
 * @description
 * The verifier the shell holds.
 *
 * @type {string}
 */
const VERIFIER: string = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';

/**
 * Interface Rendered
 *
 * @description
 * The page and its fakes.
 */
interface Rendered {
  // #region Properties
  /**
   * Property host
   *
   * @description
   * The rendered page.
   *
   * @type {HTMLElement}
   */
  host: HTMLElement;

  /**
   * Property redeem
   *
   * @description
   * The faked redemption.
   *
   * @type {Mock}
   */
  redeem: Mock;

  /**
   * Property takeVerifier
   *
   * @description
   * The faked verifier hand-over.
   *
   * @type {Mock}
   */
  takeVerifier: Mock;

  /**
   * Property wait
   *
   * @description
   * The faked rate-limit wait.
   *
   * @type {Mock}
   */
  wait: Mock;

  /**
   * Property router
   *
   * @description
   * The application router.
   *
   * @type {Router}
   */
  router: Router;

  /**
   * Property urlsAtRedeem
   *
   * @description
   * The address at each redemption.
   *
   * @type {string[]}
   */
  urlsAtRedeem: string[];
  // #endregion
}

/**
 * Function render
 *
 * @description
 * Opens the completion page in a faked desktop window.
 *
 * @param {readonly DesktopCompletion[]} results - What the redemptions resolve to, in order.
 * @param {object} [options] - The fragment, the shell's capabilities and the verifier it holds.
 * @param {string} [options.fragment] - The address fragment.
 * @param {readonly DesktopCapability[]} [options.capabilities] - What the shell offers.
 * @param {string | null} [options.verifier] - The verifier the shell hands over.
 * @param {boolean} [options.clears] - Whether the navigation that clears the fragment succeeds.
 * @returns {Promise<Rendered>} The page and its fakes.
 */
async function render(
  results: readonly DesktopCompletion[],
  {
    fragment = `code=${CODE}`,
    capabilities = ['auth.take-verifier'],
    verifier = VERIFIER,
    clears = true,
  }: {
    fragment?: string;
    capabilities?: readonly DesktopCapability[];
    verifier?: string | null;
    clears?: boolean;
  } = {},
): Promise<Rendered> {
  const urlsAtRedeem: string[] = [];
  const redeem: Mock = vi.fn();
  const takeVerifier: Mock = vi.fn(() => Promise.resolve(verifier));
  const wait: Mock = vi.fn(() => Promise.resolve());
  const bridge: Partial<DesktopBridge> = {
    supports: (capability: DesktopCapability): boolean => capabilities.includes(capability),
    takeVerifier,
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'auth/desktop/complete', component: DesktopCompletePage },
        { path: 'atelier-nord', children: [] },
        { path: 'login', children: [] },
      ]),
      provideCadenwayIcons(),
      { provide: DESKTOP_BRIDGE, useValue: bridge },
      { provide: DESKTOP_REDEEM_WAIT, useValue: wait },
      { provide: AuthFlowStore, useValue: { redeemDesktopHandoff: redeem } },
    ],
  });
  const router: Router = TestBed.inject(Router);
  redeem.mockImplementation(() => {
    throw new Error('No more redemptions expected.');
  });
  for (const result of results) {
    redeem.mockImplementationOnce((): Promise<DesktopCompletion> => {
      urlsAtRedeem.push(router.url);
      return Promise.resolve(result);
    });
  }
  if (!clears) {
    const navigate: Router['navigateByUrl'] = router.navigateByUrl.bind(router);
    vi.spyOn(router, 'navigateByUrl').mockImplementation(
      (
        url: Parameters<Router['navigateByUrl']>[0],
        extras?: Parameters<Router['navigateByUrl']>[1],
      ) => (url === '/auth/desktop/complete' ? Promise.resolve(false) : navigate(url, extras)),
    );
  }
  const harness: RouterTestingHarness = await RouterTestingHarness.create();
  await harness.navigateByUrl(`/auth/desktop/complete#${fragment}`);
  await harness.fixture.whenStable();
  await harness.fixture.whenStable();
  return {
    host: harness.routeNativeElement ?? document.body,
    redeem,
    takeVerifier,
    wait,
    router,
    urlsAtRedeem,
  };
}

describe('DesktopCompletePage', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('removes the code from the address before redeeming it, then opens the session', async () => {
    const { redeem, router, urlsAtRedeem, takeVerifier }: Rendered = await render([
      { kind: 'signed-in', destination: '/atelier-nord' },
    ]);

    expect(takeVerifier).toHaveBeenCalledOnce();
    expect(redeem).toHaveBeenCalledExactlyOnceWith(CODE, VERIFIER);
    expect(urlsAtRedeem).toEqual(['/auth/desktop/complete']);
    expect(router.url).toBe('/atelier-nord');
  });

  it('takes and sends nothing when the code cannot leave the address', async () => {
    const { host, redeem, takeVerifier, router }: Rendered = await render([], { clears: false });

    expect(host.textContent).toContain('The sign-in link has expired');
    expect(takeVerifier).not.toHaveBeenCalled();
    expect(redeem).not.toHaveBeenCalled();
    expect(router.url).toBe(`/auth/desktop/complete#code=${CODE}`);
  });

  it('shows a refused code as expired with a way to restart', async () => {
    const { host, router }: Rendered = await render([{ kind: 'refused' }]);

    expect(host.textContent).toContain('The sign-in link has expired');
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/login');
    expect(router.url).toBe('/auth/desktop/complete');
  });

  it('shows the expired state without a well-formed code, a shell or a verifier', async () => {
    const badCode: Rendered = await render([], { fragment: 'code=short' });
    expect(badCode.host.textContent).toContain('The sign-in link has expired');
    expect(badCode.takeVerifier).not.toHaveBeenCalled();
    expect(badCode.router.url).toBe('/auth/desktop/complete');
    TestBed.resetTestingModule();

    const browser: Rendered = await render([], { capabilities: [] });
    expect(browser.host.textContent).toContain('The sign-in link has expired');
    expect(browser.redeem).not.toHaveBeenCalled();
    TestBed.resetTestingModule();

    const noVerifier: Rendered = await render([], { verifier: null });
    expect(noVerifier.host.textContent).toContain('The sign-in link has expired');
    expect(noVerifier.redeem).not.toHaveBeenCalled();
  });

  it('waits out a rate limit and sends the same code and verifier again', async () => {
    const { redeem, wait, router }: Rendered = await render([
      { kind: 'rate-limited', retryAfterMs: 3_000 },
      { kind: 'signed-in', destination: '/atelier-nord' },
    ]);

    await vi.waitFor(() => {
      expect(router.url).toBe('/atelier-nord');
    });
    expect(wait).toHaveBeenCalledExactlyOnceWith(3_000);
    expect(redeem).toHaveBeenCalledTimes(2);
    expect(redeem).toHaveBeenNthCalledWith(2, CODE, VERIFIER);
  });

  it('does not wait out a rate limit longer than a minute', async () => {
    const { host, wait, redeem }: Rendered = await render([
      { kind: 'rate-limited', retryAfterMs: 120_000 },
    ]);

    expect(wait).not.toHaveBeenCalled();
    expect(redeem).toHaveBeenCalledOnce();
    expect(host.textContent).toContain('Sign-in is not possible right now');
  });

  it('sends the code again once after a cross-site refusal, never more', async () => {
    const { host, redeem }: Rendered = await render([
      { kind: 'cross-site-refused' },
      { kind: 'cross-site-refused' },
    ]);

    expect(redeem).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain('Sign-in is not possible right now');
  });

  it('never sends the code again after any other failure', async () => {
    const { host, redeem }: Rendered = await render([{ kind: 'failed' }]);

    expect(redeem).toHaveBeenCalledOnce();
    expect(host.textContent).toContain('Sign-in is not possible right now');
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/login');
  });
});
