import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { ApplicationRef, signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import { BillingApi } from '../../data-access/services/billing-api/billing-api.service';
import type { MonthlyUsage } from '../../models/billing-usage/billing-usage.interface';
import { BillingUsageStore, type BillingUsageStoreInstance } from './billing-usage.store';

/**
 * Constant NOVEMBER
 *
 * @description
 * The mockup's counters of November 2026: 412,000 of 500,000 API calls and 8,214 of 10,000
 * automation runs (`Organisation.dc.html` lines 1631-1632).
 *
 * @type {MonthlyUsage}
 */
const NOVEMBER: MonthlyUsage = {
  periodStart: Date.parse('2026-11-01T00:00:00Z'),
  periodEnd: Date.parse('2026-12-01T00:00:00Z'),
  apiCalls: {
    used: 412_000,
    allowance: { kind: 'limited', limit: 500_000 },
    measuredSince: Date.parse('2026-11-01T00:00:00Z'),
  },
  automationRuns: {
    used: 8214,
    allowance: { kind: 'limited', limit: 10_000 },
    measuredSince: Date.parse('2026-11-01T00:00:00Z'),
  },
};

/**
 * Function refusal
 *
 * @description
 * A gateway refusal as the generated client rejects it.
 *
 * @param {number} status - HTTP status.
 * @param {Record<string, string>} [headers] - Response headers.
 * @returns {Error} The refusal, its HTTP answer as its cause.
 */
function refusal(status: number, headers: Record<string, string> = {}): Error {
  return new Error('Billing refused', {
    cause: new HttpErrorResponse({
      status,
      url: '/v1/billing/usage',
      headers: new HttpHeaders(headers),
      error: { status, code: status === 503 ? 'upstream.unavailable' : 'auth.forbidden' },
    }),
  });
}

/**
 * Interface Arranged
 *
 * @description
 * The store under test with its fakes.
 */
interface Arranged {
  // #region Properties
  /**
   * Property store
   *
   * @description
   * The store.
   *
   * @type {BillingUsageStoreInstance}
   * @readonly
   */
  readonly store: BillingUsageStoreInstance;

  /**
   * Property usage
   *
   * @description
   * Fake of the Billing read.
   *
   * @type {Mock}
   * @readonly
   */
  readonly usage: Mock;

  /**
   * Property role
   *
   * @description
   * Role of the person in the workspace.
   *
   * @type {WritableSignal<string>}
   * @readonly
   */
  readonly role: WritableSignal<string>;

  /**
   * Property organization
   *
   * @description
   * The workspace organization.
   *
   * @type {WritableSignal<{ id: string; slug: string; name: string }>}
   * @readonly
   */
  readonly organization: WritableSignal<{ id: string; slug: string; name: string }>;
  // #endregion
}

/**
 * Function arrange
 *
 * @description
 * Provides the store for Atelier Nord with a faked Billing read.
 *
 * @param {Mock} usage - Fake of `BillingApi.usage`.
 * @param {string} [role] - Role of the person.
 * @returns {Arranged} The store and its fakes.
 */
function arrange(usage: Mock, role: string = 'owner'): Arranged {
  const roleSignal: WritableSignal<string> = signal(role);
  const organization: WritableSignal<{ id: string; slug: string; name: string }> = signal({
    id: 'o1',
    slug: 'atelier-nord',
    name: 'Atelier Nord',
  });
  TestBed.configureTestingModule({
    providers: [
      BillingUsageStore,
      { provide: BillingApi, useValue: { usage } },
      {
        provide: WORKSPACE_CONTEXT,
        useValue: { organization, role: roleSignal } as unknown as WorkspaceContextPort,
      },
    ],
  });
  return { store: TestBed.inject(BillingUsageStore), usage, role: roleSignal, organization };
}

/**
 * Function settle
 *
 * @description
 * Waits until the reads under way answered.
 *
 * @returns {Promise<void>} Resolves once stable.
 */
async function settle(): Promise<void> {
  await TestBed.inject(ApplicationRef).whenStable();
}

describe('BillingUsageStore', () => {
  it('reads the counters of an owner, loading first', async () => {
    const { store, usage }: Arranged = arrange(vi.fn(() => Promise.resolve(NOVEMBER)));
    TestBed.tick();

    expect(store.state()).toBe('loading');
    await settle();

    expect(store.state()).toBe('ready');
    expect(store.current()).toEqual(NOVEMBER);
    expect(usage).toHaveBeenCalledTimes(1);
  });

  it('sends nothing for anyone but an owner', async () => {
    const { store, usage }: Arranged = arrange(
      vi.fn(() => Promise.resolve(NOVEMBER)),
      'administrator',
    );
    await settle();

    expect(usage).not.toHaveBeenCalled();
    expect(store.state()).toBe('none');
    expect(store.current()).toBeNull();
  });

  it('shows Billing unavailable with its Retry-After, and reads again on retry', async () => {
    const { store, usage }: Arranged = arrange(
      vi
        .fn()
        .mockRejectedValueOnce(refusal(503, { 'Retry-After': '30' }))
        .mockResolvedValue(NOVEMBER),
    );
    await settle();

    expect(store.state()).toBe('unavailable');
    expect(store.retryAfter()).toBe(30);

    store.retry();
    await settle();

    expect(usage).toHaveBeenCalledTimes(2);
    expect(store.state()).toBe('ready');
    expect(store.retryAfter()).toBeNull();
  });

  it('tells another failure apart from an unavailable Billing', async () => {
    const { store }: Arranged = arrange(vi.fn(() => Promise.reject(refusal(500))));
    await settle();

    expect(store.state()).toBe('failed');
    expect(store.retryAfter()).toBeNull();
  });

  it('shows nothing once Billing refuses the person', async () => {
    const { store }: Arranged = arrange(vi.fn(() => Promise.reject(refusal(403))));
    await settle();

    expect(store.state()).toBe('none');
  });

  it('refreshes and waits, and flags a failed refresh until newer counters arrive', async () => {
    const { store, usage }: Arranged = arrange(
      vi
        .fn()
        .mockResolvedValueOnce(NOVEMBER)
        .mockRejectedValueOnce(refusal(500))
        .mockResolvedValue({ ...NOVEMBER, apiCalls: { ...NOVEMBER.apiCalls, used: 413_000 } }),
    );
    await settle();

    await expect(store.refresh()).resolves.toBe(false);
    expect(store.refreshFailed()).toBe(true);
    expect(store.current()).toEqual(NOVEMBER);

    await expect(store.refresh()).resolves.toBe(true);
    expect(store.refreshFailed()).toBe(false);
    expect(store.current()?.apiCalls.used).toBe(413_000);
    expect(usage).toHaveBeenCalledTimes(3);
  });

  it('drops a refresh answered after a switch, and refreshes silently on a 403', async () => {
    const { store, organization }: Arranged = arrange(
      vi
        .fn()
        .mockResolvedValueOnce(NOVEMBER)
        .mockRejectedValueOnce(refusal(403))
        .mockResolvedValue(NOVEMBER),
    );
    await settle();

    await expect(store.refresh()).resolves.toBe(false);
    expect(store.refreshFailed()).toBe(false);

    const run: Promise<boolean> = store.refresh();
    organization.set({ id: 'o2', slug: 'studio-sud', name: 'Studio Sud' });
    await expect(run).resolves.toBe(false);
  });

  describe('clock', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    /**
     * Function flush
     *
     * @description
     * Runs the store's effects and the reads they start, under fake timers.
     *
     * @returns {Promise<void>} Resolves once flushed.
     */
    async function flush(): Promise<void> {
      for (let round: number = 0; round < 3; round += 1) {
        TestBed.tick();
        await vi.advanceTimersByTimeAsync(0);
      }
    }

    it('moves every minute and reads the counters again when the period ends', async () => {
      vi.useFakeTimers({
        toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
      });
      vi.setSystemTime(new Date('2026-11-30T23:00:00Z'));
      const december: MonthlyUsage = {
        ...NOVEMBER,
        periodStart: Date.parse('2026-12-01T00:00:00Z'),
        periodEnd: Date.parse('2027-01-01T00:00:00Z'),
      };
      const { store, usage }: Arranged = arrange(
        vi.fn().mockResolvedValueOnce(NOVEMBER).mockResolvedValue(december),
      );
      await flush();
      expect(store.current()).toEqual(NOVEMBER);
      const before: number = store.now();

      await vi.advanceTimersByTimeAsync(60_000);
      expect(store.now()).toBe(before + 60_000);
      expect(usage).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(59 * 60_000);
      await flush();

      expect(usage).toHaveBeenCalledTimes(2);
      expect(store.current()).toEqual(december);
    });

    it('reads counters older than 5 minutes again when the tab is shown', async () => {
      vi.useFakeTimers({
        toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
      });
      vi.setSystemTime(new Date('2026-11-21T18:00:00Z'));
      const { usage }: Arranged = arrange(vi.fn(() => Promise.resolve(NOVEMBER)));
      await flush();

      await vi.advanceTimersByTimeAsync(2 * 60_000);
      document.dispatchEvent(new Event('visibilitychange'));
      await flush();
      expect(usage).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(4 * 60_000);
      document.dispatchEvent(new Event('visibilitychange'));
      await flush();
      expect(usage).toHaveBeenCalledTimes(2);
    });
  });

  it('reads the counters of the next organization after a switch', async () => {
    const { store, usage, organization }: Arranged = arrange(
      vi.fn(() => Promise.resolve(NOVEMBER)),
    );
    await settle();

    organization.set({ id: 'o2', slug: 'studio-sud', name: 'Studio Sud' });
    TestBed.tick();
    expect(store.state()).toBe('loading');
    await settle();

    expect(usage).toHaveBeenCalledTimes(2);
    expect(store.state()).toBe('ready');
  });
});
