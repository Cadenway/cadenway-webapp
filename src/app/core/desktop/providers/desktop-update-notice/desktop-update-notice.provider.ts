import {
  type EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideAppInitializer,
} from '@angular/core';

import { DesktopUpdateNotice } from '../../services/desktop-update-notice/desktop-update-notice.service';

/**
 * Function provideDesktopUpdateNotice
 *
 * @description
 * Listens, once for the application, for a downloaded update of Cadenway Desktop and shows its
 * notice (`DesktopUpdateNotice`). Nothing in a browser.
 *
 * @returns {EnvironmentProviders} The application initializer.
 */
export function provideDesktopUpdateNotice(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideAppInitializer(() => {
      inject(DesktopUpdateNotice).listen();
    }),
  ]);
}
