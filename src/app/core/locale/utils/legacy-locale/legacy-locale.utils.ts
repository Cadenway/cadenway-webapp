import { LEGACY_LOCALE_STORAGE_KEY } from '../../constants/locale/locale.constants';
import {
  isAppLocale,
  localeCookie,
  readLocaleCookie,
} from '../locale-address/locale-address.utils';

/**
 * Function restoreLegacyLocale
 *
 * @description
 * Carries over the locale the former single build remembered (`cadenway-locale` in local
 * storage), before the application bootstraps. Without a valid `cw_locale` cookie, a supported
 * remembered locale is written to the cookie, so the next address without a locale segment opens
 * in it; the key is removed either way. It never navigates: the segment of this load wins, so an
 * explicit choice (`?lang=`, a link below `/en/` or `/fr/`) is never overridden. Inaccessible
 * storage leaves everything as it is.
 *
 * @param {Window} view - Window whose cookie and storage are used.
 */
export function restoreLegacyLocale(view: Window): void {
  let remembered: string | null;
  try {
    remembered = view.localStorage.getItem(LEGACY_LOCALE_STORAGE_KEY);
    if (remembered === null) return;
    view.localStorage.removeItem(LEGACY_LOCALE_STORAGE_KEY);
  } catch {
    return;
  }
  const document: Document = view.document;
  if (isAppLocale(remembered) && readLocaleCookie(document.cookie) === null) {
    document.cookie = localeCookie(remembered, view.location.protocol === 'https:');
  }
}
