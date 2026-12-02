/**
 * Interface OrganizationDeletionImpact
 *
 * @description
 * What the deletion of the organization removes, as the owner sees it in the danger zone and in
 * its confirmation. The gateway composes it; a part it could not read is null and left out of the
 * texts.
 */
export interface OrganizationDeletionImpact {
  // #region Properties
  /**
   * Property members
   *
   * @description
   * Members that take a seat (the owner, the administrators and the members), who lose access.
   *
   * @type {number}
   * @readonly
   */
  readonly members: number;

  /**
   * Property guests
   *
   * @description
   * Guests, who lose access too.
   *
   * @type {number}
   * @readonly
   */
  readonly guests: number;

  /**
   * Property spaces
   *
   * @description
   * Spaces outside the trash, whoever sees them; null when task-service could not count them.
   *
   * @type {number | null}
   * @readonly
   */
  readonly spaces: number | null;

  /**
   * Property tasks
   *
   * @description
   * Tasks outside the trash, subtasks and archived tasks included; null when task-service could
   * not count them.
   *
   * @type {number | null}
   * @readonly
   */
  readonly tasks: number | null;

  /**
   * Property storageBytes
   *
   * @description
   * Bytes of the attachments, as Billing measures them; null when billing-service could not
   * measure them.
   *
   * @type {number | null}
   * @readonly
   */
  readonly storageBytes: number | null;
  // #endregion
}

/**
 * Interface ScheduledOrganizationDeletion
 *
 * @description
 * A pending deletion of an organization the person owns.
 */
export interface ScheduledOrganizationDeletion {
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
   * Property deleteAt
   *
   * @description
   * When the organization is deleted for good unless its owner cancels it, 30 days after the
   * scheduling.
   *
   * @type {string}
   * @readonly
   */
  readonly deleteAt: string;
  // #endregion
}
