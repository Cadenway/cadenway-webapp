import type {
  BillingContact as BillingContactDto,
  BillingPlanChangeResult,
  BillingScheduledPlanChange,
  BillingScheduledSeatChange,
  BillingSeatAllocation,
  BillingSeatChange,
  BillingSubscriptionDetails,
} from '@cadenway/api-client';

import type {
  BillingContact,
  PlanChange,
  SalesRequest,
  ScheduledPlanChange,
  ScheduledSeatChange,
  SeatAllocation,
  SeatChange,
  SubscriptionDetails,
} from '../../../models/subscription-details/subscription-details.interface';
import { toPlanPrice } from '../billing-plan/billing-plan.adapter';

/**
 * Interface SalesRequestBody
 *
 * @description
 * The body of `submitBillingSalesRequest` (`BillingSalesRequestSubmission`), with the members the
 * owner filled only.
 */
export interface SalesRequestBody {
  // #region Properties
  /**
   * Property plan
   *
   * @description
   * The plan asked about.
   *
   * @type {'enterprise'}
   * @readonly
   */
  readonly plan: 'enterprise';

  /**
   * Property teamSize
   *
   * @description
   * Expected number of members, when given.
   *
   * @type {number | undefined}
   * @readonly
   */
  readonly teamSize?: number;

  /**
   * Property message
   *
   * @description
   * Free text, when written.
   *
   * @type {string | undefined}
   * @readonly
   */
  readonly message?: string;

  /**
   * Property contactEmail
   *
   * @description
   * Address to answer, when given.
   *
   * @type {string | undefined}
   * @readonly
   */
  readonly contactEmail?: string;
  // #endregion
}

/**
 * Function toSeatAllocation
 *
 * @description
 * Maps the seats of the subscription.
 *
 * @param {BillingSeatAllocation} seats - Seats of the API.
 * @returns {SeatAllocation} The seats.
 */
function toSeatAllocation(seats: BillingSeatAllocation): SeatAllocation {
  return { used: seats.used, limit: seats.limit, quantity: seats.quantity };
}

/**
 * Function toScheduledSeatChange
 *
 * @description
 * Maps a scheduled seat decrease, or null.
 *
 * @param {BillingScheduledSeatChange | null} change - The decrease of the API.
 * @returns {ScheduledSeatChange | null} The decrease.
 */
function toScheduledSeatChange(
  change: BillingScheduledSeatChange | null,
): ScheduledSeatChange | null {
  return change === null
    ? null
    : {
        requestedQuantity: change.requestedQuantity,
        quantity: change.quantity,
        effectiveAt: change.effectiveAt,
      };
}

/**
 * Function toScheduledPlanChange
 *
 * @description
 * Maps a scheduled plan change, or null.
 *
 * @param {BillingScheduledPlanChange | null} change - The change of the API.
 * @returns {ScheduledPlanChange | null} The change.
 */
function toScheduledPlanChange(
  change: BillingScheduledPlanChange | null,
): ScheduledPlanChange | null {
  return change === null ? null : { plan: change.plan, effectiveAt: change.effectiveAt };
}

/**
 * Function toBillingContact
 *
 * @description
 * Maps the billing details: the name and the filled parts of the address in reading order
 * (street, postal code and city, state, country code), and the tax numbers.
 *
 * @param {BillingContactDto | null} contact - Details of the API.
 * @returns {BillingContact | null} The details.
 */
function toBillingContact(contact: BillingContactDto | null): BillingContact | null {
  if (contact === null) return null;
  const address: BillingContactDto['address'] = contact.address;
  const city: string = [address?.postalCode, address?.city]
    .filter((part: string | null | undefined): part is string => (part ?? '') !== '')
    .join(' ');
  const parts: string[] = [
    contact.name,
    address?.line1,
    address?.line2,
    city,
    address?.state,
    address?.country,
  ].filter((part: string | null | undefined): part is string => (part ?? '').trim() !== '');
  return {
    email: contact.email,
    address: parts,
    taxIds: contact.taxIds.map((taxId: { value: string }): string => taxId.value),
  };
}

/**
 * Function toSubscriptionDetails
 *
 * @description
 * Maps the subscription details. The renewal is the end of the billing period.
 *
 * @param {BillingSubscriptionDetails} details - Answer of `GET /v1/billing/subscription/details`.
 * @returns {SubscriptionDetails} The details.
 */
export function toSubscriptionDetails(details: BillingSubscriptionDetails): SubscriptionDetails {
  return {
    plan: details.plan,
    status: details.status,
    version: details.version,
    seats: toSeatAllocation(details.seats),
    price: details.price === null ? null : toPlanPrice(details.price),
    renewsAt: details.billingPeriod?.end ?? null,
    scheduledSeatChange: toScheduledSeatChange(details.scheduledSeatChange),
    scheduledPlanChange: toScheduledPlanChange(details.scheduledPlanChange),
    upcomingInvoice:
      details.upcomingInvoice === null
        ? null
        : {
            totalMinorUnits: details.upcomingInvoice.totalMinorUnits,
            currency: details.upcomingInvoice.currency,
            issuesAt: details.upcomingInvoice.issuesAt,
            reason: details.upcomingInvoice.reason,
          },
    paymentMethod:
      details.paymentMethod === null
        ? null
        : {
            type: details.paymentMethod.type,
            brand: details.paymentMethod.brand,
            last4: details.paymentMethod.last4,
          },
    billingContact: toBillingContact(details.billingContact),
    partial: [...details.partial],
  };
}

/**
 * Function toSeatChange
 *
 * @description
 * Maps the answer of `updateBillingSeats`.
 *
 * @param {BillingSeatChange} change - The seats after the change.
 * @returns {SeatChange} The change.
 */
export function toSeatChange(change: BillingSeatChange): SeatChange {
  return {
    version: change.version,
    seats: toSeatAllocation(change.seats),
    scheduledSeatChange: toScheduledSeatChange(change.scheduledSeatChange),
  };
}

/**
 * Function toPlanChange
 *
 * @description
 * Maps the answer of `scheduleBillingPlanChange`.
 *
 * @param {BillingPlanChangeResult} change - The plan change now scheduled.
 * @returns {PlanChange} The change.
 */
export function toPlanChange(change: BillingPlanChangeResult): PlanChange {
  return {
    version: change.version,
    scheduledPlanChange: toScheduledPlanChange(change.scheduledPlanChange),
  };
}

/**
 * Function toSalesRequestBody
 *
 * @description
 * The body of a sales request with only the members the owner filled, trimmed; an empty form
 * sends the plan alone, as the mockup's one-click request does.
 *
 * @param {SalesRequest} request - What the owner filled.
 * @returns {SalesRequestBody} The body.
 */
export function toSalesRequestBody(request: SalesRequest): SalesRequestBody {
  const contactEmail: string = request.contactEmail.trim();
  const message: string = request.message.trim();
  return {
    plan: 'enterprise',
    ...(request.teamSize === null ? {} : { teamSize: request.teamSize }),
    ...(message === '' ? {} : { message }),
    ...(contactEmail === '' ? {} : { contactEmail }),
  };
}

/**
 * Function versionOfEtag
 *
 * @description
 * Reads the version of a subscription `ETag` (`"7"`, or the weak `W/"7"`).
 *
 * @param {string | null} etag - The header, or null when absent or not exposed.
 * @returns {number | null} The version, or null when the header holds none.
 */
export function versionOfEtag(etag: string | null): number | null {
  const match: RegExpExecArray | null = /^(?:W\/)?"(\d{1,16})"$/u.exec(etag?.trim() ?? '');
  return match?.[1] === undefined ? null : Number(match[1]);
}

/**
 * Function ifMatch
 *
 * @description
 * The `If-Match` header of a subscription change made from a version.
 *
 * @param {number} version - Version the change was made from.
 * @returns {string} The header value, `"<version>"`.
 */
export function ifMatch(version: number): string {
  return `"${String(version)}"`;
}
