import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { ApplicationRef, type DebugElement, signal, type WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideCadenwayIcons } from '@cadenway/icons';
import { CwMeter } from '@cadenway/ui/components/meter';
import { CwToastService } from '@cadenway/ui/components/toast';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
  type WorkspaceOrganization,
} from '@features/workspace/ports/workspace-context';

import { BillingApi } from '../../../data-access/services/billing-api/billing-api.service';
import { LargestFilesApi } from '../../../data-access/services/largest-files-api/largest-files-api.service';
import type {
  MonthlyCounter,
  MonthlyUsage,
} from '../../../models/billing-usage/billing-usage.interface';
import type { OrganizationSubscription } from '../../../models/organization-subscription/organization-subscription.interface';
import { SubscriptionStore } from '../../../state/subscription/subscription.store';
import { QuotasPage } from './quotas-page.component';

/**
 * Constant workspace
 *
 * @description
 * Atelier Nord, whose owner is signed in.
 *
 * @type {WorkspaceContextPort}
 */
const workspace: WorkspaceContextPort = {
  user: signal({
    id: 'u1',
    name: 'Camille Martin',
    firstName: 'Camille',
    displayName: null,
    email: 'camille.martin@ateliernord.fr',
    initials: 'CM',
  }),
  organization: signal({
    id: 'o1',
    slug: 'atelier-nord',
    name: 'Atelier Nord',
    initials: 'AN',
    role: 'owner',
    plan: 'team',
  }),
  role: signal('owner'),
  can: () => true,
};

/**
 * Function usage
 *
 * @description
 * The mockup's Team plan (`Organisation.dc.html` lines 1627-1634) with the given seats and
 * storage used: 25 seats, 100 GB and 4 guests.
 *
 * @param {number} seatsUsed - Seats taken.
 * @param {number} storageUsedBytes - Bytes of attachments.
 * @returns {OrganizationSubscription} The subscription.
 */
function usage(seatsUsed: number, storageUsedBytes: number): OrganizationSubscription {
  return {
    plan: 'team',
    seatsUsed,
    seatsLimit: 25,
    storageUsedBytes,
    storageLimitBytes: 100_000_000_000,
    guestCount: 4,
  };
}

/**
 * Function httpError
 *
 * @description
 * A Billing refusal as the generated client rejects it.
 *
 * @param {number} status - HTTP status.
 * @param {Record<string, string>} [headers] - Response headers.
 * @returns {Error} The rejection.
 */
function httpError(status: number, headers: Record<string, string> = {}): Error {
  return new Error('Billing refused', {
    cause: new HttpErrorResponse({
      status,
      url: '/v1/billing/subscription',
      headers: new HttpHeaders(headers),
    }),
  });
}

/**
 * Function refusedUsage
 *
 * @description
 * A monthly counters read Billing refuses (`403`), which shows nothing.
 *
 * @returns {Mock<() => Promise<MonthlyUsage>>} The fake.
 */
function refusedUsage(): Mock<() => Promise<MonthlyUsage>> {
  return vi.fn(() => Promise.reject(httpError(403)));
}

/**
 * Function counter
 *
 * @description
 * A counter limited to `limit`, measured since the start of November 2026.
 *
 * @param {number} used - Units counted.
 * @param {number} limit - Monthly limit.
 * @returns {MonthlyCounter} The counter.
 */
function counter(used: number, limit: number): MonthlyCounter {
  return {
    used,
    allowance: { kind: 'limited', limit },
    measuredSince: Date.parse('2026-11-01T00:00:00Z'),
  };
}

/**
 * Function november
 *
 * @description
 * Monthly counters of November 2026, by default the mockup's 412,000 of 500,000 API calls and
 * 8,214 of 10,000 automation runs (`Organisation.dc.html` lines 1631-1632).
 *
 * @param {MonthlyCounter} [apiCalls] - The API calls.
 * @param {MonthlyCounter} [automationRuns] - The automation runs.
 * @returns {MonthlyUsage} The counters.
 */
function november(
  apiCalls: MonthlyCounter = counter(412_000, 500_000),
  automationRuns: MonthlyCounter = counter(8214, 10_000),
): MonthlyUsage {
  return {
    periodStart: Date.parse('2026-11-01T00:00:00Z'),
    periodEnd: Date.parse('2026-12-01T00:00:00Z'),
    apiCalls,
    automationRuns,
  };
}

/**
 * Function atClock
 *
 * @description
 * Fakes the clock only (the reads keep their real timers) at the given instant.
 *
 * @param {string} instant - ISO 8601 instant.
 */
function atClock(instant: string): void {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(instant));
}

/**
 * Function rowIds
 *
 * @description
 * The test ids of the limits card's rows, in their order.
 *
 * @param {HTMLElement} host - The page element.
 * @returns {string[]} The ids.
 */
function rowIds(host: HTMLElement): string[] {
  return [...host.querySelectorAll('[data-testid^="quota-"]')]
    .map((element: Element) => element.getAttribute('data-testid') ?? '')
    .filter((id: string) => !id.endsWith('-retry'));
}

/**
 * Interface Rendered
 *
 * @description
 * The rendered page and its fakes.
 */
interface Rendered {
  // #region Properties
  /**
   * Property fixture
   *
   * @description
   * The page.
   *
   * @type {ComponentFixture<QuotasPage>}
   * @readonly
   */
  readonly fixture: ComponentFixture<QuotasPage>;

  /**
   * Property toasts
   *
   * @description
   * Fake of the toast service.
   *
   * @type {{ success: Mock; error: Mock }}
   * @readonly
   */
  readonly toasts: { success: Mock; error: Mock };
  // #endregion
}

/**
 * Function render
 *
 * @description
 * Renders the page over the shared store, whose Billing reads are faked.
 *
 * @param {Mock<() => Promise<OrganizationSubscription>>} subscription - Fake of the Billing read.
 * @param {Mock<() => Promise<MonthlyUsage>>} [monthly] - Fake of the monthly counters read,
 * refused with a `403` by default (nothing shown).
 * @returns {Rendered} The page and its fakes.
 */
function render(
  subscription: Mock<() => Promise<OrganizationSubscription>>,
  monthly: Mock<() => Promise<MonthlyUsage>> = refusedUsage(),
): Rendered {
  const toasts: { success: Mock; error: Mock } = { success: vi.fn(), error: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideCadenwayIcons(),
      { provide: WORKSPACE_CONTEXT, useValue: workspace },
      { provide: BillingApi, useValue: { subscription, usage: monthly } },
      { provide: CwToastService, useValue: toasts },
      SubscriptionStore,
    ],
  });
  const fixture: ComponentFixture<QuotasPage> = TestBed.createComponent(QuotasPage);
  fixture.detectChanges();
  return { fixture, toasts };
}

/**
 * Function renderAfterRead
 *
 * @description
 * Renders the page once the shared store already answered, as when the person comes from another
 * page of the organization.
 *
 * @param {Mock<() => Promise<OrganizationSubscription>>} subscription - Fake of the Billing read.
 * @param {Mock<() => Promise<MonthlyUsage>>} [monthly] - Fake of the monthly counters read.
 * @returns {Promise<Rendered>} The page and its fakes, before its own refresh settled.
 */
async function renderAfterRead(
  subscription: Mock<() => Promise<OrganizationSubscription>>,
  monthly: Mock<() => Promise<MonthlyUsage>> = refusedUsage(),
): Promise<Rendered> {
  const toasts: { success: Mock; error: Mock } = { success: vi.fn(), error: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideCadenwayIcons(),
      { provide: WORKSPACE_CONTEXT, useValue: workspace },
      { provide: BillingApi, useValue: { subscription, usage: monthly } },
      { provide: CwToastService, useValue: toasts },
      SubscriptionStore,
    ],
  });
  TestBed.inject(SubscriptionStore);
  await TestBed.inject(ApplicationRef).whenStable();
  const fixture: ComponentFixture<QuotasPage> = TestBed.createComponent(QuotasPage);
  fixture.detectChanges();
  return { fixture, toasts };
}

/**
 * Function settle
 *
 * @description
 * Waits for the read and renders its outcome.
 *
 * @param {ComponentFixture<QuotasPage>} fixture - The page.
 * @returns {Promise<HTMLElement>} The page element.
 */
async function settle(fixture: ComponentFixture<QuotasPage>): Promise<HTMLElement> {
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

/**
 * Function row
 *
 * @description
 * A row of the limits card by its quota.
 *
 * @param {HTMLElement} host - The page element.
 * @param {string} id - `seats`, `storage` or `guests`.
 * @returns {HTMLElement | null} The row, when rendered.
 */
function row(host: HTMLElement, id: string): HTMLElement | null {
  return host.querySelector<HTMLElement>(`[data-testid="quota-${id}"]`);
}

describe('QuotasPage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('shows the section skeleton, then the mockup meters with their zones and notes', async () => {
    let answer: (value: OrganizationSubscription) => void = () => undefined;
    const { fixture }: Rendered = render(
      vi.fn(
        () =>
          new Promise<OrganizationSubscription>((resolve) => {
            answer = resolve;
          }),
      ),
    );
    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(host.querySelector('[role="status"]')?.getAttribute('aria-label')).toBe(
        'Loading the section',
      );
    });

    answer(usage(18, 92_400_000_000));
    await settle(fixture);

    expect(host.querySelector('[data-testid="quotas-skeleton"]')).toBeNull();
    expect(host.querySelector('h1')?.textContent.trim()).toBe('Quotas and usage');
    expect(host.querySelector('h2')?.textContent.trim()).toBe('Team plan limits');
    expect(host.textContent).toContain('alert threshold at 80%');
    expect(
      fixture.debugElement
        .queryAll(By.directive(CwMeter))
        .map((meter: DebugElement) => (meter.componentInstance as CwMeter).marker()),
    ).toEqual([20, 80_000_000_000]);
    expect(row(host, 'seats')?.getAttribute('data-zone')).toBe('normal');
    expect(
      row(host, 'seats')?.querySelector('[role="meter"]')?.getAttribute('aria-valuetext'),
    ).toBe('18 / 25');
    expect(row(host, 'seats')?.textContent).toContain('7 free seats. Guests do not take a seat.');
    expect(row(host, 'storage')?.getAttribute('data-zone')).toBe('critical');
    expect(row(host, 'storage')?.textContent).toContain('92.4 GB / 100 GB');
    expect(row(host, 'storage')?.textContent).toContain(
      'Critical: beyond 100 GB, new attachments will be refused.',
    );
    expect(row(host, 'guests')?.querySelector('[role="meter"]')).toBeNull();
    expect(row(host, 'guests')?.textContent).toContain('Guests');
    expect(row(host, 'guests')?.textContent).toContain('4');
    expect(row(host, 'guests')?.textContent).toContain('Free, limited to specific lists.');
    expect(host.textContent).not.toContain('API calls');
    expect(host.textContent).not.toContain('Webhooks');
  });

  it('turns a meter high from 80 % and writes the room left, with a singular free seat', async () => {
    const { fixture }: Rendered = render(vi.fn(() => Promise.resolve(usage(24, 85_000_000_000))));
    const host: HTMLElement = await settle(fixture);

    expect(row(host, 'seats')?.getAttribute('data-zone')).toBe('critical');
    expect(row(host, 'seats')?.textContent).toContain('1 free seat. Guests do not take a seat.');
    expect(row(host, 'storage')?.getAttribute('data-zone')).toBe('high');
    expect(row(host, 'storage')?.textContent).toContain(
      'High: 15 GB free before new attachments are refused.',
    );
  });

  it('opens the largest files dialog from See files', async () => {
    const page: Mock = vi.fn(() =>
      Promise.resolve({
        items: [{ redacted: true, sizeBytes: 23_068_672, uploadedAt: '2026-09-03T16:20:00Z' }],
        nextCursor: null,
      }),
    );
    TestBed.overrideProvider(LargestFilesApi, { useValue: { page } });
    const { fixture }: Rendered = render(vi.fn(() => Promise.resolve(usage(18, 92_400_000_000))));
    const host: HTMLElement = await settle(fixture);

    host.querySelector<HTMLButtonElement>('[data-testid="quotas-files"]')?.click();

    await expect
      .poll(() => {
        fixture.detectChanges();
        return document.querySelector('[data-testid="largest-file"]')?.textContent;
      })
      .toContain('Private file');
    expect(page).toHaveBeenCalledWith(null, 20);
    document.querySelectorAll('.cdk-overlay-container').forEach((node: Element) => {
      node.remove();
    });
  });

  it('writes the free room of a storage below 80 %', async () => {
    const { fixture }: Rendered = render(vi.fn(() => Promise.resolve(usage(20, 40_000_000_000))));
    const host: HTMLElement = await settle(fixture);

    expect(row(host, 'seats')?.getAttribute('data-zone')).toBe('high');
    expect(row(host, 'storage')?.getAttribute('data-zone')).toBe('normal');
    expect(row(host, 'storage')?.textContent).toContain('60 GB free.');
  });

  it('shows the error panel on a failed read and reads again on Retry', async () => {
    const subscription: Mock<() => Promise<OrganizationSubscription>> = vi
      .fn<() => Promise<OrganizationSubscription>>()
      .mockRejectedValueOnce(httpError(503))
      .mockResolvedValue(usage(18, 92_400_000_000));
    const { fixture }: Rendered = render(subscription);
    const host: HTMLElement = await settle(fixture);

    expect(host.querySelector('[data-testid="quotas-failed"]')?.getAttribute('role')).toBe('alert');
    expect(host.textContent).toContain('Could not load this section');
    expect(row(host, 'seats')).toBeNull();

    host.querySelector<HTMLButtonElement>('[data-testid="quotas-retry"]')?.click();
    await settle(fixture);

    expect(subscription).toHaveBeenCalledTimes(2);
    expect(host.querySelector('[data-testid="quotas-failed"]')).toBeNull();
    expect(row(host, 'seats')?.textContent).toContain('18 / 25');
  });

  it('shows neither meters nor an error when billing refuses the person', async () => {
    const { fixture }: Rendered = render(vi.fn(() => Promise.reject(httpError(403))));
    const host: HTMLElement = await settle(fixture);

    expect(host.querySelector('[data-testid="quotas-failed"]')).toBeNull();
    expect(host.querySelector('[data-testid="quotas-skeleton"]')).toBeNull();
    expect(row(host, 'seats')).toBeNull();
  });

  it('reads the figures again when the page opens over an earlier read', async () => {
    const subscription: Mock<() => Promise<OrganizationSubscription>> = vi
      .fn<() => Promise<OrganizationSubscription>>()
      .mockResolvedValueOnce(usage(18, 92_400_000_000))
      .mockResolvedValue(usage(20, 95_000_000_000));
    const { fixture }: Rendered = await renderAfterRead(subscription);
    const host: HTMLElement = fixture.nativeElement as HTMLElement;

    expect(row(host, 'seats')?.textContent).toContain('18 / 25');
    await vi.waitFor(async () => {
      await settle(fixture);
      expect(row(host, 'seats')?.textContent).toContain('20 / 25');
    });
    expect(subscription).toHaveBeenCalledTimes(2);
    expect(row(host, 'storage')?.textContent).toContain('95 GB / 100 GB');
    expect(host.querySelector('[data-testid="quotas-refresh-failed"]')).toBeNull();
  });

  it('sends no second read when the page opens during the first one', async () => {
    const subscription: Mock<() => Promise<OrganizationSubscription>> = vi.fn(() =>
      Promise.resolve(usage(18, 92_400_000_000)),
    );
    const { fixture }: Rendered = render(subscription);
    await settle(fixture);

    expect(subscription).toHaveBeenCalledTimes(1);
  });

  it('keeps the figures with a note when the refresh fails, and refreshes on Retry', async () => {
    const subscription: Mock<() => Promise<OrganizationSubscription>> = vi
      .fn<() => Promise<OrganizationSubscription>>()
      .mockResolvedValueOnce(usage(18, 92_400_000_000))
      .mockRejectedValueOnce(httpError(503))
      .mockResolvedValue(usage(19, 92_400_000_000));
    const { fixture }: Rendered = await renderAfterRead(subscription);
    const host: HTMLElement = fixture.nativeElement as HTMLElement;

    await vi.waitFor(async () => {
      await settle(fixture);
      expect(host.querySelector('[data-testid="quotas-refresh-failed"]')?.textContent).toContain(
        'The latest usage could not be loaded. The figures shown may be out of date.',
      );
    });
    expect(host.querySelector('[data-testid="quotas-refresh-failed"]')?.getAttribute('role')).toBe(
      'alert',
    );
    expect(host.querySelector('[data-testid="quotas-failed"]')).toBeNull();
    expect(row(host, 'seats')?.textContent).toContain('18 / 25');

    host.querySelector<HTMLButtonElement>('[data-testid="quotas-refresh-retry"]')?.click();
    await vi.waitFor(async () => {
      await settle(fixture);
      expect(row(host, 'seats')?.textContent).toContain('19 / 25');
    });
    expect(subscription).toHaveBeenCalledTimes(3);
    expect(host.querySelector('[data-testid="quotas-refresh-failed"]')).toBeNull();
  });

  it('clears the figures when the refresh finds the owner revoked', async () => {
    const subscription: Mock<() => Promise<OrganizationSubscription>> = vi
      .fn<() => Promise<OrganizationSubscription>>()
      .mockResolvedValueOnce(usage(18, 92_400_000_000))
      .mockRejectedValueOnce(httpError(403));
    const { fixture }: Rendered = await renderAfterRead(subscription);
    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    expect(row(host, 'seats')).not.toBeNull();

    await vi.waitFor(async () => {
      await settle(fixture);
      expect(row(host, 'seats')).toBeNull();
    });
    expect(host.querySelector('[data-testid="quotas-export"]')).toBeNull();
    expect(host.querySelector('[data-testid="quotas-refresh-failed"]')).toBeNull();
    expect(host.querySelector('[data-testid="quotas-failed"]')).toBeNull();
  });

  it('exports the usage read again just before, and toasts the file name', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 10, 27, 10, 0));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    let saved: Blob | undefined;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob: Blob | MediaSource) => {
      saved = blob as Blob;
      return 'blob:usage';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const subscription: Mock<() => Promise<OrganizationSubscription>> = vi
      .fn<() => Promise<OrganizationSubscription>>()
      .mockResolvedValueOnce(usage(17, 90_000_000_000))
      .mockResolvedValue(usage(18, 92_400_000_000));
    const monthly: Mock<() => Promise<MonthlyUsage>> = vi
      .fn<() => Promise<MonthlyUsage>>()
      .mockResolvedValueOnce(november(counter(400_000, 500_000), counter(8000, 10_000)))
      .mockResolvedValue(november());
    const { fixture, toasts }: Rendered = render(subscription, monthly);
    const host: HTMLElement = await settle(fixture);

    host.querySelector<HTMLButtonElement>('[data-testid="quotas-export"]')?.click();
    await vi.waitFor(() => {
      expect(toasts.success).toHaveBeenCalledWith('Export ready', {
        description: 'atelier-nord-usage-2026-11.csv downloaded.',
      });
    });

    expect(subscription).toHaveBeenCalledTimes(2);
    expect(monthly).toHaveBeenCalledTimes(2);
    expect(await saved?.text()).toBe(
      [
        'Section,Metric,Value,Limit,Usage or change',
        'Team plan limits,Seats,18,25,72.0%',
        'Team plan limits,Storage (GB),92.4,100,92.4%',
        'Team plan limits,API calls (month),412000,500000,82.4%',
        'Team plan limits,Automation runs (month),8214,10000,82.1%',
        'Team plan limits,Guests,4,,',
        '',
      ].join('\r\n'),
    );
  });

  it('writes the share above the limit as it is in the export', async () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    let saved: Blob | undefined;
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob: Blob | MediaSource) => {
      saved = blob as Blob;
      return 'blob:usage';
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const { fixture, toasts }: Rendered = render(
      vi.fn(() => Promise.resolve(usage(27, 105_000_000_000))),
      vi.fn(() => Promise.resolve(november(counter(520_000, 500_000)))),
    );
    const host: HTMLElement = await settle(fixture);

    expect(row(host, 'seats')?.getAttribute('data-zone')).toBe('critical');
    host.querySelector<HTMLButtonElement>('[data-testid="quotas-export"]')?.click();
    await vi.waitFor(() => {
      expect(toasts.success).toHaveBeenCalled();
    });

    const text: string = (await saved?.text()) ?? '';
    expect(text).toContain('Team plan limits,Seats,27,25,108.0%');
    expect(text).toContain('Team plan limits,Storage (GB),105,100,105.0%');
    expect(text).toContain('Team plan limits,API calls (month),520000,500000,104.0%');
  });

  it('writes nothing when the figures cannot be read again before the export', async () => {
    const createObjectURL: ReturnType<typeof vi.spyOn> = vi.spyOn(URL, 'createObjectURL');
    const subscription: Mock<() => Promise<OrganizationSubscription>> = vi
      .fn<() => Promise<OrganizationSubscription>>()
      .mockResolvedValueOnce(usage(18, 92_400_000_000))
      .mockRejectedValue(httpError(503));
    const { fixture, toasts }: Rendered = render(
      subscription,
      vi.fn(() => Promise.resolve(november())),
    );
    const host: HTMLElement = await settle(fixture);

    host.querySelector<HTMLButtonElement>('[data-testid="quotas-export"]')?.click();
    await vi.waitFor(async () => {
      await settle(fixture);
      expect(host.querySelector('[data-testid="quotas-refresh-failed"]')).not.toBeNull();
    });

    expect(createObjectURL).not.toHaveBeenCalled();
    expect(toasts.success).not.toHaveBeenCalled();
    expect(row(host, 'seats')?.textContent).toContain('18 / 25');
  });

  it('toasts why when the browser refuses the download', async () => {
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      throw new Error('Blocked');
    });
    const { fixture, toasts }: Rendered = render(
      vi.fn(() => Promise.resolve(usage(18, 92_400_000_000))),
      vi.fn(() => Promise.resolve(november())),
    );
    const host: HTMLElement = await settle(fixture);

    host.querySelector<HTMLButtonElement>('[data-testid="quotas-export"]')?.click();

    await vi.waitFor(() => {
      expect(toasts.error).toHaveBeenCalledWith('Export not possible', {
        description:
          'The browser blocked the download. Allow downloads for this page, then try again.',
      });
    });
    expect(toasts.success).not.toHaveBeenCalled();
  });

  describe('monthly counters', () => {
    it('shows the mockup API calls and automation runs, the cycle and the forecast', async () => {
      atClock('2026-11-21T18:00:00Z');
      const { fixture }: Rendered = render(
        vi.fn(() => Promise.resolve(usage(18, 92_400_000_000))),
        vi.fn(() => Promise.resolve(november())),
      );
      const host: HTMLElement = await settle(fixture);

      expect(host.querySelector('[data-testid="quotas-cycle"]')?.textContent.trim()).toBe(
        'Cycle from November 1 to 30, 2026 · monthly counters reset in 10 days.',
      );
      expect(rowIds(host)).toEqual([
        'quota-seats',
        'quota-storage',
        'quota-api-calls',
        'quota-automation-runs',
        'quota-guests',
      ]);
      const api: HTMLElement | null = row(host, 'api-calls');
      expect(api?.getAttribute('data-zone')).toBe('high');
      expect(api?.querySelector('[role="meter"]')?.getAttribute('aria-valuetext')).toBe(
        '412,000 / 500,000',
      );
      expect(api?.textContent).toContain('API calls (month)');
      expect(api?.textContent).toContain(
        'High: at the current pace, the limit will be reached on November 26.',
      );
      const runs: HTMLElement | null = row(host, 'automation-runs');
      expect(runs?.getAttribute('data-zone')).toBe('high');
      expect(runs?.querySelector('[role="meter"]')?.getAttribute('aria-valuetext')).toBe(
        '8,214 / 10,000',
      );
      expect(runs?.textContent).toContain('Automation runs (month)');
      expect(runs?.textContent).toContain(
        'High: at the current pace, the limit will be reached on November 26.',
      );
      expect(
        fixture.debugElement
          .queryAll(By.directive(CwMeter))
          .map((meter: DebugElement) => (meter.componentInstance as CwMeter).marker()),
      ).toEqual([20, 80_000_000_000, 400_000, 8000]);
    });

    it('writes the room left at a pace that ends the month below the limit, and a limit reached', async () => {
      atClock('2026-11-21T18:00:00Z');
      const { fixture }: Rendered = render(
        vi.fn(() => Promise.resolve(usage(18, 92_400_000_000))),
        vi.fn(() => Promise.resolve(november(counter(100_000, 500_000), counter(10_000, 10_000)))),
      );
      const host: HTMLElement = await settle(fixture);

      expect(row(host, 'api-calls')?.getAttribute('data-zone')).toBe('normal');
      expect(row(host, 'api-calls')?.textContent).toContain('400,000 left this month.');
      expect(row(host, 'automation-runs')?.getAttribute('data-zone')).toBe('critical');
      expect(row(host, 'automation-runs')?.textContent).toContain(
        'Critical: the monthly limit is reached.',
      );
    });

    it('shows an unlimited or contract counter without a gauge, and when counting started', async () => {
      atClock('2026-12-20T10:00:00Z');
      const since: number = Date.parse('2026-12-14T09:30:00Z');
      const { fixture }: Rendered = render(
        vi.fn(() => Promise.resolve(usage(18, 92_400_000_000))),
        vi.fn(() =>
          Promise.resolve({
            periodStart: Date.parse('2026-12-01T00:00:00Z'),
            periodEnd: Date.parse('2027-01-01T00:00:00Z'),
            apiCalls: { used: 912_400, allowance: { kind: 'contract' }, measuredSince: since },
            automationRuns: { used: 37, allowance: { kind: 'unlimited' }, measuredSince: since },
          } satisfies MonthlyUsage),
        ),
      );
      const host: HTMLElement = await settle(fixture);

      expect(host.querySelector('[data-testid="quotas-cycle"]')?.textContent.trim()).toBe(
        'Cycle from December 1 to 31, 2026 · monthly counters reset in 12 days.',
      );
      expect(row(host, 'api-calls')?.querySelector('[role="meter"]')).toBeNull();
      expect(row(host, 'api-calls')?.textContent).toContain('912,400');
      expect(row(host, 'api-calls')?.textContent).toContain(
        'Set by your contract. Counted since December 14.',
      );
      expect(row(host, 'automation-runs')?.querySelector('[role="meter"]')).toBeNull();
      expect(row(host, 'automation-runs')?.textContent).toContain('37');
      expect(row(host, 'automation-runs')?.textContent).toContain(
        'Unlimited. Counted since December 14.',
      );
    });

    it('holds the counters gauges as skeletons while they are read', async () => {
      const { fixture }: Rendered = render(
        vi.fn(() => Promise.resolve(usage(18, 92_400_000_000))),
        vi.fn(() => new Promise<MonthlyUsage>(() => undefined)),
      );
      const host: HTMLElement = fixture.nativeElement as HTMLElement;
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(row(host, 'seats')?.textContent).toContain('18 / 25');
      });
      expect(row(host, 'api-calls')?.textContent).toContain('API calls (month)');
      expect(row(host, 'api-calls')?.getAttribute('aria-busy')).toBe('true');
      expect(row(host, 'automation-runs')?.getAttribute('aria-busy')).toBe('true');
      expect(host.querySelector('[data-testid="quotas-cycle"]')).toBeNull();
    });

    it('shows Billing unavailable in their place with its Retry-After, and reads again on Retry', async () => {
      atClock('2026-11-21T18:00:00Z');
      const monthly: Mock<() => Promise<MonthlyUsage>> = vi
        .fn<() => Promise<MonthlyUsage>>()
        .mockRejectedValueOnce(httpError(503, { 'Retry-After': '30' }))
        .mockResolvedValue(november());
      const { fixture }: Rendered = render(
        vi.fn(() => Promise.resolve(usage(18, 92_400_000_000))),
        monthly,
      );
      const host: HTMLElement = await settle(fixture);

      const failure: HTMLElement | null = row(host, 'monthly-usage');
      expect(failure?.getAttribute('role')).toBe('alert');
      expect(failure?.textContent).toContain(
        'The monthly API calls and automation runs are unavailable right now.',
      );
      expect(failure?.textContent).toContain('Try again in 30 seconds.');
      expect(row(host, 'seats')?.textContent).toContain('18 / 25');
      expect(row(host, 'guests')).not.toBeNull();
      expect(host.querySelector('[data-testid="quotas-failed"]')).toBeNull();

      host.querySelector<HTMLButtonElement>('[data-testid="quota-monthly-usage-retry"]')?.click();
      await vi.waitFor(async () => {
        await settle(fixture);
        expect(row(host, 'api-calls')?.textContent).toContain('412,000 / 500,000');
      });
      expect(monthly).toHaveBeenCalledTimes(2);
      expect(row(host, 'monthly-usage')).toBeNull();
    });

    it('tells another failure apart from an unavailable Billing', async () => {
      const { fixture }: Rendered = render(
        vi.fn(() => Promise.resolve(usage(18, 92_400_000_000))),
        vi.fn(() => Promise.reject(httpError(500))),
      );
      const host: HTMLElement = await settle(fixture);

      expect(row(host, 'monthly-usage')?.textContent).toContain(
        'The monthly API calls and automation runs could not be loaded.',
      );
      expect(row(host, 'monthly-usage')?.textContent).toContain('Try again in a moment.');
    });

    it('exports the counters with their limits and shares', async () => {
      atClock('2026-11-27T10:00:00Z');
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
      let saved: Blob | undefined;
      vi.spyOn(URL, 'createObjectURL').mockImplementation((blob: Blob | MediaSource) => {
        saved = blob as Blob;
        return 'blob:usage';
      });
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
      const { fixture, toasts }: Rendered = render(
        vi.fn(() => Promise.resolve(usage(18, 92_400_000_000))),
        vi.fn(() =>
          Promise.resolve(
            november(counter(412_000, 500_000), {
              used: 37,
              allowance: { kind: 'unlimited' },
              measuredSince: Date.parse('2026-11-01T00:00:00Z'),
            }),
          ),
        ),
      );
      const host: HTMLElement = await settle(fixture);

      host.querySelector<HTMLButtonElement>('[data-testid="quotas-export"]')?.click();
      await vi.waitFor(() => {
        expect(toasts.success).toHaveBeenCalled();
      });

      expect(await saved?.text()).toBe(
        [
          'Section,Metric,Value,Limit,Usage or change',
          'Team plan limits,Seats,18,25,72.0%',
          'Team plan limits,Storage (GB),92.4,100,92.4%',
          'Team plan limits,API calls (month),412000,500000,82.4%',
          'Team plan limits,Automation runs (month),37,,',
          'Team plan limits,Guests,4,,',
          '',
        ].join('\r\n'),
      );
    });

    it.each([
      ['still being read', (): Promise<MonthlyUsage> => new Promise<MonthlyUsage>(() => undefined)],
      ['failed', (): Promise<MonthlyUsage> => Promise.reject(httpError(500))],
    ])(
      'writes nothing and shows the refresh note when the counters, %s, cannot be read again',
      async (_case: string, first: () => Promise<MonthlyUsage>) => {
        const createObjectURL: ReturnType<typeof vi.spyOn> = vi.spyOn(URL, 'createObjectURL');
        const monthly: Mock<() => Promise<MonthlyUsage>> = vi
          .fn<() => Promise<MonthlyUsage>>()
          .mockImplementationOnce(first)
          .mockRejectedValueOnce(httpError(500))
          .mockResolvedValue(november());
        const { fixture, toasts }: Rendered = render(
          vi.fn(() => Promise.resolve(usage(18, 92_400_000_000))),
          monthly,
        );
        const host: HTMLElement = fixture.nativeElement as HTMLElement;
        await vi.waitFor(() => {
          fixture.detectChanges();
          expect(row(host, 'seats')).not.toBeNull();
        });

        host.querySelector<HTMLButtonElement>('[data-testid="quotas-export"]')?.click();
        await vi.waitFor(() => {
          fixture.detectChanges();
          expect(
            host.querySelector('[data-testid="quotas-refresh-failed"]')?.getAttribute('role'),
          ).toBe('alert');
        });
        expect(createObjectURL).not.toHaveBeenCalled();
        expect(toasts.success).not.toHaveBeenCalled();

        host.querySelector<HTMLButtonElement>('[data-testid="quotas-refresh-retry"]')?.click();
        await vi.waitFor(() => {
          fixture.detectChanges();
          expect(row(host, 'api-calls')?.textContent).toContain('412,000 / 500,000');
        });
        expect(monthly).toHaveBeenCalledTimes(3);
        expect(host.querySelector('[data-testid="quotas-refresh-failed"]')).toBeNull();
      },
    );

    it('writes nothing when the organization changes during the export', async () => {
      const organization: WritableSignal<WorkspaceOrganization> = signal(workspace.organization());
      TestBed.overrideProvider(WORKSPACE_CONTEXT, { useValue: { ...workspace, organization } });
      const createObjectURL: ReturnType<typeof vi.spyOn> = vi.spyOn(URL, 'createObjectURL');
      let answer: (value: MonthlyUsage) => void = () => undefined;
      const monthly: Mock<() => Promise<MonthlyUsage>> = vi
        .fn<() => Promise<MonthlyUsage>>()
        .mockResolvedValueOnce(november())
        .mockImplementationOnce(
          () =>
            new Promise<MonthlyUsage>((resolve) => {
              answer = resolve;
            }),
        )
        .mockResolvedValue(november());
      const { fixture, toasts }: Rendered = render(
        vi.fn(() => Promise.resolve(usage(18, 92_400_000_000))),
        monthly,
      );
      const host: HTMLElement = await settle(fixture);

      host.querySelector<HTMLButtonElement>('[data-testid="quotas-export"]')?.click();
      await vi.waitFor(() => {
        expect(monthly).toHaveBeenCalledTimes(2);
      });
      organization.set({ ...organization(), id: 'o2', slug: 'studio-sud', name: 'Studio Sud' });
      answer(november());

      await vi.waitFor(() => {
        expect(toasts.error).toHaveBeenCalledWith('Export not possible', {
          description: 'The organization changed during the export. Try again.',
        });
      });
      expect(createObjectURL).not.toHaveBeenCalled();
      expect(toasts.success).not.toHaveBeenCalled();
    });

    it('exports the newer period when an older refresh answers after the month boundary read', async () => {
      vi.useFakeTimers({
        toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
      });
      vi.setSystemTime(new Date('2026-11-30T23:59:00Z'));
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
      let saved: Blob | undefined;
      vi.spyOn(URL, 'createObjectURL').mockImplementation((blob: Blob | MediaSource) => {
        saved = blob as Blob;
        return 'blob:usage';
      });
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
      let answer: (value: MonthlyUsage) => void = () => undefined;
      const monthly: Mock<() => Promise<MonthlyUsage>> = vi
        .fn<() => Promise<MonthlyUsage>>()
        .mockResolvedValueOnce(november())
        .mockImplementationOnce(
          () =>
            new Promise<MonthlyUsage>((resolve) => {
              answer = resolve;
            }),
        )
        .mockResolvedValue({
          periodStart: Date.parse('2026-12-01T00:00:00Z'),
          periodEnd: Date.parse('2027-01-01T00:00:00Z'),
          apiCalls: counter(120, 500_000),
          automationRuns: counter(3, 10_000),
        });
      const { fixture, toasts }: Rendered = render(
        vi.fn(() => Promise.resolve(usage(18, 92_400_000_000))),
        monthly,
      );
      const host: HTMLElement = fixture.nativeElement as HTMLElement;
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();

      host.querySelector<HTMLButtonElement>('[data-testid="quotas-export"]')?.click();
      await vi.advanceTimersByTimeAsync(0);
      expect(monthly).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(2 * 60_000);
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(0);
      expect(monthly).toHaveBeenCalledTimes(3);

      answer(november());
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();

      expect(toasts.success).toHaveBeenCalledWith('Export ready', {
        description: 'atelier-nord-usage-2026-12.csv downloaded.',
      });
      const text: string = (await saved?.text()) ?? '';
      expect(text).toContain('Team plan limits,API calls (month),120,500000,0.0%');
      expect(text).not.toContain('412000');
      expect(row(host, 'api-calls')?.textContent).toContain('120 / 500,000');
    });

    it('clears the counters and writes nothing when Billing refuses their refresh', async () => {
      const createObjectURL: ReturnType<typeof vi.spyOn> = vi.spyOn(URL, 'createObjectURL');
      const { fixture, toasts }: Rendered = render(
        vi.fn(() => Promise.resolve(usage(18, 92_400_000_000))),
        vi
          .fn<() => Promise<MonthlyUsage>>()
          .mockResolvedValueOnce(november())
          .mockRejectedValue(httpError(403)),
      );
      const host: HTMLElement = await settle(fixture);
      expect(row(host, 'api-calls')).not.toBeNull();

      host.querySelector<HTMLButtonElement>('[data-testid="quotas-export"]')?.click();
      await vi.waitFor(() => {
        expect(toasts.error).toHaveBeenCalledWith('Export not possible', {
          description: 'Billing no longer gives you the usage of this organization.',
        });
      });
      fixture.detectChanges();

      expect(createObjectURL).not.toHaveBeenCalled();
      expect(row(host, 'api-calls')).toBeNull();
      expect(host.querySelector('[data-testid="quotas-cycle"]')).toBeNull();
      expect(row(host, 'seats')?.textContent).toContain('18 / 25');
    });

    it('measures the forecast pace when the counters were received, not at the clock', async () => {
      let visibility: DocumentVisibilityState = 'visible';
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: (): DocumentVisibilityState => visibility,
      });
      try {
        vi.useFakeTimers({
          toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
        });
        vi.setSystemTime(new Date('2026-11-21T18:00:00Z'));
        const monthly: Mock<() => Promise<MonthlyUsage>> = vi.fn(() => Promise.resolve(november()));
        const { fixture }: Rendered = render(
          vi.fn(() => Promise.resolve(usage(18, 92_400_000_000))),
          monthly,
        );
        const host: HTMLElement = fixture.nativeElement as HTMLElement;
        await vi.advanceTimersByTimeAsync(0);
        fixture.detectChanges();
        const forecast: string =
          'High: at the current pace, the limit will be reached on November 26.';
        expect(row(host, 'automation-runs')?.textContent).toContain(forecast);

        visibility = 'hidden';
        document.dispatchEvent(new Event('visibilitychange'));
        await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
        fixture.detectChanges();

        expect(monthly).toHaveBeenCalledTimes(1);
        expect(row(host, 'automation-runs')?.textContent).toContain(forecast);
        expect(host.querySelector('[data-testid="quotas-cycle"]')?.textContent).toContain(
          'monthly counters reset in 9 days.',
        );
      } finally {
        Reflect.deleteProperty(document, 'visibilityState');
      }
    });

    it('reads the counters again when the month ends while the page is open', async () => {
      vi.useFakeTimers({
        toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
      });
      vi.setSystemTime(new Date('2026-11-30T23:58:00Z'));
      const monthly: Mock<() => Promise<MonthlyUsage>> = vi
        .fn<() => Promise<MonthlyUsage>>()
        .mockResolvedValueOnce(november())
        .mockResolvedValue({
          periodStart: Date.parse('2026-12-01T00:00:00Z'),
          periodEnd: Date.parse('2027-01-01T00:00:00Z'),
          apiCalls: counter(120, 500_000),
          automationRuns: counter(3, 10_000),
        });
      const { fixture }: Rendered = render(
        vi.fn(() => Promise.resolve(usage(18, 92_400_000_000))),
        monthly,
      );
      const host: HTMLElement = fixture.nativeElement as HTMLElement;
      const cycle: () => string | undefined = (): string | undefined => {
        fixture.detectChanges();
        return host.querySelector('[data-testid="quotas-cycle"]')?.textContent.trim();
      };
      await vi.advanceTimersByTimeAsync(0);
      expect(cycle()).toBe('Cycle from November 1 to 30, 2026 · monthly counters reset in 1 day.');

      await vi.advanceTimersByTimeAsync(2 * 60_000);
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(0);

      expect(monthly).toHaveBeenCalledTimes(2);
      expect(cycle()).toBe(
        'Cycle from December 1 to 31, 2026 · monthly counters reset in 31 days.',
      );
      expect(row(host, 'api-calls')?.textContent).toContain('120 / 500,000');
    });
  });
});
