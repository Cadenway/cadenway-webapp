/**
 * Class WriteOutcomeUnknownError
 *
 * @description
 * An exclusive `withSessionLock` operation that did not settle within its bound: its request was
 * cancelled and the lock released, but the gateway may have received it and may still apply it.
 * A caller never reports it as a refusal: it reads the resulting state again where it can, and
 * otherwise says the change could not be confirmed.
 */
export class WriteOutcomeUnknownError extends Error {
  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Names the bound that expired.
   *
   * @param {number} boundMs - The bound of the operation, in milliseconds.
   * @constructor
   */
  public constructor(boundMs: number) {
    super(`The write got no answer within ${String(boundMs)} ms; it may still be applied.`);
    this.name = 'WriteOutcomeUnknownError';
  }
  // #endregion
}
