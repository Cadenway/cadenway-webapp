export { DESKTOP_BRIDGE } from './tokens/desktop-bridge/desktop-bridge.token';
export { provideDesktopExternalLinks } from './providers/desktop-links/desktop-links.provider';
export { provideDesktopUpdateNotice } from './providers/desktop-update-notice/desktop-update-notice.provider';
export { DesktopPreferencesStore } from './state/desktop-preferences/desktop-preferences.store';
export { externalUrlOf } from './utils/external-url/external-url.util';
export type {
  DesktopBridge,
  DesktopSignInStart,
} from './models/desktop-bridge/desktop-bridge.interface';
export type { DesktopCapability } from './models/desktop-bridge/desktop-capability.type';
export type { DesktopNotification } from './models/desktop-notification/desktop-notification.interface';
export type {
  DesktopPreferenceKey,
  DesktopPreferences,
} from './models/desktop-preferences/desktop-preferences.interface';
export type {
  DesktopUpdate,
  DesktopUpdateCheck,
} from './models/desktop-update/desktop-update.interface';
