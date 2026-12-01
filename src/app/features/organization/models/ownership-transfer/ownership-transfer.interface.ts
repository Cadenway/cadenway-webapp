/**
 * Interface PendingOwnershipTransfer
 *
 * @description
 * The latest transfer of ownership of the organization while it is pending or expired, as its
 * owner sees it in the danger zone.
 */
export interface PendingOwnershipTransfer {
  // #region Properties
  /**
   * Property id
   *
   * @description
   * Id of the transfer.
   *
   * @type {string}
   * @readonly
   */
  readonly id: string;

  /**
   * Property expired
   *
   * @description
   * Whether its 7 days passed without an answer; a status a later contract adds counts as
   * pending.
   *
   * @type {boolean}
   * @readonly
   */
  readonly expired: boolean;

  /**
   * Property recipientMemberId
   *
   * @description
   * The membership of the proposed owner.
   *
   * @type {string}
   * @readonly
   */
  readonly recipientMemberId: string;

  /**
   * Property recipientName
   *
   * @description
   * Name of the proposed owner, null once their account is deleted.
   *
   * @type {string | null}
   * @readonly
   */
  readonly recipientName: string | null;

  /**
   * Property expiresAt
   *
   * @description
   * When the request lapses, 7 days after it was made.
   *
   * @type {string}
   * @readonly
   */
  readonly expiresAt: string;
  // #endregion
}

/**
 * Interface TransferCandidate
 *
 * @description
 * A member who may become the owner: an administrator or a member, never a guest nor the owner.
 */
export interface TransferCandidate {
  // #region Properties
  /**
   * Property memberId
   *
   * @description
   * The membership sent as `memberId`.
   *
   * @type {string}
   * @readonly
   */
  readonly memberId: string;

  /**
   * Property name
   *
   * @description
   * Full name.
   *
   * @type {string}
   * @readonly
   */
  readonly name: string;

  /**
   * Property role
   *
   * @description
   * The role, which groups the picker.
   *
   * @type {'admin' | 'member'}
   * @readonly
   */
  readonly role: 'admin' | 'member';
  // #endregion
}
