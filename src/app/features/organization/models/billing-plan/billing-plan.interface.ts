/**
 * Interface PlanPrice
 *
 * @description
 * A recurring price per seat of a plan, as Billing reads it from Stripe.
 */
export interface PlanPrice {
  // #region Properties
  /**
   * Property interval
   *
   * @description
   * Recurrence: `month`, `year`, or a later interval kept as its key.
   *
   * @type {string}
   * @readonly
   */
  readonly interval: string;

  /**
   * Property unitAmountMinorUnits
   *
   * @description
   * Amount per seat for one interval, in the currency's smallest unit.
   *
   * @type {number}
   * @readonly
   */
  readonly unitAmountMinorUnits: number;

  /**
   * Property monthlyUnitAmountMinorUnits
   *
   * @description
   * Amount per seat and per month, in the currency's smallest unit, for display.
   *
   * @type {number}
   * @readonly
   */
  readonly monthlyUnitAmountMinorUnits: number;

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
   * Property taxBehavior
   *
   * @description
   * `exclusive`, `inclusive`, `unspecified`, or a later value kept as its key.
   *
   * @type {string}
   * @readonly
   */
  readonly taxBehavior: string;
  // #endregion
}

/**
 * Interface PlanLimits
 *
 * @description
 * Published allowances of a plan; null where the plan publishes no number.
 */
export interface PlanLimits {
  // #region Properties
  /**
   * Property seatLimit
   *
   * @description
   * Seats of the plan, or null when bought on demand or set by contract.
   *
   * @type {number | null}
   * @readonly
   */
  readonly seatLimit: number | null;

  /**
   * Property storageByteLimit
   *
   * @description
   * Storage allowance in decimal bytes, or null.
   *
   * @type {number | null}
   * @readonly
   */
  readonly storageByteLimit: number | null;

  /**
   * Property apiCallsPerMonth
   *
   * @description
   * Public API calls included per month, or null.
   *
   * @type {number | null}
   * @readonly
   */
  readonly apiCallsPerMonth: number | null;

  /**
   * Property automationRunsPerMonth
   *
   * @description
   * Automation runs included per month, or null.
   *
   * @type {number | null}
   * @readonly
   */
  readonly automationRunsPerMonth: number | null;

  /**
   * Property auditLogRetentionDays
   *
   * @description
   * Days the audit log keeps an entry, or null.
   *
   * @type {number | null}
   * @readonly
   */
  readonly auditLogRetentionDays: number | null;
  // #endregion
}

/**
 * Interface PlanOffer
 *
 * @description
 * One plan of the catalog of `GET /v1/billing/plans`: how it is obtained, its allowances, its
 * feature keys and its prices.
 */
export interface PlanOffer {
  // #region Properties
  /**
   * Property plan
   *
   * @description
   * Plan key: `free`, `team`, `enterprise`, or a later plan.
   *
   * @type {string}
   * @readonly
   */
  readonly plan: string;

  /**
   * Property availability
   *
   * @description
   * `included`, `self-service`, `contact-sales`, or a later value kept as its key.
   *
   * @type {string}
   * @readonly
   */
  readonly availability: string;

  /**
   * Property limits
   *
   * @description
   * Published allowances.
   *
   * @type {PlanLimits}
   * @readonly
   */
  readonly limits: PlanLimits;

  /**
   * Property features
   *
   * @description
   * Feature keys, in the order the card lists them; unknown keys included.
   *
   * @type {readonly string[]}
   * @readonly
   */
  readonly features: readonly string[];

  /**
   * Property prices
   *
   * @description
   * Prices per seat, one per interval; empty for an included or quoted plan.
   *
   * @type {readonly PlanPrice[]}
   * @readonly
   */
  readonly prices: readonly PlanPrice[];

  /**
   * Property defaultInterval
   *
   * @description
   * Interval Checkout uses when none is named, or null when the plan has no Checkout.
   *
   * @type {string | null}
   * @readonly
   */
  readonly defaultInterval: string | null;
  // #endregion
}
