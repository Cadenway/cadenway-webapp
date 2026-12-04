/**
 * Type StatusMessageIcon
 *
 * @description
 * A pictogram offered by the status message picker and accepted by `StatusMessageIcon` of the
 * contract. A read value a later contract adds shows as `chat`.
 *
 * @type {'chat' | 'users' | 'airplane' | 'car' | 'train' | 'house' | 'headphones' | 'code' | 'pencil' | 'lightbulb' | 'calendar' | 'coffee' | 'fork-knife' | 'barbell' | 'book' | 'thermometer' | 'sun-horizon' | 'moon' | 'buildings' | 'desktop' | 'calendar-check' | 'clock-countdown' | 'bell-slash' | 'leaf' | 'mountains' | 'trophy' | 'briefcase' | 'lightning' | 'shield-check' | 'flag'}
 */
export type StatusMessageIcon =
  | 'chat'
  | 'users'
  | 'airplane'
  | 'car'
  | 'train'
  | 'house'
  | 'headphones'
  | 'code'
  | 'pencil'
  | 'lightbulb'
  | 'calendar'
  | 'coffee'
  | 'fork-knife'
  | 'barbell'
  | 'book'
  | 'thermometer'
  | 'sun-horizon'
  | 'moon'
  | 'buildings'
  | 'desktop'
  | 'calendar-check'
  | 'clock-countdown'
  | 'bell-slash'
  | 'leaf'
  | 'mountains'
  | 'trophy'
  | 'briefcase'
  | 'lightning'
  | 'shield-check'
  | 'flag';

/**
 * Type StatusMessageClearAfter
 *
 * @description
 * When the message is cleared, as `Clear after` offers it (`STATUS_UNTIL` of the mockup); the
 * gateway computes `clearsAt` from it.
 *
 * @type {'30-minutes' | '1-hour' | '4-hours' | 'today' | 'never'}
 */
export type StatusMessageClearAfter = '30-minutes' | '1-hour' | '4-hours' | 'today' | 'never';

/**
 * Interface StatusMessage
 *
 * @description
 * The person's status message as the gateway stored it.
 */
export interface StatusMessage {
  // #region Properties
  /**
   * Property icon
   *
   * @description
   * Its pictogram; `chat` for a pictogram this version does not know.
   *
   * @type {StatusMessageIcon}
   * @readonly
   */
  readonly icon: StatusMessageIcon;

  /**
   * Property text
   *
   * @description
   * Its text, trimmed by the gateway.
   *
   * @type {string}
   * @readonly
   */
  readonly text: string;

  /**
   * Property clearAfter
   *
   * @description
   * The choice it was saved with, or null for a choice this version does not know, in which case
   * `clearsAt` is shown instead.
   *
   * @type {StatusMessageClearAfter | null}
   * @readonly
   */
  readonly clearAfter: StatusMessageClearAfter | null;

  /**
   * Property clearsAt
   *
   * @description
   * The instant from which it no longer exists, in milliseconds since the epoch, or null when it
   * is never cleared.
   *
   * @type {number | null}
   * @readonly
   */
  readonly clearsAt: number | null;
  // #endregion
}

/**
 * Interface StatusMessageSnapshot
 *
 * @description
 * A read or write answer: the current message and the version it was read at.
 */
export interface StatusMessageSnapshot {
  // #region Properties
  /**
   * Property message
   *
   * @description
   * The current message, or null when the person has none or it expired.
   *
   * @type {StatusMessage | null}
   * @readonly
   */
  readonly message: StatusMessage | null;

  /**
   * Property version
   *
   * @description
   * The version of the status message (its `ETag`), sent as `If-Match` with the next write; null
   * when a clear's answer did not tell it.
   *
   * @type {number | null}
   * @readonly
   */
  readonly version: number | null;
  // #endregion
}

/**
 * Interface StatusMessageDraft
 *
 * @description
 * What the dialog or the profile card edits.
 */
export interface StatusMessageDraft {
  // #region Properties
  /**
   * Property icon
   *
   * @description
   * The picked pictogram.
   *
   * @type {StatusMessageIcon}
   */
  icon: StatusMessageIcon;

  /**
   * Property text
   *
   * @description
   * The text as typed; an empty or blank text clears the message.
   *
   * @type {string}
   */
  text: string;

  /**
   * Property clearAfter
   *
   * @description
   * The picked choice, or null while the saved message carries a choice this version does not
   * know and none was picked.
   *
   * @type {StatusMessageClearAfter | null}
   */
  clearAfter: StatusMessageClearAfter | null;
  // #endregion
}

/**
 * Interface StatusMessageInput
 *
 * @description
 * A message to save, with its text trimmed.
 */
export interface StatusMessageInput {
  // #region Properties
  /**
   * Property icon
   *
   * @description
   * The pictogram.
   *
   * @type {StatusMessageIcon}
   * @readonly
   */
  readonly icon: StatusMessageIcon;

  /**
   * Property text
   *
   * @description
   * The trimmed text; empty to clear the message.
   *
   * @type {string}
   * @readonly
   */
  readonly text: string;

  /**
   * Property clearAfter
   *
   * @description
   * When it is cleared.
   *
   * @type {StatusMessageClearAfter}
   * @readonly
   */
  readonly clearAfter: StatusMessageClearAfter;
  // #endregion
}

/**
 * Interface StatusMessageSubmission
 *
 * @description
 * A message submitted from a draft, with the version the draft started from, which its write
 * sends as `If-Match`.
 */
export interface StatusMessageSubmission {
  // #region Properties
  /**
   * Property input
   *
   * @description
   * The message, its text trimmed; empty to clear.
   *
   * @type {StatusMessageInput}
   * @readonly
   */
  readonly input: StatusMessageInput;

  /**
   * Property version
   *
   * @description
   * The version the draft started from.
   *
   * @type {number}
   * @readonly
   */
  readonly version: number;
  // #endregion
}

/**
 * Type StatusMessageWriteOutcome
 *
 * @description
 * How a save or a clear ended: `saved` and `cleared` once the gateway, or a read after a lost
 * answer, shows it; `outdated` when the message changed elsewhere (`412`), the current one being
 * shown; `unknown` when the answer was lost and no read again showed the write, which may still
 * apply (the caller keeps its draft); `failed` for a refusal; `skipped` before a confirmed version
 * or while another write runs; `cancelled` when the session's account changed meanwhile, which
 * shows nothing.
 *
 * @type {'saved' | 'cleared' | 'outdated' | 'unknown' | 'failed' | 'skipped' | 'cancelled'}
 */
export type StatusMessageWriteOutcome =
  'saved' | 'cleared' | 'outdated' | 'unknown' | 'failed' | 'skipped' | 'cancelled';
