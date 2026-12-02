import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef, signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import {
  WORKSPACE_CONTEXT,
  type WorkspaceOrganization,
} from '@features/workspace/ports/workspace-context';

import { AuditLogApi } from '../../data-access/services/audit-log-api/audit-log-api.service';
import type {
  AuditEntryPageView,
  AuditEntryView,
  AuditQuery,
} from '../../models/audit-entry/audit-entry.interface';
import {
  AUDIT_LOG_PAGE_SIZE,
  type AuditExportOutcome,
  AuditLogStore,
  type AuditLogStoreInstance,
} from './audit-log.store';

/**
 * Function entry
 *
 * @description
 * An entry of Atelier Nord's log: Camille Martin changed Ines Robert's role.
 *
 * @param {string} id - Entry id.
 * @returns {AuditEntryView} The entry.
 */
function entry(id: string): AuditEntryView {
  return {
    id,
    occurredAt: '2026-11-07T18:03:00Z',
    action: 'member.role-changed',
    kind: 'member.role-changed',
    actor: { kind: 'person', id: 'user-camille', name: 'Camille Martin' },
    target: { type: 'member', label: 'Inès Robert' },
    ipAddress: '192.0.2.14',
    details: {
      role: 'admin',
      previousRole: 'member',
      plan: null,
      metric: null,
      thresholdPercent: null,
      periodStart: null,
      validityDays: null,
      allowedEmailDomain: null,
      reason: null,
      previousOwnerName: null,
    },
  };
}

/**
 * Function organization
 *
 * @description
 * A workspace organization of the fixtures.
 *
 * @param {string} id - Organization id.
 * @returns {WorkspaceOrganization} The organization.
 */
function organization(id: string): WorkspaceOrganization {
  return { id, slug: id, name: id, initials: 'AN', role: 'admin', plan: 'team' };
}

/**
 * Constant FIRST_PAGE
 *
 * @description
 * Atelier Nord's newest entries, with a next page.
 *
 * @type {AuditEntryPageView}
 */
const FIRST_PAGE: AuditEntryPageView = {
  items: [entry('e3'), entry('e2')],
  nextCursor: 'c2',
  retentionDays: 90,
};

/**
 * Constant SECOND_PAGE
 *
 * @description
 * Atelier Nord's older entries, the last page.
 *
 * @type {AuditEntryPageView}
 */
const SECOND_PAGE: AuditEntryPageView = {
  items: [entry('e2'), entry('e1')],
  nextCursor: null,
  retentionDays: 90,
};

describe('AuditLogStore', () => {
  let api: { page: Mock; exportCsv: Mock };
  let shown: WritableSignal<WorkspaceOrganization>;

  /**
   * Function settle
   *
   * @description
   * Waits for the reads under way.
   *
   * @returns {Promise<void>} Resolves once stable.
   */
  async function settle(): Promise<void> {
    await TestBed.inject(ApplicationRef).whenStable();
  }

  /**
   * Function create
   *
   * @description
   * Creates the store and waits for its first read.
   *
   * @returns {Promise<AuditLogStoreInstance>} The store.
   */
  async function create(): Promise<AuditLogStoreInstance> {
    TestBed.configureTestingModule({
      providers: [
        AuditLogStore,
        { provide: AuditLogApi, useValue: api },
        { provide: WORKSPACE_CONTEXT, useValue: { organization: shown } },
      ],
    });
    const store: AuditLogStoreInstance = TestBed.inject(AuditLogStore);
    await settle();
    return store;
  }

  /**
   * Function ids
   *
   * @description
   * The ids of the rows shown.
   *
   * @param {AuditLogStoreInstance} store - The store.
   * @returns {string[]} The ids.
   */
  function ids(store: AuditLogStoreInstance): string[] {
    return store.rows().map((row: AuditEntryView) => row.id);
  }

  beforeEach(() => {
    api = {
      page: vi.fn((_query: AuditQuery, cursor: string | null) =>
        Promise.resolve(cursor === null ? FIRST_PAGE : SECOND_PAGE),
      ),
      exportCsv: vi.fn(() =>
        Promise.resolve({ fileName: 'atelier-nord-audit-log-2026-11-08.csv', content: 'x' }),
      ),
    };
    shown = signal(organization('org-nord'));
  });

  it('reads the first page without filters', async () => {
    const store: AuditLogStoreInstance = await create();

    expect(api.page).toHaveBeenCalledWith(
      { category: null, actorId: null, occurredFrom: null },
      null,
      AUDIT_LOG_PAGE_SIZE,
      expect.any(AbortSignal),
    );
    expect(store.shown()).toBe(true);
    expect(ids(store)).toEqual(['e3', 'e2']);
    expect(store.retentionDays()).toBe(90);
    expect(store.hasMore()).toBe(true);
    expect(store.filtered()).toBe(false);
  });

  it('keeps a failed first read for the error boundary', async () => {
    api.page.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    const store: AuditLogStoreInstance = await create();

    expect(store.shown()).toBe(false);
    expect(store.failed()).toBe(false);
    expect(() => store.entries.value()).toThrow();
  });

  it('tells an empty log from a failed read of other filters, and retries it', async () => {
    const store: AuditLogStoreInstance = await create();
    api.page.mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }));

    store.setCategory('billing');
    await settle();

    expect(store.failed()).toBe(true);
    expect(store.rows()).toEqual([]);

    api.page.mockResolvedValueOnce({ items: [], nextCursor: null, retentionDays: 90 });
    store.retry();
    await settle();

    expect(store.failed()).toBe(false);
    expect(store.rows()).toEqual([]);
    expect(store.filtered()).toBe(true);
    expect(api.page).toHaveBeenLastCalledWith(
      { category: 'billing', actorId: null, occurredFrom: null },
      null,
      AUDIT_LOG_PAGE_SIZE,
      expect.any(AbortSignal),
    );
  });

  it('appends the next page by its cursor alone, each entry once', async () => {
    const store: AuditLogStoreInstance = await create();

    await store.loadMore();

    expect(api.page).toHaveBeenLastCalledWith(
      { category: null, actorId: null, occurredFrom: null },
      'c2',
      AUDIT_LOG_PAGE_SIZE,
    );
    expect(ids(store)).toEqual(['e3', 'e2', 'e1']);
    expect(store.hasMore()).toBe(false);
  });

  it('keeps the rows when a later page fails, and retries that page', async () => {
    const store: AuditLogStoreInstance = await create();
    api.page.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));

    await store.loadMore();

    expect(store.moreFailed()).toBe(true);
    expect(ids(store)).toEqual(['e3', 'e2']);

    await store.loadMore();

    expect(store.moreFailed()).toBe(false);
    expect(ids(store)).toEqual(['e3', 'e2', 'e1']);
  });

  it('sends the period counted back from the read and the author picked', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-08T12:00:00Z'));
    try {
      const store: AuditLogStoreInstance = await create();

      store.setPeriod('week');
      store.setActor({ id: 'user-camille', actor: entry('e3').actor });
      await settle();

      expect(api.page).toHaveBeenLastCalledWith(
        { category: null, actorId: 'user-camille', occurredFrom: '2026-11-01T12:00:00.000Z' },
        null,
        AUDIT_LOG_PAGE_SIZE,
        expect.any(AbortSignal),
      );
      expect(store.period()).toBe('week');
      expect(store.actor()?.id).toBe('user-camille');

      store.clearFilters();
      await settle();

      expect(store.filtered()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('drops a later page answered after a filter change', async () => {
    const store: AuditLogStoreInstance = await create();
    let answer: (page: AuditEntryPageView) => void = (): void => undefined;
    api.page.mockReturnValueOnce(
      new Promise<AuditEntryPageView>((resolve: (page: AuditEntryPageView) => void) => {
        answer = resolve;
      }),
    );

    const more: Promise<void> = store.loadMore();
    store.setCategory('members');
    await settle();
    answer(SECOND_PAGE);
    await more;

    expect(ids(store)).toEqual(['e3', 'e2']);
    expect(store.moreLoading()).toBe(false);
  });

  it('starts another organization over without the filters', async () => {
    const store: AuditLogStoreInstance = await create();
    store.setCategory('billing');
    await settle();

    shown.set(organization('org-lumen'));
    await settle();

    expect(store.category()).toBeNull();
    expect(api.page).toHaveBeenLastCalledWith(
      { category: null, actorId: null, occurredFrom: null },
      null,
      AUDIT_LOG_PAGE_SIZE,
      expect.any(AbortSignal),
    );
  });

  it('exports with the filters of the page shown', async () => {
    const store: AuditLogStoreInstance = await create();
    store.setCategory('members');
    await settle();

    const outcome: AuditExportOutcome = await store.exportCsv();

    expect(api.exportCsv).toHaveBeenCalledWith({
      category: 'members',
      actorId: null,
      occurredFrom: null,
    });
    expect(outcome).toEqual({
      kind: 'ready',
      file: { fileName: 'atelier-nord-audit-log-2026-11-08.csv', content: 'x' },
    });
    expect(store.exporting()).toBe(false);
  });

  it('reports the row limit of a refused export', async () => {
    const store: AuditLogStoreInstance = await create();
    api.exportCsv.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 422,
        error: { code: 'audit-log.export-row-limit-reached', details: { maxRows: 10_000 } },
      }),
    );

    expect(await store.exportCsv()).toEqual({ kind: 'row-limit', maxRows: 10_000 });

    api.exportCsv.mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }));

    expect(await store.exportCsv()).toEqual({ kind: 'failed' });
  });

  it('drops an export answered after an organization switch', async () => {
    const store: AuditLogStoreInstance = await create();
    api.exportCsv.mockImplementationOnce(() => {
      shown.set(organization('org-lumen'));
      return Promise.resolve({ fileName: 'a.csv', content: '' });
    });

    expect(await store.exportCsv()).toEqual({ kind: 'dropped' });
  });

  it('drops a later page asked before the filters changed and came back', async () => {
    const store: AuditLogStoreInstance = await create();
    const answers: ((page: AuditEntryPageView) => void)[] = [];
    const deferred: () => Promise<AuditEntryPageView> = (): Promise<AuditEntryPageView> =>
      new Promise<AuditEntryPageView>((resolve: (page: AuditEntryPageView) => void) => {
        answers.push(resolve);
      });

    api.page.mockImplementationOnce(deferred);
    const first: Promise<void> = store.loadMore();
    store.setCategory('members');
    await settle();
    store.setCategory(null);
    await settle();
    api.page.mockImplementationOnce(deferred);
    const second: Promise<void> = store.loadMore();

    answers[1]({ items: [entry('e1')], nextCursor: 'c3', retentionDays: 90 });
    await second;
    answers[0]({ items: [entry('stale')], nextCursor: null, retentionDays: 90 });
    await first;

    expect(ids(store)).toEqual(['e3', 'e2', 'e1']);
    expect(store.hasMore()).toBe(true);
  });
});
