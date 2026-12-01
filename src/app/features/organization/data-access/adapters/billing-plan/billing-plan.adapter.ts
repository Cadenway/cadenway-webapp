import type {
  BillingPlanCatalog,
  BillingPlanLimits,
  BillingPlanOffer,
  BillingPrice,
} from '@cadenway/api-client';

import type {
  PlanLimits,
  PlanOffer,
  PlanPrice,
} from '../../../models/billing-plan/billing-plan.interface';

/**
 * Function toPlanPrice
 *
 * @description
 * Maps a recurring price per seat of the API.
 *
 * @param {BillingPrice} price - Price of the catalog or of the subscription.
 * @returns {PlanPrice} The price.
 */
export function toPlanPrice(price: BillingPrice): PlanPrice {
  return {
    interval: price.interval,
    unitAmountMinorUnits: price.unitAmountMinorUnits,
    monthlyUnitAmountMinorUnits: price.monthlyUnitAmountMinorUnits,
    currency: price.currency,
    taxBehavior: price.taxBehavior,
  };
}

/**
 * Function toPlanLimits
 *
 * @description
 * Maps the published allowances of a plan.
 *
 * @param {BillingPlanLimits} limits - Allowances of the catalog.
 * @returns {PlanLimits} The allowances.
 */
function toPlanLimits(limits: BillingPlanLimits): PlanLimits {
  return {
    seatLimit: limits.seatLimit,
    storageByteLimit: limits.storageByteLimit,
    apiCallsPerMonth: limits.apiCallsPerMonth,
    automationRunsPerMonth: limits.automationRunsPerMonth,
    auditLogRetentionDays: limits.auditLogRetentionDays,
  };
}

/**
 * Function toPlanOffer
 *
 * @description
 * Maps one plan of the catalog.
 *
 * @param {BillingPlanOffer} offer - Plan of `GET /v1/billing/plans`.
 * @returns {PlanOffer} The plan.
 */
function toPlanOffer(offer: BillingPlanOffer): PlanOffer {
  return {
    plan: offer.plan,
    availability: offer.availability,
    limits: toPlanLimits(offer.limits),
    features: [...offer.features],
    prices: offer.prices.map(toPlanPrice),
    defaultInterval: offer.defaultCheckoutInterval,
  };
}

/**
 * Function toPlanOffers
 *
 * @description
 * Maps the plan catalog, from the smallest plan to the largest, as Billing orders it.
 *
 * @param {BillingPlanCatalog} catalog - Answer of `GET /v1/billing/plans`.
 * @returns {PlanOffer[]} The plans.
 */
export function toPlanOffers(catalog: BillingPlanCatalog): PlanOffer[] {
  return catalog.plans.map(toPlanOffer);
}
