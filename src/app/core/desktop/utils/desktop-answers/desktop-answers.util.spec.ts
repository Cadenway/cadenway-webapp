import { describe, expect, it } from 'vitest';

import {
  desktopNotificationOf,
  desktopPreferencesOf,
  desktopPreferencesPatchOf,
  desktopUpdateCheckOf,
  desktopUpdateVersionOf,
  isApplicationPath,
  isBadgeCount,
  readProperty,
} from './desktop-answers.util';

describe('desktop answers', () => {
  it('accepts application paths only', () => {
    expect(isApplicationPath('/')).toBe(true);
    expect(isApplicationPath('/atelier-nord?task=CAD-142#c')).toBe(true);
    expect(isApplicationPath(`/${'a'.repeat(2_047)}`)).toBe(true);
    for (const path of ['', 'a', '//host', '/\\host', 'https://x/', '/a\u007f', '/a\u0085', null]) {
      expect(isApplicationPath(path)).toBe(false);
    }
  });

  it('copies a notification without its other properties', () => {
    expect(desktopNotificationOf({ title: 'T', body: 'B', path: '/', extra: 1 })).toEqual({
      title: 'T',
      body: 'B',
      path: '/',
    });
    expect(desktopNotificationOf({ title: 'a'.repeat(257), body: '', path: '/' })).toBeNull();
    expect(desktopNotificationOf({ title: 'T', body: 3, path: '/' })).toBeNull();
  });

  it('checks settings and changes', () => {
    expect(desktopPreferencesOf({ notifications: false, badge: true, closeToTray: false })).toEqual(
      { notifications: false, badge: true, closeToTray: false },
    );
    expect(desktopPreferencesPatchOf({ globalShortcut: true, launchAtLogin: false })).toEqual({
      globalShortcut: true,
      launchAtLogin: false,
    });
    expect(desktopPreferencesPatchOf('badge')).toBeNull();
  });

  it('checks counts, versions and check outcomes', () => {
    expect(isBadgeCount(0)).toBe(true);
    expect(isBadgeCount('1')).toBe(false);
    expect(desktopUpdateVersionOf({ version: '2.0.10' })).toBe('2.0.10');
    expect(desktopUpdateVersionOf({ version: 'v2.0.10' })).toBeNull();
    expect(desktopUpdateCheckOf('ready')).toBe('ready');
    expect(desktopUpdateCheckOf('toString')).toBe('unavailable');
  });

  it('reads a throwing getter as absent', () => {
    const source: object = Object.defineProperty({}, 'version', {
      get: (): never => {
        throw new Error('No.');
      },
    });

    expect(readProperty(source, 'version')).toBeUndefined();
    expect(desktopUpdateVersionOf(source)).toBeNull();
  });
});
