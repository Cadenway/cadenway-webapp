import { DOCUMENT, inject, Service } from '@angular/core';

import { LocaleService } from '@core/locale';

/**
 * Constant NONCE_KEY
 *
 * @description
 * The `sessionStorage` key of the nonce that tells the continuation page it is the provider's
 * window of a confirmation in progress. A window `window.open` creates starts with a copy of its
 * opener's `sessionStorage`, so the nonce reaches it without appearing in any address.
 *
 * @type {string}
 */
const NONCE_KEY: string = 'cadenway-sso-reauthentication-nonce';

/**
 * Constant CHANNEL_NAME
 *
 * @description
 * The same-origin `BroadcastChannel` on which the continuation page says the provider returned.
 *
 * @type {string}
 */
const CHANNEL_NAME: string = 'cadenway-sso-reauthentication';

/**
 * Constant RETURNED_TYPE
 *
 * @description
 * The `type` of the message the continuation page posts.
 *
 * @type {string}
 */
const RETURNED_TYPE: string = 'sso-reauthentication-returned';

/**
 * Constant NONCE_PATTERN
 *
 * @description
 * The shape of a nonce: a random UUID.
 *
 * @type {RegExp}
 */
const NONCE_PATTERN: RegExp = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/**
 * Constant POPUP_FEATURES
 *
 * @description
 * The features of the provider's window: a popup sized for a sign-in form.
 *
 * @type {string}
 */
const POPUP_FEATURES: string = 'popup,width=520,height=680';

/**
 * Constant CLOSED_POLL_INTERVAL
 *
 * @description
 * How often the opener checks whether the provider's window was closed, in milliseconds. A closed
 * window is reported at the second check that sees it, so that a return posted just before the
 * window closed itself is delivered first.
 *
 * @type {number}
 */
const CLOSED_POLL_INTERVAL: number = 500;

/**
 * Interface SsoReauthenticationPopupListener
 *
 * @description
 * What the opener hears about the provider's window.
 */
export interface SsoReauthenticationPopupListener {
  // #region Properties
  /**
   * Property returned
   *
   * @description
   * Called when the continuation page opened in this window posted this attempt's nonce: the
   * gateway set the receipt cookie, so the finish can be sent.
   *
   * @type {() => void}
   * @readonly
   */
  readonly returned: () => void;

  /**
   * Property closed
   *
   * @description
   * Called once when the window is closed while no return was heard. A return heard later is
   * still delivered (a provider that isolates its pages can make the window look closed).
   *
   * @type {() => void}
   * @readonly
   */
  readonly closed: () => void;
  // #endregion
}

/**
 * Interface SsoReauthenticationPopup
 *
 * @description
 * The window of a confirmation at the company SSO, opened on the click that asked for it.
 */
export interface SsoReauthenticationPopup {
  // #region Methods
  /**
   * Method navigate
   *
   * @description
   * Sends the window to the identity provider.
   *
   * @param {string} url - The `authorizationUrl` the start answered.
   */
  navigate(url: string): void;

  /**
   * Method watch
   *
   * @description
   * Listens for the return and for the window being closed, until `close`.
   *
   * @param {SsoReauthenticationPopupListener} listener - What to call.
   */
  watch(listener: SsoReauthenticationPopupListener): void;

  /**
   * Method close
   *
   * @description
   * Stops listening and closes the window if it is still open.
   */
  close(): void;
  // #endregion
}

/**
 * Function sessionStorageOf
 *
 * @description
 * The `sessionStorage` of a window, or null when the browser refuses it.
 *
 * @param {Window} view - The window.
 * @returns {Storage | null} The storage.
 */
function sessionStorageOf(view: Window): Storage | null {
  try {
    return view.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Function isReturnOf
 *
 * @description
 * Whether a message on the channel is the return of the attempt with this nonce.
 *
 * @param {unknown} data - The message.
 * @param {string} nonce - The attempt's nonce.
 * @returns {boolean} True for that return.
 */
function isReturnOf(data: unknown, nonce: string): boolean {
  if (typeof data !== 'object' || data === null) return false;
  const record: Record<string, unknown> = data as Record<string, unknown>;
  return record['type'] === RETURNED_TYPE && record['nonce'] === nonce;
}

/**
 * Class BrowserPopup
 *
 * @description
 * A provider's window of this browser, with the nonce of its attempt.
 */
class BrowserPopup implements SsoReauthenticationPopup {
  // #region Properties
  /**
   * Property view
   *
   * @description
   * The opener's window.
   *
   * @type {Window}
   * @readonly
   */
  private readonly view: Window;

  /**
   * Property popup
   *
   * @description
   * The provider's window.
   *
   * @type {Window}
   * @readonly
   */
  private readonly popup: Window;

  /**
   * Property nonce
   *
   * @description
   * The nonce of this attempt.
   *
   * @type {string}
   * @readonly
   */
  private readonly nonce: string;

  /**
   * Property channel
   *
   * @description
   * The channel listened to, or null before `watch` and after `close`.
   *
   * @type {BroadcastChannel | null}
   */
  private channel: BroadcastChannel | null = null;

  /**
   * Property timer
   *
   * @description
   * The check of the window being closed, or null when none runs.
   *
   * @type {number | null}
   */
  private timer: number | null = null;
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Keeps the windows and the nonce of the attempt.
   *
   * @param {Window} view - The opener's window.
   * @param {Window} popup - The provider's window.
   * @param {string} nonce - The nonce of the attempt.
   * @constructor
   */
  public constructor(view: Window, popup: Window, nonce: string) {
    this.view = view;
    this.popup = popup;
    this.nonce = nonce;
  }
  // #endregion

  // #region Methods
  /**
   * Method navigate
   *
   * @description
   * Sends the window to the identity provider.
   *
   * @param {string} url - The `authorizationUrl` the start answered.
   */
  public navigate(url: string): void {
    this.popup.location.href = url;
  }

  /**
   * Method watch
   *
   * @description
   * Listens on the channel for this attempt's nonce, from this origin only, and checks every
   * `CLOSED_POLL_INTERVAL` whether the window was closed.
   *
   * @param {SsoReauthenticationPopupListener} listener - What to call.
   */
  public watch(listener: SsoReauthenticationPopupListener): void {
    const origin: string = this.view.location.origin;
    const channel: BroadcastChannel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent<unknown>): void => {
      if (event.origin !== origin || !isReturnOf(event.data, this.nonce)) return;
      this.stopTimer();
      listener.returned();
    };
    this.channel = channel;
    let seen: boolean = false;
    this.timer = this.view.setInterval((): void => {
      if (!this.popup.closed) {
        seen = false;
        return;
      }
      if (!seen) {
        seen = true;
        return;
      }
      this.stopTimer();
      listener.closed();
    }, CLOSED_POLL_INTERVAL);
  }

  /**
   * Method close
   *
   * @description
   * Stops listening and closes the window if it is still open.
   */
  public close(): void {
    this.stopTimer();
    this.channel?.close();
    this.channel = null;
    if (!this.popup.closed) this.popup.close();
  }

  /**
   * Method stopTimer
   *
   * @description
   * Stops the check of the window being closed.
   */
  private stopTimer(): void {
    if (this.timer === null) return;
    this.view.clearInterval(this.timer);
    this.timer = null;
  }
  // #endregion
}

/**
 * Service SsoReauthenticationWindows
 *
 * @description
 * The window in which a person confirms their identity at the company SSO, so the page whose
 * action waits never unloads: the action, its arguments and the drafts stay in memory and the
 * action repeats once the finish succeeds. `open` must run in the click handler, before anything
 * is awaited, or the browser blocks the window. It writes a random nonce to `sessionStorage`
 * just before opening `about:blank` of this origin, so the window starts with a copy of it and the
 * nonce never appears in an address, then removes it from the opener's storage: a later visit of
 * the continuation page in this tab is a direct one. The locale of this build is
 * remembered too, since the gateway returns to the locale-less `/auth/reauthentication/continue`.
 * In that window the continuation page calls `signalReturn`, which posts the nonce on a
 * same-origin `BroadcastChannel` and closes the window; it never finishes the confirmation, the
 * opener does.
 */
@Service()
export class SsoReauthenticationWindows {
  // #region Properties
  /**
   * Property document
   *
   * @description
   * The document whose window opens, or is, the provider's window.
   *
   * @type {Document}
   * @readonly
   */
  private readonly document: Document = inject(DOCUMENT);

  /**
   * Property locale
   *
   * @description
   * Remembers the locale of this build for the locale-less return address.
   *
   * @type {LocaleService}
   * @readonly
   */
  private readonly locale: LocaleService = inject(LocaleService);
  // #endregion

  // #region Methods
  /**
   * Method open
   *
   * @description
   * Opens the provider's window on `about:blank` with a new nonce.
   *
   * @returns {SsoReauthenticationPopup | null} The window, or null when the browser blocked it.
   */
  public open(): SsoReauthenticationPopup | null {
    const view: Window | null = this.document.defaultView;
    if (view === null) return null;
    const nonce: string = view.crypto.randomUUID();
    const storage: Storage | null = sessionStorageOf(view);
    try {
      storage?.setItem(NONCE_KEY, nonce);
    } catch {
      // Without storage the window cannot tell it is the provider's window; its return is then
      // not heard and the person can cancel or start again.
    }
    this.locale.remember();
    const popup: Window | null = view.open('about:blank', '_blank', POPUP_FEATURES);
    try {
      storage?.removeItem(NONCE_KEY);
    } catch {
      // A refused storage keeps nothing to forget.
    }
    return popup === null ? null : new BrowserPopup(view, popup, nonce);
  }

  /**
   * Method signalReturn
   *
   * @description
   * Called by the continuation page: when this window holds a nonce, it forgets it, posts it on
   * the channel for the opener and closes the window.
   *
   * @returns {boolean} True when this is the provider's window of an attempt, false for a direct
   * visit.
   */
  public signalReturn(): boolean {
    const view: Window | null = this.document.defaultView;
    if (view === null) return false;
    const storage: Storage | null = sessionStorageOf(view);
    let nonce: string | null;
    try {
      nonce = storage?.getItem(NONCE_KEY) ?? null;
      storage?.removeItem(NONCE_KEY);
    } catch {
      return false;
    }
    if (nonce === null || !NONCE_PATTERN.test(nonce)) return false;
    const channel: BroadcastChannel = new BroadcastChannel(CHANNEL_NAME);
    channel.postMessage({ type: RETURNED_TYPE, nonce });
    channel.close();
    view.close();
    return true;
  }
  // #endregion
}
