import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Component, signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withErrorBoundaries } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { CwToastService } from '@cadenway/ui/components/toast';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { RuntimeConfigStore } from '@core/config';
import { RouteErrorBoundary } from '@features/errors/ui/components/route-error-boundary/route-error-boundary.component';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceOrganization,
} from '@features/workspace/ports/workspace-context';

import { BillingApi } from '../../../data-access/services/billing-api/billing-api.service';
import type { PlanOffer } from '../../../models/billing-plan/billing-plan.interface';
import type { InvoicePage, OrganizationInvoice } from '../../../models/invoice/invoice.interface';
import type { OrganizationSubscription } from '../../../models/organization-subscription/organization-subscription.interface';
import type { SubscriptionDetails } from '../../../models/subscription-details/subscription-details.interface';
import { CHECKOUT_CONFIRM_DELAYS_MS } from '../../../state/billing-checkout/checkout-confirm-delays.token';
import { CHECKOUT_KEY_STORAGE } from '../../../state/billing-checkout/checkout-key.storage';
import { CHECKOUT_REDIRECT } from '../../../state/billing-checkout/checkout-redirect.token';
import { PAYMENT_PENDING_STORAGE } from '../../../state/billing-checkout/payment-pending.storage';
import { SubscriptionStore } from '../../../state/subscription/subscription.store';
import { BillingPage } from './billing-page.component';

/**
 * Constant TEAM
 *
 * @description
 * Atelier Nord on the Team plan, 18 of 25 seats.
 *
 * @type {OrganizationSubscription}
 */
const TEAM: OrganizationSubscription = {
  plan: 'team',
  seatsUsed: 18,
  seatsLimit: 25,
  storageUsedBytes: 92_400_000_000,
  storageLimitBytes: 100_000_000_000,
  guestCount: 4,
};

/**
 * Constant FREE
 *
 * @description
 * Atelier Nord on the Free plan, 3 of 5 seats.
 *
 * @type {OrganizationSubscription}
 */
const FREE: OrganizationSubscription = {
  plan: 'free',
  seatsUsed: 3,
  seatsLimit: 5,
  storageUsedBytes: 120_000_000,
  storageLimitBytes: 2_000_000_000,
  guestCount: 1,
};

/**
 * Constant TEAM_DETAILS
 *
 * @description
 * Atelier Nord on the annual Team plan, 18 of 25 seats (`AtelierNordTeamDetails`).
 *
 * @type {SubscriptionDetails}
 */
const TEAM_DETAILS: SubscriptionDetails = {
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
  renewsAt: '2027-03-01T00:00:00Z',
  scheduledSeatChange: null,
  scheduledPlanChange: null,
  upcomingInvoice: {
    totalMinorUnits: 3500,
    currency: 'EUR',
    issuesAt: '2026-12-01T00:00:00Z',
    reason: 'seat-adjustment',
  },
  paymentMethod: { type: 'card', brand: 'visa', last4: '4242' },
  billingContact: {
    email: 'compta@ateliernord.fr',
    address: ['Atelier Nord', '12 rue Esquermoise', '59000 Lille', 'FR'],
    taxIds: ['FR40123456789'],
  },
  partial: [],
};

/**
 * Constant FREE_DETAILS
 *
 * @description
 * Atelier Nord on the Free plan, before any paid subscription (`AtelierNordFreeDetails`).
 *
 * @type {SubscriptionDetails}
 */
const FREE_DETAILS: SubscriptionDetails = {
  plan: 'free',
  status: 'none',
  version: 0,
  seats: { used: 3, limit: 10, quantity: null },
  price: null,
  renewsAt: null,
  scheduledSeatChange: null,
  scheduledPlanChange: null,
  upcomingInvoice: null,
  paymentMethod: null,
  billingContact: null,
  partial: [],
};

/**
 * Constant CATALOG
 *
 * @description
 * The plans shown to Atelier Nord (`AtelierNordCatalog`).
 *
 * @type {PlanOffer[]}
 */
const CATALOG: PlanOffer[] = [
  {
    plan: 'free',
    availability: 'included',
    limits: {
      seatLimit: 10,
      storageByteLimit: 5_000_000_000,
      apiCallsPerMonth: 10_000,
      automationRunsPerMonth: null,
      auditLogRetentionDays: 90,
    },
    features: ['social-sign-in', 'all-views-and-documents'],
    prices: [],
    defaultInterval: null,
  },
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
    features: ['on-demand-seats', 'enforceable-two-step-verification'],
    prices: [
      {
        interval: 'month',
        unitAmountMinorUnits: 600,
        monthlyUnitAmountMinorUnits: 600,
        currency: 'EUR',
        taxBehavior: 'exclusive',
      },
      {
        interval: 'year',
        unitAmountMinorUnits: 6000,
        monthlyUnitAmountMinorUnits: 500,
        currency: 'EUR',
        taxBehavior: 'exclusive',
      },
    ],
    defaultInterval: 'year',
  },
  {
    plan: 'enterprise',
    availability: 'contact-sales',
    limits: {
      seatLimit: null,
      storageByteLimit: 1_000_000_000_000,
      apiCallsPerMonth: null,
      automationRunsPerMonth: null,
      auditLogRetentionDays: null,
    },
    features: ['saml-sso', 'scim-provisioning', 'priority-support'],
    prices: [],
    defaultInterval: null,
  },
];

/**
 * Constant PORTAL_URL
 *
 * @description
 * A Stripe test Billing Portal address; the spec's redirect never opens it.
 *
 * @type {string}
 */
const PORTAL_URL: string = 'https://billing.stripe.com/p/session/test_nord';

/**
 * Constant CHECKOUT_URL
 *
 * @description
 * A Stripe test Checkout address; the spec's redirect never opens it.
 *
 * @type {string}
 */
const CHECKOUT_URL: string = 'https://checkout.stripe.com/c/pay/cs_test_nord';

/**
 * Function invoice
 *
 * @description
 * A paid invoice of Atelier Nord.
 *
 * @param {string} number - Invoice number.
 * @param {string | null} pdfUrl - PDF address.
 * @returns {OrganizationInvoice} The invoice.
 */
function invoice(number: string, pdfUrl: string | null = null): OrganizationInvoice {
  return {
    number,
    periodStart: '2026-11-01T00:00:00Z',
    periodEnd: '2026-12-01T00:00:00Z',
    totalMinorUnits: 125_000,
    currency: 'EUR',
    status: 'paid',
    pdfUrl,
  };
}

/**
 * Constant FIRST_PAGE
 *
 * @description
 * Atelier Nord's newest invoices, with a next page.
 *
 * @type {InvoicePage}
 */
const FIRST_PAGE: InvoicePage = {
  items: [
    invoice('FAC-2026-0011', 'https://pay.stripe.com/invoice/fac-2026-0011/pdf'),
    { ...invoice('FAC-2026-0010'), status: 'open' },
  ],
  nextCursor: 'c2',
};

/**
 * Component OtherSection
 *
 * @description
 * Another settings section to leave the page for.
 */
@Component({ selector: 'cw-other-section', template: '<p>Members</p>' })
class OtherSection {}

/**
 * Function problem
 *
 * @description
 * A refused call of the gateway.
 *
 * @param {number} status - HTTP status.
 * @param {string} code - Problem code.
 * @param {Record<string, unknown>} [details] - Problem details.
 * @param {Record<string, string>} [headers] - Response headers.
 * @returns {HttpErrorResponse} The error.
 */
function problem(
  status: number,
  code: string,
  details?: Record<string, unknown>,
  headers?: Record<string, string>,
): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    headers: new HttpHeaders(headers ?? {}),
    error: { type: 'about:blank', title: '', status, code, details },
  });
}

/**
 * Function organization
 *
 * @description
 * A workspace organization of an owner.
 *
 * @param {string} id - Organization id.
 * @param {string} name - Organization name.
 * @returns {WorkspaceOrganization} The organization.
 */
function organization(id: string, name: string): WorkspaceOrganization {
  return { id, slug: id, name, initials: 'AN', role: 'owner', plan: 'team' };
}

/**
 * Function byTestId
 *
 * @description
 * An element of the page by its test id.
 *
 * @param {RouterTestingHarness} harness - The harness.
 * @param {string} id - Test id.
 * @returns {HTMLElement | null} The element, when rendered.
 */
function byTestId(harness: RouterTestingHarness, id: string): HTMLElement | null {
  harness.detectChanges();
  return harness.routeNativeElement?.querySelector<HTMLElement>(`[data-testid="${id}"]`) ?? null;
}

/**
 * Function inDocument
 *
 * @description
 * An element of the document by its test id, for the dialogs the overlay renders outside the page.
 *
 * @param {string} id - Test id.
 * @returns {HTMLElement | null} The element, when rendered.
 */
function inDocument(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
}

/**
 * Function buttonNamed
 *
 * @description
 * A button of a container by its text.
 *
 * @param {HTMLElement | null} container - The container.
 * @param {string} name - The button's text.
 * @returns {HTMLButtonElement | undefined} The button.
 */
function buttonNamed(container: HTMLElement | null, name: string): HTMLButtonElement | undefined {
  return [...(container?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
    (button: HTMLButtonElement) => button.textContent.trim() === name,
  );
}

/**
 * Function labelled
 *
 * @description
 * A button of the document by its accessible name (`aria-label`).
 *
 * @param {string} name - The button's name.
 * @returns {HTMLButtonElement | null} The button, when rendered.
 */
function labelled(name: string): HTMLButtonElement | null {
  return document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
}

/**
 * Function seatField
 *
 * @description
 * The seat count's text box of the seats dialog.
 *
 * @returns {HTMLInputElement} The text box.
 * @throws {Error} When the dialog shows none.
 */
function seatField(): HTMLInputElement {
  const field: HTMLInputElement | null = document.querySelector<HTMLInputElement>(
    '[role="spinbutton"][aria-labelledby="seats-dialog-label"]',
  );
  if (field === null) throw new Error('The seats dialog shows no seat count.');
  return field;
}

/**
 * Function rows
 *
 * @description
 * The invoice numbers shown.
 *
 * @param {RouterTestingHarness} harness - The harness.
 * @returns {string[]} The numbers.
 */
function rows(harness: RouterTestingHarness): string[] {
  harness.detectChanges();
  return [
    ...(harness.routeNativeElement?.querySelectorAll('[data-testid="invoice-number"]') ?? []),
  ].map((cell: Element) => cell.textContent.trim());
}

/**
 * Function recordCheckout
 *
 * @description
 * Stores the key record a checkout leaves before the round trip to Stripe.
 *
 * @param {string} organizationId - Organization of the checkout.
 * @param {string} slug - Its slug.
 * @param {string} [userId] - Person who started it.
 */
function recordCheckout(
  organizationId: string,
  slug: string,
  userId: string = 'user-camille',
): void {
  sessionStorage.setItem(
    CHECKOUT_KEY_STORAGE,
    JSON.stringify({ organizationId, slug, userId, key: `key-${slug}`, createdAt: Date.now() }),
  );
}

/**
 * Function deferred
 *
 * @description
 * A promise and the function that resolves it.
 *
 * @template T
 * @returns {{ promise: Promise<T>; resolve: (value: T) => void }} Both.
 */
function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve: (value: T) => void = (): void => undefined;
  const promise: Promise<T> = new Promise<T>((done: (value: T) => void): void => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('BillingPage', () => {
  let api: Record<string, Mock>;
  let detailsPlan: SubscriptionDetails;
  let toasts: { success: Mock; error: Mock; info: Mock; loading: Mock; dismiss: Mock };
  let redirect: Mock;
  let shown: WritableSignal<WorkspaceOrganization>;

  /**
   * Function open
   *
   * @description
   * Opens the billing section and waits for its content.
   *
   * @param {string} [url] - Address to open.
   * @returns {Promise<RouterTestingHarness>} The harness.
   */
  async function open(url: string = '/billing'): Promise<RouterTestingHarness> {
    const harness: RouterTestingHarness = await RouterTestingHarness.create(url);
    await expect.poll(() => byTestId(harness, 'plan-card') !== null).toBe(true);
    return harness;
  }

  beforeEach(() => {
    let toastId: number = 0;
    const nextId: () => string = (): string => `toast-${String((toastId += 1))}`;
    api = {
      subscription: vi.fn(() => Promise.resolve(TEAM)),
      invoices: vi.fn((cursor: string | null) =>
        Promise.resolve(
          cursor === null ? FIRST_PAGE : { items: [invoice('FAC-2025-0019')], nextCursor: null },
        ),
      ),
      checkout: vi.fn(() => Promise.resolve(CHECKOUT_URL)),
      details: vi.fn(() => Promise.resolve(detailsPlan)),
      plans: vi.fn(() => Promise.resolve(CATALOG)),
      updateSeats: vi.fn((quantity: number) =>
        Promise.resolve({
          version: 8,
          seats: { used: 18, limit: quantity, quantity },
          scheduledSeatChange: null,
        }),
      ),
      cancelSeatChange: vi.fn(() => Promise.resolve(8)),
      scheduleDowngrade: vi.fn(() =>
        Promise.resolve({
          version: 8,
          scheduledPlanChange: { plan: 'free', effectiveAt: '2027-03-01T00:00:00Z' },
        }),
      ),
      cancelDowngrade: vi.fn(() => Promise.resolve({ version: 8, scheduledPlanChange: null })),
      portal: vi.fn(() => Promise.resolve(PORTAL_URL)),
      salesRequest: vi.fn(() => Promise.resolve('2026-11-24T10:15:00Z')),
    };
    detailsPlan = TEAM_DETAILS;
    toasts = {
      success: vi.fn(nextId),
      error: vi.fn(nextId),
      info: vi.fn(nextId),
      loading: vi.fn(nextId),
      dismiss: vi.fn(),
    };
    redirect = vi.fn();
    shown = signal(organization('org-nord', 'Atelier Nord'));
    TestBed.configureTestingModule({
      providers: [
        provideCadenwayIcons(),
        provideRouter(
          [
            { path: 'billing', component: BillingPage, runGuardsAndResolvers: 'always' },
            { path: 'members', component: OtherSection },
            { path: ':org/organization/billing', component: BillingPage },
          ],
          withErrorBoundaries({ defaultErrorComponent: RouteErrorBoundary }),
        ),
        SubscriptionStore,
        { provide: BillingApi, useValue: api },
        { provide: CwToastService, useValue: toasts },
        { provide: CHECKOUT_REDIRECT, useValue: redirect },
        { provide: CHECKOUT_CONFIRM_DELAYS_MS, useValue: [0, 0, 0] },
        {
          provide: RuntimeConfigStore,
          useValue: { config: () => ({ apiUrl: 'http://api.test' }) },
        },
        {
          provide: WORKSPACE_CONTEXT,
          useValue: {
            organization: shown,
            role: () => 'owner',
            user: () => ({ id: 'user-camille' }),
          },
        },
      ],
    });
  });

  afterEach(() => {
    sessionStorage.clear();
    document.body.innerHTML = '';
  });

  it('shows the section skeleton until the plan and the first invoices arrive', async () => {
    const invoices: { promise: Promise<InvoicePage>; resolve: (page: InvoicePage) => void } =
      deferred<InvoicePage>();
    api['invoices'].mockReturnValueOnce(invoices.promise);
    const harness: RouterTestingHarness = await RouterTestingHarness.create('/billing');

    const loading: HTMLElement | null = byTestId(harness, 'billing-skeleton');
    expect(loading?.getAttribute('role')).toBe('status');
    expect(loading?.getAttribute('aria-label')).toBe('Loading the section');
    expect(loading?.getAttribute('aria-busy')).toBe('true');

    invoices.resolve(FIRST_PAGE);
    await expect.poll(() => byTestId(harness, 'plan-card') !== null).toBe(true);
    expect(byTestId(harness, 'billing-skeleton')).toBeNull();
  });

  it('shows the plan with its price, seats, next invoice, payment method and billing details', async () => {
    const harness: RouterTestingHarness = await open();
    const page: HTMLElement | null = harness.routeNativeElement;

    expect(page?.querySelector('h1')?.textContent.trim()).toBe('Billing');
    expect(byTestId(harness, 'billing-description')?.textContent.trim()).toBe(
      'Plan, seats, payment method and invoices of the organization Atelier Nord. Visible to the owner only.',
    );
    expect(byTestId(harness, 'plan-title')?.textContent).toContain('Team plan');
    expect(byTestId(harness, 'plan-interval')?.textContent.trim()).toBe('Annual');
    expect(byTestId(harness, 'plan-price')?.textContent.trim()).toBe(
      '€5 per seat per month, billed yearly · renews on March 1, 2027',
    );
    expect(byTestId(harness, 'plan-seats')?.textContent).toContain('18 / 25');
    expect(byTestId(harness, 'plan-seats')?.textContent).toContain('7 available');
    expect(byTestId(harness, 'plan-next-invoice')?.textContent).toContain('€35');
    expect(byTestId(harness, 'plan-next-invoice')?.textContent).toContain(
      'December 1, 2026 · seats added during the year',
    );
    expect(byTestId(harness, 'plan-payment-method')?.textContent).toContain('Visa •••• 4242');
    expect(byTestId(harness, 'plan-contact')?.textContent).toContain('compta@ateliernord.fr');
    expect(byTestId(harness, 'plan-contact')?.textContent).toContain(
      'Atelier Nord, 12 rue Esquermoise, 59000 Lille, FR',
    );
    expect(byTestId(harness, 'plan-contact')?.textContent).toContain('FR40123456789');
    expect(byTestId(harness, 'plan-manage-seats')?.textContent.trim()).toBe('Manage seats');
    expect(rows(harness)).toEqual(['FAC-2026-0011', 'FAC-2026-0010']);
    expect(
      [...(page?.querySelectorAll('[data-testid="invoice-status"]') ?? [])].map((cell: Element) =>
        cell.textContent.trim(),
      ),
    ).toEqual(['Paid', 'Awaiting payment']);
    expect(byTestId(harness, 'invoice-period')?.textContent.trim()).toBe('November 2026');
    expect(byTestId(harness, 'invoice-amount')?.textContent.trim()).toBe('€1,250.00');
  });

  it('links the PDF of an invoice that has one', async () => {
    const harness: RouterTestingHarness = await open();

    const links: HTMLAnchorElement[] = [
      ...(harness.routeNativeElement?.querySelectorAll<HTMLAnchorElement>(
        '[data-testid="invoice-download"]',
      ) ?? []),
    ];
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('https://pay.stripe.com/invoice/fac-2026-0011/pdf');
    expect(links[0].getAttribute('aria-label')).toBe('Download invoice FAC-2026-0011 as PDF');
    expect(links[0].getAttribute('target')).toBe('_blank');
    expect(links[0].getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('tells a completed empty history from a failed read', async () => {
    api['invoices'].mockResolvedValueOnce({ items: [], nextCursor: null });
    const harness: RouterTestingHarness = await open();

    expect(byTestId(harness, 'invoices-empty')?.textContent).toContain('No invoices yet');
    expect(byTestId(harness, 'invoices-failed')).toBeNull();
    expect(harness.routeNativeElement?.querySelector('nav')).toBeNull();
  });

  it('retries a failed first invoices read through the route boundary', async () => {
    api['invoices'].mockRejectedValueOnce(problem(503, 'billing.unavailable'));
    const harness: RouterTestingHarness = await RouterTestingHarness.create('/billing');

    await expect
      .poll(() => {
        harness.detectChanges();
        return harness.routeNativeElement?.textContent ?? '';
      })
      .toContain('Retry');
    expect(byTestId(harness, 'billing-skeleton')).toBeNull();
    const retry: HTMLButtonElement | undefined = [
      ...document.querySelectorAll<HTMLButtonElement>('button'),
    ].find((candidate: HTMLButtonElement) => candidate.textContent.trim() === 'Retry');
    retry?.click();

    await expect.poll(() => byTestId(harness, 'plan-card') !== null).toBe(true);
    expect(api['invoices']).toHaveBeenCalledTimes(2);
  });

  it('shows a failed plan read in place and reads it again on Retry', async () => {
    api['details'].mockRejectedValueOnce(problem(500, 'internal'));
    const harness: RouterTestingHarness = await RouterTestingHarness.create('/billing');

    await expect.poll(() => byTestId(harness, 'plan-failed') !== null).toBe(true);
    expect(byTestId(harness, 'plan-failed')?.textContent).toContain(
      'The plan could not be loaded.',
    );
    expect(rows(harness)).toEqual(['FAC-2026-0011', 'FAC-2026-0010']);

    byTestId(harness, 'plan-retry')?.click();

    await expect.poll(() => byTestId(harness, 'plan-card') !== null).toBe(true);
    expect(api['details']).toHaveBeenCalledTimes(2);
  });

  it('shows Billing unavailable with its Retry-After apart from a failure, and retries', async () => {
    api['details'].mockRejectedValueOnce(
      problem(503, 'upstream.unavailable', undefined, { 'Retry-After': '30' }),
    );
    const harness: RouterTestingHarness = await RouterTestingHarness.create('/billing');

    await expect.poll(() => byTestId(harness, 'plan-unavailable') !== null).toBe(true);
    expect(byTestId(harness, 'plan-unavailable')?.textContent).toContain(
      'Billing is unavailable right now',
    );
    expect(byTestId(harness, 'plan-unavailable')?.textContent).toContain(
      'Try again in 30 seconds.',
    );
    expect(byTestId(harness, 'plan-failed')).toBeNull();

    byTestId(harness, 'plan-retry')?.click();

    await expect.poll(() => byTestId(harness, 'plan-card') !== null).toBe(true);
  });

  it('shows a failed catalog read in place and reads it again on Retry', async () => {
    api['plans'].mockRejectedValueOnce(problem(500, 'internal'));
    const harness: RouterTestingHarness = await open();

    await expect.poll(() => byTestId(harness, 'plans-failed') !== null).toBe(true);
    byTestId(harness, 'plans-retry')?.click();

    await expect.poll(() => byTestId(harness, 'plan-catalog') !== null).toBe(true);
    expect(api['plans']).toHaveBeenCalledTimes(2);
  });

  it('shows a part Stripe could not answer as unavailable and an absent one as none', async () => {
    detailsPlan = {
      ...TEAM_DETAILS,
      paymentMethod: null,
      upcomingInvoice: null,
      billingContact: null,
      partial: ['paymentMethod', 'billingContact'],
    };
    const harness: RouterTestingHarness = await open();

    expect(byTestId(harness, 'plan-payment-method')?.textContent).toContain(
      'Not available right now',
    );
    expect(byTestId(harness, 'plan-contact')?.textContent).toContain('Not available right now');
    expect(byTestId(harness, 'plan-next-invoice')?.textContent).toContain('None');
  });

  it('lists the plans with the prices Billing serves and the interval chosen', async () => {
    const harness: RouterTestingHarness = await open();

    expect(byTestId(harness, 'plan-offer-team')?.textContent).toContain('€5');
    expect(byTestId(harness, 'plan-offer-team')?.textContent).toContain(
      'per seat per month, billed yearly',
    );
    expect(byTestId(harness, 'plan-offer-team')?.textContent).toContain('Current plan');
    expect((byTestId(harness, 'plan-offer-team-action') as HTMLButtonElement).disabled).toBe(true);
    expect(byTestId(harness, 'plan-offer-free')?.textContent).toContain('Up to 10 members');
    expect(byTestId(harness, 'plan-offer-free')?.textContent).toContain('5 GB of storage');
    expect(byTestId(harness, 'plan-offer-free-action')?.textContent.trim()).toBe('Downgrade');
    expect(byTestId(harness, 'plan-offer-enterprise')?.textContent).toContain('on quote');
    expect(byTestId(harness, 'plan-offer-enterprise')?.textContent).toContain(
      'SAML SSO and SCIM provisioning',
    );
    expect(byTestId(harness, 'plan-offer-enterprise-action')?.textContent.trim()).toBe(
      'Contact the sales team',
    );

    buttonNamed(byTestId(harness, 'plan-interval-toggle'), 'Monthly')?.click();

    await expect
      .poll(() => byTestId(harness, 'plan-offer-team')?.textContent ?? '')
      .toContain('per seat per month, billed monthly');
    expect(byTestId(harness, 'plan-offer-team')?.textContent).toContain('€6');
  });

  it('opens the Team checkout at the interval chosen from the Free plan', async () => {
    api['subscription'].mockResolvedValue(FREE);
    detailsPlan = FREE_DETAILS;
    detailsPlan = FREE_DETAILS;
    const harness: RouterTestingHarness = await open();

    buttonNamed(byTestId(harness, 'plan-interval-toggle'), 'Monthly')?.click();
    harness.detectChanges();
    byTestId(harness, 'plan-offer-team-action')?.click();

    await vi.waitFor(() => {
      expect(api['checkout']).toHaveBeenCalledWith(expect.any(String), 'month');
    });
  });

  it('adds seats at once and toasts the new count', async () => {
    const harness: RouterTestingHarness = await open();

    byTestId(harness, 'plan-manage-seats')?.click();
    await expect.poll(() => inDocument('seats-dialog') !== null).toBe(true);
    harness.detectChanges();
    const seats: HTMLInputElement | null = document.querySelector<HTMLInputElement>(
      '[role="spinbutton"][aria-labelledby="seats-dialog-label"]',
    );
    expect(seats?.value).toBe('25');
    expect(seats?.getAttribute('aria-valuemin')).toBe('18');
    labelled('Add a seat')?.click();
    labelled('Add a seat')?.click();
    harness.detectChanges();
    expect(seats?.value).toBe('27');
    expect(inDocument('seats-hint')?.textContent.trim()).toBe(
      '+2 seats, billed pro rata from today.',
    );
    inDocument('seats-save')?.click();

    await vi.waitFor(() => {
      expect(toasts.success).toHaveBeenCalledWith('Seats updated', {
        description: '27 seats on the Team plan.',
      });
    });
    expect(api['updateSeats']).toHaveBeenCalledWith(27, 7, expect.any(String));
  });

  it('shows the kept seats again once an emptied seat count is committed', async () => {
    const harness: RouterTestingHarness = await open();
    byTestId(harness, 'plan-manage-seats')?.click();
    await expect.poll(() => inDocument('seats-dialog') !== null).toBe(true);
    harness.detectChanges();
    const seats: HTMLInputElement = seatField();

    seats.value = '';
    seats.dispatchEvent(new Event('input', { bubbles: true }));
    seats.dispatchEvent(new Event('blur'));

    await expect
      .poll(() => {
        harness.detectChanges();
        return seats.value;
      })
      .toBe('25');
    expect((inDocument('seats-save') as HTMLButtonElement).disabled).toBe(false);
  });

  it('sends only the seats the field displays, never a hidden count', async () => {
    const harness: RouterTestingHarness = await open();
    byTestId(harness, 'plan-manage-seats')?.click();
    await expect.poll(() => inDocument('seats-dialog') !== null).toBe(true);
    harness.detectChanges();
    const seats: HTMLInputElement = seatField();

    seats.value = '';
    seats.dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
    expect((inDocument('seats-save') as HTMLButtonElement).disabled).toBe(true);
    inDocument('seats-save')?.click();
    expect(api['updateSeats']).not.toHaveBeenCalled();

    seats.value = '30';
    seats.dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
    expect(inDocument('seats-hint')?.textContent.trim()).toBe(
      '+5 seats, billed pro rata from today.',
    );
    inDocument('seats-save')?.click();

    await vi.waitFor(() => {
      expect(api['updateSeats']).toHaveBeenCalledWith(30, 7, expect.any(String));
    });
  });
  it.each(['0', '20000'])(
    'names the bounds and withholds Update seats for %s seats typed outside them',
    async (typed: string) => {
      const harness: RouterTestingHarness = await open();
      byTestId(harness, 'plan-manage-seats')?.click();
      await expect.poll(() => inDocument('seats-dialog') !== null).toBe(true);
      harness.detectChanges();
      const seats: HTMLInputElement = seatField();

      seats.value = typed;
      seats.dispatchEvent(new Event('input', { bubbles: true }));
      harness.detectChanges();

      expect(seats.value).toBe(typed);
      expect(inDocument('seats-hint')?.textContent.trim()).toBe('Enter from 18 to 10,000 seats.');
      expect((inDocument('seats-save') as HTMLButtonElement).disabled).toBe(true);
      inDocument('seats-save')?.click();
      expect(api['updateSeats']).not.toHaveBeenCalled();

      seats.dispatchEvent(new Event('blur'));
      await expect
        .poll(() => {
          harness.detectChanges();
          return (inDocument('seats-save') as HTMLButtonElement).disabled;
        })
        .toBe(false);
      expect(seats.value).toBe(typed === '0' ? '18' : '10000');
    },
  );
  it('keeps the seats dialog open with the seats in use when Billing refuses fewer', async () => {
    api['updateSeats'].mockRejectedValueOnce(
      problem(409, 'billing.seats-below-usage', { seatsInUse: 19 }),
    );
    const harness: RouterTestingHarness = await open();

    byTestId(harness, 'plan-manage-seats')?.click();
    await expect.poll(() => inDocument('seats-dialog') !== null).toBe(true);
    harness.detectChanges();
    labelled('Remove a seat')?.click();
    harness.detectChanges();
    expect(inDocument('seats-hint')?.textContent.trim()).toBe(
      '1 seat removed at the next renewal.',
    );
    inDocument('seats-save')?.click();

    await expect
      .poll(() => {
        harness.detectChanges();
        return inDocument('seats-error')?.textContent.trim();
      })
      .toBe('19 seats are in use: keep at least 19.');
  });

  it('shows a scheduled seat decrease and cancels it', async () => {
    detailsPlan = {
      ...TEAM_DETAILS,
      scheduledSeatChange: {
        requestedQuantity: 20,
        quantity: 20,
        effectiveAt: '2027-03-01T00:00:00Z',
      },
    };
    const harness: RouterTestingHarness = await open();

    expect(byTestId(harness, 'plan-seat-change')?.textContent).toContain(
      '20 seats from March 1, 2027',
    );
    expect(byTestId(harness, 'plan-seat-change')?.textContent).toContain(
      '25 seats stay billed until the renewal.',
    );
    byTestId(harness, 'plan-seat-change-cancel')?.click();

    await vi.waitFor(() => {
      expect(toasts.success).toHaveBeenCalledWith('Seat change cancelled', {
        description: '25 seats stay billed at the renewal.',
      });
    });
    expect(api['cancelSeatChange']).toHaveBeenCalledWith(7, expect.any(String));
  });

  it('says what to remove before the return to Free and withholds it', async () => {
    const harness: RouterTestingHarness = await open();

    byTestId(harness, 'plan-offer-free-action')?.click();
    await expect.poll(() => inDocument('downgrade-dialog') !== null).toBe(true);
    harness.detectChanges();

    expect(inDocument('downgrade-description')?.textContent.trim()).toBe(
      'The Free plan accepts 10 members and 5 GB: Atelier Nord has 18 and uses 92.4 GB. First, remove 8 members and free up 87.4 GB.',
    );
    expect((inDocument('downgrade-confirm') as HTMLButtonElement).disabled).toBe(true);
  });

  it('schedules the return to Free at the renewal and offers to keep the plan', async () => {
    api['subscription'].mockResolvedValue({ ...TEAM, storageUsedBytes: 1_000_000_000 });
    detailsPlan = { ...TEAM_DETAILS, seats: { used: 8, limit: 25, quantity: 25 } };
    const harness: RouterTestingHarness = await open();

    byTestId(harness, 'plan-offer-free-action')?.click();
    await expect.poll(() => inDocument('downgrade-dialog') !== null).toBe(true);
    harness.detectChanges();
    expect(inDocument('downgrade-description')?.textContent).toContain(
      'The change takes effect at the renewal on March 1, 2027.',
    );
    inDocument('downgrade-confirm')?.click();

    await vi.waitFor(() => {
      expect(toasts.success).toHaveBeenCalledWith('Switch to the Free plan scheduled', {
        description: 'It takes effect at the renewal on March 1, 2027.',
      });
    });
    detailsPlan = {
      ...detailsPlan,
      version: 8,
      scheduledPlanChange: { plan: 'free', effectiveAt: '2027-03-01T00:00:00Z' },
    };
    await expect.poll(() => byTestId(harness, 'plan-keep') !== null).toBe(true);
    expect(byTestId(harness, 'plan-keep')?.textContent.trim()).toBe('Keep Team');
  });

  it('warns of a change of unknown outcome and sends it again with the same key', async () => {
    api['cancelSeatChange'].mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    detailsPlan = {
      ...TEAM_DETAILS,
      scheduledSeatChange: {
        requestedQuantity: 20,
        quantity: 20,
        effectiveAt: '2027-03-01T00:00:00Z',
      },
    };
    const harness: RouterTestingHarness = await open();

    byTestId(harness, 'plan-seat-change-cancel')?.click();

    await expect.poll(() => byTestId(harness, 'billing-uncertain') !== null).toBe(true);
    expect((byTestId(harness, 'plan-manage-seats') as HTMLButtonElement).disabled).toBe(true);
    byTestId(harness, 'billing-uncertain-retry')?.click();

    await expect.poll(() => byTestId(harness, 'billing-uncertain')).toBeNull();
    expect(api['cancelSeatChange'].mock.calls[1]).toEqual(api['cancelSeatChange'].mock.calls[0]);
  });

  it('opens the payment method change on the secure page', async () => {
    const harness: RouterTestingHarness = await open();

    byTestId(harness, 'plan-payment-modify')?.click();
    await expect.poll(() => inDocument('payment-dialog') !== null).toBe(true);
    harness.detectChanges();
    expect(inDocument('payment-dialog-method')?.textContent.trim()).toBe('Visa •••• 4242');
    inDocument('payment-dialog-confirm')?.click();

    await vi.waitFor(() => {
      expect(redirect).toHaveBeenCalledWith(PORTAL_URL);
    });
    expect(api['portal']).toHaveBeenCalledWith(
      'payment-method-update',
      '/org-nord/organization/billing',
    );
    expect(toasts.loading).toHaveBeenCalledWith('Redirecting to the payment provider…', {
      description:
        'The secure page opens; you will come back here once the payment method is saved.',
    });
  });

  it('sends a request to the sales team and toasts it', async () => {
    const harness: RouterTestingHarness = await open();

    byTestId(harness, 'plan-offer-enterprise-action')?.click();
    await expect.poll(() => inDocument('sales-dialog') !== null).toBe(true);
    harness.detectChanges();
    inDocument('sales-submit')?.click();

    await vi.waitFor(() => {
      expect(toasts.success).toHaveBeenCalledWith('Request sent', {
        description: 'The sales team answers you within one business day.',
      });
    });
    expect(api['salesRequest']).toHaveBeenCalledWith(
      { teamSize: null, contactEmail: '', message: '' },
      expect.any(String),
    );
  });

  it('locks a sales request of unknown outcome to Try again with the same request and key', async () => {
    api['salesRequest'].mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    const harness: RouterTestingHarness = await open();
    byTestId(harness, 'plan-offer-enterprise-action')?.click();
    await expect.poll(() => inDocument('sales-dialog') !== null).toBe(true);
    harness.detectChanges();
    const size: HTMLInputElement = inDocument('sales-team-size') as HTMLInputElement;
    size.value = '200';
    size.dispatchEvent(new Event('input'));
    inDocument('sales-submit')?.click();

    await expect
      .poll(() => {
        harness.detectChanges();
        return inDocument('sales-uncertain') !== null;
      })
      .toBe(true);
    expect((inDocument('sales-team-size') as HTMLInputElement).disabled).toBe(true);
    expect(inDocument('sales-submit')?.textContent.trim()).toBe('Try again');
    inDocument('sales-submit')?.click();

    await vi.waitFor(() => {
      expect(toasts.success).toHaveBeenCalledWith('Request sent', {
        description: 'The sales team answers you within one business day.',
      });
    });
    expect(api['salesRequest'].mock.calls[1]).toEqual(api['salesRequest'].mock.calls[0]);
    expect(api['salesRequest'].mock.calls[0][0]).toEqual({
      teamSize: 200,
      contactEmail: '',
      message: '',
    });
  });

  it('sends a new sales request with a new key only after the owner discards the lost one', async () => {
    api['salesRequest'].mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    const harness: RouterTestingHarness = await open();
    byTestId(harness, 'plan-offer-enterprise-action')?.click();
    await expect.poll(() => inDocument('sales-dialog') !== null).toBe(true);
    harness.detectChanges();
    inDocument('sales-submit')?.click();
    await expect
      .poll(() => {
        harness.detectChanges();
        return inDocument('sales-discard') !== null;
      })
      .toBe(true);

    inDocument('sales-discard')?.click();
    harness.detectChanges();
    const size: HTMLInputElement = inDocument('sales-team-size') as HTMLInputElement;
    expect(size.disabled).toBe(false);
    expect(inDocument('sales-submit')?.textContent.trim()).toBe('Send the request');
    size.value = '250';
    size.dispatchEvent(new Event('input'));
    inDocument('sales-submit')?.click();

    await vi.waitFor(() => {
      expect(api['salesRequest']).toHaveBeenCalledTimes(2);
    });
    expect(api['salesRequest'].mock.calls[1][0]).toEqual({
      teamSize: 250,
      contactEmail: '',
      message: '',
    });
    expect(api['salesRequest'].mock.calls[1][1]).not.toBe(api['salesRequest'].mock.calls[0][1]);
  });
  it('asks for an address when the account has none to answer', async () => {
    api['salesRequest'].mockRejectedValueOnce(problem(409, 'billing.contact-email-required'));
    const harness: RouterTestingHarness = await open();

    byTestId(harness, 'plan-offer-enterprise-action')?.click();
    await expect.poll(() => inDocument('sales-dialog') !== null).toBe(true);
    harness.detectChanges();
    inDocument('sales-submit')?.click();

    await expect
      .poll(() => {
        harness.detectChanges();
        return inDocument('sales-email-error')?.textContent.trim();
      })
      .toBe(
        'Enter the address the sales team should answer: your account has no verified address.',
      );
  });

  it('pages the invoices and shows a failed later page in place with Retry', async () => {
    const harness: RouterTestingHarness = await open();
    expect((byTestId(harness, 'invoices-previous') as HTMLButtonElement | null)?.disabled).toBe(
      true,
    );
    api['invoices'].mockRejectedValueOnce(problem(503, 'billing.unavailable'));

    byTestId(harness, 'invoices-next')?.click();

    await expect.poll(() => byTestId(harness, 'invoices-failed') !== null).toBe(true);
    expect(byTestId(harness, 'plan-card')).not.toBeNull();
    expect(api['invoices']).toHaveBeenLastCalledWith('c2', 10, expect.any(AbortSignal));

    byTestId(harness, 'invoices-retry')?.click();

    await expect.poll(() => rows(harness)).toEqual(['FAC-2025-0019']);
    expect(api['invoices']).toHaveBeenCalledTimes(3);
  });

  it('opens the Team checkout from the Free plan', async () => {
    api['subscription'].mockResolvedValue(FREE);
    detailsPlan = FREE_DETAILS;
    const harness: RouterTestingHarness = await open();
    expect(byTestId(harness, 'plan-title')?.textContent.trim()).toBe('Free plan');
    expect(byTestId(harness, 'plan-seats')?.textContent).toContain('7 available');
    const upgrade: HTMLButtonElement | null = byTestId(
      harness,
      'plan-offer-team-action',
    ) as HTMLButtonElement | null;
    expect(upgrade?.textContent.trim()).toBe('Upgrade to the Team plan');

    upgrade?.click();

    await vi.waitFor(() => {
      expect(redirect).toHaveBeenCalledWith(CHECKOUT_URL);
    });
    expect(api['checkout']).toHaveBeenCalledTimes(1);
    expect(toasts.loading).toHaveBeenCalledWith('Redirecting to the payment provider…');
  });

  it('never opens a checkout for an organization left meanwhile', async () => {
    api['subscription'].mockResolvedValue(FREE);
    detailsPlan = FREE_DETAILS;
    const answer: { promise: Promise<string>; resolve: (url: string) => void } = deferred<string>();
    api['checkout'].mockReturnValueOnce(answer.promise);
    const harness: RouterTestingHarness = await open();
    byTestId(harness, 'plan-offer-team-action')?.click();
    await vi.waitFor(() => {
      expect(api['checkout']).toHaveBeenCalledTimes(1);
    });

    shown.set(organization('org-lumen', 'Lumen'));
    harness.detectChanges();
    answer.resolve(CHECKOUT_URL);
    await harness.fixture.whenStable();

    expect(redirect).not.toHaveBeenCalled();
    expect(toasts.loading).not.toHaveBeenCalled();
    expect(toasts.error).not.toHaveBeenCalled();
  });

  it('reads the plan again when the organization already pays', async () => {
    api['subscription'].mockResolvedValueOnce(FREE).mockResolvedValue(TEAM);
    detailsPlan = FREE_DETAILS;
    api['checkout'].mockRejectedValueOnce(problem(409, 'billing.subscription-active'));
    const harness: RouterTestingHarness = await open();
    detailsPlan = TEAM_DETAILS;

    byTestId(harness, 'plan-offer-team-action')?.click();

    await expect
      .poll(() => byTestId(harness, 'plan-title')?.textContent.trim())
      .toContain('Team plan');
    expect(toasts.info).toHaveBeenCalledWith('The organization already has a paid plan', {
      description: 'Its current plan is shown.',
    });
    expect(redirect).not.toHaveBeenCalled();
  });

  it('toasts a refused checkout and lets the owner try again', async () => {
    api['subscription'].mockResolvedValue(FREE);
    detailsPlan = FREE_DETAILS;
    api['checkout'].mockRejectedValueOnce(problem(503, 'billing.unavailable'));
    const harness: RouterTestingHarness = await open();

    byTestId(harness, 'plan-offer-team-action')?.click();

    await vi.waitFor(() => {
      expect(toasts.error).toHaveBeenCalledWith('The payment page could not be opened', {
        description: 'Try again in a moment.',
      });
    });
    expect(
      (byTestId(harness, 'plan-offer-team-action') as HTMLButtonElement | null)?.disabled,
    ).toBe(false);
  });

  it.each([
    ['success', 'success', 'Payment complete'],
    ['cancel', 'info', 'Payment cancelled'],
  ] as const)(
    'toasts the return from Stripe (%s) once and leaves the parameter',
    async (value: string, kind: 'success' | 'info', title: string) => {
      recordCheckout('org-nord', 'org-nord');
      const harness: RouterTestingHarness = await open(`/billing?checkout=${value}`);

      await vi.waitFor(() => {
        harness.detectChanges();
        expect(TestBed.inject(Router).url).toBe('/billing');
      });
      expect(toasts[kind]).toHaveBeenCalledTimes(1);
      expect(toasts[kind].mock.calls[0][0]).toBe(title);
    },
  );

  it('reads the plan again after a successful payment until it is no longer Free', async () => {
    recordCheckout('org-nord', 'org-nord');
    const confirmation: {
      promise: Promise<OrganizationSubscription>;
      resolve: (value: OrganizationSubscription) => void;
    } = deferred<OrganizationSubscription>();
    api['subscription']
      .mockResolvedValueOnce(FREE)
      .mockResolvedValueOnce(FREE)
      .mockReturnValueOnce(confirmation.promise);
    detailsPlan = FREE_DETAILS;
    const harness: RouterTestingHarness = await open('/billing?checkout=success');

    expect(byTestId(harness, 'plan-title')?.textContent.trim()).toBe('Free plan');
    expect(byTestId(harness, 'plan-offer-team-action')).toBeNull();
    await expect.poll(() => byTestId(harness, 'payment-confirming') !== null).toBe(true);
    expect(sessionStorage.getItem(CHECKOUT_KEY_STORAGE)).toBeNull();

    detailsPlan = TEAM_DETAILS;
    confirmation.resolve(TEAM);

    await expect
      .poll(() => byTestId(harness, 'plan-title')?.textContent.trim())
      .toContain('Team plan');
    expect(byTestId(harness, 'payment-confirming')).toBeNull();
    expect(byTestId(harness, 'payment-unconfirmed')).toBeNull();
    expect(api['subscription']).toHaveBeenCalledTimes(3);
  });

  it('notes a payment still unconfirmed after the last read, with Retry', async () => {
    recordCheckout('org-nord', 'org-nord');
    api['subscription'].mockResolvedValue(FREE);
    detailsPlan = FREE_DETAILS;
    const harness: RouterTestingHarness = await open('/billing?checkout=success');

    await expect.poll(() => byTestId(harness, 'payment-unconfirmed') !== null).toBe(true);
    expect(byTestId(harness, 'payment-unconfirmed')?.textContent).toContain(
      'The payment is not confirmed yet',
    );
    expect(byTestId(harness, 'payment-unconfirmed')?.textContent).toContain(
      'The plan still shows Free. The confirmation can take a few minutes.',
    );
    expect(byTestId(harness, 'plan-offer-team-action')).toBeNull();
    expect(api['subscription']).toHaveBeenCalledTimes(4);

    api['subscription'].mockResolvedValue(TEAM);
    detailsPlan = TEAM_DETAILS;
    byTestId(harness, 'payment-unconfirmed-retry')?.click();

    await expect
      .poll(() => byTestId(harness, 'plan-title')?.textContent.trim())
      .toContain('Team plan');
    expect(byTestId(harness, 'payment-unconfirmed')).toBeNull();
    expect(api['subscription']).toHaveBeenCalledTimes(5);
  });

  it('sends the return of another organization of the person to its billing, confirming nothing here', async () => {
    api['subscription'].mockResolvedValue(FREE);
    detailsPlan = FREE_DETAILS;
    recordCheckout('org-lumen', 'lumen');
    const harness: RouterTestingHarness = await RouterTestingHarness.create(
      '/billing?checkout=success',
    );

    await vi.waitFor(() => {
      harness.detectChanges();
      expect(TestBed.inject(Router).url).toBe('/lumen/organization/billing?checkout=success');
    });
    expect(sessionStorage.getItem(CHECKOUT_KEY_STORAGE)).toContain('org-lumen');
    expect(sessionStorage.getItem(PAYMENT_PENDING_STORAGE + 'org-nord')).toBeNull();
    expect(toasts.success).not.toHaveBeenCalled();
  });

  it.each([
    ['no checkout record', (): void => undefined],
    [
      'the record of another person',
      (): void => {
        recordCheckout('org-lumen', 'lumen', 'user-hugo');
      },
    ],
  ])(
    'tells that the payment was for another organization with %s',
    async (_case: string, arrange: () => void) => {
      arrange();
      const before: string | null = sessionStorage.getItem(CHECKOUT_KEY_STORAGE);
      api['subscription'].mockResolvedValue(FREE);
      detailsPlan = FREE_DETAILS;
      const harness: RouterTestingHarness = await open('/billing?checkout=success');

      await vi.waitFor(() => {
        harness.detectChanges();
        expect(TestBed.inject(Router).url).toBe('/billing');
      });
      expect(toasts.info).toHaveBeenCalledWith('This payment was for another organization', {
        description: "Its plan shows in that organization's billing.",
      });
      expect(toasts.success).not.toHaveBeenCalled();
      expect(byTestId(harness, 'payment-confirming')).toBeNull();
      expect(byTestId(harness, 'plan-offer-team-action')).not.toBeNull();
      expect(api['subscription']).toHaveBeenCalledTimes(1);
      expect(sessionStorage.getItem(CHECKOUT_KEY_STORAGE)).toBe(before);
    },
  );

  it('resumes the confirmation of a payment left awaiting when the page is opened again', async () => {
    sessionStorage.setItem(
      PAYMENT_PENDING_STORAGE + 'org-nord',
      JSON.stringify({ since: Date.now(), unconfirmed: false }),
    );
    const confirmation: {
      promise: Promise<OrganizationSubscription>;
      resolve: (value: OrganizationSubscription) => void;
    } = deferred<OrganizationSubscription>();
    api['subscription'].mockResolvedValueOnce(FREE).mockReturnValueOnce(confirmation.promise);
    detailsPlan = FREE_DETAILS;
    const harness: RouterTestingHarness = await open();

    expect(byTestId(harness, 'plan-offer-team-action')).toBeNull();
    await expect.poll(() => byTestId(harness, 'payment-confirming') !== null).toBe(true);
    expect(api['invoices']).toHaveBeenCalledTimes(1);

    detailsPlan = TEAM_DETAILS;
    confirmation.resolve(TEAM);

    await expect
      .poll(() => byTestId(harness, 'plan-title')?.textContent.trim())
      .toContain('Team plan');
    expect(sessionStorage.getItem(PAYMENT_PENDING_STORAGE + 'org-nord')).toBeNull();
    await vi.waitFor(() => {
      expect(api['invoices']).toHaveBeenCalledTimes(2);
    });
  });

  it('shows a payment left unconfirmed with Retry and no upgrade when the page is opened again', async () => {
    api['subscription'].mockResolvedValue(FREE);
    detailsPlan = FREE_DETAILS;
    sessionStorage.setItem(
      PAYMENT_PENDING_STORAGE + 'org-nord',
      JSON.stringify({ since: Date.now(), unconfirmed: true }),
    );
    const harness: RouterTestingHarness = await open();

    expect(byTestId(harness, 'payment-unconfirmed')).not.toBeNull();
    expect(byTestId(harness, 'plan-offer-team-action')).toBeNull();
    expect(api['subscription']).toHaveBeenCalledTimes(1);
  });

  it('offers the upgrade again once a payment awaited for an hour', async () => {
    api['subscription'].mockResolvedValue(FREE);
    detailsPlan = FREE_DETAILS;
    sessionStorage.setItem(
      PAYMENT_PENDING_STORAGE + 'org-nord',
      JSON.stringify({ since: Date.now() - 60 * 60 * 1000, unconfirmed: true }),
    );
    const harness: RouterTestingHarness = await open();

    expect(byTestId(harness, 'plan-offer-team-action')).not.toBeNull();
    expect(byTestId(harness, 'payment-unconfirmed')).toBeNull();
    expect(sessionStorage.getItem(PAYMENT_PENDING_STORAGE + 'org-nord')).toBeNull();
  });

  it('keeps the pagination and moves the focus to the table caption on a page change', async () => {
    const harness: RouterTestingHarness = await open();
    byTestId(harness, 'invoices-next')?.click();
    await expect.poll(() => rows(harness)).toEqual(['FAC-2025-0019']);
    const page: { promise: Promise<InvoicePage>; resolve: (value: InvoicePage) => void } =
      deferred<InvoicePage>();
    api['invoices'].mockReturnValueOnce(page.promise);
    const previous: HTMLButtonElement | null = byTestId(
      harness,
      'invoices-previous',
    ) as HTMLButtonElement | null;
    previous?.focus();

    previous?.click();
    harness.detectChanges();

    expect(byTestId(harness, 'invoices-previous')).not.toBeNull();
    expect(document.activeElement).toBe(byTestId(harness, 'invoices-caption'));
    expect(byTestId(harness, 'invoices-caption')?.textContent.trim()).toBe('Invoices');

    page.resolve(FIRST_PAGE);
    await expect.poll(() => rows(harness)).toEqual(['FAC-2026-0011', 'FAC-2026-0010']);
    expect(document.activeElement).toBe(byTestId(harness, 'invoices-caption'));
  });

  it('dismisses its toasts once left', async () => {
    const harness: RouterTestingHarness = await open('/billing?checkout=cancel');
    await vi.waitFor(() => {
      expect(toasts.info).toHaveBeenCalledTimes(1);
    });

    await harness.navigateByUrl('/members');

    expect(toasts.dismiss).toHaveBeenCalledWith('toast-1');
  });

  it('shows the skeleton and the next organization after a switch', async () => {
    const harness: RouterTestingHarness = await open();
    const next: { promise: Promise<InvoicePage>; resolve: (page: InvoicePage) => void } =
      deferred<InvoicePage>();
    api['invoices'].mockReturnValueOnce(next.promise);

    shown.set(organization('org-lumen', 'Lumen'));

    await expect.poll(() => byTestId(harness, 'billing-skeleton') !== null).toBe(true);
    next.resolve({ items: [invoice('LUM-2026-0001')], nextCursor: null });
    await expect.poll(() => rows(harness)).toEqual(['LUM-2026-0001']);
    expect(byTestId(harness, 'billing-description')?.textContent).toContain('Lumen');
  });
});
