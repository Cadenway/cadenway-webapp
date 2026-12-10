import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { LocaleService } from '@core/locale';

import {
  type SsoReauthenticationPopup,
  type SsoReauthenticationPopupListener,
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
 * Constant FIRST
 *
 * @description
 * The id of the first attempt opened in a spec.
 *
 * @type {string}
 */
const FIRST: string = '11111111-1111-4111-8111-111111111111';

/**
 * Constant SECOND
 *
 * @description
 * The id of another attempt, of this tab or another one.
 *
 * @type {string}
 */
const SECOND: string = '22222222-2222-4222-8222-222222222222';

/**
 * Constant NOW
 *
 * @description
 * The clock of the specs that order starts, in milliseconds since the epoch.
 *
 * @type {number}
 */
const NOW: number = 1_796_900_000_000;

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
  let jar: Map<string, string>;
  let written: string[];
  let cookieRead: Mock<() => string>;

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
    jar = new Map<string, string>();
    written = [];
    cookieRead = vi.fn((): string =>
      [...jar].map(([name, value]: [string, string]): string => `${name}=${value}`).join('; '),
    );
    const view: Partial<Window> = {
      location: { origin: ORIGIN } as Location,
      open,
      close: closeView,
      crypto: { randomUUID: vi.fn().mockReturnValue(FIRST) } as unknown as Crypto,
    };
    Object.defineProperty(view, 'sessionStorage', { get: storageRead });
    const document: object = {
      defaultView: view,
      location: { origin: ORIGIN, protocol: 'https:' },
    };
    Object.defineProperty(document, 'cookie', {
      get: cookieRead,
      set: (cookie: string): void => {
        written.push(cookie);
        const [pair = '']: string[] = cookie.split(';');
        const [name = '', value = '']: string[] = pair.split('=');
        if (cookie.includes('Max-Age=0')) jar.delete(name);
        else jar.set(name, value);
      },
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: DOCUMENT, useValue: document },
        { provide: LocaleService, useValue: { remember } },
      ],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  /**
   * Function opened
   *
   * @description
   * Opens a window and fails when the browser blocked it.
   *
   * @returns {SsoReauthenticationPopup} The attempt.
   */
  function opened(): SsoReauthenticationPopup {
    const result: SsoReauthenticationPopup | null = TestBed.inject(
      SsoReauthenticationWindows,
    ).open();
    if (result === null) throw new Error('The window was blocked.');
    return result;
  }

  /**
   * Function listener
   *
   * @description
   * A listener whose callbacks are mocks.
   *
   * @returns {{ returned: Mock; superseded: Mock }} The listener.
   */
  function listener(): SsoReauthenticationPopupListener & { returned: Mock; superseded: Mock } {
    return { returned: vi.fn(), superseded: vi.fn() };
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
    expect(written).toEqual([]);
  });

  it('answers null when the browser blocks the window', () => {
    open.mockReturnValue(null);

    expect(TestBed.inject(SsoReauthenticationWindows).open()).toBeNull();
  });

  it('sends the window to the identity provider', () => {
    opened().navigate('https://idp.example.test/sso?SAMLRequest=abc');

    expect(popup.location.href).toBe('https://idp.example.test/sso?SAMLRequest=abc');
  });

  it('names the attempt in the cookie and announces it when it begins', () => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    const sequence: number = opened().begin(listener());
    const channel: FakeChannel | undefined = FakeChannel.opened.at(0);

    expect(sequence).toBe(NOW);
    expect(written).toEqual([
      `cw_sso_reauth_attempt=${FIRST}; Path=/; Max-Age=600; SameSite=Lax; Secure`,
      `cw_sso_reauth_sequence=${String(NOW)}; Path=/; Max-Age=900; SameSite=Lax; Secure`,
    ]);
    expect(channel?.name).toBe('cadenway-sso-reauthentication');
    expect(channel?.posted).toEqual([{ type: 'sso-reauthentication-started', attempt: FIRST }]);
  });

  it('orders each start above the last one of this browser, even when the clock went back', () => {
    const now: Mock<() => number> = vi.spyOn(Date, 'now').mockReturnValue(NOW);
    const windows: SsoReauthenticationWindows = TestBed.inject(SsoReauthenticationWindows);
    const first: number = windows.open()?.begin(listener()) ?? 0;
    const second: number = windows.open()?.begin(listener()) ?? 0;
    now.mockReturnValue(NOW - 60_000);
    const third: number = windows.open()?.begin(listener()) ?? 0;
    now.mockReturnValue(NOW + 60_000);
    const fourth: number = windows.open()?.begin(listener()) ?? 0;

    expect([first, second, third, fourth]).toEqual([NOW, NOW + 1, NOW + 2, NOW + 60_000]);
    expect(jar.get('cw_sso_reauth_sequence')).toBe(String(NOW + 60_000));
  });

  it('keeps the sequence once the attempt closes, and ignores a malformed one', () => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    const attempt: SsoReauthenticationPopup = opened();
    attempt.begin(listener());
    attempt.close();
    expect(jar.get('cw_sso_reauth_sequence')).toBe(String(NOW));

    jar.set('cw_sso_reauth_sequence', '99999999999999999999');
    expect(opened().begin(listener())).toBe(NOW);
  });

  it('orders starts by the clock alone when cookies are blocked', () => {
    vi.spyOn(Date, 'now').mockReturnValue(NOW);
    cookieRead.mockImplementation(() => {
      throw new DOMException('Cookies are disabled.', 'SecurityError');
    });

    expect(opened().begin(listener())).toBe(NOW);
  });

  it('hears only the return of its own attempt, from its own origin', () => {
    const heard: { returned: Mock; superseded: Mock } = listener();
    opened().begin(heard);
    const channel: FakeChannel | undefined = FakeChannel.opened.at(0);

    channel?.deliver(
      { type: 'sso-reauthentication-returned', attempt: FIRST },
      'https://evil.test',
    );
    channel?.deliver({ type: 'sso-reauthentication-returned', attempt: SECOND });
    channel?.deliver({ type: 'sso-reauthentication-returned' });
    channel?.deliver('sso-reauthentication-returned');
    expect(heard.returned).not.toHaveBeenCalled();

    channel?.deliver({ type: 'sso-reauthentication-returned', attempt: FIRST });
    expect(heard.returned).toHaveBeenCalledOnce();
    expect(heard.superseded).not.toHaveBeenCalled();
  });

  it('steps aside when another attempt starts, never for its own announcement', () => {
    const heard: { returned: Mock; superseded: Mock } = listener();
    opened().begin(heard);
    const channel: FakeChannel | undefined = FakeChannel.opened.at(0);

    channel?.deliver({ type: 'sso-reauthentication-started', attempt: FIRST });
    channel?.deliver(
      { type: 'sso-reauthentication-started', attempt: SECOND },
      'https://evil.test',
    );
    expect(heard.superseded).not.toHaveBeenCalled();

    channel?.deliver({ type: 'sso-reauthentication-started', attempt: SECOND });
    expect(heard.superseded).toHaveBeenCalledOnce();
  });

  it('still hears the return when the provider severed the window reference', () => {
    const heard: { returned: Mock; superseded: Mock } = listener();
    opened().begin(heard);
    popup.closed = true;

    FakeChannel.opened.at(0)?.deliver({ type: 'sso-reauthentication-returned', attempt: FIRST });

    expect(heard.returned).toHaveBeenCalledOnce();
  });

  it('stops listening, clears its cookie and closes the window on close', () => {
    const attempt: SsoReauthenticationPopup = opened();
    attempt.begin(listener());

    attempt.close();

    expect(popup.close).toHaveBeenCalledOnce();
    expect(FakeChannel.opened.at(0)?.closed).toBe(true);
    expect(jar.has('cw_sso_reauth_attempt')).toBe(false);
    expect(written.at(-1)).toBe('cw_sso_reauth_attempt=; Path=/; Max-Age=0; SameSite=Lax; Secure');
  });

  it('keeps the cookie of a later attempt on close', () => {
    const attempt: SsoReauthenticationPopup = opened();
    attempt.begin(listener());
    jar.set('cw_sso_reauth_attempt', SECOND);

    attempt.close();

    expect(jar.get('cw_sso_reauth_attempt')).toBe(SECOND);
    expect(
      written.filter((cookie: string): boolean => cookie.startsWith('cw_sso_reauth_attempt=')),
    ).toHaveLength(1);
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

  it('posts the return of the attempt the cookie names, then closes its window', () => {
    jar.set('other', 'value');
    jar.set('cw_sso_reauth_attempt', SECOND);

    TestBed.inject(SsoReauthenticationWindows).signalReturn();

    expect(FakeChannel.opened.at(0)?.posted).toEqual([
      { type: 'sso-reauthentication-returned', attempt: SECOND },
    ]);
    expect(FakeChannel.opened.at(0)?.closed).toBe(true);
    expect(closeView).toHaveBeenCalledOnce();
    expect(storageRead).not.toHaveBeenCalled();
  });

  it('posts nothing without a well-formed attempt cookie, and still closes its window', () => {
    TestBed.inject(SsoReauthenticationWindows).signalReturn();
    jar.set('cw_sso_reauth_attempt', 'not-an-attempt');
    TestBed.inject(SsoReauthenticationWindows).signalReturn();

    expect(FakeChannel.opened).toEqual([]);
    expect(closeView).toHaveBeenCalledTimes(2);
  });

  it('posts nothing and fails nothing when cookies are blocked', () => {
    cookieRead.mockImplementation(() => {
      throw new DOMException('Cookies are disabled.', 'SecurityError');
    });
    const attempt: SsoReauthenticationPopup = opened();
    attempt.begin(listener());

    expect(() => {
      attempt.close();
    }).not.toThrow();
    TestBed.inject(SsoReauthenticationWindows).signalReturn();

    expect(FakeChannel.opened).toHaveLength(1);
    expect(closeView).toHaveBeenCalledOnce();
  });
});
