import { inject } from '@angular/core';
import { Router, type UrlTree } from '@angular/router';

import { type DesktopBridge, DESKTOP_BRIDGE } from '@core/desktop';

/**
 * Function signsInThroughBrowser
 *
 * @description
 * Whether the application runs in a desktop window that signs in through the person's browser:
 * the shell can start a sign-in, open the browser and hand the verifier over to the completion
 * page. A shell missing any of the three could start a sign-in it cannot finish. The window's
 * webview has no WebAuthn and never shows an identity provider.
 *
 * @param {DesktopBridge} bridge - The desktop port.
 * @returns {boolean} True in such a window.
 */
export function signsInThroughBrowser(bridge: DesktopBridge): boolean {
  return (
    bridge.supports('auth.begin-sign-in') &&
    bridge.supports('auth.take-verifier') &&
    bridge.supports('shell.open-external')
  );
}

/**
 * Function matchDesktopSignIn
 *
 * @description
 * `canMatch` of the desktop variant of `/login`: it matches only in a desktop window that signs
 * in through the browser, so the browser keeps the usual sign-in screen.
 *
 * @returns {boolean} Whether the desktop variant applies.
 */
export function matchDesktopSignIn(): boolean {
  return signsInThroughBrowser(inject(DESKTOP_BRIDGE));
}

/**
 * Function leaveDesktopWindow
 *
 * @description
 * `canActivate` of the sign-in and sign-up steps that need WebAuthn, a provider or the company SSO
 * (`/login/sso`, `/login/code`, `/login/two-step`, `/signup`, `/signup/verify`): in a desktop
 * window that signs in through the browser they redirect to `/login`, its desktop variant.
 *
 * @returns {true | UrlTree} True in a browser, else the redirect.
 */
export function leaveDesktopWindow(): true | UrlTree {
  return signsInThroughBrowser(inject(DESKTOP_BRIDGE))
    ? inject(Router).createUrlTree(['/login'])
    : true;
}

/**
 * Function stayInBrowser
 *
 * @description
 * `canActivate` of the pages that confirm a desktop sign-in in the person's browser
 * (`/auth/desktop/sign-in`, `/auth/desktop/approve/continue`): in any desktop window they
 * redirect to `/login`, so the window never shows an identity provider nor hands a code to
 * `cadenway://` itself.
 *
 * @returns {true | UrlTree} True in a browser, else the redirect.
 */
export function stayInBrowser(): true | UrlTree {
  return inject(DESKTOP_BRIDGE).isDesktop ? inject(Router).createUrlTree(['/login']) : true;
}
