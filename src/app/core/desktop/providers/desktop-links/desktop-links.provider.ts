import {
  type EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideAppInitializer,
} from '@angular/core';

import { DesktopLinks } from '../../services/desktop-links/desktop-links.service';

/**
 * Function provideDesktopExternalLinks
 *
 * @description
 * Root provider of `app.config.ts`: at start-up, in a desktop shell that offers
 * `shell.open-external`, links that leave the application open in the person's browser instead
 * of the desktop window (`DesktopLinks`). In a browser it installs nothing.
 *
 * @returns {EnvironmentProviders} The providers.
 */
export function provideDesktopExternalLinks(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideAppInitializer(() => {
      inject(DesktopLinks).listen();
    }),
  ]);
}
