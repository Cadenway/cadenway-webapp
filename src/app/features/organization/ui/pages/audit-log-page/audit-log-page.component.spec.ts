import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withErrorBoundaries } from '@angular/router';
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

import { AuditLogApi } from '../../../data-access/services/audit-log-api/audit-log-api.service';
import type {
  AuditEntryPageView,
  AuditEntryView,
} from '../../../models/audit-entry/audit-entry.interface';
import { AuditLogPage } from './audit-log-page.component';

/**
 * Constant NO_DETAILS
 *
 * @description
 * Details of an entry that records none.
 *
 * @type {AuditEntryView['details']}
 */
const NO_DETAILS: AuditEntryView['details'] = {
  role: null,
  previousRole: null,
  plan: null,
  metric: null,
  thresholdPercent: null,
  periodStart: null,
  validityDays: null,
  allowedEmailDomain: null,
  reason: null,
  previousOwnerName: null,
};

/**
 * Constant ENTRIES
 *
 * @description
 * The mockup's rows the contract records: a role change, a quota alert and an invitation.
 *
 * @type {readonly AuditEntryView[]}
 */
const ENTRIES: readonly AuditEntryView[] = [
  {
    id: 'e3',
    occurredAt: '2026-11-07T18:03:00Z',
    action: 'member.role-changed',
    kind: 'member.role-changed',
    actor: { kind: 'person', id: 'user-camille', name: 'Camille Martin' },
    target: { type: 'member', label: 'Inès Robert' },
    ipAddress: '192.0.2.14',
    details: { ...NO_DETAILS, role: 'admin', previousRole: 'member' },
  },
  {
    id: 'e2',
    occurredAt: '2026-11-07T11:47:00Z',
    action: 'quota.threshold-reached',
    kind: 'quota.threshold-reached',
    actor: { kind: 'system', id: 'billing-service', name: null },
    target: { type: 'quota', label: null },
    ipAddress: null,
    details: { ...NO_DETAILS, metric: 'storage', thresholdPercent: 80 },
  },
  {
    id: 'e1',
    occurredAt: '2026-11-06T16:20:00Z',
    action: 'invitation.issued',
    kind: 'invitation.issued',
    actor: { kind: 'person', id: 'user-ines', name: 'Inès Robert' },
    target: { type: 'invitation', label: 'marc.roux@ateliernord.fr' },
    ipAddress: '198.51.100.23',
    details: { ...NO_DETAILS, role: 'member' },
  },
];

/**
 * Constant PAGE
 *
 * @description
 * The first page of Atelier Nord's log, kept 90 days, with a next page.
 *
 * @type {AuditEntryPageView}
 */
const PAGE: AuditEntryPageView = { items: ENTRIES, nextCursor: 'c2', retentionDays: 90 };

/**
 * Function byTestId
 *
 * @description
 * Finds an element of the page by its test id.
 *
 * @param {RouterTestingHarness} harness - The harness.
 * @param {string} id - The test id.
 * @returns {HTMLElement | null} The element.
 */
function byTestId(harness: RouterTestingHarness, id: string): HTMLElement | null {
  harness.detectChanges();
  return harness.routeNativeElement?.querySelector<HTMLElement>(`[data-testid="${id}"]`) ?? null;
}

/**
 * Function texts
 *
 * @description
 * The trimmed texts of the elements with a test id.
 *
 * @param {RouterTestingHarness} harness - The harness.
 * @param {string} id - The test id.
 * @returns {string[]} The texts.
 */
function texts(harness: RouterTestingHarness, id: string): string[] {
  harness.detectChanges();
  return [
    ...(harness.routeNativeElement?.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`) ?? []),
  ].map((element: HTMLElement) => element.textContent.replace(/\s+/gu, ' ').trim());
}

describe('AuditLogPage', () => {
  let api: { page: Mock; exportCsv: Mock };
  let toasts: { success: Mock; error: Mock };

  /**
   * Function open
   *
   * @description
   * Opens the section and waits for its entries.
   *
   * @returns {Promise<RouterTestingHarness>} The harness.
   */
  async function open(): Promise<RouterTestingHarness> {
    const harness: RouterTestingHarness = await RouterTestingHarness.create('/audit-log');
    await expect.poll(() => byTestId(harness, 'audit-log-table') !== null).toBe(true);
    return harness;
  }

  beforeEach(() => {
    api = {
      page: vi.fn((_query: unknown, cursor: string | null) =>
        Promise.resolve(
          cursor === null
            ? PAGE
            : {
                items: [{ ...ENTRIES[2], id: 'e0' }],
                nextCursor: null,
                retentionDays: 90,
              },
        ),
      ),
      exportCsv: vi.fn(() =>
        Promise.resolve({
          fileName: 'atelier-nord-audit-log-2026-11-08.csv',
          content: '"Date";"Auteur"\n',
        }),
      ),
    };
    toasts = { success: vi.fn(), error: vi.fn() };
    const nord: WorkspaceOrganization = {
      id: 'org-nord',
      slug: 'atelier-nord',
      name: 'Atelier Nord',
      initials: 'AN',
      role: 'admin',
      plan: 'team',
    };
    TestBed.configureTestingModule({
      providers: [
        provideCadenwayIcons(),
        provideRouter(
          [{ path: 'audit-log', component: AuditLogPage }],
          withErrorBoundaries({ defaultErrorComponent: RouteErrorBoundary }),
        ),
        { provide: AuditLogApi, useValue: api },
        { provide: CwToastService, useValue: toasts },
        {
          provide: RuntimeConfigStore,
          useValue: { config: () => ({ apiUrl: 'http://api.test' }) },
        },
        { provide: WORKSPACE_CONTEXT, useValue: { organization: signal(nord) } },
      ],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the section skeleton, then the entries the mockup draws', async () => {
    let answer: (page: AuditEntryPageView) => void = (): void => undefined;
    api.page.mockReturnValueOnce(
      new Promise<AuditEntryPageView>((resolve: (page: AuditEntryPageView) => void) => {
        answer = resolve;
      }),
    );
    const harness: RouterTestingHarness = await RouterTestingHarness.create('/audit-log');
    expect(byTestId(harness, 'audit-log-skeleton')?.getAttribute('aria-label')).toBe(
      'Loading the section',
    );
    answer(PAGE);
    await expect.poll(() => byTestId(harness, 'audit-log-table') !== null).toBe(true);

    expect(harness.routeNativeElement?.querySelector('h1')?.textContent.trim()).toBe('Audit log');
    expect(byTestId(harness, 'audit-log-lead')?.textContent).toContain(
      'Sensitive actions of the last 90 days',
    );
    expect(texts(harness, 'audit-entry-action')).toEqual([
      'changed the role of Inès Robert Member → Administrator',
      'sent a quota alert Storage at 80%',
      'invited marc.roux@ateliernord.fr',
    ]);
    expect(
      [
        ...(harness.routeNativeElement?.querySelectorAll<HTMLElement>(
          '[data-testid="audit-entry-author"]',
        ) ?? []),
      ].map((button: HTMLElement) => button.getAttribute('aria-label')),
    ).toEqual([
      'Show only the actions of Camille Martin',
      'Show only the actions of Cadenway',
      'Show only the actions of Inès Robert',
    ]);
    expect(texts(harness, 'audit-entry-ip')).toEqual(['192.0.2.14', '—', '198.51.100.23']);
  });

  it('words the monthly quota alerts with the UTC month measured', async () => {
    const alert: AuditEntryView = ENTRIES[1];
    api.page.mockResolvedValueOnce({
      items: [
        {
          ...alert,
          id: 'q3',
          details: {
            ...NO_DETAILS,
            metric: 'api-calls',
            thresholdPercent: 80,
            periodStart: '2026-11-01T00:00:00Z',
          },
        },
        {
          ...alert,
          id: 'q2',
          details: { ...NO_DETAILS, metric: 'automation-runs', thresholdPercent: 100 },
        },
        {
          ...alert,
          id: 'q1',
          details: {
            ...NO_DETAILS,
            metric: 'guests',
            thresholdPercent: 80,
            periodStart: '2026-12-01T00:00:00Z',
          },
        },
      ],
      nextCursor: null,
      retentionDays: 90,
    });
    const harness: RouterTestingHarness = await open();

    expect(texts(harness, 'audit-entry-action')).toEqual([
      'sent a quota alert API calls (month) at 80% · November 2026',
      'sent a quota alert Automation runs (month) at 100%',
      'sent a quota alert guests at 80% · December 2026',
    ]);
  });

  it('names a retention of two years', async () => {
    api.page.mockResolvedValueOnce({ ...PAGE, retentionDays: 730 });
    const harness: RouterTestingHarness = await open();

    expect(byTestId(harness, 'audit-log-lead')?.textContent).toContain(
      'Sensitive actions of the last 2 years',
    );
  });

  it('renders a failed first read in the error boundary', async () => {
    api.page.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    const harness: RouterTestingHarness = await RouterTestingHarness.create('/audit-log');

    await expect.poll(() => harness.routeNativeElement?.textContent ?? '').toContain('Retry');
    expect(byTestId(harness, 'audit-log-table')).toBeNull();
  });

  it('tells a completed empty log apart', async () => {
    api.page.mockResolvedValueOnce({ items: [], nextCursor: null, retentionDays: 90 });
    const harness: RouterTestingHarness = await open();

    expect(byTestId(harness, 'audit-log-empty')?.textContent).toContain('No action recorded yet');
    expect(byTestId(harness, 'audit-log-more')).toBeNull();
  });

  it('narrows the log to an author and clears it', async () => {
    const harness: RouterTestingHarness = await open();

    byTestId(harness, 'audit-entry-author')?.click();
    await expect.poll(() => byTestId(harness, 'audit-log-actor') !== null).toBe(true);

    expect(api.page).toHaveBeenLastCalledWith(
      { category: null, actorId: 'user-camille', occurredFrom: null },
      null,
      50,
      expect.any(AbortSignal),
    );
    expect(byTestId(harness, 'audit-log-actor')?.textContent).toContain('Author: Camille Martin');

    byTestId(harness, 'audit-log-actor-clear')?.click();
    await expect.poll(() => byTestId(harness, 'audit-log-actor')).toBeNull();
  });

  it('shows a failed read of other filters in place, and retries it', async () => {
    const harness: RouterTestingHarness = await open();
    api.page.mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }));

    byTestId(harness, 'audit-entry-author')?.click();
    await expect.poll(() => byTestId(harness, 'audit-log-failed') !== null).toBe(true);

    byTestId(harness, 'audit-log-retry')?.click();
    await expect.poll(() => byTestId(harness, 'audit-log-table') !== null).toBe(true);
    expect(api.page).toHaveBeenCalledTimes(3);
  });

  it('shows more entries by cursor', async () => {
    const harness: RouterTestingHarness = await open();

    byTestId(harness, 'audit-log-more')?.click();
    await expect.poll(() => texts(harness, 'audit-entry-action').length).toBe(4);
    expect(byTestId(harness, 'audit-log-more')).toBeNull();
  });

  it('exports the CSV the API answers under its file name', async () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:audit');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const harness: RouterTestingHarness = await open();

    byTestId(harness, 'audit-log-export')?.click();

    await vi.waitFor(() => {
      expect(toasts.success).toHaveBeenCalledWith('Export ready', {
        description: 'atelier-nord-audit-log-2026-11-08.csv downloaded.',
      });
    });
  });

  it('explains an export refused for its size', async () => {
    api.exportCsv.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 422,
        error: { code: 'audit-log.export-row-limit-reached', details: { maxRows: 10_000 } },
      }),
    );
    const harness: RouterTestingHarness = await open();

    byTestId(harness, 'audit-log-export')?.click();

    await vi.waitFor(() => {
      expect(toasts.error).toHaveBeenCalledWith('Too many entries to export', {
        description:
          'An export holds at most 10,000 entries. Choose a shorter period or a category, then export again.',
      });
    });
  });
});
