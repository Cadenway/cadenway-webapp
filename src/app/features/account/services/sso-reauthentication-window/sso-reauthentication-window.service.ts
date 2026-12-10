import { DOCUMENT, inject, Service } from '@angular/core';

import { LocaleService } from '@core/locale';

/**
 * Constant CHANNEL_NAME
 *
 * @description
 * The same-origin `BroadcastChannel` on which attempts announce themselves and the continuation
 * page says the provider returned.
 *
 * @type {string}
 */
const CHANNEL_NAME: string = 'cadenway-sso-reauthentication';

/**
 * Constant RETURNED_TYPE
 *
 * @description
 * The `type` of the message the continuation page posts, with the attempt of the cookie.
 *
 * @type {string}
 */
const RETURNED_TYPE: string = 'sso-reauthentication-returned';

/**
 * Constant STARTED_TYPE
 *
 * @description
 * The `type` of the message an attempt posts when it starts, so that the others step aside.
 *
 * @type {string}
 */
const STARTED_TYPE: string = 'sso-reauthentication-started';

/**
 * Constant ATTEMPT_COOKIE
 *
 * @description
 * The cookie naming the latest attempt of this browser. The gateway lets only the latest start
 * finish (each start replaces its flow cookie), so the latest attempt is the only one whose return
 * can carry a receipt. A cookie rather than storage: it survives the browsing-context switch of a
 * provider that sends `Cross-Origin-Opener-Policy`, is shared by every tab, and needs no
 * reference to the window. It is no secret: the finish is checked against the HttpOnly receipt.
 *
 * @type {string}
 */
const ATTEMPT_COOKIE: string = 'cw_sso_reauth_attempt';

/**
 * Constant ATTEMPT_MAX_AGE
 *
 * @description
 * How long the attempt cookie lives, in seconds: the 10 minutes of the flow.
 *
 * @type {number}
 */
const ATTEMPT_MAX_AGE: number = 600;

/**
 * Constant ATTEMPT_PATTERN
 *
 * @description
 * The shape of an attempt id: a random UUID.
 *
 * @type {RegExp}
 */
const ATTEMPT_PATTERN: RegExp = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

/**
 * Constant SEQUENCE_COOKIE
 *
 * @description
 * The cookie keeping the last `attemptSequence` a start of this browser sent, shared by every tab,
 * so that the next one is higher even when the clock went back meanwhile. Unlike the attempt
 * cookie it outlives the attempt: identity-service compares a start with every flow of the session
 * it still keeps. It is no secret, and it is never needed in a request.
 *
 * @type {string}
 */
const SEQUENCE_COOKIE: string = 'cw_sso_reauth_sequence';

/**
 * Constant SEQUENCE_MAX_AGE
 *
 * @description
 * How long the sequence cookie lives, in seconds: the longest identity-service keeps a flow it
 * orders starts against (its 10 minutes, the 2 minutes to complete a late callback and the 2
 * minutes of its receipt), with a minute of margin. Once it expires, the clock alone orders the
 * starts, and no flow it could be compared with is kept.
 *
 * @type {number}
 */
const SEQUENCE_MAX_AGE: number = 900;

/**
 * Constant SEQUENCE_PATTERN
 *
 * @description
 * The shape of a stored `attemptSequence`: a positive integer of at most 16 digits.
 *
 * @type {RegExp}
 */
const SEQUENCE_PATTERN: RegExp = /^[1-9]\d{0,15}$/u;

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
 * Interface SsoReauthenticationPopupListener
 *
 * @description
 * What an attempt hears on the channel.
 */
export interface SsoReauthenticationPopupListener {
  // #region Properties
  /**
   * Property returned
   *
   * @description
   * Called when a continuation page signals the return of this attempt.
   *
   * @type {() => void}
   * @readonly
   */
  readonly returned: () => void;

  /**
   * Property superseded
   *
   * @description
   * Called when another attempt starts, in this tab or another one: the gateway then lets only
   * that one finish.
   *
   * @type {() => void}
   * @readonly
   */
  readonly superseded: () => void;
  // #endregion
}

/**
 * Interface SsoReauthenticationPopup
 *
 * @description
 * One attempt at the company SSO and its window, opened on the click that asked for it. The
 * window reference only serves to send it to the provider and to close it: a provider that sends
 * `Cross-Origin-Opener-Policy` severs it, after which it reads as closed while the person is
 * still signing in, so nothing relies on `closed`.
 */
export interface SsoReauthenticationPopup {
  // #region Methods
  /**
   * Method begin
   *
   * @description
   * Makes this attempt the latest one, just before its start is sent: writes its id in the
   * attempt cookie, announces it on the channel, listens there until `close`, and takes the
   * `attemptSequence` its start sends (see `nextSequence`). It must run under Auth's exclusive
   * session lock, which makes reading and writing the sequence cookie atomic across tabs.
   *
   * @param {SsoReauthenticationPopupListener} listener - What to call.
   * @returns {number} The `attemptSequence` of this start.
   */
  begin(listener: SsoReauthenticationPopupListener): number;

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
   * Method close
   *
   * @description
   * Ends the attempt: stops listening, clears the attempt cookie when it still names this attempt
   * and closes the window if its reference still works.
   */
  close(): void;
  // #endregion
}

/**
 * Function readAttempt
 *
 * @description
 * The attempt the cookie names, or null without a well-formed one (cookies blocked, expired).
 *
 * @param {Document} document - The document whose cookies to read.
 * @returns {string | null} The attempt id.
 */
function readAttempt(document: Document): string | null {
  let cookies: string;
  try {
    cookies = document.cookie;
  } catch {
    return null;
  }
  const prefix: string = `${ATTEMPT_COOKIE}=`;
  const value: string | undefined = cookies
    .split(';')
    .map((part: string): string => part.trim())
    .find((part: string): boolean => part.startsWith(prefix))
    ?.slice(prefix.length);
  return value !== undefined && ATTEMPT_PATTERN.test(value) ? value : null;
}

/**
 * Function writeAttempt
 *
 * @description
 * Writes the attempt cookie (`Path=/`, `SameSite=Lax`, `Secure` over HTTPS), or expires it.
 * `Lax` rather than `Strict` keeps it readable by the continuation page whatever the navigation
 * that brought it there; it is never needed in a request.
 *
 * @param {Document} document - The document whose cookie to write.
 * @param {string} value - The attempt id, empty to expire the cookie.
 */
function writeAttempt(document: Document, value: string): void {
  const secure: string = document.location.protocol === 'https:' ? '; Secure' : '';
  const maxAge: string = String(value === '' ? 0 : ATTEMPT_MAX_AGE);
  try {
    document.cookie = `${ATTEMPT_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`;
  } catch {
    // Without cookies no return is heard; the expiry or Cancel ends the wait.
  }
}

/**
 * Function nextSequence
 *
 * @description
 * Takes the `attemptSequence` of a new start: the current time in milliseconds since the epoch,
 * raised above the last value this browser sent when the clock went back since, and writes it in
 * the sequence cookie. identity-service refuses a start lower than a flow of the session it still
 * keeps, so a start that reaches it late, after a newer one, cannot replace that newer flow. Only
 * the order counts; without cookies the clock alone orders the starts.
 *
 * @param {Document} document - The document whose cookies to read and write.
 * @returns {number} The sequence, higher than the last one this browser sent.
 */
function nextSequence(document: Document): number {
  let cookies: string = '';
  try {
    cookies = document.cookie;
  } catch {
    // Blocked cookies: the clock alone orders the starts.
  }
  const prefix: string = `${SEQUENCE_COOKIE}=`;
  const stored: string | undefined = cookies
    .split(';')
    .map((part: string): string => part.trim())
    .find((part: string): boolean => part.startsWith(prefix))
    ?.slice(prefix.length);
  const last: number = stored !== undefined && SEQUENCE_PATTERN.test(stored) ? Number(stored) : 0;
  const now: number = Date.now();
  const sequence: number = last >= now && last < Number.MAX_SAFE_INTEGER ? last + 1 : now;
  const secure: string = document.location.protocol === 'https:' ? '; Secure' : '';
  try {
    document.cookie = `${SEQUENCE_COOKIE}=${String(sequence)}; Path=/; Max-Age=${String(SEQUENCE_MAX_AGE)}; SameSite=Lax${secure}`;
  } catch {
    // Without cookies the next start relies on the clock alone.
  }
  return sequence;
}

/**
 * Function messageOf
 *
 * @description
 * Reads a message of the channel.
 *
 * @param {unknown} data - The message.
 * @returns {{ readonly type: string; readonly attempt: string } | null} Its type and attempt, or
 * null for anything else.
 */
function messageOf(data: unknown): { readonly type: string; readonly attempt: string } | null {
  if (typeof data !== 'object' || data === null) return null;
  const record: Record<string, unknown> = data as Record<string, unknown>;
  const type: unknown = record['type'];
  const attempt: unknown = record['attempt'];
  if (typeof type !== 'string' || typeof attempt !== 'string') return null;
  return { type, attempt };
}

/**
 * Class BrowserPopup
 *
 * @description
 * An attempt of this browser and its window.
 */
class BrowserPopup implements SsoReauthenticationPopup {
  // #region Properties
  /**
   * Property document
   *
   * @description
   * The opener's document, for its cookies and origin.
   *
   * @type {Document}
   * @readonly
   */
  private readonly document: Document;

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
   * Property attempt
   *
   * @description
   * The id of this attempt.
   *
   * @type {string}
   * @readonly
   */
  private readonly attempt: string;

  /**
   * Property channel
   *
   * @description
   * The channel listened to, or null before `begin` and after `close`.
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
   * Keeps the opener's document, the window and the attempt id.
   *
   * @param {Document} document - The opener's document.
   * @param {Window} popup - The provider's window.
   * @param {string} attempt - The id of this attempt.
   * @constructor
   */
  public constructor(document: Document, popup: Window, attempt: string) {
    this.document = document;
    this.popup = popup;
    this.attempt = attempt;
  }
  // #endregion

  // #region Methods
  /**
   * Method begin
   *
   * @description
   * Writes the attempt cookie, announces the attempt and listens for its return, from this origin
   * only; a start announced with another id supersedes it. Takes the `attemptSequence` of its
   * start.
   *
   * @param {SsoReauthenticationPopupListener} listener - What to call.
   * @returns {number} The `attemptSequence` of this start.
   */
  public begin(listener: SsoReauthenticationPopupListener): number {
    this.channel?.close();
    writeAttempt(this.document, this.attempt);
    const origin: string = this.document.location.origin;
    const channel: BroadcastChannel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent<unknown>): void => {
      const message: { readonly type: string; readonly attempt: string } | null = messageOf(
        event.data,
      );
      if (event.origin !== origin || message === null) return;
      if (message.type === RETURNED_TYPE && message.attempt === this.attempt) listener.returned();
      if (message.type === STARTED_TYPE && message.attempt !== this.attempt) listener.superseded();
    };
    channel.postMessage({ type: STARTED_TYPE, attempt: this.attempt });
    this.channel = channel;
    return nextSequence(this.document);
  }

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
   * Method close
   *
   * @description
   * Stops listening, clears the attempt cookie when it still names this attempt (a later attempt
   * of another tab keeps its own) and closes the window if its reference still works.
   */
  public close(): void {
    this.channel?.close();
    this.channel = null;
    if (readAttempt(this.document) === this.attempt) writeAttempt(this.document, '');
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
 * locale-less `/auth/reauthentication/continue`. Each attempt has a random id, written to the
 * `cw_sso_reauth_attempt` cookie when it starts and announced on a same-origin `BroadcastChannel`,
 * where an earlier attempt, in any tab, steps aside: the gateway lets only the latest start finish.
 * Each start also sends an `attemptSequence` higher than every earlier one of this browser (the
 * `cw_sso_reauth_sequence` cookie keeps the last), so identity-service refuses a start that reaches
 * it after a newer one instead of letting it replace that newer flow.
 * The continuation page calls `signalReturn`, which posts the return with the id the cookie names
 * and closes the window when the browser lets it. Only the attempt with that id finishes. Nothing
 * here uses storage.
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
   * Opens the provider's window on `about:blank` for a new attempt.
   *
   * @returns {SsoReauthenticationPopup | null} The attempt, or null when the browser blocked its
   * window.
   */
  public open(): SsoReauthenticationPopup | null {
    const view: Window | null = this.document.defaultView;
    if (view === null) return null;
    this.locale.remember();
    const popup: Window | null = view.open('about:blank', '_blank', POPUP_FEATURES);
    return popup === null ? null : new BrowserPopup(this.document, popup, view.crypto.randomUUID());
  }

  /**
   * Method signalReturn
   *
   * @description
   * Called by the continuation page: posts the return of the attempt the cookie names, for the
   * page that waits for it, then closes this window when the browser lets a script close it (it
   * does for the window `open` created). Without the cookie (blocked, expired) it posts nothing.
   */
  public signalReturn(): void {
    const view: Window | null = this.document.defaultView;
    if (view === null) return;
    const attempt: string | null = readAttempt(this.document);
    if (attempt !== null) {
      const channel: BroadcastChannel = new BroadcastChannel(CHANNEL_NAME);
      channel.postMessage({ type: RETURNED_TYPE, attempt });
      channel.close();
    }
    view.close();
  }
  // #endregion
}
