import { DOCUMENT, inject, InjectionToken } from '@angular/core';

/**
 * Type DesktopPageExit
 *
 * @description
 * Leaves the page for an address outside the application.
 *
 * @type {(url: string) => void}
 */
export type DesktopPageExit = (url: string) => void;

/**
 * Constant DESKTOP_PAGE_EXIT
 *
 * @description
 * How the desktop sign-in pages leave the application: the document's `location.assign`, in the
 * same tab, for the `cadenway://auth/callback` address that hands the code to the desktop window
 * and for the company SSO, whose return lands back in this tab. Specs replace it so that nothing
 * leaves the test page.
 *
 * @type {InjectionToken<DesktopPageExit>}
 */
export const DESKTOP_PAGE_EXIT: InjectionToken<DesktopPageExit> =
  new InjectionToken<DesktopPageExit>('DESKTOP_PAGE_EXIT', {
    providedIn: 'root',
    factory: (): DesktopPageExit => {
      const document: Document = inject(DOCUMENT);
      return (url: string): void => {
        document.location.assign(url);
      };
    },
  });
