import { describe, expect, it } from 'vitest';

import { restoreLegacyLocale } from './legacy-locale.utils';

/**
 * Interface FakePage
 *
 * @description
 * A window and what restoring did to it.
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
 * Builds an HTTPS window with a cookie text and a local storage content. It has no `location`
 * methods: restoring never navigates.
 *
 * @param {string} cookie - The `document.cookie` text.
 * @param {Readonly<Record<string, string>>} stored - The local storage content.
 * @param {boolean} blocked - Whether the storage throws on access.
 * @returns {FakePage} The window and its records.
 */
function fakePage(
  cookie: string,
  stored: Readonly<Record<string, string>>,
  blocked: boolean = false,
): FakePage {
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
    location: { protocol: 'https:' },
  };
  return { view: view as Window, cookies, storage };
}

describe('restoreLegacyLocale', () => {
  it('carries a remembered choice to the cookie and removes the old key', () => {
    const page: FakePage = fakePage('other=1', { 'cadenway-locale': 'fr' });

    restoreLegacyLocale(page.view);

    expect(page.cookies).toEqual(['cw_locale=fr; Path=/; Max-Age=31536000; SameSite=Lax; Secure']);
    expect(page.storage.has('cadenway-locale')).toBe(false);
  });

  it('replaces a cookie that names no built locale', () => {
    const page: FakePage = fakePage('cw_locale=de', { 'cadenway-locale': 'fr' });

    restoreLegacyLocale(page.view);

    expect(page.cookies).toHaveLength(1);
  });

  it('keeps a valid cookie, an explicit choice, and still removes the old key', () => {
    const page: FakePage = fakePage('cw_locale=en', { 'cadenway-locale': 'fr' });

    restoreLegacyLocale(page.view);

    expect(page.cookies).toEqual([]);
    expect(page.storage.has('cadenway-locale')).toBe(false);
  });

  it('removes an unsupported remembered locale without writing a cookie', () => {
    const page: FakePage = fakePage('', { 'cadenway-locale': 'de' });

    restoreLegacyLocale(page.view);

    expect(page.cookies).toEqual([]);
    expect(page.storage.has('cadenway-locale')).toBe(false);
  });

  it('does nothing without a remembered locale or with inaccessible storage', () => {
    const missing: FakePage = fakePage('', {});
    const blocked: FakePage = fakePage('', { 'cadenway-locale': 'fr' }, true);

    restoreLegacyLocale(missing.view);
    restoreLegacyLocale(blocked.view);

    expect([...missing.cookies, ...blocked.cookies]).toEqual([]);
    expect(blocked.storage.get('cadenway-locale')).toBe('fr');
  });
});
