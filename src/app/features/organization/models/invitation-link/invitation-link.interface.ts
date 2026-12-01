/**
 * Type InvitationLinkValidity
 *
 * @description
 * How many days a link works after its creation or regeneration: 1, 7 (the default) or 30.
 *
 * @type {1 | 7 | 30}
 */
export type InvitationLinkValidity = 1 | 7 | 30;

/**
 * Interface OrganizationInvitationLink
 *
 * @description
 * The reusable invitation link of the organization, as its owner and administrators see it.
 * The token is a secret: it is shown and copied only inside the link
 * (`<web application>/invite/link#token=<token>`), never logged.
 */
export interface OrganizationInvitationLink {
  // #region Properties
  /**
   * Property id
   *
   * @description
   * Id of the link, new at each creation and regeneration.
   *
   * @type {string}
   * @readonly
   */
  readonly id: string;

  /**
   * Property token
   *
   * @description
   * The secret of the link.
   *
   * @type {string}
   * @readonly
   */
  readonly token: string;

  /**
   * Property role
   *
   * @description
   * Role the link grants, `member` today.
   *
   * @type {string}
   * @readonly
   */
  readonly role: string;

  /**
   * Property validityDays
   *
   * @description
   * How many days the link works from its creation or last regeneration.
   *
   * @type {number}
   * @readonly
   */
  readonly validityDays: number;

  /**
   * Property allowedEmailDomain
   *
   * @description
   * The domain the link is kept to, or null for anybody holding it.
   *
   * @type {string | null}
   * @readonly
   */
  readonly allowedEmailDomain: string | null;

  /**
   * Property expired
   *
   * @description
   * Whether the link stopped working (`status` `expired`); `Regenerate` makes it work again. A
   * status a later contract adds counts as working.
   *
   * @type {boolean}
   * @readonly
   */
  readonly expired: boolean;

  /**
   * Property expiresAt
   *
   * @description
   * When the link stops working, an ISO 8601 instant.
   *
   * @type {string}
   * @readonly
   */
  readonly expiresAt: string;
  // #endregion
}

/**
 * Interface InvitationLinkSettings
 *
 * @description
 * The settings of a new link; its role is `member`, the only one the contract grants.
 */
export interface InvitationLinkSettings {
  // #region Properties
  /**
   * Property validityDays
   *
   * @description
   * How many days the link works.
   *
   * @type {InvitationLinkValidity}
   * @readonly
   */
  readonly validityDays: InvitationLinkValidity;

  /**
   * Property allowedEmailDomain
   *
   * @description
   * The domain the link is kept to, or null for anybody holding it.
   *
   * @type {string | null}
   * @readonly
   */
  readonly allowedEmailDomain: string | null;
  // #endregion
}
