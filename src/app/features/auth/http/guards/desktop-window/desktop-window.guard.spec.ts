import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, type UrlTree } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';

import { type DesktopBridge, type DesktopCapability, DESKTOP_BRIDGE } from '@core/desktop';

import { leaveDesktopWindow, matchDesktopSignIn, stayInBrowser } from './desktop-window.guard';

/**
 * Function setUp
 *
 * @description
 * Provides a desktop port offering the given capabilities.
 *
 * @param {readonly DesktopCapability[]} capabilities - What the shell offers.
 */
function setUp(capabilities: readonly DesktopCapability[]): void {
  const bridge: Partial<DesktopBridge> = {
    isDesktop: capabilities.length > 0,
    supports: (capability: DesktopCapability): boolean => capabilities.includes(capability),
  };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: DESKTOP_BRIDGE, useValue: bridge }],
  });
}

describe('desktop window guards', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('match the desktop sign-in and send the other sign-in steps to it in a desktop window', () => {
    setUp(['auth.begin-sign-in', 'auth.take-verifier', 'shell.open-external']);

    expect(TestBed.runInInjectionContext(matchDesktopSignIn)).toBe(true);
    const redirect: true | UrlTree = TestBed.runInInjectionContext(leaveDesktopWindow);
    expect(TestBed.inject(Router).serializeUrl(redirect as UrlTree)).toBe('/login');
  });

  it('keep the usual screens in a browser', () => {
    setUp([]);

    expect(TestBed.runInInjectionContext(matchDesktopSignIn)).toBe(false);
    expect(TestBed.runInInjectionContext(leaveDesktopWindow)).toBe(true);
  });

  it('keep the usual screens when the shell cannot finish a sign-in through the browser', () => {
    setUp(['auth.begin-sign-in', 'shell.open-external']);
    expect(TestBed.runInInjectionContext(matchDesktopSignIn)).toBe(false);
    expect(TestBed.runInInjectionContext(leaveDesktopWindow)).toBe(true);
    TestBed.resetTestingModule();

    setUp(['auth.begin-sign-in', 'auth.take-verifier']);

    expect(TestBed.runInInjectionContext(matchDesktopSignIn)).toBe(false);
    expect(TestBed.runInInjectionContext(leaveDesktopWindow)).toBe(true);
  });

  it('send the browser confirmation pages to the sign-in screen in any desktop window', () => {
    setUp(['auth.take-verifier']);
    const redirect: true | UrlTree = TestBed.runInInjectionContext(stayInBrowser);
    expect(TestBed.inject(Router).serializeUrl(redirect as UrlTree)).toBe('/login');
    TestBed.resetTestingModule();

    setUp([]);
    expect(TestBed.runInInjectionContext(stayInBrowser)).toBe(true);
  });
});
