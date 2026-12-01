/**
 * Interface ColleagueStatusMessage
 *
 * @description
 * The status message of a colleague's account, shown next to their name (`Status message` of
 * `members.yaml`).
 */
export interface ColleagueStatusMessage {
  // #region Properties
  /**
   * Property icon
   *
   * @description
   * The contract's pictogram (`StatusMessageIconValue`), possibly one a later contract adds,
   * which the label shows as `chat`.
   *
   * @type {string}
   * @readonly
   */
  readonly icon: string;

  /**
   * Property text
   *
   * @description
   * The stored, trimmed text.
   *
   * @type {string}
   * @readonly
   */
  readonly text: string;

  /**
   * Property clearsAt
   *
   * @description
   * The instant from which the message no longer exists, in milliseconds since the epoch, or null
   * when it is never cleared (or the instant cannot be read).
   *
   * @type {number | null}
   * @readonly
   */
  readonly clearsAt: number | null;
  // #endregion
}

/**
 * Interface ColleagueStatus
 *
 * @description
 * A member's status message as one member read answered it, with its version.
 */
export interface ColleagueStatus {
  // #region Properties
  /**
   * Property message
   *
   * @description
   * The message, or null when the account has none or it expired.
   *
   * @type {ColleagueStatusMessage | null}
   * @readonly
   */
  readonly message: ColleagueStatusMessage | null;

  /**
   * Property version
   *
   * @description
   * The version of the account's status message (`statusMessageVersion`), which never goes back.
   *
   * @type {number}
   * @readonly
   */
  readonly version: number;
  // #endregion
}

/**
 * Interface MemberStatusRead
 *
 * @description
 * What one member read (`GET` or `QUERY /v1/members`, `GET /v1/members/{memberId}`) says about a
 * member's status message.
 */
export interface MemberStatusRead {
  // #region Properties
  /**
   * Property memberId
   *
   * @description
   * The membership.
   *
   * @type {string}
   * @readonly
   */
  readonly memberId: string;

  /**
   * Property status
   *
   * @description
   * The message and its version, or null when the answer carries neither (a gateway older than
   * contracts 0.49.0, or an account identity-service no longer knows): unknown, so it never
   * overwrites a status held, and the member shows without a message when none is held.
   *
   * @type {ColleagueStatus | null}
   * @readonly
   */
  readonly status: ColleagueStatus | null;
  // #endregion
}

/**
 * Interface ColleagueStatusFence
 *
 * @description
 * The organization a member read was issued for: an answer merged with a fence of another
 * organization, or of an earlier binding of the same one, is dropped.
 */
export interface ColleagueStatusFence {
  // #region Properties
  /**
   * Property organizationId
   *
   * @description
   * The workspace organization when the read was issued.
   *
   * @type {string | null}
   * @readonly
   */
  readonly organizationId: string | null;

  /**
   * Property epoch
   *
   * @description
   * The binding of the store when the read was issued.
   *
   * @type {number}
   * @readonly
   */
  readonly epoch: number;
  // #endregion
}
