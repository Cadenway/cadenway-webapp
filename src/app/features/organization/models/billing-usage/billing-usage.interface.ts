/**
 * Type UsageAllowance
 *
 * @description
 * Monthly allowance of the current plan for one counter: `limited` with the catalog's number,
 * `unlimited` (the Free plan's automation runs) or `contract` (Enterprise, whose allowance the
 * contract sets and Billing does not hold).
 *
 * @type {{ readonly kind: 'limited'; readonly limit: number } | { readonly kind: 'unlimited' } | { readonly kind: 'contract' }}
 */
export type UsageAllowance =
  | { readonly kind: 'limited'; readonly limit: number }
  | { readonly kind: 'unlimited' }
  | { readonly kind: 'contract' };

/**
 * Interface MonthlyCounter
 *
 * @description
 * One counter of the current UTC calendar month with the plan's allowance for it.
 */
export interface MonthlyCounter {
  // #region Properties
  /**
   * Property used
   *
   * @description
   * Units counted in the month since `measuredSince`; a lower bound of the real count.
   *
   * @type {number}
   * @readonly
   */
  readonly used: number;

  /**
   * Property allowance
   *
   * @description
   * Allowance of the current plan.
   *
   * @type {UsageAllowance}
   * @readonly
   */
  readonly allowance: UsageAllowance;

  /**
   * Property measuredSince
   *
   * @description
   * When Billing started counting, in epoch milliseconds; after the period's start, `used`
   * leaves out the units before it.
   *
   * @type {number}
   * @readonly
   */
  readonly measuredSince: number;
  // #endregion
}

/**
 * Interface MonthlyUsage
 *
 * @description
 * The organization's monthly counters (`GET /v1/billing/usage`): its API calls and automation
 * runs over the current UTC calendar month `[periodStart, periodEnd)`.
 */
export interface MonthlyUsage {
  // #region Properties
  /**
   * Property periodStart
   *
   * @description
   * First instant of the month (midnight UTC on its first day), in epoch milliseconds.
   *
   * @type {number}
   * @readonly
   */
  readonly periodStart: number;

  /**
   * Property periodEnd
   *
   * @description
   * First instant of the next month, excluded, in epoch milliseconds.
   *
   * @type {number}
   * @readonly
   */
  readonly periodEnd: number;

  /**
   * Property apiCalls
   *
   * @description
   * Public API calls authenticated by a personal API token.
   *
   * @type {MonthlyCounter}
   * @readonly
   */
  readonly apiCalls: MonthlyCounter;

  /**
   * Property automationRuns
   *
   * @description
   * Successful automation executions.
   *
   * @type {MonthlyCounter}
   * @readonly
   */
  readonly automationRuns: MonthlyCounter;
  // #endregion
}
