import { DOCUMENT, inject, InjectionToken } from '@angular/core';

import { LocaleService } from '@core/locale';

/**
 * Type SsoReauthenticationRedirect
 *
 * @description
 * Leaves the application for the identity provider of the company SSO.
 *
 * @type {(url: string) => void}
 */
export type SsoReauthenticationRedirect = (url: string) => void;

/**
 * Constant SSO_REAUTHENTICATION_REDIRECT
 *
 * @description
 * How the reauthentication opens the address of the identity provider: it remembers the locale
 * of this build first, since the gateway returns to the slug-less and locale-less
 * `/auth/reauthentication/continue`, then calls the document's `location.assign` in the same tab,
 * whose session and cookies the finish needs. Specs replace it so that no real provider page
 * opens.
 *
 * @type {InjectionToken<SsoReauthenticationRedirect>}
 */
export const SSO_REAUTHENTICATION_REDIRECT: InjectionToken<SsoReauthenticationRedirect> =
  new InjectionToken<SsoReauthenticationRedirect>('SSO_REAUTHENTICATION_REDIRECT', {
    providedIn: 'root',
    factory: (): SsoReauthenticationRedirect => {
      const document: Document = inject(DOCUMENT);
      const locale: LocaleService = inject(LocaleService);
      return (url: string): void => {
        locale.remember();
        document.location.assign(url);
      };
    },
  });
