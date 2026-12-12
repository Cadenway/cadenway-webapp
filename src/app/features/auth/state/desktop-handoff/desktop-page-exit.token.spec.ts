import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import { type DesktopBridge, DESKTOP_BRIDGE } from '@core/desktop';

import { DESKTOP_PAGE_EXIT, type DesktopPageExit } from './desktop-page-exit.token';

/**
 * Function exitWith
 *
 * @description
 * The default page exit over a faked document, in a browser or a desktop window.
 *
 * @param {boolean} isDesktop - Whether the application runs in a desktop window.
 * @returns {{ exit: DesktopPageExit; assign: Mock }} The exit and the document's `assign`.
 */
function exitWith(isDesktop: boolean): { exit: DesktopPageExit; assign: Mock } {
  const assign: Mock = vi.fn();
  const bridge: Partial<DesktopBridge> = { isDesktop };
  TestBed.configureTestingModule({
    providers: [
      { provide: DOCUMENT, useValue: { location: { assign } } },
      { provide: DESKTOP_BRIDGE, useValue: bridge },
    ],
  });
  return { exit: TestBed.inject(DESKTOP_PAGE_EXIT), assign };
}

describe('DESKTOP_PAGE_EXIT', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('leaves the application in the same tab of a browser', () => {
    const { exit, assign }: { exit: DesktopPageExit; assign: Mock } = exitWith(false);

    exit('cadenway://auth/callback?code=c&state=s');

    expect(assign).toHaveBeenCalledExactlyOnceWith('cadenway://auth/callback?code=c&state=s');
  });

  it('navigates nowhere in a desktop window', () => {
    const { exit, assign }: { exit: DesktopPageExit; assign: Mock } = exitWith(true);

    exit('https://sso.ateliernord.example/saml');
    exit('cadenway://auth/callback?code=c&state=s');

    expect(assign).not.toHaveBeenCalled();
  });
});
