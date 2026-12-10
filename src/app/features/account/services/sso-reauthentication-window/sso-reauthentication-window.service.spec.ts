import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { LocaleService } from '@core/locale';

import {
  type SsoReauthenticationPopup,
  SsoReauthenticationWindows,
} from './sso-reauthentication-window.service';

/**
 * Constant ORIGIN
 *
 * @description
 * The origin of the application in these specs.
 *
 * @type {string}
 */
const ORIGIN: string = 'https://app.cadenway.test';

/**
 * Constant NONCE
 *
 * @description
 * The nonce `crypto.randomUUID` gives in these specs.
 *
 * @type {string}
 */
const NONCE: string = '0f8b6c1e-3c1d-4b7a-9a52-6d1f2e3a4b5c';

/**
 * Constant NONCE_KEY
 *
 * @description
 * The `sessionStorage` key of the nonce.
 *
 * @type {string}
 */
const NONCE_KEY: string = 'cadenway-sso-reauthentication-nonce';

/**
 * Class FakeChannel
 *
 * @description
 * A `BroadcastChannel` that records what it posts and lets a spec deliver a message.
 */
class FakeChannel {
  // #region Properties
  /**
   * Property opened
   *
   * @description
   * Every channel created since the last reset.
   *
   * @type {FakeChannel[]}
   */
  public static opened: FakeChannel[] = [];

  /**
   * Property name
   *
   * @description
   * The channel's name.
   *
   * @type {string}
   * @readonly
   */
  public readonly name: string;

  /**
   * Property posted
   *
   * @description
   * The messages posted on this channel.
   *
   * @type {unknown[]}
   * @readonly
   */
  public readonly posted: unknown[] = [];

  /**
   * Property closed
   *
   * @description
   * Whether `close` was called.
   *
   * @type {boolean}
   */
  public closed: boolean = false;

  /**
   * Property onmessage
   *
   * @description
   * The listener the service sets.
   *
   * @type {((event: MessageEvent<unknown>) => void) | null}
   */
  public onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Records the channel.
   *
   * @param {string} name - The channel's name.
   * @constructor
   */
  public constructor(name: string) {
    this.name = name;
    FakeChannel.opened.push(this);
  }
  // #endregion

  // #region Methods
  /**
   * Method postMessage
   *
   * @description
   * Records a posted message.
   *
   * @param {unknown} data - The message.
   */
  public postMessage(data: unknown): void {
    this.posted.push(data);
  }

  /**
   * Method close
   *
   * @description
   * Marks the channel closed.
   */
  public close(): void {
    this.closed = true;
  }

  /**
   * Method deliver
   *
   * @description
   * Delivers a message as another window of an origin would.
   *
   * @param {unknown} data - The message.
   * @param {string} origin - The sender's origin.
   */
  public deliver(data: unknown, origin: string = ORIGIN): void {
    this.onmessage?.(new MessageEvent('message', { data, origin }));
  }
  // #endregion
}

/**
 * Function memoryStorage
 *
 * @description
 * A `Storage` kept in memory.
 *
 * @returns {Storage} The storage.
 */
function memoryStorage(): Storage {
  const values: Map<string, string> = new Map<string, string>();
  return {
    get length(): number {
      return values.size;
    },
    clear: (): void => {
      values.clear();
    },
    getItem: (key: string): string | null => values.get(key) ?? null,
    key: (index: number): string | null => [...values.keys()][index] ?? null,
    removeItem: (key: string): void => {
      values.delete(key);
    },
    setItem: (key: string, value: string): void => {
      values.set(key, value);
    },
  };
}

describe('SsoReauthenticationWindows', () => {
  let storage: Storage;
  let popup: { closed: boolean; close: Mock; location: { href: string } };
  let open: Mock<(url: string, target: string, features: string) => Window | null>;
  let closeView: Mock;
  let remember: Mock;
  let nonceAtOpen: string | null;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('BroadcastChannel', FakeChannel);
    FakeChannel.opened = [];
    storage = memoryStorage();
    nonceAtOpen = null;
    popup = {
      closed: false,
      close: vi.fn(() => {
        popup.closed = true;
      }),
      location: { href: 'about:blank' },
    };
    open = vi.fn(() => {
      nonceAtOpen = storage.getItem(NONCE_KEY);
      return popup as unknown as Window;
    });
    closeView = vi.fn();
    remember = vi.fn();
    const view: Partial<Window> = {
      crypto: { randomUUID: () => NONCE } as unknown as Crypto,
      sessionStorage: storage,
      location: { origin: ORIGIN } as Location,
      open,
      close: closeView,
      setInterval: ((handler: () => void, timeout: number) =>
        globalThis.setInterval(handler, timeout)) as unknown as Window['setInterval'],
      clearInterval: (id: number) => {
        globalThis.clearInterval(id);
      },
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: DOCUMENT, useValue: { defaultView: view } },
        { provide: LocaleService, useValue: { remember } },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
  });

  /**
   * Function opened
   *
   * @description
   * Opens a window and fails when the browser blocked it.
   *
   * @returns {SsoReauthenticationPopup} The window.
   */
  function opened(): SsoReauthenticationPopup {
    const result: SsoReauthenticationPopup | null = TestBed.inject(
      SsoReauthenticationWindows,
    ).open();
    if (result === null) throw new Error('The window was blocked.');
    return result;
  }

  it('opens about:blank as a popup with the nonce in the storage it copies, never in the address', () => {
    opened();

    expect(open).toHaveBeenCalledExactlyOnceWith(
      'about:blank',
      '_blank',
      'popup,width=520,height=680',
    );
    expect(nonceAtOpen).toBe(NONCE);
    expect(storage.getItem(NONCE_KEY)).toBeNull();
    expect(remember).toHaveBeenCalledOnce();
  });

  it('answers null when the browser blocks the window', () => {
    open.mockReturnValue(null);

    expect(TestBed.inject(SsoReauthenticationWindows).open()).toBeNull();
    expect(storage.getItem(NONCE_KEY)).toBeNull();
  });

  it('sends the window to the identity provider', () => {
    opened().navigate('https://idp.example.test/sso?SAMLRequest=abc');

    expect(popup.location.href).toBe('https://idp.example.test/sso?SAMLRequest=abc');
  });

  it('hears the return of its own nonce from its own origin only', () => {
    const returned: Mock = vi.fn();
    opened().watch({ returned, closed: vi.fn() });
    const channel: FakeChannel | undefined = FakeChannel.opened.at(0);

    channel?.deliver({ type: 'sso-reauthentication-returned', nonce: 'another-attempt' });
    channel?.deliver({ type: 'sso-reauthentication-returned', nonce: NONCE }, 'https://evil.test');
    expect(returned).not.toHaveBeenCalled();

    channel?.deliver({ type: 'sso-reauthentication-returned', nonce: NONCE });
    expect(channel?.name).toBe('cadenway-sso-reauthentication');
    expect(returned).toHaveBeenCalledOnce();
  });

  it('reports a window closed without a return at the second check that sees it', () => {
    const closed: Mock = vi.fn();
    opened().watch({ returned: vi.fn(), closed });

    vi.advanceTimersByTime(500);
    popup.closed = true;
    vi.advanceTimersByTime(500);
    expect(closed).not.toHaveBeenCalled();

    vi.advanceTimersByTime(500);
    expect(closed).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(5_000);
    expect(closed).toHaveBeenCalledOnce();
  });

  it('stops listening and closes the window on close', () => {
    const closed: Mock = vi.fn();
    const attempt: SsoReauthenticationPopup = opened();
    attempt.watch({ returned: vi.fn(), closed });

    attempt.close();
    vi.advanceTimersByTime(5_000);

    expect(popup.close).toHaveBeenCalledOnce();
    expect(FakeChannel.opened.at(0)?.closed).toBe(true);
    expect(closed).not.toHaveBeenCalled();
  });

  it('posts the nonce of the provider window to its opener, then closes it', () => {
    storage.setItem(NONCE_KEY, NONCE);

    expect(TestBed.inject(SsoReauthenticationWindows).signalReturn()).toBe(true);

    expect(FakeChannel.opened.at(0)?.posted).toEqual([
      { type: 'sso-reauthentication-returned', nonce: NONCE },
    ]);
    expect(storage.getItem(NONCE_KEY)).toBeNull();
    expect(closeView).toHaveBeenCalledOnce();
  });

  it.each([
    ['without a nonce', null],
    ['with a malformed nonce', 'not-a-nonce'],
  ])('treats a visit %s as a direct one', (_case: string, nonce: string | null) => {
    if (nonce !== null) storage.setItem(NONCE_KEY, nonce);

    expect(TestBed.inject(SsoReauthenticationWindows).signalReturn()).toBe(false);

    expect(FakeChannel.opened).toEqual([]);
    expect(closeView).not.toHaveBeenCalled();
  });
});
