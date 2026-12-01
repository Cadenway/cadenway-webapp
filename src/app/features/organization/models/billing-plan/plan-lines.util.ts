import { storageAmount } from '../subscription-details/billing-format.util';
import type { PlanLimits, PlanOffer } from './billing-plan.interface';

/**
 * Constant FEATURE_LINES
 *
 * @description
 * The copy of each feature key the catalog serves (`BillingPlanFeature`, `billing-plans.yaml`).
 * A key this release does not know is left out, as the contract asks.
 *
 * @type {Readonly<Record<string, string>>}
 */
const FEATURE_LINES: Readonly<Record<string, string>> = {
  'social-sign-in': $localize`:@@organization.billing.feature-social-sign-in:Google, GitHub, GitLab and email sign-in`,
  'all-views-and-documents': $localize`:@@organization.billing.feature-all-views:All eight views and documents`,
  'on-demand-seats': $localize`:@@organization.billing.feature-on-demand-seats:Seats on demand`,
  'unlimited-members': $localize`:@@organization.billing.feature-unlimited-members:Unlimited members, free guests`,
  'enforceable-two-step-verification': $localize`:@@organization.billing.feature-two-step:Enforceable two-step verification`,
  'oidc-sso': $localize`:@@organization.billing.feature-oidc-sso:OpenID Connect and Entra ID SSO`,
  'space-roles': $localize`:@@organization.billing.feature-space-roles:Roles per space, guests`,
  'email-support': $localize`:@@organization.billing.feature-email-support:Email support within 48 hours`,
  'saml-sso': $localize`:@@organization.billing.feature-saml-sso:SAML SSO`,
  'scim-provisioning': $localize`:@@organization.billing.feature-scim:SCIM provisioning`,
  'unlimited-audit-log': $localize`:@@organization.billing.feature-unlimited-audit:Unlimited audit log`,
  'siem-export': $localize`:@@organization.billing.feature-siem:SIEM export`,
  'uptime-sla': $localize`:@@organization.billing.feature-uptime:99.9% uptime commitment`,
  'migration-assistance': $localize`:@@organization.billing.feature-migration:Migration assistance`,
  'priority-support': $localize`:@@organization.billing.feature-priority-support:Priority support`,
};

/**
 * Constant FEATURE_PAIRS
 *
 * @description
 * Keys the plan card writes as one line when the plan lists both, as the contract's copy does
 * (`SSO SAML et provisionnement SCIM`, `Audit illimité et export SIEM`).
 *
 * @type {readonly (readonly [string, string, string])[]}
 */
const FEATURE_PAIRS: readonly (readonly [string, string, string])[] = [
  [
    'saml-sso',
    'scim-provisioning',
    $localize`:@@organization.billing.feature-saml-scim:SAML SSO and SCIM provisioning`,
  ],
  [
    'unlimited-audit-log',
    'siem-export',
    $localize`:@@organization.billing.feature-audit-siem:Unlimited audit log and SIEM export`,
  ],
];

/**
 * Function count
 *
 * @description
 * A count with the locale's grouping (`10,000`).
 *
 * @param {number} value - The count.
 * @param {string} locale - Locale of the page.
 * @returns {string} The formatted count.
 */
function count(value: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(value);
}

/**
 * Function retentionLine
 *
 * @description
 * The audit log line of a retention in days, in years when it is a whole number of them.
 *
 * @param {number} days - Retention in days.
 * @param {string} locale - Locale of the page.
 * @returns {string} The line.
 */
function retentionLine(days: number, locale: string): string {
  if (days % 365 === 0) {
    const years: number = days / 365;
    return years === 1
      ? $localize`:@@organization.billing.limit-audit-year:Audit log over 1 year`
      : $localize`:@@organization.billing.limit-audit-years:Audit log over ${count(years, locale)}:count: years`;
  }
  return $localize`:@@organization.billing.limit-audit-days:Audit log over ${count(days, locale)}:count: days`;
}

/**
 * Function limitLines
 *
 * @description
 * The lines of the published allowances a plan has a number for, in the card's order: members,
 * storage, API calls, automations and audit log.
 *
 * @param {PlanLimits} limits - The allowances.
 * @param {string} locale - Locale of the page.
 * @returns {string[]} The lines.
 */
function limitLines(limits: PlanLimits, locale: string): string[] {
  const lines: string[] = [];
  if (limits.seatLimit !== null) {
    lines.push(
      $localize`:@@organization.billing.limit-members:Up to ${count(limits.seatLimit, locale)}:count: members`,
    );
  }
  if (limits.storageByteLimit !== null) {
    const amount: string = storageAmount(
      limits.storageByteLimit,
      locale,
      $localize`:@@organization.billing.unit-gb:GB`,
      $localize`:@@organization.billing.unit-tb:TB`,
    );
    lines.push($localize`:@@organization.billing.limit-storage:${amount}:amount: of storage`);
  }
  if (limits.apiCallsPerMonth !== null) {
    lines.push(
      $localize`:@@organization.billing.limit-api:${count(limits.apiCallsPerMonth, locale)}:count: API calls per month`,
    );
  }
  if (limits.automationRunsPerMonth !== null) {
    lines.push(
      $localize`:@@organization.billing.limit-automations:${count(limits.automationRunsPerMonth, locale)}:count: automations per month`,
    );
  }
  if (limits.auditLogRetentionDays !== null) {
    lines.push(retentionLine(limits.auditLogRetentionDays, locale));
  }
  return lines;
}

/**
 * Function featureLines
 *
 * @description
 * The lines of a plan's feature keys, in their order; the pairs of `FEATURE_PAIRS` share one line
 * at the place of their first key, and unknown keys are left out.
 *
 * @param {readonly string[]} features - Feature keys.
 * @returns {string[]} The lines.
 */
function featureLines(features: readonly string[]): string[] {
  const keys: ReadonlySet<string> = new Set<string>(features);
  const lines: string[] = [];
  const done: Set<string> = new Set<string>();
  for (const key of features) {
    if (done.has(key)) continue;
    const pair: readonly [string, string, string] | undefined = FEATURE_PAIRS.find(
      ([first, second]: readonly [string, string, string]): boolean =>
        (first === key || second === key) && keys.has(first) && keys.has(second),
    );
    if (pair !== undefined) {
      lines.push(pair[2]);
      done.add(pair[0]).add(pair[1]);
      continue;
    }
    done.add(key);
    if (Object.hasOwn(FEATURE_LINES, key)) lines.push(FEATURE_LINES[key]);
  }
  return lines;
}

/**
 * Function planLines
 *
 * @description
 * The lines a plan card lists: its allowances, then its features. A plan lists only its own
 * features; it includes those of the smaller plans.
 *
 * @param {PlanOffer} offer - The plan.
 * @param {string} locale - Locale of the page.
 * @returns {string[]} The lines.
 */
export function planLines(offer: PlanOffer, locale: string): string[] {
  return [...limitLines(offer.limits, locale), ...featureLines(offer.features)];
}
