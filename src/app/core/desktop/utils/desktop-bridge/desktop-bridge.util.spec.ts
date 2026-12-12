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
