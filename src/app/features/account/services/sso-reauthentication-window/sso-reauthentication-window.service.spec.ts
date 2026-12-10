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

describe('SsoReauthenticationWindows', () => {
  let popup: { closed: boolean; close: Mock; location: { href: string } };
  let open: Mock<(url: string, target: string, features: string) => Window | null>;
  let closeView: Mock;
  let remember: Mock;
  let storageRead: Mock;

  beforeEach(() => {
    vi.stubGlobal('BroadcastChannel', FakeChannel);
    FakeChannel.opened = [];
    popup = {
      closed: false,
      close: vi.fn(() => {
        popup.closed = true;
      }),
      location: { href: 'about:blank' },
    };
    open = vi.fn(() => popup as unknown as Window);
    closeView = vi.fn();
    remember = vi.fn();
    storageRead = vi.fn(() => {
      throw new DOMException('Storage is disabled.', 'SecurityError');
    });
    const view: Partial<Window> = {
      location: { origin: ORIGIN } as Location,
      open,
      close: closeView,
    };
    Object.defineProperty(view, 'sessionStorage', { get: storageRead });
    TestBed.configureTestingModule({
      providers: [
        { provide: DOCUMENT, useValue: { defaultView: view } },
        { provide: LocaleService, useValue: { remember } },
      ],
    });
  });

  afterEach(() => {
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

  it('opens about:blank as a popup and remembers the locale, without any storage', () => {
    opened();

    expect(open).toHaveBeenCalledExactlyOnceWith(
      'about:blank',
      '_blank',
      'popup,width=520,height=680',
    );
    expect(remember).toHaveBeenCalledOnce();
    expect(storageRead).not.toHaveBeenCalled();
  });

  it('answers null when the browser blocks the window', () => {
    open.mockReturnValue(null);

    expect(TestBed.inject(SsoReauthenticationWindows).open()).toBeNull();
  });

  it('sends the window to the identity provider', () => {
    opened().navigate('https://idp.example.test/sso?SAMLRequest=abc');

    expect(popup.location.href).toBe('https://idp.example.test/sso?SAMLRequest=abc');
  });

  it('hears a return posted from its own origin only, in the expected shape', () => {
    const returned: Mock = vi.fn();
    opened().watch(returned);
    const channel: FakeChannel | undefined = FakeChannel.opened.at(0);

    channel?.deliver({ type: 'sso-reauthentication-returned' }, 'https://evil.test');
    channel?.deliver({ type: 'something-else' });
    channel?.deliver('sso-reauthentication-returned');
    expect(returned).not.toHaveBeenCalled();

    channel?.deliver({ type: 'sso-reauthentication-returned' });
    expect(channel?.name).toBe('cadenway-sso-reauthentication');
    expect(returned).toHaveBeenCalledOnce();
  });

  it('still hears the return when the provider severed the window reference', () => {
    const returned: Mock = vi.fn();
    const attempt: SsoReauthenticationPopup = opened();
    attempt.watch(returned);
    popup.closed = true;

    FakeChannel.opened.at(0)?.deliver({ type: 'sso-reauthentication-returned' });

    expect(returned).toHaveBeenCalledOnce();
  });

  it('stops listening and closes the window on close', () => {
    const attempt: SsoReauthenticationPopup = opened();
    attempt.watch(vi.fn());

    attempt.close();

    expect(popup.close).toHaveBeenCalledOnce();
    expect(FakeChannel.opened.at(0)?.closed).toBe(true);
  });

  it('leaves a severed window alone on close', () => {
    const attempt: SsoReauthenticationPopup = opened();
    popup.closed = true;
    popup.close.mockImplementation(() => {
      throw new DOMException('Blocked by Cross-Origin-Opener-Policy.', 'SecurityError');
    });

    expect(() => {
      attempt.close();
    }).not.toThrow();
    expect(popup.close).not.toHaveBeenCalled();
  });

  it('posts a return for the page that waits, then closes its window', () => {
    TestBed.inject(SsoReauthenticationWindows).signalReturn();

    expect(FakeChannel.opened.at(0)?.posted).toEqual([{ type: 'sso-reauthentication-returned' }]);
    expect(FakeChannel.opened.at(0)?.closed).toBe(true);
    expect(closeView).toHaveBeenCalledOnce();
    expect(storageRead).not.toHaveBeenCalled();
  });
});
