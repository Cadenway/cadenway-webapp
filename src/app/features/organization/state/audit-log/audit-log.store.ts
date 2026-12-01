import {
  computed,
  DestroyRef,
  inject,
  resource,
  type ResourceRef,
  type Signal,
  type Type,
} from '@angular/core';
import {
  patchState,
  signalMethod,
  signalStore,
  withComputed,
  withHooks,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';

import { isDroppedOrganizationWrite, readProblem } from '@core/api';

import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import { AuditLogApi } from '../../data-access/services/audit-log-api/audit-log-api.service';
import type {
  AuditActorFilter,
  AuditCategory,
  AuditEntryPageView,
  AuditEntryView,
  AuditExportFile,
  AuditPeriod,
  AuditQuery,
} from '../../models/audit-entry/audit-entry.interface';

/**
 * Constant AUDIT_LOG_PAGE_SIZE
 *
 * @description
 * Entries read per page.
 *
 * @type {number}
 */
export const AUDIT_LOG_PAGE_SIZE: number = 50;

/**
 * Constant PERIOD_DAYS
 *
 * @description
 * Length of each period filter, in days of 24 hours before the read.
 *
 * @type {Readonly<Record<Exclude<AuditPeriod, 'all'>, number>>}
 */
const PERIOD_DAYS: Readonly<Record<Exclude<AuditPeriod, 'all'>, number>> = {
  day: 1,
  week: 7,
  month: 30,
};

/**
 * Constant DAY_MS
 *
 * @description
 * One day, in milliseconds.
 *
 * @type {number}
 */
const DAY_MS: number = 86_400_000;

/**
 * Type AuditExportOutcome
 *
 * @description
 * How an export ended: the file to save, too many entries (`maxRows` is the limit, null when the
 * answer did not say), a failure, or dropped because the organization changed or another export
 * was running.
 *
 * @type {object}
 */
export type AuditExportOutcome =
  | { readonly kind: 'ready'; readonly file: AuditExportFile }
  | { readonly kind: 'row-limit'; readonly maxRows: number | null }
  | { readonly kind: 'failed' }
  | { readonly kind: 'dropped' };

/**
 * Interface AuditLogRead
 *
 * @description
 * What the first page is read for: the organization and its filters, with a generation that a
 * retry moves.
 */
interface AuditLogRead {
  // #region Properties
  /**
   * Property organizationId
   *
   * @description
   * The workspace organization.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationId: string;

  /**
   * Property category
   *
   * @description
   * The category filter, or null.
   *
   * @type {AuditCategory | null}
   * @readonly
   */
  readonly category: AuditCategory | null;

  /**
   * Property actorId
   *
   * @description
   * The author filter, or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly actorId: string | null;

  /**
   * Property period
   *
   * @description
   * The period filter.
   *
   * @type {AuditPeriod}
   * @readonly
   */
  readonly period: AuditPeriod;
  // #endregion
}

/**
 * Interface AuditLogSnapshot
 *
 * @description
 * A first page with the read and the query it answered, so a later page and the export send the
 * same filters, the same start instant included.
 */
export interface AuditLogSnapshot {
  // #region Properties
  /**
   * Property key
   *
   * @description
   * Identity of the read, compared with the current one.
   *
   * @type {string}
   * @readonly
   */
  readonly key: string;

  /**
   * Property query
   *
   * @description
   * The filters sent.
   *
   * @type {AuditQuery}
   * @readonly
   */
  readonly query: AuditQuery;

  /**
   * Property page
   *
   * @description
   * The first page.
   *
   * @type {AuditEntryPageView}
   * @readonly
   */
  readonly page: AuditEntryPageView;
  // #endregion
}

/**
 * Interface AuditLogMore
 *
 * @description
 * The pages read after the first one, for the read they extend.
 */
interface AuditLogMore {
  // #region Properties
  /**
   * Property key
   *
   * @description
   * Key of the first page they extend.
   *
   * @type {string}
   * @readonly
   */
  readonly key: string;

  /**
   * Property items
   *
   * @description
   * Entries of the later pages, in order.
   *
   * @type {readonly AuditEntryView[]}
   * @readonly
   */
  readonly items: readonly AuditEntryView[];

  /**
   * Property nextCursor
   *
   * @description
   * Cursor after the last later page.
   *
   * @type {string | null}
   * @readonly
   */
  readonly nextCursor: string | null;

  /**
   * Property loading
   *
   * @description
   * Whether a later page is being read.
   *
   * @type {boolean}
   * @readonly
   */
  readonly loading: boolean;

  /**
   * Property failed
   *
   * @description
   * Whether the last later page failed.
   *
   * @type {boolean}
   * @readonly
   */
  readonly failed: boolean;
  // #endregion
}

/**
 * Interface AuditLogState
 *
 * @description
 * The filters, the later pages and the export of the log.
 */
interface AuditLogState {
  // #region Properties
  /**
   * Property _organizationId
   *
   * @description
   * The organization the filters were chosen for; another one reads with no filter.
   *
   * @type {string | null}
   * @readonly
   */
  readonly _organizationId: string | null;

  /**
   * Property _category
   *
   * @description
   * The category chosen.
   *
   * @type {AuditCategory | null}
   * @readonly
   */
  readonly _category: AuditCategory | null;

  /**
   * Property _actor
   *
   * @description
   * The author chosen.
   *
   * @type {AuditActorFilter | null}
   * @readonly
   */
  readonly _actor: AuditActorFilter | null;

  /**
   * Property _period
   *
   * @description
   * The period chosen.
   *
   * @type {AuditPeriod}
   * @readonly
   */
  readonly _period: AuditPeriod;

  /**
   * Property _more
   *
   * @description
   * The later pages of the current read, or null.
   *
   * @type {AuditLogMore | null}
   * @readonly
   */
  readonly _more: AuditLogMore | null;

  /**
   * Property _answeredFor
   *
   * @description
   * The organization whose first page answered once, after which a failed read shows in place.
   *
   * @type {string | null}
   * @readonly
   */
  readonly _answeredFor: string | null;

  /**
   * Property exporting
   *
   * @description
   * Whether an export is under way.
   *
   * @type {boolean}
   * @readonly
   */
  readonly exporting: boolean;
  // #endregion
}

/**
 * Interface AuditLogStoreInstance
 *
 * @description
 * What the `Audit log` page reads and calls.
 */
export interface AuditLogStoreInstance {
  // #region Properties
  /**
   * Property entries
   *
   * @description
   * The first page of the current read; reading `value()` after a failed primary read throws the
   * error into the route's error boundary.
   *
   * @type {ResourceRef<AuditLogSnapshot | undefined>}
   * @readonly
   */
  readonly entries: ResourceRef<AuditLogSnapshot | undefined>;

  /**
   * Property shown
   *
   * @description
   * Whether a first page of the workspace organization answered once.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly shown: Signal<boolean>;

  /**
   * Property category
   *
   * @description
   * The category filter, null for every category.
   *
   * @type {Signal<AuditCategory | null>}
   * @readonly
   */
  readonly category: Signal<AuditCategory | null>;

  /**
   * Property actor
   *
   * @description
   * The author filter, null for everybody.
   *
   * @type {Signal<AuditActorFilter | null>}
   * @readonly
   */
  readonly actor: Signal<AuditActorFilter | null>;

  /**
   * Property period
   *
   * @description
   * The period filter.
   *
   * @type {Signal<AuditPeriod>}
   * @readonly
   */
  readonly period: Signal<AuditPeriod>;

  /**
   * Property filtered
   *
   * @description
   * Whether any filter narrows the log.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly filtered: Signal<boolean>;

  /**
   * Property rows
   *
   * @description
   * The entries read for the current filters, the most recent first, each once.
   *
   * @type {Signal<readonly AuditEntryView[]>}
   * @readonly
   */
  readonly rows: Signal<readonly AuditEntryView[]>;

  /**
   * Property retentionDays
   *
   * @description
   * How many days the log keeps, from the last answer; null before it.
   *
   * @type {Signal<number | null>}
   * @readonly
   */
  readonly retentionDays: Signal<number | null>;

  /**
   * Property loading
   *
   * @description
   * Whether the first page of the current filters is being read.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly loading: Signal<boolean>;

  /**
   * Property failed
   *
   * @description
   * Whether the first page of the current filters failed after the section was shown.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly failed: Signal<boolean>;

  /**
   * Property hasMore
   *
   * @description
   * Whether another page can be read.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly hasMore: Signal<boolean>;

  /**
   * Property moreLoading
   *
   * @description
   * Whether a later page is being read.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly moreLoading: Signal<boolean>;

  /**
   * Property moreFailed
   *
   * @description
   * Whether the last later page failed.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly moreFailed: Signal<boolean>;

  /**
   * Property exporting
   *
   * @description
   * Whether an export is under way.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly exporting: Signal<boolean>;
  // #endregion

  // #region Methods
  /**
   * Method setCategory
   *
   * @description
   * Keeps one category, or every category with null; drops the later pages.
   *
   * @param {AuditCategory | null} category - The category.
   */
  setCategory(category: AuditCategory | null): void;

  /**
   * Method setActor
   *
   * @description
   * Keeps the entries of one author, or of everybody with null; drops the later pages.
   *
   * @param {AuditActorFilter | null} actor - The author.
   */
  setActor(actor: AuditActorFilter | null): void;

  /**
   * Method setPeriod
   *
   * @description
   * Keeps the entries of a period, counted back from the read; drops the later pages.
   *
   * @param {AuditPeriod} period - The period.
   */
  setPeriod(period: AuditPeriod): void;

  /**
   * Method clearFilters
   *
   * @description
   * Shows the whole log again.
   */
  clearFilters(): void;

  /**
   * Method retry
   *
   * @description
   * Reads the first page of the current filters again.
   */
  retry(): void;

  /**
   * Method loadMore
   *
   * @description
   * Appends the next page; a failure keeps the rows and sets `moreFailed`.
   *
   * @returns {Promise<void>} Resolves once the page settled.
   */
  loadMore(): Promise<void>;

  /**
   * Method exportCsv
   *
   * @description
   * Exports the entries matching the filters shown.
   *
   * @returns {Promise<AuditExportOutcome>} How the export ended.
   */
  exportCsv(): Promise<AuditExportOutcome>;
  // #endregion
}

/**
 * Function keyOf
 *
 * @description
 * Identity of a read.
 *
 * @param {AuditLogRead} read - The read.
 * @returns {string} Its key.
 */
function keyOf(read: AuditLogRead): string {
  return [read.organizationId, read.category ?? '', read.actorId ?? '', read.period].join('|');
}

/**
 * Function queryOf
 *
 * @description
 * The filters of a read as the API takes them, the period counted back from `now`.
 *
 * @param {AuditLogRead} read - The read.
 * @param {number} now - The current time, in milliseconds.
 * @returns {AuditQuery} The query.
 */
function queryOf(read: AuditLogRead, now: number): AuditQuery {
  return {
    category: read.category,
    actorId: read.actorId,
    occurredFrom:
      read.period === 'all'
        ? null
        : new Date(now - PERIOD_DAYS[read.period] * DAY_MS).toISOString(),
  };
}

/**
 * Function createAuditLogStore
 *
 * @description
 * Creates the store of the `Audit log` section, provided by its page. The first page is a
 * resource keyed by the workspace organization and the filters: the first answer for an
 * organization is the page's primary read (its failure reaches the route's error boundary);
 * after it, a failed read shows in place with `Retry`. `Show more` appends the next page by
 * cursor; a later page belongs to the read it extends, so a filter change or a switch drops it
 * and its answer. A switch to another organization clears the filters. The export sends the
 * filters of the page shown and is bound to the organization it started for.
 *
 * @returns {Type<AuditLogStoreInstance>} The store provider.
 */
function createAuditLogStore(): Type<AuditLogStoreInstance> {
  return signalStore(
    withState<AuditLogState>({
      _organizationId: null,
      _category: null,
      _actor: null,
      _period: 'all',
      _more: null,
      _answeredFor: null,
      exporting: false,
    }),
    withProps((store) => {
      const api: AuditLogApi = inject(AuditLogApi);
      const workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);
      // The filters belong to their organization: another one reads with none, before the reset
      // of `_follow` even runs, so no filter of one is ever sent for another.
      const read: Signal<AuditLogRead> = computed(
        (): AuditLogRead => {
          const organizationId: string = workspace.organization().id;
          const own: boolean = store._organizationId() === organizationId;
          return {
            organizationId,
            category: own ? store._category() : null,
            actorId: own ? (store._actor()?.id ?? null) : null,
            period: own ? store._period() : 'all',
          };
        },
        { equal: (a: AuditLogRead, b: AuditLogRead): boolean => keyOf(a) === keyOf(b) },
      );
      const entries: ResourceRef<AuditLogSnapshot | undefined> = resource({
        params: (): AuditLogRead => read(),
        loader: async ({
          params,
          abortSignal,
        }: {
          params: AuditLogRead;
          abortSignal: AbortSignal;
        }): Promise<AuditLogSnapshot> => {
          const query: AuditQuery = queryOf(params, Date.now());
          return {
            key: keyOf(params),
            query,
            page: await api.page(query, null, AUDIT_LOG_PAGE_SIZE, abortSignal),
          };
        },
      });
      return { _api: api, _workspace: workspace, _read: read, entries };
    }),
    withComputed((store) => {
      const current: Signal<AuditLogSnapshot | null> = computed((): AuditLogSnapshot | null => {
        if (!store.entries.hasValue()) return null;
        const snapshot: AuditLogSnapshot = store.entries.value();
        return snapshot.key === keyOf(store._read()) ? snapshot : null;
      });
      const more: Signal<AuditLogMore | null> = computed((): AuditLogMore | null => {
        const extension: AuditLogMore | null = store._more();
        return extension !== null && extension.key === current()?.key ? extension : null;
      });
      const shown: Signal<boolean> = computed(
        (): boolean => store._answeredFor() === store._workspace.organization().id,
      );
      const own: Signal<boolean> = computed(
        (): boolean => store._organizationId() === store._workspace.organization().id,
      );
      return {
        _current: current,
        _extension: more,
        shown,
        category: (): AuditCategory | null => (own() ? store._category() : null),
        actor: (): AuditActorFilter | null => (own() ? store._actor() : null),
        period: (): AuditPeriod => (own() ? store._period() : 'all'),
        filtered: (): boolean =>
          store._read().category !== null ||
          store._read().actorId !== null ||
          store._read().period !== 'all',
        rows: (): readonly AuditEntryView[] => {
          const first: readonly AuditEntryView[] = current()?.page.items ?? [];
          const later: readonly AuditEntryView[] = more()?.items ?? [];
          const seen: Set<string> = new Set<string>(first.map((entry: AuditEntryView) => entry.id));
          return [...first, ...later.filter((entry: AuditEntryView) => !seen.has(entry.id))];
        },
        retentionDays: (): number | null => current()?.page.retentionDays ?? null,
        loading: (): boolean => current() === null && store.entries.isLoading(),
        failed: (): boolean => shown() && current() === null && store.entries.status() === 'error',
        hasMore: (): boolean =>
          (more() === null ? (current()?.page.nextCursor ?? null) : more()?.nextCursor) !== null &&
          current() !== null,
        moreLoading: (): boolean => more()?.loading ?? false,
        moreFailed: (): boolean => more()?.failed ?? false,
      };
    }),
    withMethods((store, destroyRef: DestroyRef = inject(DestroyRef)) => {
      // The organization last followed: a switch clears the filters and the later pages, and the
      // next organization's first answer is again the primary read.
      let followed: string | null = null;
      // The later page under way: each request, filter change, retry or switch moves it, so a page
      // answered for an earlier request is dropped even when the filters came back to the same
      // ones meanwhile.
      let request: number = 0;
      const choose: (change: Partial<AuditLogState>) => void = (
        change: Partial<AuditLogState>,
      ): void => {
        request += 1;
        const organizationId: string = store._workspace.organization().id;
        const own: boolean = store._organizationId() === organizationId;
        patchState(store, {
          _organizationId: organizationId,
          _category: own ? store._category() : null,
          _actor: own ? store._actor() : null,
          _period: own ? store._period() : 'all',
          _more: null,
          ...change,
        });
      };
      return {
        _remember: signalMethod<AuditLogSnapshot | null>(
          (snapshot: AuditLogSnapshot | null): void => {
            const organizationId: string = store._read().organizationId;
            if (snapshot !== null && store._answeredFor() !== organizationId) {
              patchState(store, { _answeredFor: organizationId });
            }
          },
        ),

        _follow: signalMethod<string>((organizationId: string): void => {
          if (followed !== null && followed !== organizationId) {
            request += 1;
            patchState(store, {
              _organizationId: null,
              _category: null,
              _actor: null,
              _period: 'all',
              _more: null,
              _answeredFor: null,
            });
          }
          followed = organizationId;
        }),
        setCategory(category: AuditCategory | null): void {
          choose({ _category: category });
        },
        setActor(actor: AuditActorFilter | null): void {
          choose({ _actor: actor });
        },
        setPeriod(period: AuditPeriod): void {
          choose({ _period: period });
        },

        clearFilters(): void {
          choose({ _category: null, _actor: null, _period: 'all' });
        },

        retry(): void {
          request += 1;
          store.entries.reload();
        },

        async loadMore(): Promise<void> {
          const current: AuditLogSnapshot | null = store._current();
          const extension: AuditLogMore | null = store._extension();
          if (current === null || extension?.loading === true) return;
          const cursor: string | null =
            extension === null ? current.page.nextCursor : extension.nextCursor;
          if (cursor === null) return;
          const base: AuditLogMore = extension ?? {
            key: current.key,
            items: [],
            nextCursor: cursor,
            loading: false,
            failed: false,
          };
          request += 1;
          const mine: number = request;
          patchState(store, { _more: { ...base, loading: true, failed: false } });
          const stillWanted: () => boolean = (): boolean =>
            !destroyRef.destroyed &&
            request === mine &&
            store._current() === current &&
            store._extension()?.key === current.key;
          try {
            const page: AuditEntryPageView = await store._api.page(
              current.query,
              cursor,
              AUDIT_LOG_PAGE_SIZE,
            );
            if (!stillWanted()) return;
            // A cursor answered back unchanged would read the same page forever.
            const nextCursor: string | null = page.nextCursor === cursor ? null : page.nextCursor;
            patchState(store, {
              _more: {
                ...base,
                items: [...base.items, ...page.items],
                nextCursor,
                loading: false,
                failed: false,
              },
            });
          } catch {
            if (!stillWanted()) return;
            patchState(store, { _more: { ...base, loading: false, failed: true } });
          }
        },

        async exportCsv(): Promise<AuditExportOutcome> {
          if (store.exporting()) return { kind: 'dropped' };
          const organizationId: string = store._workspace.organization().id;
          const query: AuditQuery = store._current()?.query ?? queryOf(store._read(), Date.now());
          const stillWanted: () => boolean = (): boolean =>
            !destroyRef.destroyed && store._workspace.organization().id === organizationId;
          patchState(store, { exporting: true });
          try {
            const file: AuditExportFile = await store._api.exportCsv(query);
            return stillWanted() ? { kind: 'ready', file } : { kind: 'dropped' };
          } catch (error: unknown) {
            if (!stillWanted() || isDroppedOrganizationWrite(error)) return { kind: 'dropped' };
            const problem: ReturnType<typeof readProblem> = readProblem(error);
            if (problem?.status === 422 && problem.code === 'audit-log.export-row-limit-reached') {
              const maxRows: unknown = problem.details?.['maxRows'];
              return {
                kind: 'row-limit',
                maxRows: typeof maxRows === 'number' && Number.isFinite(maxRows) ? maxRows : null,
              };
            }
            return { kind: 'failed' };
          } finally {
            if (!destroyRef.destroyed) patchState(store, { exporting: false });
          }
        },
      };
    }),
    withHooks({
      onInit(store): void {
        store._remember(store._current);
        store._follow(computed((): string => store._workspace.organization().id));
      },
    }),
  );
}

/**
 * Constant AuditLogStore
 *
 * @description
 * State of the `Audit log` section, provided by its page.
 *
 * @type {Type<AuditLogStoreInstance>}
 */
export const AuditLogStore: Type<AuditLogStoreInstance> = createAuditLogStore();
