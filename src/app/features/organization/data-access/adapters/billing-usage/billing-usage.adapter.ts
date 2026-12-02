import type { BillingAllowance, BillingMonthlyUsage, BillingUsage } from '@cadenway/api-client';

import type {
  MonthlyCounter,
  MonthlyUsage,
  UsageAllowance,
} from '../../../models/billing-usage/billing-usage.interface';

/**
 * Function instant
 *
 * @description
 * Reads an ISO 8601 instant of the answer.
 *
 * @param {string} value - The instant.
 * @returns {number} Epoch milliseconds.
 * @throws {Error} When the value is not a date-time.
 */
function instant(value: string): number {
  const parsed: number = Date.parse(value);
  if (Number.isNaN(parsed)) throw new Error('Invalid billing usage instant.');
  return parsed;
}

/**
 * Function toAllowance
 *
 * @description
 * Keeps the allowance's kind and, when limited, its positive limit.
 *
 * @param {BillingAllowance} allowance - The allowance read.
 * @returns {UsageAllowance} The allowance.
 * @throws {Error} When the kind is none the contract names, or a limit is not positive.
 */
function toAllowance(allowance: BillingAllowance): UsageAllowance {
  switch (allowance.kind) {
    case 'limited':
      if (!Number.isSafeInteger(allowance.limit) || allowance.limit < 1) {
        throw new Error('Invalid billing usage limit.');
      }
      return { kind: 'limited', limit: allowance.limit };
    case 'unlimited':
      return { kind: 'unlimited' };
    case 'contract':
      return { kind: 'contract' };
    default:
      throw new Error('Unknown billing usage allowance.');
  }
}

/**
 * Function toCounter
 *
 * @description
 * Keeps a counter's count, allowance and start of measure.
 *
 * @param {BillingMonthlyUsage} counter - The counter read.
 * @returns {MonthlyCounter} The counter.
 * @throws {Error} When the count is not a non-negative integer.
 */
function toCounter(counter: BillingMonthlyUsage): MonthlyCounter {
  if (!Number.isSafeInteger(counter.used) || counter.used < 0) {
    throw new Error('Invalid billing usage count.');
  }
  return {
    used: counter.used,
    allowance: toAllowance(counter.allowance),
    measuredSince: instant(counter.measuredSince),
  };
}

/**
 * Function toMonthlyUsage
 *
 * @description
 * Maps `GET /v1/billing/usage` to the monthly counters shown, validating what the page computes
 * with: an answer it cannot read fails like any failed read rather than showing wrong figures.
 *
 * @param {BillingUsage} usage - The answer.
 * @returns {MonthlyUsage} The counters.
 * @throws {Error} When the period is empty or a counter does not follow the contract.
 */
export function toMonthlyUsage(usage: BillingUsage): MonthlyUsage {
  const periodStart: number = instant(usage.period.start);
  const periodEnd: number = instant(usage.period.end);
  if (periodEnd <= periodStart) throw new Error('Invalid billing usage period.');
  return {
    periodStart,
    periodEnd,
    apiCalls: toCounter(usage.apiCalls),
    automationRuns: toCounter(usage.automationRuns),
  };
}
