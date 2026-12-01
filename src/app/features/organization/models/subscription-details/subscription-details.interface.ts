import type { PlanPrice } from '../billing-plan/billing-plan.interface';

/**
 * Interface SeatAllocation
 *
 * @description
 * The seats of the subscription.
 */
export interface SeatAllocation {
  // #region Properties
  /**
   * Property used
   *
   * @description
   * Active owners, administrators and members occupying a seat.
   *
   * @type {number}
   * @readonly
   */
  readonly used: number;

  /**
   * Property limit
   *
   * @description
   * Seat limit of the committed entitlement.
   *
   * @type {number}
   * @readonly
   */
  readonly limit: number;

  /**
   * Property quantity
   *
   * @description
   * Seats billed for the current period, or null without a paid self-service subscription.
   *
   * @type {number | null}
   * @readonly
   */
  readonly quantity: number | null;
  // #endregion
}

/**
 * Interface ScheduledSeatChange
 *
 * @description
 * A seat decrease scheduled for the renewal.
 */
export interface ScheduledSeatChange {
  // #region Properties
  /**
   * Property requestedQuantity
   *
   * @description
   * The quantity the owner asked for.
   *
   * @type {number}
   * @readonly
   */
  readonly requestedQuantity: number;

  /**
   * Property quantity
   *
   * @description
   * The quantity that applies at the renewal as Billing knows it now: the greater of the request
   * and the seats in use.
   *
   * @type {number}
   * @readonly
   */
  readonly quantity: number;

  /**
   * Property effectiveAt
   *
   * @description
   * The renewal, an ISO 8601 instant.
   *
   * @type {string}
   * @readonly
   */
  readonly effectiveAt: string;
  // #endregion
}

/**
 * Interface ScheduledPlanChange
 *
 * @description
 * A plan change scheduled for the end of the billing period.
 */
export interface ScheduledPlanChange {
  // #region Properties
  /**
   * Property plan
   *
   * @description
   * The plan the organization moves to.
   *
   * @type {string}
   * @readonly
   */
  readonly plan: string;

  /**
   * Property effectiveAt
   *
   * @description
   * When it takes effect, an ISO 8601 instant.
   *
   * @type {string}
   * @readonly
   */
  readonly effectiveAt: string;
  // #endregion
}

/**
 * Interface UpcomingInvoice
 *
 * @description
 * The next invoice Stripe will issue.
 */
export interface UpcomingInvoice {
  // #region Properties
  /**
   * Property totalMinorUnits
   *
   * @description
   * Expected total in the currency's smallest unit.
   *
   * @type {number}
   * @readonly
   */
  readonly totalMinorUnits: number;

  /**
   * Property currency
   *
   * @description
   * ISO 4217 currency code.
   *
   * @type {string}
   * @readonly
   */
  readonly currency: string;

  /**
   * Property issuesAt
   *
   * @description
   * When Stripe issues it, an ISO 8601 instant.
   *
   * @type {string}
   * @readonly
   */
  readonly issuesAt: string;

  /**
   * Property reason
   *
   * @description
   * `renewal`, `seat-adjustment`, or a later reason kept as its key.
   *
   * @type {string}
   * @readonly
   */
  readonly reason: string;
  // #endregion
}

/**
 * Interface PaymentMethod
 *
 * @description
 * A summary of the customer's default payment method; Cadenway never sees card numbers.
 */
export interface PaymentMethod {
  // #region Properties
  /**
   * Property type
   *
   * @description
   * `card`, `sepa-debit`, `other`, or a later type kept as its key.
   *
   * @type {string}
   * @readonly
   */
  readonly type: string;

  /**
   * Property brand
   *
   * @description
   * Card network as Stripe names it, or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly brand: string | null;

  /**
   * Property last4
   *
   * @description
   * Last four digits, or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly last4: string | null;
  // #endregion
}

/**
 * Interface BillingContact
 *
 * @description
 * The customer's billing details, edited in the Stripe Billing Portal.
 */
export interface BillingContact {
  // #region Properties
  /**
   * Property email
   *
   * @description
   * Address invoices are sent to, or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly email: string | null;

  /**
   * Property address
   *
   * @description
   * The name and the filled parts of the address, in order; empty when none is known.
   *
   * @type {readonly string[]}
   * @readonly
   */
  readonly address: readonly string[];

  /**
   * Property taxIds
   *
   * @description
   * Tax numbers as the owner entered them.
   *
   * @type {readonly string[]}
   * @readonly
   */
  readonly taxIds: readonly string[];
  // #endregion
}

/**
 * Interface SubscriptionDetails
 *
 * @description
 * The subscription as Organization › Billing shows and changes it, from
 * `GET /v1/billing/subscription/details`. A part Billing could not read from Stripe in time is
 * null and named in `partial`.
 */
export interface SubscriptionDetails {
  // #region Properties
  /**
   * Property plan
   *
   * @description
   * Committed plan key.
   *
   * @type {string}
   * @readonly
   */
  readonly plan: string;

  /**
   * Property status
   *
   * @description
   * Stripe status (`none`, `active`, `trialing`, `past-due`, `unpaid`, `paused`, `incomplete`) or a
   * later one kept as its key.
   *
   * @type {string}
   * @readonly
   */
  readonly status: string;

  /**
   * Property version
   *
   * @description
   * Version of the subscription record, sent back in `If-Match`.
   *
   * @type {number}
   * @readonly
   */
  readonly version: number;

  /**
   * Property seats
   *
   * @description
   * The seats.
   *
   * @type {SeatAllocation}
   * @readonly
   */
  readonly seats: SeatAllocation;

  /**
   * Property price
   *
   * @description
   * Price per seat of the paid subscription, or null.
   *
   * @type {PlanPrice | null}
   * @readonly
   */
  readonly price: PlanPrice | null;

  /**
   * Property renewsAt
   *
   * @description
   * End of the current billing period, or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly renewsAt: string | null;

  /**
   * Property scheduledSeatChange
   *
   * @description
   * The seat decrease scheduled for the renewal, or null.
   *
   * @type {ScheduledSeatChange | null}
   * @readonly
   */
  readonly scheduledSeatChange: ScheduledSeatChange | null;

  /**
   * Property scheduledPlanChange
   *
   * @description
   * The plan change scheduled for the renewal, or null.
   *
   * @type {ScheduledPlanChange | null}
   * @readonly
   */
  readonly scheduledPlanChange: ScheduledPlanChange | null;

  /**
   * Property upcomingInvoice
   *
   * @description
   * The next invoice, or null.
   *
   * @type {UpcomingInvoice | null}
   * @readonly
   */
  readonly upcomingInvoice: UpcomingInvoice | null;

  /**
   * Property paymentMethod
   *
   * @description
   * The default payment method, or null.
   *
   * @type {PaymentMethod | null}
   * @readonly
   */
  readonly paymentMethod: PaymentMethod | null;

  /**
   * Property billingContact
   *
   * @description
   * The billing details, or null.
   *
   * @type {BillingContact | null}
   * @readonly
   */
  readonly billingContact: BillingContact | null;

  /**
   * Property partial
   *
   * @description
   * Parts Billing could not read from Stripe in time (`price`, `billingPeriod`,
   * `upcomingInvoice`, `paymentMethod`, `billingContact`, or later parts).
   *
   * @type {readonly string[]}
   * @readonly
   */
  readonly partial: readonly string[];
  // #endregion
}

/**
 * Interface SeatChange
 *
 * @description
 * The seats Billing committed after `updateBillingSeats`.
 */
export interface SeatChange {
  // #region Properties
  /**
   * Property version
   *
   * @description
   * Version of the subscription record after the change.
   *
   * @type {number}
   * @readonly
   */
  readonly version: number;

  /**
   * Property seats
   *
   * @description
   * The seats after the change.
   *
   * @type {SeatAllocation}
   * @readonly
   */
  readonly seats: SeatAllocation;

  /**
   * Property scheduledSeatChange
   *
   * @description
   * The decrease now scheduled, or null.
   *
   * @type {ScheduledSeatChange | null}
   * @readonly
   */
  readonly scheduledSeatChange: ScheduledSeatChange | null;
  // #endregion
}

/**
 * Interface PlanChange
 *
 * @description
 * The scheduled plan change after a write, and the version it left.
 */
export interface PlanChange {
  // #region Properties
  /**
   * Property version
   *
   * @description
   * Version of the subscription record after the change, or null when the answer named none.
   *
   * @type {number | null}
   * @readonly
   */
  readonly version: number | null;

  /**
   * Property scheduledPlanChange
   *
   * @description
   * The plan change now scheduled, or null.
   *
   * @type {ScheduledPlanChange | null}
   * @readonly
   */
  readonly scheduledPlanChange: ScheduledPlanChange | null;
  // #endregion
}

/**
 * Interface SalesRequest
 *
 * @description
 * What the owner sends the sales team about the Enterprise plan; every member is optional.
 */
export interface SalesRequest {
  // #region Properties
  /**
   * Property teamSize
   *
   * @description
   * Expected number of members, or null.
   *
   * @type {number | null}
   * @readonly
   */
  readonly teamSize: number | null;

  /**
   * Property contactEmail
   *
   * @description
   * Address the sales team answers, or empty for the account's verified address.
   *
   * @type {string}
   * @readonly
   */
  readonly contactEmail: string;

  /**
   * Property message
   *
   * @description
   * Free text for the sales team, or empty.
   *
   * @type {string}
   * @readonly
   */
  readonly message: string;
  // #endregion
}
