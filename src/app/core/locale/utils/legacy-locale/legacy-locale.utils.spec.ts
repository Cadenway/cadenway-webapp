import { afterEach, describe, expect, it, vi, type Mock } from 'vitest';

import { restoreLegacyLocale } from './legacy-locale.utils';

/**
 * Interface FakePage
 *
 * @description
 * A window over `/<served>/atelier-nord/home?x=1#y` and what restoring did to it.
 */
interface FakePage {
  // #region Properties
  /**
   * Property view
   *
   * @description
   * The window handed to `restoreLegacyLocale`.
   *
   * @type {Window}
   * @readonly
   */
  readonly view: Window;

  /**
   * Property replace
   *
   * @description
   * The recorded `location.replace`.
   *
   * @type {Mock}
   * @readonly
   */
  readonly replace: Mock;

  /**
   * Property cookies
   *
   * @description
   * Every text assigned to `document.cookie`, in order.
   *
   * @type {string[]}
   * @readonly
   */
  readonly cookies: string[];

  /**
   * Property storage
   *
   * @description
   * The local storage content.
   *
   * @type {Map<string, string>}
   * @readonly
   */
  readonly storage: Map<string, string>;
  // #endregion
}

/**
 * Function fakePage
 *
 * @description
 * Builds a window of the `served` build with a cookie text and a local storage content.
 *
 * @param {string} served - The locale of the build (`$localize.locale`).
 * @param {string} cookie - The `document.cookie` text.
 * @param {Readonly<Record<string, string>>} stored - The local storage content.
 * @param {boolean} blocked - Whether the storage throws on access.
 * @returns {FakePage} The window and its records.
 */
function fakePage(
  served: string,
  cookie: string,
  stored: Readonly<Record<string, string>>,
  blocked: boolean = false,
): FakePage {
  $localize.locale = served;
  const replace: Mock = vi.fn();
  const cookies: string[] = [];
  const storage: Map<string, string> = new Map<string, string>(Object.entries(stored));
  const guard: () => void = (): void => {
    if (blocked) throw new DOMException('Blocked', 'SecurityError');
  };
  const view: unknown = {
    document: {
      get cookie(): string {
        return cookie;
      },
      set cookie(text: string) {
        cookies.push(text);
      },
      querySelector: (): { getAttribute: () => string } => ({
        getAttribute: (): string => `/${served}/`,
      }),
    },
    localStorage: {
      getItem: (key: string): string | null => {
        guard();
        return storage.get(key) ?? null;
      },
      removeItem: (key: string): void => {
        guard();
        storage.delete(key);
      },
    },
    location: {
      protocol: 'https:',
      pathname: `/${served}/atelier-nord/home`,
      search: '?x=1',
      hash: '#y',
      replace,
    },
  };
  return { view: view as Window, replace, cookies, storage };
}

describe('restoreLegacyLocale', () => {
  afterEach(() => {
    $localize.locale = 'en';
  });

  it('carries a remembered French choice to the cookie and opens the French build once', () => {
    const page: FakePage = fakePage('en', 'other=1', { 'cadenway-locale': 'fr' });

    expect(restoreLegacyLocale(page.view)).toBe(true);

    expect(page.cookies).toEqual(['cw_locale=fr; Path=/; Max-Age=31536000; SameSite=Lax; Secure']);
    expect(page.storage.has('cadenway-locale')).toBe(false);
    expect(page.replace).toHaveBeenCalledExactlyOnceWith('/fr/atelier-nord/home?x=1#y');
  });

  it('writes the cookie without navigating when the build already shows the choice', () => {
    const page: FakePage = fakePage('fr', '', { 'cadenway-locale': 'fr' });

    expect(restoreLegacyLocale(page.view)).toBe(false);

    expect(page.cookies).toHaveLength(1);
    expect(page.storage.has('cadenway-locale')).toBe(false);
    expect(page.replace).not.toHaveBeenCalled();
  });

  it('leaves a valid cookie, and the old key, alone', () => {
    const page: FakePage = fakePage('en', 'cw_locale=en', { 'cadenway-locale': 'fr' });

    expect(restoreLegacyLocale(page.view)).toBe(false);

    expect(page.cookies).toEqual([]);
    expect(page.storage.get('cadenway-locale')).toBe('fr');
    expect(page.replace).not.toHaveBeenCalled();
  });

  it('replaces a cookie that names no built locale', () => {
    const page: FakePage = fakePage('en', 'cw_locale=de', { 'cadenway-locale': 'fr' });

    expect(restoreLegacyLocale(page.view)).toBe(true);

    expect(page.replace).toHaveBeenCalledWith('/fr/atelier-nord/home?x=1#y');
  });

  it('does nothing without a supported remembered locale', () => {
    const missing: FakePage = fakePage('en', '', {});
    const unsupported: FakePage = fakePage('en', '', { 'cadenway-locale': 'de' });

    expect(restoreLegacyLocale(missing.view)).toBe(false);
    expect(restoreLegacyLocale(unsupported.view)).toBe(false);

    expect([...missing.cookies, ...unsupported.cookies]).toEqual([]);
    expect(unsupported.storage.get('cadenway-locale')).toBe('de');
  });

  it('does nothing when the storage is inaccessible', () => {
    const page: FakePage = fakePage('en', '', { 'cadenway-locale': 'fr' }, true);

    expect(restoreLegacyLocale(page.view)).toBe(false);

    expect(page.cookies).toEqual([]);
    expect(page.replace).not.toHaveBeenCalled();
  });
});
