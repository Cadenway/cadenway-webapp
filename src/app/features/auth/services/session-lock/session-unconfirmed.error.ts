/**
 * Class SessionUnconfirmedError
 *
 * @description
 * A session mutation refused before it was sent: an earlier one got no answer and may still be
 * committed (`isSessionUncertain`), and the session read again under the lock does not hold what
 * the page believes (`signed-out`), or could not be read (`unread`). Nothing was sent; the person
 * is asked to try again.
 */
export class SessionUnconfirmedError extends Error {
  // #region Properties
  /**
   * Property state
   *
   * @description
   * What the read showed: no session (`signed-out`), or no answer (`unread`).
   *
   * @type {'signed-out' | 'unread'}
   * @readonly
   */
  public readonly state: 'signed-out' | 'unread';
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Keeps what the read showed and the failure of an unread session.
   *
   * @param {'signed-out' | 'unread'} state - What the read showed.
   * @param {unknown} [cause] - The failure of the read.
   * @constructor
   */
  public constructor(state: 'signed-out' | 'unread', cause?: unknown) {
    super('The session could not be confirmed before the change; nothing was sent.', { cause });
    this.name = 'SessionUnconfirmedError';
    this.state = state;
  }
  // #endregion
}
