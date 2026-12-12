import { DOCUMENT, inject, InjectionToken } from '@angular/core';

import type { DesktopBridge } from '../../models/desktop-bridge/desktop-bridge.interface';
import { detectDesktopBridge } from '../../utils/desktop-bridge/desktop-bridge.util';

/**
 * Constant DESKTOP_BRIDGE
 *
 * @description
 * The application's port to the desktop shell. Its root factory reads `window.cadenwayDesktop`
 * once, when first injected: a well-formed global gives the shell's port, anything else the
 * browser's no-op port. Nothing else in the application reads the global. Specs provide a fake.
 *
 * @type {InjectionToken<DesktopBridge>}
 */
export const DESKTOP_BRIDGE: InjectionToken<DesktopBridge> = new InjectionToken<DesktopBridge>(
  'DESKTOP_BRIDGE',
  {
    providedIn: 'root',
    factory: (): DesktopBridge => detectDesktopBridge(inject(DOCUMENT).defaultView),
  },
);
