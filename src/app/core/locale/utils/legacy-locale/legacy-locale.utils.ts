import { DEFAULT_LOCALE, LEGACY_LOCALE_STORAGE_KEY } from '../../constants/locale/locale.constants';
import type { AppLocale } from '../../models/locale/locale.type';
import {
  isAppLocale,
  localeAddress,
  localeCookie,
  readLocaleCookie,
} from '../locale-address/locale-address.utils';

/**
 * Function restoreLegacyLocale
 *
 * @description
 * Carries over the locale the former single build remembered (`cadenway-locale` in local
 * storage), before the application bootstraps. Without a valid `cw_locale` cookie, a supported
 * remembered locale is written to the cookie and the storage key is removed; when it is not the
 * locale of this build, the same address is opened below its segment with `location.replace`.
 * The navigation happens only once the key is confirmed gone, so the next load finds nothing to
 * carry over and cannot loop. Inaccessible storage leaves everything as it is.
 *
 * @param {Window} view - Window whose cookie, storage, base href and location are used.
 * @returns {boolean} Whether the page is navigating away, in which case nothing bootstraps.
 */
export function restoreLegacyLocale(view: Window): boolean {
  const document: Document = view.document;
  if (readLocaleCookie(document.cookie) !== null) return false;
  let remembered: string | null;
  try {
    remembered = view.localStorage.getItem(LEGACY_LOCALE_STORAGE_KEY);
  } catch {
    return false;
  }
  if (!isAppLocale(remembered)) return false;
  document.cookie = localeCookie(remembered, view.location.protocol === 'https:');
  try {
    view.localStorage.removeItem(LEGACY_LOCALE_STORAGE_KEY);
    if (view.localStorage.getItem(LEGACY_LOCALE_STORAGE_KEY) !== null) return false;
  } catch {
    return false;
  }
  const served: AppLocale = isAppLocale($localize.locale) ? $localize.locale : DEFAULT_LOCALE;
  if (remembered === served) return false;
  const base: string = document.querySelector('base')?.getAttribute('href') ?? '/';
  view.location.replace(localeAddress(view.location, base, remembered));
  return true;
}
