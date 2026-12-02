/**
 * Type OrganizationRole
 *
 * @description
 * Role of the caller in an organization.
 *
 * @type {'owner' | 'admin' | 'member' | 'guest'}
 */
export type OrganizationRole = 'owner' | 'admin' | 'member' | 'guest';

/**
 * Type TeamSize
 *
 * @description
 * Team size choices of the creation form, as the contract names them.
 *
 * @type {'1-5' | '6-20' | '21-100' | 'over-100'}
 */
export type TeamSize = '1-5' | '6-20' | '21-100' | 'over-100';

/**
 * Type PrimaryUse
 *
 * @description
 * Main use choices of the creation form, as the contract names them.
 *
 * @type {'product-engineering' | 'agency-client-projects' | 'marketing-content' | 'operations-support' | 'other'}
 */
export type PrimaryUse =
  | 'product-engineering'
  | 'agency-client-projects'
  | 'marketing-content'
  | 'operations-support'
  | 'other';

/**
 * Interface OrganizationChoice
 *
 * @description
 * One organization of the caller on the chooser.
 */
export interface OrganizationChoice {
  // #region Properties
  /**
   * Property id
   *
   * @description
   * Organization identifier the session switches to.
   *
   * @type {string}
   * @readonly
   */
  readonly id: string;

  /**
   * Property name
   *
   * @description
   * Organization name.
   *
   * @type {string}
   * @readonly
   */
  readonly name: string;

  /**
   * Property slug
   *
   * @description
   * Organization address, the first segment of its workspace URL.
   *
   * @type {string}
   * @readonly
   */
  readonly slug: string;

  /**
   * Property role
   *
   * @description
   * Role of the caller.
   *
   * @type {OrganizationRole}
   * @readonly
   */
  readonly role: OrganizationRole;

  /**
   * Property memberCount
   *
   * @description
   * Members taking a seat.
   *
   * @type {number}
   * @readonly
   */
  readonly memberCount: number;

  /**
   * Property plan
   *
   * @description
   * Plan key (`free`, `team`, `enterprise`...).
   *
   * @type {string}
   * @readonly
   */
  readonly plan: string;

  /**
   * Property deletion
   *
   * @description
   * The pending deletion of the organization, on its owner's entry only (nobody else sees an
   * organization whose deletion is scheduled); null when none is pending, or for a release of
   * organization-service from before the deletion.
   *
   * @type {PendingOrganizationDeletion | null}
   * @readonly
   */
  readonly deletion: PendingOrganizationDeletion | null;
  // #endregion
}

/**
 * Interface PendingOrganizationDeletion
 *
 * @description
 * A scheduled deletion of an organization the person owns, which they can still cancel.
 */
export interface PendingOrganizationDeletion {
  // #region Properties
  /**
   * Property id
   *
   * @description
   * Id of the deletion, the one its cancellation names.
   *
   * @type {string}
   * @readonly
   */
  readonly id: string;

  /**
   * Property deleteAt
   *
   * @description
   * When the organization is deleted for good unless the owner cancels it.
   *
   * @type {string}
   * @readonly
   */
  readonly deleteAt: string;
  // #endregion
}

/**
 * Interface OwnedOrganizationDeletion
 *
 * @description
 * A pending deletion of an organization the person owns, as `GET /v1/me/organization-deletions`
 * lists it.
 */
export interface OwnedOrganizationDeletion extends PendingOrganizationDeletion {
  // #region Properties
  /**
   * Property organizationId
   *
   * @description
   * The organization that will be deleted.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationId: string;

  /**
   * Property organizationName
   *
   * @description
   * Its name.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationName: string;
  // #endregion
}

/**
 * Interface ReceivedInvitation
 *
 * @description
 * A pending invitation addressed to the caller.
 */
export interface ReceivedInvitation {
  // #region Properties
  /**
   * Property id
   *
   * @description
   * Invitation identifier, the one of the e-mail link.
   *
   * @type {string}
   * @readonly
   */
  readonly id: string;

  /**
   * Property organizationName
   *
   * @description
   * Name of the inviting organization.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationName: string;

  /**
   * Property role
   *
   * @description
   * Role the invitation gives.
   *
   * @type {OrganizationRole}
   * @readonly
   */
  readonly role: OrganizationRole;

  /**
   * Property inviterName
   *
   * @description
   * Person who sent the invitation.
   *
   * @type {string}
   * @readonly
   */
  readonly inviterName: string;

  /**
   * Property expiresAt
   *
   * @description
   * ISO instant the invitation stops working.
   *
   * @type {string}
   * @readonly
   */
  readonly expiresAt: string;
  // #endregion
}

/**
 * Interface OrganizationDraft
 *
 * @description
 * Submitted values of the creation form. The logo is uploaded once the organization exists.
 */
export interface OrganizationDraft {
  // #region Properties
  /**
   * Property name
   *
   * @description
   * Trimmed organization name; the address is derived from it.
   *
   * @type {string}
   * @readonly
   */
  readonly name: string;

  /**
   * Property teamSize
   *
   * @description
   * Selected team size.
   *
   * @type {TeamSize}
   * @readonly
   */
  readonly teamSize: TeamSize;

  /**
   * Property primaryUse
   *
   * @description
   * Selected main use.
   *
   * @type {PrimaryUse}
   * @readonly
   */
  readonly primaryUse: PrimaryUse;

  /**
   * Property inviteEmails
   *
   * @description
   * Distinct addresses to invite as members.
   *
   * @type {readonly string[]}
   * @readonly
   */
  readonly inviteEmails: readonly string[];

  /**
   * Property logo
   *
   * @description
   * PNG or SVG logo to upload after the creation, or null.
   *
   * @type {File | null}
   * @readonly
   */
  readonly logo: File | null;
  // #endregion
}

/**
 * Interface InvitationLinkPreview
 *
 * @description
 * What the join page shows of a working invitation link before the person joins.
 */
export interface InvitationLinkPreview {
  // #region Properties
  /**
   * Property organizationId
   *
   * @description
   * Id of the organization of the link.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationId: string;

  /**
   * Property organizationName
   *
   * @description
   * Name of the organization.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationName: string;

  /**
   * Property description
   *
   * @description
   * Description of the organization, shown on the invitation page; null when there is none.
   *
   * @type {string | null}
   * @readonly
   */
  readonly description: string | null;

  /**
   * Property memberCount
   *
   * @description
   * Members that take a seat; guests are not counted.
   *
   * @type {number}
   * @readonly
   */
  readonly memberCount: number;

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
   * Property allowedEmailDomain
   *
   * @description
   * The domain the link is kept to, or null for anybody.
   *
   * @type {string | null}
   * @readonly
   */
  readonly allowedEmailDomain: string | null;

  /**
   * Property expiresAt
   *
   * @description
   * When the link stops working.
   *
   * @type {string}
   * @readonly
   */
  readonly expiresAt: string;
  // #endregion
}

/**
 * Interface ReceivedOwnershipTransfer
 *
 * @description
 * A pending transfer of ownership that proposes to the person to become the owner of an
 * organization.
 */
export interface ReceivedOwnershipTransfer {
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
   * Property organizationId
   *
   * @description
   * Id of the organization.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationId: string;

  /**
   * Property organizationName
   *
   * @description
   * Name of the organization.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationName: string;

  /**
   * Property organizationSlug
   *
   * @description
   * Address of the organization.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationSlug: string;

  /**
   * Property requesterName
   *
   * @description
   * Name of the owner who asked, or null once their account is deleted.
   *
   * @type {string | null}
   * @readonly
   */
  readonly requesterName: string | null;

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
