import { HttpErrorResponse, HttpHeaders, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import {
  BillingService,
  type BillingPlanCatalog,
  type BillingSubscriptionDetails,
} from '@cadenway/api-client';
import { NEVER, of } from 'rxjs';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import type { PlanOffer } from '../../../models/billing-plan/billing-plan.interface';
import type { MonthlyUsage } from '../../../models/billing-usage/billing-usage.interface';
import type { SubscriptionDetails } from '../../../models/subscription-details/subscription-details.interface';
import { BillingApi, retryAfterSeconds } from './billing-api.service';

/**
 * Constant TEAM_DETAILS
 *
 * @description
 * Atelier Nord on the annual Team plan, 18 of 25 seats (`AtelierNordTeamDetails`).
 *
 * @type {BillingSubscriptionDetails}
 */
const TEAM_DETAILS: BillingSubscriptionDetails = {
  plan: 'team',
  status: 'active',
  version: 7,
  seats: { used: 18, limit: 25, quantity: 25 },
  price: {
    interval: 'year',
    unitAmountMinorUnits: 6000,
    monthlyUnitAmountMinorUnits: 500,
    currency: 'EUR',
    taxBehavior: 'exclusive',
  },
  billingPeriod: { start: '2026-03-01T00:00:00Z', end: '2027-03-01T00:00:00Z' },
  scheduledSeatChange: null,
  scheduledPlanChange: null,
  upcomingInvoice: {
    totalMinorUnits: 3500,
    currency: 'EUR',
    issuesAt: '2026-12-01T00:00:00Z',
    reason: 'seat-adjustment',
  },
  paymentMethod: { type: 'card', brand: 'visa', last4: '4242', expiryMonth: 8, expiryYear: 2028 },
  billingContact: {
    name: 'Atelier Nord',
    email: 'compta@ateliernord.fr',
    address: {
      line1: '12 rue Esquermoise',
      line2: null,
      postalCode: '59000',
      city: 'Lille',
      state: null,
      country: 'FR',
    },
    taxIds: [{ type: 'eu_vat', value: 'FR40123456789' }],
  },
  partial: [],
};

/**
 * Constant CATALOG
 *
 * @description
 * The Team plan of the catalog shown to Atelier Nord (`AtelierNordCatalog`).
 *
 * @type {BillingPlanCatalog}
 */
const CATALOG: BillingPlanCatalog = {
  plans: [
    {
      plan: 'team',
      availability: 'self-service',
      limits: {
        seatLimit: null,
        storageByteLimit: 100_000_000_000,
        apiCallsPerMonth: 500_000,
        automationRunsPerMonth: 10_000,
        auditLogRetentionDays: 365,
      },
      features: ['on-demand-seats'],
      prices: [
        {
          interval: 'year',
          unitAmountMinorUnits: 6000,
          monthlyUnitAmountMinorUnits: 500,
          currency: 'EUR',
          taxBehavior: 'exclusive',
        },
      ],
      defaultCheckoutInterval: 'year',
    },
  ],
};

/**
 * Constant WITH_KEY
 *
 * @description
 * The headers of a change made from version 7 with key `key-1`.
 *
 * @type {{ 'If-Match': string; 'Idempotency-Key': string }}
 */
const WITH_KEY: { 'If-Match': string; 'Idempotency-Key': string } = {
  'If-Match': '"7"',
  'Idempotency-Key': 'key-1',
};

describe('BillingApi', () => {
  let billing: Record<string, Mock>;

  beforeEach(() => {
    billing = {
      listBillingInvoices: vi.fn(() => of({ items: [], nextCursor: null })),
      startBillingCheckout: vi.fn(() =>
        of({ url: 'https://checkout.stripe.com/c/pay/cs_test_nord' }),
      ),
      listBillingPlans: vi.fn(() => of(CATALOG)),
      getBillingSubscriptionDetails: vi.fn(() => of(TEAM_DETAILS)),
      updateBillingSeats: vi.fn(() =>
        of({ version: 8, seats: { used: 18, limit: 27, quantity: 27 }, scheduledSeatChange: null }),
      ),
      cancelBillingSeatChange: vi.fn(() =>
        of(new HttpResponse<void>({ status: 204, headers: new HttpHeaders({ ETag: '"9"' }) })),
      ),
      scheduleBillingPlanChange: vi.fn(() =>
        of({
          version: 8,
          scheduledPlanChange: { plan: 'free', effectiveAt: '2027-03-01T00:00:00Z' },
        }),
      ),
      cancelBillingPlanChange: vi.fn(() => of(new HttpResponse<void>({ status: 204 }))),
      openBillingPortal: vi.fn(() =>
        of({ url: 'https://billing.stripe.com/p/session/test_YWNjdF8xTm9yZA' }),
      ),
      submitBillingSalesRequest: vi.fn(() =>
        of({ id: '019a7005-6f7a-7b8c-9d0e-1f2a3b4c5d60', submittedAt: '2026-11-24T10:15:00Z' }),
      ),
    };
    TestBed.configureTestingModule({ providers: [{ provide: BillingService, useValue: billing }] });
  });

  it('reads the first page without a cursor and a later page with its cursor', async () => {
    const api: BillingApi = TestBed.inject(BillingApi);

    await api.invoices(null, 10);
    await api.invoices('c2', 10);

    expect(billing['listBillingInvoices']).toHaveBeenNthCalledWith(1, { limit: 10 });
    expect(billing['listBillingInvoices']).toHaveBeenNthCalledWith(2, { cursor: 'c2', limit: 10 });
  });

  it('gives a read up when its signal aborts', async () => {
    billing['listBillingInvoices'].mockReturnValue(NEVER);
    const controller: AbortController = new AbortController();
    const read: Promise<unknown> = TestBed.inject(BillingApi).invoices(null, 10, controller.signal);

    controller.abort();

    await expect(read).rejects.toThrow();
  });

  it('reads the monthly counters as display models', async () => {
    billing['getBillingUsage'] = vi.fn(() =>
      of({
        period: { start: '2026-11-01T00:00:00Z', end: '2026-12-01T00:00:00Z' },
        apiCalls: {
          used: 412_000,
          allowance: { kind: 'limited', limit: 500_000 },
          measuredSince: '2026-11-01T00:00:00Z',
        },
        automationRuns: {
          used: 8214,
          allowance: { kind: 'limited', limit: 10_000 },
          measuredSince: '2026-11-01T00:00:00Z',
        },
      }),
    );

    const usage: MonthlyUsage = await TestBed.inject(BillingApi).usage();

    expect(billing['getBillingUsage']).toHaveBeenCalledWith();
    expect(usage.periodEnd).toBe(Date.parse('2026-12-01T00:00:00Z'));
    expect(usage.apiCalls).toEqual({
      used: 412_000,
      allowance: { kind: 'limited', limit: 500_000 },
      measuredSince: Date.parse('2026-11-01T00:00:00Z'),
    });
    expect(usage.automationRuns.used).toBe(8214);
  });

  it('starts the Team checkout with its idempotency key and the interval chosen', async () => {
    const api: BillingApi = TestBed.inject(BillingApi);
    const url: string = await api.checkout('key-1', null);
    await api.checkout('key-2', 'month');

    expect(url).toBe('https://checkout.stripe.com/c/pay/cs_test_nord');
    expect(billing['startBillingCheckout']).toHaveBeenNthCalledWith(
      1,
      { plan: 'team' },
      { headers: { 'Idempotency-Key': 'key-1' } },
    );
    expect(billing['startBillingCheckout']).toHaveBeenNthCalledWith(
      2,
      { plan: 'team', interval: 'month' },
      { headers: { 'Idempotency-Key': 'key-2' } },
    );
  });

  it('refuses a checkout address that is not HTTPS', async () => {
    billing['startBillingCheckout'].mockReturnValue(of({ url: 'javascript:alert(1)' }));

    await expect(TestBed.inject(BillingApi).checkout('key-1', null)).rejects.toThrow();
  });

  it('maps the plan catalog with its prices', async () => {
    const plans: PlanOffer[] = await TestBed.inject(BillingApi).plans();

    expect(plans).toEqual([
      {
        plan: 'team',
        availability: 'self-service',
        limits: CATALOG.plans[0].limits,
        features: ['on-demand-seats'],
        prices: CATALOG.plans[0].prices,
        defaultInterval: 'year',
      },
    ]);
  });

  it('maps the subscription details with the renewal and the billing details', async () => {
    const details: SubscriptionDetails = await TestBed.inject(BillingApi).details();

    expect(details).toMatchObject({
      plan: 'team',
      version: 7,
      renewsAt: '2027-03-01T00:00:00Z',
      paymentMethod: { type: 'card', brand: 'visa', last4: '4242' },
      billingContact: {
        email: 'compta@ateliernord.fr',
        address: ['Atelier Nord', '12 rue Esquermoise', '59000 Lille', 'FR'],
        taxIds: ['FR40123456789'],
      },
      partial: [],
    });
  });

  it('sends the seats with If-Match and the idempotency key', async () => {
    const change: unknown = await TestBed.inject(BillingApi).updateSeats(27, 7, 'key-1');

    expect(billing['updateBillingSeats']).toHaveBeenCalledWith(
      { quantity: 27 },
      { headers: WITH_KEY },
    );
    expect(change).toEqual({
      version: 8,
      seats: { used: 18, limit: 27, quantity: 27 },
      scheduledSeatChange: null,
    });
  });

  it('reads the version of a cancelled change from its ETag, or none', async () => {
    const api: BillingApi = TestBed.inject(BillingApi);

    await expect(api.cancelSeatChange(7, 'key-1')).resolves.toBe(9);
    await expect(api.cancelDowngrade(7, 'key-1')).resolves.toEqual({
      version: null,
      scheduledPlanChange: null,
    });
    expect(billing['cancelBillingSeatChange']).toHaveBeenCalledWith({
      headers: WITH_KEY,
      observe: 'response',
    });
  });

  it('schedules the return to Free', async () => {
    await expect(TestBed.inject(BillingApi).scheduleDowngrade(7, 'key-1')).resolves.toEqual({
      version: 8,
      scheduledPlanChange: { plan: 'free', effectiveAt: '2027-03-01T00:00:00Z' },
    });
    expect(billing['scheduleBillingPlanChange']).toHaveBeenCalledWith(
      { plan: 'free' },
      { headers: WITH_KEY },
    );
  });

  it('opens the portal with a valid return path only, and refuses an address that is not HTTPS', async () => {
    const api: BillingApi = TestBed.inject(BillingApi);

    await api.portal('payment-method-update', '/fr/atelier-nord/organization/billing');
    await api.portal('overview', '//evil.example/billing');

    expect(billing['openBillingPortal']).toHaveBeenNthCalledWith(1, {
      flow: 'payment-method-update',
      returnPath: '/fr/atelier-nord/organization/billing',
    });
    expect(billing['openBillingPortal']).toHaveBeenNthCalledWith(2, { flow: 'overview' });
    billing['openBillingPortal'].mockReturnValue(of({ url: 'http://billing.stripe.com/p' }));
    await expect(api.portal('overview', null)).rejects.toThrow();
  });

  it('sends only the filled members of a sales request', async () => {
    const api: BillingApi = TestBed.inject(BillingApi);

    await api.salesRequest({ teamSize: null, contactEmail: '  ', message: '' }, 'key-1');
    await api.salesRequest(
      { teamSize: 200, contactEmail: 'compta@ateliernord.fr', message: ' Hello ' },
      'key-2',
    );

    expect(billing['submitBillingSalesRequest']).toHaveBeenNthCalledWith(
      1,
      { plan: 'enterprise' },
      { headers: { 'Idempotency-Key': 'key-1' } },
    );
    expect(billing['submitBillingSalesRequest']).toHaveBeenNthCalledWith(
      2,
      {
        plan: 'enterprise',
        teamSize: 200,
        message: 'Hello',
        contactEmail: 'compta@ateliernord.fr',
      },
      { headers: { 'Idempotency-Key': 'key-2' } },
    );
  });

  it('reads Retry-After in seconds and ignores an HTTP date', () => {
    expect(
      retryAfterSeconds(
        new HttpErrorResponse({ status: 503, headers: new HttpHeaders({ 'Retry-After': '30' }) }),
      ),
    ).toBe(30);
    expect(
      retryAfterSeconds(
        new HttpErrorResponse({
          status: 503,
          headers: new HttpHeaders({ 'Retry-After': 'Wed, 21 Oct 2026 07:28:00 GMT' }),
        }),
      ),
    ).toBeNull();
    expect(retryAfterSeconds(new Error('offline'))).toBeNull();
  });
});
