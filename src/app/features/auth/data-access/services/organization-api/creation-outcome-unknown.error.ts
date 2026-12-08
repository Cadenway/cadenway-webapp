import type { OrganizationChoice } from '../../../models/organization/organization.interface';
import { WriteOutcomeUnknownError } from '../../../services/session-lock/write-outcome-unknown.error';

/**
 * Class CreationOutcomeUnknownError
 *
 * @description
 * An organization creation that got no answer within its bound (`CREATION_BOUND_MS`). Its request
 * is not cancelled, since the gateway may still create the organization: `late` settles with the
 * organization if the answer arrives after all, else with null, so the caller can keep its
 * recovery record for the chooser instead of keeping the person on the form.
 */
export class CreationOutcomeUnknownError extends WriteOutcomeUnknownError {
  // #region Properties
  /**
   * Property late
   *
   * @description
   * The created organization once a late answer confirms it, or null when the request fails or
   * never answers usefully. Never rejects.
   *
   * @type {Promise<OrganizationChoice | null>}
   * @readonly
   */
  public readonly late: Promise<OrganizationChoice | null>;
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Names the expired bound and keeps the request still running.
   *
   * @param {number} boundMs - The bound of the creation, in milliseconds.
   * @param {Promise<OrganizationChoice | null>} late - The request's eventual organization.
   * @constructor
   */
  public constructor(boundMs: number, late: Promise<OrganizationChoice | null>) {
    super(boundMs);
    this.name = 'CreationOutcomeUnknownError';
    this.late = late;
  }
  // #endregion
}
