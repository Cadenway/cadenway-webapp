import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import {
  WORKSPACE_CONTEXT,
  type WorkspaceOrganization,
} from '@features/workspace/ports/workspace-context';

import { BillingApi } from '../../data-access/services/billing-api/billing-api.service';
import type { SubscriptionDetails } from '../../models/subscription-details/subscription-details.interface';
import { CHECKOUT_REDIRECT } from '../billing-checkout/checkout-redirect.token';
import { SubscriptionStore } from '../subscription/subscription.store';
import { BillingDetailsStore, type DetailsOutcome } from './billing-details.store';

/**
 * Constant TEAM
 *
 * @description
 * Atelier Nord on the annual Team plan, 18 of 25 seats, version 7.
 *
 * @type {SubscriptionDetails}
 */
const TEAM: SubscriptionDetails = {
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
  upcomingInvoice: null,
  paymentMethod: { type: 'card', brand: 'visa', last4: '4242' },
  billingContact: null,
  partial: [],
};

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
 * @returns {WorkspaceOrganization} The organization.
 */
function organization(id: string): WorkspaceOrganization {
  return { id, slug: id, name: id, initials: 'AN', role: 'owner', plan: 'team' };
}

describe('BillingDetailsStore', () => {
  let api: {
    details: Mock;
    updateSeats: Mock;
    cancelSeatChange: Mock;
    scheduleDowngrade: Mock;
    cancelDowngrade: Mock;
    portal: Mock;
  };
  let redirect: Mock;
  let refreshShared: Mock;
  let shown: WritableSignal<WorkspaceOrganization>;
  let role: WritableSignal<string>;

  /**
   * Function store
   *
   * @description
   * Creates the store and waits for its first read.
   *
   * @returns {Promise<InstanceType<typeof BillingDetailsStore>>} The store.
   */
  async function store(): Promise<InstanceType<typeof BillingDetailsStore>> {
    TestBed.configureTestingModule({
      providers: [
        BillingDetailsStore,
        { provide: BillingApi, useValue: api },
        { provide: CHECKOUT_REDIRECT, useValue: redirect },
        { provide: SubscriptionStore, useValue: { refresh: refreshShared } },
        { provide: WORKSPACE_CONTEXT, useValue: { organization: shown, role } },
      ],
    });
    const instance: InstanceType<typeof BillingDetailsStore> = TestBed.inject(BillingDetailsStore);
    await expect.poll(() => instance.details.status()).not.toBe('loading');
    return instance;
  }

  /**
   * Function settled
   *
   * @description
   * Waits until the store reads nothing.
   *
   * @param {InstanceType<typeof BillingDetailsStore>} instance - The store.
   * @returns {Promise<void>} Resolves once idle.
   */
  async function settled(instance: InstanceType<typeof BillingDetailsStore>): Promise<void> {
    await expect
      .poll(() => ['loading', 'reloading'].includes(instance.details.status()))
      .toBe(false);
  }

  beforeEach(() => {
    api = {
      details: vi.fn(() => Promise.resolve(TEAM)),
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
      portal: vi.fn(() => Promise.resolve('https://billing.stripe.com/p/session/test_nord')),
    };
    redirect = vi.fn();
    refreshShared = vi.fn(() => Promise.resolve(true));
    shown = signal(organization('org-nord'));
    role = signal('owner');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads the details for an owner only', async () => {
    role.set('admin');
    const instance: InstanceType<typeof BillingDetailsStore> = await store();

    expect(api.details).not.toHaveBeenCalled();
    expect(instance.current()).toBeNull();
  });

  it('sends the seats from the version shown with a new key each time', async () => {
    const instance: InstanceType<typeof BillingDetailsStore> = await store();

    await expect(instance.changeSeats(27)).resolves.toEqual({ kind: 'done' });
    expect(instance.current()?.seats.limit).toBe(27);
    await settled(instance);
    api.details.mockResolvedValue({
      ...TEAM,
      version: 8,
      seats: { ...TEAM.seats, limit: 27, quantity: 27 },
    });
    await instance.changeSeats(28);

    expect(api.updateSeats.mock.calls[0].slice(0, 2)).toEqual([27, 7]);
    expect(api.updateSeats.mock.calls[1][2]).not.toBe(api.updateSeats.mock.calls[0][2]);
  });

  it('never shows a read older than the change it confirmed', async () => {
    const instance: InstanceType<typeof BillingDetailsStore> = await store();

    await instance.changeSeats(27);
    await settled(instance);

    expect(instance.current()?.version).toBe(8);
    expect(instance.current()?.seats.quantity).toBe(27);
  });

  it('keeps a change of unknown outcome, refuses any other and repeats it with the same key', async () => {
    const instance: InstanceType<typeof BillingDetailsStore> = await store();
    api.updateSeats.mockRejectedValueOnce(problem(503, 'billing.unavailable'));

    await expect(instance.changeSeats(20)).resolves.toEqual({ kind: 'uncertain' });
    await settled(instance);

    expect(instance.uncertain()).toBe('seats');
    expect(instance.locked()).toBe(true);
    await expect(instance.downgrade()).resolves.toEqual({ kind: 'skipped' });
    await instance.retryUncertain();

    expect(api.updateSeats.mock.calls[1]).toEqual(api.updateSeats.mock.calls[0]);
    expect(instance.uncertain()).toBeNull();
  });

  it('settles a change of unknown outcome once a read shows it, without sending anything', async () => {
    const instance: InstanceType<typeof BillingDetailsStore> = await store();
    api.updateSeats.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    api.details.mockResolvedValue({
      ...TEAM,
      version: 8,
      scheduledSeatChange: {
        requestedQuantity: 20,
        quantity: 20,
        effectiveAt: '2027-03-01T00:00:00Z',
      },
    });

    await instance.changeSeats(20);
    await settled(instance);

    expect(instance.uncertain()).toBeNull();
    expect(api.updateSeats).toHaveBeenCalledTimes(1);
    expect(refreshShared).toHaveBeenCalledTimes(1);
  });

  it('reads the details again when the subscription changed meanwhile', async () => {
    const instance: InstanceType<typeof BillingDetailsStore> = await store();
    api.cancelSeatChange.mockRejectedValueOnce(
      problem(412, 'request.version-mismatch', { version: 8 }),
    );

    await expect(instance.cancelSeatChange()).resolves.toEqual({ kind: 'outdated' });

    await expect.poll(() => api.details.mock.calls.length).toBe(2);
    expect(instance.uncertain()).toBeNull();
  });

  it('reports the seats in use and the usage over the Free plan', async () => {
    const instance: InstanceType<typeof BillingDetailsStore> = await store();
    api.updateSeats.mockRejectedValueOnce(
      problem(409, 'billing.seats-below-usage', { seatsInUse: 18 }),
    );
    api.scheduleDowngrade.mockRejectedValueOnce(
      problem(409, 'billing.usage-exceeds-plan', {
        seatsInUse: 18,
        seatLimit: 10,
        storageBytesUsed: 10_400_000_000,
        storageByteLimit: 5_000_000_000,
      }),
    );

    const seats: DetailsOutcome = await instance.changeSeats(16);
    await settled(instance);
    const downgrade: DetailsOutcome = await instance.downgrade();

    expect(seats).toEqual({ kind: 'below-usage', seatsInUse: 18 });
    expect(downgrade).toEqual({
      kind: 'usage-exceeds',
      usage: {
        seatsInUse: 18,
        seatLimit: 10,
        storageBytesUsed: 10_400_000_000,
        storageByteLimit: 5_000_000_000,
      },
    });
  });

  it('schedules and cancels the return to Free', async () => {
    const instance: InstanceType<typeof BillingDetailsStore> = await store();

    await instance.downgrade();
    expect(instance.current()?.scheduledPlanChange?.plan).toBe('free');
    await settled(instance);
    api.details.mockResolvedValue({ ...TEAM, version: 8 });
    await instance.keepPlan();

    expect(api.cancelDowngrade).toHaveBeenCalledWith(8, expect.any(String));
    expect(instance.current()?.scheduledPlanChange).toBeNull();
  });

  it('drops a change answered after an organization switch', async () => {
    const instance: InstanceType<typeof BillingDetailsStore> = await store();
    let answer: (value: unknown) => void = (): void => undefined;
    api.updateSeats.mockReturnValueOnce(
      new Promise((resolve: (value: unknown) => void): void => {
        answer = resolve;
      }),
    );

    const change: Promise<DetailsOutcome> = instance.changeSeats(27);
    shown.set(organization('org-sud'));
    answer({ version: 8, seats: { used: 18, limit: 27, quantity: 27 }, scheduledSeatChange: null });

    await expect(change).resolves.toEqual({ kind: 'dropped' });
  });

  it('shows Billing unavailable with its Retry-After, apart from another failure', async () => {
    api.details.mockRejectedValueOnce(
      problem(503, 'upstream.unavailable', undefined, { 'Retry-After': '30' }),
    );
    const instance: InstanceType<typeof BillingDetailsStore> = await store();

    expect(instance.unavailable()).toBe(true);
    expect(instance.retryAfter()).toBe(30);
    expect(instance.failed()).toBe(false);
    api.details.mockRejectedValueOnce(problem(500, 'internal'));
    instance.reload();
    await settled(instance);
    expect(instance.failed()).toBe(true);
    instance.reload();
    await settled(instance);
    expect(instance.current()?.plan).toBe('team');
  });

  it('opens the portal returning to the billing page, and tells an organization without customer', async () => {
    const instance: InstanceType<typeof BillingDetailsStore> = await store();

    await expect(instance.openPortal('payment-method-update')).resolves.toBe('redirected');
    api.portal.mockRejectedValueOnce(problem(409, 'billing.customer-missing'));
    await expect(instance.openPortal('overview')).resolves.toBe('no-customer');

    expect(api.portal).toHaveBeenCalledWith(
      'payment-method-update',
      '/org-nord/organization/billing',
    );
    expect(redirect).toHaveBeenCalledWith('https://billing.stripe.com/p/session/test_nord');
  });

  it('refreshes the shared subscription once a change is confirmed, not after a refusal', async () => {
    const instance: InstanceType<typeof BillingDetailsStore> = await store();
    api.scheduleDowngrade.mockRejectedValueOnce(problem(409, 'billing.plan-change-unavailable'));

    await instance.downgrade();
    expect(refreshShared).not.toHaveBeenCalled();
    await settled(instance);
    await instance.changeSeats(27);

    expect(refreshShared).toHaveBeenCalledTimes(1);
  });
});
