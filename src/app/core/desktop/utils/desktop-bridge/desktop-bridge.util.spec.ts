import { describe, expect, it, type Mock, vi } from 'vitest';

import type { DesktopBridge } from '../../models/desktop-bridge/desktop-bridge.interface';
import { browserBridge, desktopBridgeOf, detectDesktopBridge } from './desktop-bridge.util';

/**
 * Function shellGlobal
 *
 * @description
 * A well-formed `window.cadenwayDesktop` offering the three capabilities of this version, with
 * spies in place of the shell's commands.
 *
 * @param {Record<string, unknown>} [overrides] - Properties to replace.
 * @returns {Record<string, unknown>} The global.
 */
function shellGlobal(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: '1.0.0',
    capabilities: ['auth.begin-sign-in', 'auth.take-verifier', 'shell.open-external'],
    beginSignIn: vi.fn(() =>
      Promise.resolve({ codeChallenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM', state: 's' }),
    ),
    takeVerifier: vi.fn(() => Promise.resolve('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')),
    openExternal: vi.fn(() => Promise.resolve()),
    ...overrides,
  };
}

describe('desktopBridgeOf', () => {
  it('reads a well-formed global with its known capabilities', async () => {
    const shell: Record<string, unknown> = shellGlobal({
      capabilities: ['auth.begin-sign-in', 'auth.take-verifier', 'shell.open-external', 'x.y'],
    });
    const bridge: DesktopBridge | null = desktopBridgeOf(shell);

    expect(bridge?.isDesktop).toBe(true);
    expect(bridge?.version).toBe('1.0.0');
    expect([...(bridge?.capabilities ?? [])]).toEqual([
      'auth.begin-sign-in',
      'auth.take-verifier',
      'shell.open-external',
    ]);
    await expect(bridge?.beginSignIn()).resolves.toEqual({
      codeChallenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
      state: 's',
    });
    await expect(bridge?.takeVerifier()).resolves.toBe(
      'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk',
    );
    await bridge?.openExternal('https://cadenway.example/');
    expect(shell['openExternal']).toHaveBeenCalledWith('https://cadenway.example/');
  });

  it.each([
    ['a missing version', { version: undefined }],
    ['a malformed version', { version: '1.0' }],
    ['a version with a suffix', { version: '1.0.0-beta' }],
    ['capabilities that are not an array', { capabilities: 'auth.begin-sign-in' }],
    ['capabilities that are not all strings', { capabilities: ['auth.begin-sign-in', 3] }],
  ])('is no bridge with %s', (_case: string, overrides: Record<string, unknown>) => {
    expect(desktopBridgeOf(shellGlobal(overrides))).toBeNull();
  });

  it('is no bridge for a value that is not an object', () => {
    expect(desktopBridgeOf(undefined)).toBeNull();
    expect(desktopBridgeOf(null)).toBeNull();
    expect(desktopBridgeOf('1.0.0')).toBeNull();
  });

  it('leaves out a capability whose method is not a function, or that is not listed', async () => {
    const shell: Record<string, unknown> = shellGlobal({
      capabilities: ['auth.begin-sign-in', 'auth.take-verifier'],
      beginSignIn: 'not a function',
    });
    const bridge: DesktopBridge | null = desktopBridgeOf(shell);

    expect(bridge?.isDesktop).toBe(true);
    expect(bridge?.supports('auth.begin-sign-in')).toBe(false);
    expect(bridge?.supports('auth.take-verifier')).toBe(true);
    expect(bridge?.supports('shell.open-external')).toBe(false);
    await expect(bridge?.beginSignIn()).rejects.toThrow();
    await expect(bridge?.openExternal('https://cadenway.example/')).rejects.toThrow();
    expect(shell['openExternal']).not.toHaveBeenCalled();
  });

  it('never forwards a refused address to the shell', async () => {
    const open: Mock = vi.fn(() => Promise.resolve());
    const bridge: DesktopBridge | null = desktopBridgeOf(shellGlobal({ openExternal: open }));

    for (const url of [
      'http://cadenway.example/',
      'javascript:alert(1)',
      'data:text/html,x',
      'file:///etc/passwd',
      'cadenway://auth/callback?code=x',
      '/en/login',
      'https://user:pass@cadenway.example/',
    ]) {
      await expect(bridge?.openExternal(url)).rejects.toThrow();
    }
    expect(open).not.toHaveBeenCalled();
    await bridge?.openExternal('mailto:support@cadenway.example');
    expect(open).toHaveBeenCalledExactlyOnceWith('mailto:support@cadenway.example');
  });

  it('checks what the shell answers', async () => {
    const bridge: DesktopBridge | null = desktopBridgeOf(
      shellGlobal({
        beginSignIn: vi.fn(() => Promise.resolve({ codeChallenge: 42 })),
        takeVerifier: vi.fn(() => Promise.resolve({ verifier: 'x' })),
      }),
    );

    await expect(bridge?.beginSignIn()).rejects.toThrow();
    await expect(bridge?.takeVerifier()).resolves.toBeNull();
  });

  it('turns a throwing command into a rejection, and a failed verifier into null', async () => {
    const bridge: DesktopBridge | null = desktopBridgeOf(
      shellGlobal({
        beginSignIn: (): never => {
          throw new Error('boom');
        },
        takeVerifier: (): Promise<never> => Promise.reject(new Error('boom')),
      }),
    );

    await expect(bridge?.beginSignIn()).rejects.toThrow('boom');
    await expect(bridge?.takeVerifier()).resolves.toBeNull();
  });

  it('keeps the methods it captured when the global changes later', async () => {
    const shell: Record<string, unknown> = shellGlobal();
    const take: unknown = shell['takeVerifier'];
    const bridge: DesktopBridge | null = desktopBridgeOf(shell);
    shell['takeVerifier'] = (): Promise<string> => Promise.resolve('replaced');

    await bridge?.takeVerifier();
    expect(take).toHaveBeenCalledOnce();
  });
});

describe('detectDesktopBridge', () => {
  it('reads the global of the window, or falls back to the browser port', () => {
    const view: Window = { cadenwayDesktop: shellGlobal() } as unknown as Window;

    expect(detectDesktopBridge(view).isDesktop).toBe(true);
    expect(detectDesktopBridge({} as Window).isDesktop).toBe(false);
    expect(detectDesktopBridge(null).isDesktop).toBe(false);
    expect(
      detectDesktopBridge({ cadenwayDesktop: shellGlobal({ version: 'x' }) } as unknown as Window)
        .isDesktop,
    ).toBe(false);
  });
});

describe('browserBridge', () => {
  it('offers nothing, takes no verifier and opens allowed addresses in a new tab', async () => {
    const open: Mock = vi.fn();
    const bridge: DesktopBridge = browserBridge({ open } as unknown as Window);

    expect(bridge.isDesktop).toBe(false);
    expect(bridge.version).toBeNull();
    expect(bridge.capabilities.size).toBe(0);
    expect(bridge.supports('shell.open-external')).toBe(false);
    await expect(bridge.beginSignIn()).rejects.toThrow();
    await expect(bridge.takeVerifier()).resolves.toBeNull();
    await bridge.openExternal('https://cadenway.example/');
    expect(open).toHaveBeenCalledWith('https://cadenway.example/', '_blank', 'noopener,noreferrer');
    await expect(bridge.openExternal('javascript:alert(1)')).rejects.toThrow();
    expect(open).toHaveBeenCalledOnce();
  });
});

/**
 * Function nativeGlobal
 *
 * @description
 * A well-formed `window.cadenwayDesktop` offering the notification, badge, settings and update
 * capabilities, with spies in place of the shell's commands.
 *
 * @param {Record<string, unknown>} [overrides] - Properties to replace.
 * @returns {Record<string, unknown>} The global.
 */
function nativeGlobal(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    version: '1.2.0',
    capabilities: [
      'notify.show',
      'badge.set',
      'preferences.read',
      'preferences.write',
      'update.on-ready',
      'update.restart',
      'update.check',
    ],
    notify: vi.fn(() => Promise.resolve()),
    setBadge: vi.fn(() => Promise.resolve()),
    getPreferences: vi.fn(() =>
      Promise.resolve({ notifications: true, badge: false, closeToTray: true }),
    ),
    setPreferences: vi.fn(() =>
      Promise.resolve({ notifications: false, badge: false, closeToTray: true }),
    ),
    onUpdateReady: vi.fn(() => vi.fn()),
    restartToUpdate: vi.fn(() => Promise.resolve()),
    checkForUpdates: vi.fn(() => Promise.resolve('up-to-date')),
    ...overrides,
  };
}

/**
 * Function bridgeOf
 *
 * @description
 * The port of a global, which must be well-formed.
 *
 * @param {Record<string, unknown>} shell - The global.
 * @returns {DesktopBridge} The port.
 */
function bridgeOf(shell: Record<string, unknown>): DesktopBridge {
  const bridge: DesktopBridge | null = desktopBridgeOf(shell);
  if (bridge === null) throw new Error('The global is not a bridge.');
  return bridge;
}

describe('desktopBridgeOf, notifications and badge', () => {
  it('hands a well-formed notification to the shell', async () => {
    const shell: Record<string, unknown> = nativeGlobal();
    const bridge: DesktopBridge = bridgeOf(shell);

    await bridge.notify({
      title: 'Lea Martin mentioned you',
      body: 'CAD-142 Billing\nSee the excerpt',
      path: '/atelier-nord?task=CAD-142',
    });

    expect(shell['notify']).toHaveBeenCalledExactlyOnceWith({
      title: 'Lea Martin mentioned you',
      body: 'CAD-142 Billing\nSee the excerpt',
      path: '/atelier-nord?task=CAD-142',
    });
  });

  it.each([
    ['a scheme', 'https://evil.example/'],
    ['a protocol-relative path', '//evil.example/'],
    ['a backslash', '/\\evil.example'],
    ['a relative path', 'atelier-nord'],
    ['a control character', '/atelier-nord\u0000'],
    ['a line break', '/atelier-nord\n'],
    ['an overlong path', `/${'a'.repeat(2_048)}`],
    ['a number', 42],
  ])('never forwards a path with %s', async (_case: string, path: unknown) => {
    const shell: Record<string, unknown> = nativeGlobal();
    const bridge: DesktopBridge = bridgeOf(shell);

    await expect(bridge.notify({ title: 'T', body: '', path } as never)).rejects.toThrow();
    expect(shell['notify']).not.toHaveBeenCalled();
  });

  it('never forwards a malformed title or body', async () => {
    const shell: Record<string, unknown> = nativeGlobal();
    const bridge: DesktopBridge = bridgeOf(shell);

    await expect(bridge.notify({ title: '', body: '', path: '/' })).rejects.toThrow();
    await expect(bridge.notify({ title: 'a\nb', body: '', path: '/' })).rejects.toThrow();
    await expect(bridge.notify({ title: 'T', body: 'a\tb', path: '/' })).rejects.toThrow();
    await expect(
      bridge.notify({ title: 'T', body: 'a'.repeat(1_025), path: '/' }),
    ).rejects.toThrow();
    await expect(bridge.notify(null as never)).rejects.toThrow();
    expect(shell['notify']).not.toHaveBeenCalled();
  });

  it('sets a whole badge count and refuses any other number', async () => {
    const shell: Record<string, unknown> = nativeGlobal();
    const bridge: DesktopBridge = bridgeOf(shell);

    await bridge.setBadge(3);
    await bridge.setBadge(0);
    for (const count of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      await expect(bridge.setBadge(count)).rejects.toThrow();
    }

    expect(shell['setBadge']).toHaveBeenNthCalledWith(1, 3);
    expect(shell['setBadge']).toHaveBeenNthCalledWith(2, 0);
    expect(shell['setBadge']).toHaveBeenCalledTimes(2);
  });

  it('rejects notifications and badges the shell does not offer', async () => {
    const shell: Record<string, unknown> = nativeGlobal({ capabilities: [] });
    const bridge: DesktopBridge = bridgeOf(shell);

    await expect(bridge.notify({ title: 'T', body: '', path: '/' })).rejects.toThrow();
    await expect(bridge.setBadge(1)).rejects.toThrow();
    expect(shell['notify']).not.toHaveBeenCalled();
    expect(shell['setBadge']).not.toHaveBeenCalled();
  });
});

describe('desktopBridgeOf, settings', () => {
  it('reads the settings, keeping the optional ones offered and dropping unknown keys', async () => {
    const bridge: DesktopBridge = bridgeOf(
      nativeGlobal({
        getPreferences: vi.fn(() =>
          Promise.resolve({
            notifications: true,
            badge: false,
            closeToTray: true,
            launchAtLogin: false,
            theme: 'dark',
          }),
        ),
      }),
    );

    await expect(bridge.getPreferences()).resolves.toEqual({
      notifications: true,
      badge: false,
      closeToTray: true,
      launchAtLogin: false,
    });
  });

  it.each([
    ['nothing', undefined],
    ['a string', 'on'],
    ['a missing setting', { notifications: true, badge: true }],
    ['a setting that is not a boolean', { notifications: 1, badge: true, closeToTray: true }],
    [
      'an optional setting that is not a boolean',
      { notifications: true, badge: true, closeToTray: true, globalShortcut: 'yes' },
    ],
  ])('rejects settings read as %s', async (_case: string, answer: unknown) => {
    const bridge: DesktopBridge = bridgeOf(
      nativeGlobal({ getPreferences: vi.fn(() => Promise.resolve(answer)) }),
    );

    await expect(bridge.getPreferences()).rejects.toThrow();
  });

  it('writes a known change and checks the settings the shell answers', async () => {
    const shell: Record<string, unknown> = nativeGlobal();
    const bridge: DesktopBridge = bridgeOf(shell);

    await expect(bridge.setPreferences({ notifications: false })).resolves.toEqual({
      notifications: false,
      badge: false,
      closeToTray: true,
    });
    expect(shell['setPreferences']).toHaveBeenCalledExactlyOnceWith({ notifications: false });
  });

  it('never forwards an empty, unknown or malformed change', async () => {
    const shell: Record<string, unknown> = nativeGlobal();
    const bridge: DesktopBridge = bridgeOf(shell);

    await expect(bridge.setPreferences({})).rejects.toThrow();
    await expect(bridge.setPreferences({ theme: true } as never)).rejects.toThrow();
    await expect(bridge.setPreferences({ badge: 'on' } as never)).rejects.toThrow();
    await expect(bridge.setPreferences(null as never)).rejects.toThrow();
    expect(shell['setPreferences']).not.toHaveBeenCalled();
  });

  it('rejects a malformed answer to a change, and a change without the capability', async () => {
    const malformed: DesktopBridge = bridgeOf(
      nativeGlobal({ setPreferences: vi.fn(() => Promise.resolve({ notifications: false })) }),
    );
    const readOnly: Record<string, unknown> = nativeGlobal({ capabilities: ['preferences.read'] });

    await expect(malformed.setPreferences({ notifications: false })).rejects.toThrow();
    await expect(bridgeOf(readOnly).setPreferences({ badge: true })).rejects.toThrow();
    expect(readOnly['setPreferences']).not.toHaveBeenCalled();
  });
});

describe('desktopBridgeOf, updates', () => {
  it('relays only well-formed versions, until unsubscribed', () => {
    let relay: (update: unknown) => void = (): void => undefined;
    const stop: Mock = vi.fn();
    const shell: Record<string, unknown> = nativeGlobal({
      onUpdateReady: vi.fn((listener: (update: unknown) => void) => {
        relay = listener;
        return stop;
      }),
    });
    const listener: Mock = vi.fn();
    const unsubscribe: () => void = bridgeOf(shell).onUpdateReady(listener);

    relay({ version: '1.3.0' });
    relay({ version: '1.3' });
    relay('1.3.0');
    relay(null);
    unsubscribe();
    unsubscribe();
    relay({ version: '1.4.0' });

    expect(listener).toHaveBeenCalledExactlyOnceWith({ version: '1.3.0' });
    expect(stop).toHaveBeenCalledOnce();
  });

  it('never throws when the shell fails to subscribe or to unsubscribe', () => {
    const throwing: DesktopBridge = bridgeOf(
      nativeGlobal({
        onUpdateReady: vi.fn(() => {
          throw new Error('No listener.');
        }),
      }),
    );
    const failingStop: DesktopBridge = bridgeOf(
      nativeGlobal({
        onUpdateReady: vi.fn(() => (): void => {
          throw new Error('Already gone.');
        }),
      }),
    );
    const noStop: DesktopBridge = bridgeOf(nativeGlobal({ onUpdateReady: vi.fn(() => 'done') }));

    expect((): void => {
      throwing.onUpdateReady(vi.fn())();
    }).not.toThrow();
    const unsubscribe: () => void = failingStop.onUpdateReady(vi.fn());
    expect(() => {
      unsubscribe();
      unsubscribe();
    }).not.toThrow();
    expect((): void => {
      noStop.onUpdateReady(vi.fn())();
    }).not.toThrow();
  });

  it('listens to nothing without the capability', () => {
    const shell: Record<string, unknown> = nativeGlobal({ capabilities: [] });

    expect((): void => {
      bridgeOf(shell).onUpdateReady(vi.fn())();
    }).not.toThrow();
    expect(shell['onUpdateReady']).not.toHaveBeenCalled();
  });

  it('restarts to update, and reads every unknown check outcome as unavailable', async () => {
    const shell: Record<string, unknown> = nativeGlobal();
    const bridge: DesktopBridge = bridgeOf(shell);

    await bridge.restartToUpdate();
    expect(shell['restartToUpdate']).toHaveBeenCalledOnce();
    await expect(bridge.checkForUpdates()).resolves.toBe('up-to-date');
    for (const answer of ['downloading', 'ready', 'unavailable']) {
      await expect(
        bridgeOf(
          nativeGlobal({ checkForUpdates: vi.fn(() => Promise.resolve(answer)) }),
        ).checkForUpdates(),
      ).resolves.toBe(answer);
    }
    for (const answer of ['later', 3, null]) {
      await expect(
        bridgeOf(
          nativeGlobal({ checkForUpdates: vi.fn(() => Promise.resolve(answer)) }),
        ).checkForUpdates(),
      ).resolves.toBe('unavailable');
    }
    await expect(
      bridgeOf(
        nativeGlobal({ checkForUpdates: vi.fn(() => Promise.reject(new Error('x'))) }),
      ).checkForUpdates(),
    ).resolves.toBe('unavailable');
  });

  it('rejects restarting and checking without the capabilities', async () => {
    const bridge: DesktopBridge = bridgeOf(nativeGlobal({ capabilities: [] }));

    await expect(bridge.restartToUpdate()).rejects.toThrow();
    await expect(bridge.checkForUpdates()).rejects.toThrow();
  });
});

describe('browserBridge, native capabilities', () => {
  it('offers none of them and calls nothing', async () => {
    const bridge: DesktopBridge = browserBridge(null);

    await expect(bridge.notify({ title: 'T', body: '', path: '/' })).rejects.toThrow();
    await expect(bridge.setBadge(1)).rejects.toThrow();
    await expect(bridge.getPreferences()).rejects.toThrow();
    await expect(bridge.setPreferences({ badge: true })).rejects.toThrow();
    await expect(bridge.restartToUpdate()).rejects.toThrow();
    await expect(bridge.checkForUpdates()).rejects.toThrow();
    expect((): void => {
      bridge.onUpdateReady(vi.fn())();
    }).not.toThrow();
  });
});
