import { InjectionToken, type Signal } from '@angular/core';

/**
 * Constant ORGANIZATION_LOGO_URL
 *
 * @description
 * The current workspace's organization logo. A null value lets navigation show initials while
 * the logo is unavailable. The organization profile read owns the URL's lifetime.
 *
 * @type {InjectionToken<Signal<string | null>>}
 */
export const ORGANIZATION_LOGO_URL: InjectionToken<Signal<string | null>> = new InjectionToken<
  Signal<string | null>
>('ORGANIZATION_LOGO_URL');
