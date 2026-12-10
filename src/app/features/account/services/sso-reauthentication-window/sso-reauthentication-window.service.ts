import { DOCUMENT, inject, Service } from '@angular/core';

import { LocaleService } from '@core/locale';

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
 * Constant POPUP_FEATURES
 *
 * @description
 * The features of the provider's window: a popup sized for a sign-in form.
 *
 * @type {string}
 */
const POPUP_FEATURES: string = 'popup,width=520,height=680';

/**
 * Interface SsoReauthenticationPopup
 *
 * @description
 * The window of a confirmation at the company SSO, opened on the click that asked for it. Its
 * reference only serves to send it to the provider and to close it: a provider that sends
 * `Cross-Origin-Opener-Policy` severs it, after which the window reads as closed while the person
 * is still signing in, so nothing relies on `closed`.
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
   * Calls `returned` for every return a continuation page of this origin signals, until `close`.
   *
   * @param {() => void} returned - What to call.
   */
  watch(returned: () => void): void;

  /**
   * Method close
   *
   * @description
   * Stops listening and closes the window if its reference still works.
   */
  close(): void;
  // #endregion
}

/**
 * Function isReturn
 *
 * @description
 * Whether a message on the channel is a return signalled by a continuation page.
 *
 * @param {unknown} data - The message.
 * @returns {boolean} True for a return.
 */
function isReturn(data: unknown): boolean {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as Record<string, unknown>)['type'] === RETURNED_TYPE
  );
}

/**
 * Class BrowserPopup
 *
 * @description
 * A provider's window of this browser.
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
   * Property channel
   *
   * @description
   * The channel listened to, or null before `watch` and after `close`.
   *
   * @type {BroadcastChannel | null}
   */
  private channel: BroadcastChannel | null = null;
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Keeps both windows.
   *
   * @param {Window} view - The opener's window.
   * @param {Window} popup - The provider's window.
   * @constructor
   */
  public constructor(view: Window, popup: Window) {
    this.view = view;
    this.popup = popup;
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
   * Listens on the channel for returns posted from this origin.
   *
   * @param {() => void} returned - What to call.
   */
  public watch(returned: () => void): void {
    this.channel?.close();
    const origin: string = this.view.location.origin;
    const channel: BroadcastChannel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent<unknown>): void => {
      if (event.origin === origin && isReturn(event.data)) returned();
    };
    this.channel = channel;
  }

  /**
   * Method close
   *
   * @description
   * Stops listening and closes the window if its reference still works; a severed one is left
   * alone.
   */
  public close(): void {
    this.channel?.close();
    this.channel = null;
    try {
      if (!this.popup.closed) this.popup.close();
    } catch {
      // A reference the provider severed can no longer close its window.
    }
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
 * is awaited, or the browser blocks the window; it opens `about:blank` of this origin until the
 * start answers and remembers the locale of this build, since the gateway returns to the
 * locale-less `/auth/reauthentication/continue`. There the continuation page calls
 * `signalReturn`, which posts a return on a same-origin `BroadcastChannel` and closes the window
 * when the browser lets it. The return carries no secret: the finish is checked by the gateway
 * against the HttpOnly receipt cookie, so a stray return only makes that finish fail as expired.
 * Nothing here reads or writes storage.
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
   * Opens the provider's window on `about:blank`.
   *
   * @returns {SsoReauthenticationPopup | null} The window, or null when the browser blocked it.
   */
  public open(): SsoReauthenticationPopup | null {
    const view: Window | null = this.document.defaultView;
    if (view === null) return null;
    this.locale.remember();
    const popup: Window | null = view.open('about:blank', '_blank', POPUP_FEATURES);
    return popup === null ? null : new BrowserPopup(view, popup);
  }

  /**
   * Method signalReturn
   *
   * @description
   * Called by the continuation page: posts a return on the channel for whichever page of this
   * origin waits, then closes this window when the browser lets a script close it (it does for
   * the window `open` created). A direct visit, with nobody waiting, changes nothing.
   */
  public signalReturn(): void {
    const view: Window | null = this.document.defaultView;
    if (view === null) return;
    const channel: BroadcastChannel = new BroadcastChannel(CHANNEL_NAME);
    channel.postMessage({ type: RETURNED_TYPE });
    channel.close();
    view.close();
  }
  // #endregion
}
