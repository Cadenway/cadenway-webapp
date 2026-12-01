import { describe, expect, it } from 'vitest';

import { formatMinorUnits, storageAmount } from '../subscription-details/billing-format.util';
import type { PlanOffer } from './billing-plan.interface';
import { planLines } from './plan-lines.util';

/**
 * Constant ENTERPRISE
 *
 * @description
 * The Enterprise plan of the catalog shown to Atelier Nord, with a key a later contract adds.
 *
 * @type {PlanOffer}
 */
const ENTERPRISE: PlanOffer = {
  plan: 'enterprise',
  availability: 'contact-sales',
  limits: {
    seatLimit: null,
    storageByteLimit: 1_000_000_000_000,
    apiCallsPerMonth: null,
    automationRunsPerMonth: null,
    auditLogRetentionDays: 730,
  },
  features: [
    'saml-sso',
    'scim-provisioning',
    'unlimited-audit-log',
    'siem-export',
    'later-feature',
    'priority-support',
  ],
  prices: [],
  defaultInterval: null,
};

describe('planLines', () => {
  it('lists the allowances, then the features, pairing the keys the card writes together', () => {
    expect(planLines(ENTERPRISE, 'en')).toEqual([
      '1 TB of storage',
      'Audit log over 2 years',
      'SAML SSO and SCIM provisioning',
      'Unlimited audit log and SIEM export',
      'Priority support',
    ]);
  });

  it('writes the Free allowances with the locale grouping', () => {
    expect(
      planLines(
        {
          ...ENTERPRISE,
          plan: 'free',
          limits: {
            seatLimit: 10,
            storageByteLimit: 5_000_000_000,
            apiCallsPerMonth: 10_000,
            automationRunsPerMonth: null,
            auditLogRetentionDays: 90,
          },
          features: ['saml-sso'],
        },
        'en',
      ),
    ).toEqual([
      'Up to 10 members',
      '5 GB of storage',
      '10,000 API calls per month',
      'Audit log over 90 days',
      'SAML SSO',
    ]);
  });
});

describe('billing formats', () => {
  it('formats amounts with the currency decimals only when needed', () => {
    expect(formatMinorUnits(500, 'EUR', 'en')).toBe('€5');
    expect(formatMinorUnits(3550, 'EUR', 'en')).toBe('€35.50');
    expect(formatMinorUnits(500, 'JPY', 'en')).toBe('¥500');
  });

  it('writes storage in gigabytes, or terabytes from 1,000 GB', () => {
    expect(storageAmount(92_400_000_000, 'en', 'GB', 'TB')).toBe('92.4 GB');
    expect(storageAmount(1_000_000_000_000, 'en', 'GB', 'TB')).toBe('1 TB');
  });
});
