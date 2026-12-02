import type { BillingUsage } from '@cadenway/api-client';
import { describe, expect, it } from 'vitest';

import { toMonthlyUsage } from './billing-usage.adapter';

/**
 * Constant ENTERPRISE
 *
 * @description
 * The contract's Enterprise example, counted since mid-month.
 *
 * @type {BillingUsage}
 */
const ENTERPRISE: BillingUsage = {
  period: { start: '2026-12-01T00:00:00Z', end: '2027-01-01T00:00:00Z' },
  apiCalls: {
    used: 912_400,
    allowance: { kind: 'contract' },
    measuredSince: '2026-12-14T09:30:00Z',
  },
  automationRuns: {
    used: 18_320,
    allowance: { kind: 'contract' },
    measuredSince: '2026-12-14T09:30:00Z',
  },
};

describe('toMonthlyUsage', () => {
  it('keeps the mockup counters with their limits', () => {
    expect(
      toMonthlyUsage({
        period: { start: '2026-11-01T00:00:00Z', end: '2026-12-01T00:00:00Z' },
        apiCalls: {
          used: 412_000,
          allowance: { kind: 'limited', limit: 500_000 },
          measuredSince: '2026-11-01T00:00:00Z',
        },
        automationRuns: {
          used: 8214,
          allowance: { kind: 'unlimited' },
          measuredSince: '2026-11-01T00:00:00Z',
        },
      }),
    ).toEqual({
      periodStart: Date.parse('2026-11-01T00:00:00Z'),
      periodEnd: Date.parse('2026-12-01T00:00:00Z'),
      apiCalls: {
        used: 412_000,
        allowance: { kind: 'limited', limit: 500_000 },
        measuredSince: Date.parse('2026-11-01T00:00:00Z'),
      },
      automationRuns: {
        used: 8214,
        allowance: { kind: 'unlimited' },
        measuredSince: Date.parse('2026-11-01T00:00:00Z'),
      },
    });
  });

  it('keeps a contract allowance and a later start of measure', () => {
    const usage: ReturnType<typeof toMonthlyUsage> = toMonthlyUsage(ENTERPRISE);

    expect(usage.apiCalls.allowance).toEqual({ kind: 'contract' });
    expect(usage.apiCalls.measuredSince).toBe(Date.parse('2026-12-14T09:30:00Z'));
  });

  it('refuses an answer the page cannot compute with', () => {
    expect(() =>
      toMonthlyUsage({ ...ENTERPRISE, period: { start: 'soon', end: '2027-01-01T00:00:00Z' } }),
    ).toThrow('Invalid billing usage instant.');
    expect(() =>
      toMonthlyUsage({
        ...ENTERPRISE,
        period: { start: '2027-01-01T00:00:00Z', end: '2026-12-01T00:00:00Z' },
      }),
    ).toThrow('Invalid billing usage period.');
    expect(() =>
      toMonthlyUsage({ ...ENTERPRISE, apiCalls: { ...ENTERPRISE.apiCalls, used: -1 } }),
    ).toThrow('Invalid billing usage count.');
    expect(() =>
      toMonthlyUsage({
        ...ENTERPRISE,
        apiCalls: { ...ENTERPRISE.apiCalls, allowance: { kind: 'limited', limit: 0 } },
      }),
    ).toThrow('Invalid billing usage limit.');
    expect(() =>
      toMonthlyUsage({
        ...ENTERPRISE,
        apiCalls: {
          ...ENTERPRISE.apiCalls,
          allowance: { kind: 'metered' } as unknown as BillingUsage['apiCalls']['allowance'],
        },
      }),
    ).toThrow('Unknown billing usage allowance.');
  });
});
