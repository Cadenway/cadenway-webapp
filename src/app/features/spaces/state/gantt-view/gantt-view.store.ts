import {
  computed,
  DOCUMENT,
  inject,
  Injector,
  resource,
  type ResourceRef,
  type ResourceStatus,
  type Signal,
  type Type,
} from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import type { CwTimelineRange, CwTimelineScale } from '@cadenway/ui/components/timeline';
import {
  patchState,
  type SignalMethod,
  signalMethod,
  signalStore,
  withComputed,
  withHooks,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import {
  auditTime,
  catchError,
  EMPTY,
  filter,
  fromEvent,
  ignoreElements,
  merge,
  type Observable,
  pipe,
  Subject,
  switchMap,
  take,
  tap,
  timer,
} from 'rxjs';

import { type RealtimeChange, RealtimeConnection, type RealtimeRoom } from '@core/realtime';
import { TaskDetailOpener } from '@features/task';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import { ListDependenciesApi } from '../../data-access/services/list-dependencies-api/list-dependencies-api.service';
import type {
  GanttDependencies,
  GanttGrouping,
  GanttZoomStep,
} from '../../models/gantt-timeline/gantt-timeline.interface';
import {
  addDays,
  daysBetween,
  GANTT_ZOOM_LADDER,
  ganttWindow,
  shiftGanttWindow,
  zoomIndexOf,
} from '../../utils/gantt-timeline/gantt-timeline.util';

/**
 * Interface GanttViewState
 *
 * @description
 * The period, scale and folded groups of the Gantt, kept while the view lives and not saved
 * (as in the mockup).
 */
interface GanttViewState {
  // #region Properties
  /**
   * Property scale
   *
   * @description
   * The column unit.
   *
   * @type {CwTimelineScale}
   * @readonly
   */
  readonly scale: CwTimelineScale;

  /**
   * Property zoom
   *
   * @description
   * The width factor of the columns.
   *
   * @type {number}
   * @readonly
   */
  readonly zoom: number;

  /**
   * Property range
   *
   * @description
   * The period shown, null for the scale's period around today.
   *
   * @type {CwTimelineRange | null}
   * @readonly
   */
  readonly range: CwTimelineRange | null;

  /**
   * Property _collapsed
   *
   * @description
   * The folded groups of each grouping, once the user folded or unfolded one.
   *
   * @type {Readonly<Partial<Record<GanttGrouping, readonly string[]>>>}
   * @readonly
   */
  readonly _collapsed: Readonly<Partial<Record<GanttGrouping, readonly string[]>>>;

  /**
   * Property today
   *
   * @description
   * The local day the period around today was last derived from: read again by `Today` and a
   * scale change, so a view left open past midnight does not keep the day before.
   *
   * @type {Date}
   * @readonly
   */
  readonly today: Date;

  /**
   * Property _open
   *
   * @description
   * The tasks whose subtasks the user folded (false) or unfolded (true), by task key.
   *
   * @type {Readonly<Record<string, boolean>>}
   * @readonly
   */
  readonly _open: Readonly<Record<string, boolean>>;

  /**
   * Property _listId
   *
   * @description
   * The route's list once the page starts the dependency read; the read runs only while
   * `showDependencies` is true.
   *
   * @type {string | null}
   * @readonly
   */
  readonly _listId: string | null;

  /**
   * Property showDependencies
   *
   * @description
   * Whether the timeline draws the dependency arrows.
   *
   * @type {boolean}
   * @readonly
   */
  readonly showDependencies: boolean;
  // #endregion
}

/**
 * Interface DependencyScope
 *
 * @description
 * Identifies both the edge collection and the workspace access context in which it was read.
 */
interface DependencyScope {
  // #region Properties
  /**
   * Property organizationId
   *
   * @description
   * The current workspace, so an organization change starts a fresh read.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationId: string;

  /**
   * Property listId
   *
   * @description
   * List whose dependencies are requested.
   *
   * @type {string}
   * @readonly
   */
  readonly listId: string;
  // #endregion
}

/**
 * Interface DependencyDelivery
 *
 * @description
 * What the store knows about the realtime delivery of the list's changes since its last read:
 * whether notices are being received now and whether a read that began after that point has
 * completed. Only then can a task detail closing without a write, or a short return of the tab,
 * skip the read, since no change by someone else can have been missed.
 */
interface DependencyDelivery {
  // #region Properties
  /**
   * Property live
   *
   * @description
   * Whether the realtime connection is up and the list's room is joined, without interruption.
   *
   * @type {boolean}
   */
  live: boolean;

  /**
   * Property epoch
   *
   * @description
   * Counts the moments the delivery became live and the scopes started, so a read tells whether
   * it began in the current stretch.
   *
   * @type {number}
   */
  epoch: number;

  /**
   * Property covered
   *
   * @description
   * Whether a read that began after the delivery became live has completed.
   *
   * @type {boolean}
   */
  covered: boolean;
  // #endregion
}

/**
 * Constant DEPENDENCY_REFRESH_WINDOW_MS
 *
 * @description
 * Coalesces a burst of notices, dependency writes of the task detail and tab returns into one
 * reload: the first trigger opens the window and the read starts when it ends.
 *
 * @type {number}
 */
const DEPENDENCY_REFRESH_WINDOW_MS: number = 1000;

/**
 * Constant DEPENDENCY_AWAY_REFRESH_MS
 *
 * @description
 * How long the tab stays hidden before its return reads the edges again: the browser may have
 * throttled the realtime connection meanwhile, so a longer absence cannot be trusted to have
 * delivered every notice. A shorter one (switching windows) reads nothing while the realtime
 * connection is up; without it every return reads.
 *
 * @type {number}
 */
const DEPENDENCY_AWAY_REFRESH_MS: number = 30_000;

/**
 * Constant DEPENDENCY_UNCERTAIN_FOLLOW_UPS_MS
 *
 * @description
 * When the follow-up reads of an edge write of unknown outcome start, after its report: the
 * gateway may commit such a write after the read its report triggers, and a missed realtime
 * notice would leave the chart without it. Bounded: a later report restarts them, none repeats.
 *
 * @type {readonly number[]}
 */
const DEPENDENCY_UNCERTAIN_FOLLOW_UPS_MS: readonly number[] = [5_000, 15_000];

/**
 * Function affectsDependencies
 *
 * @description
 * Looks for an edge change or a change to the set of tasks that can belong to a same-list edge.
 *
 * @param {RealtimeChange} notice - The browser's task or list invalidation.
 * @param {string} listId - The open chart's list.
 * @returns {boolean} Whether the dependency read may be stale.
 */
function affectsDependencies(notice: RealtimeChange, listId: string): boolean {
  const data: unknown = notice.data;
  if (typeof data !== 'object' || data === null) return false;
  if (notice.type === 'list.tasks-changed.v1') return 'listId' in data && data.listId === listId;
  return (
    notice.type === 'task.updated.v1' &&
    'changed' in data &&
    Array.isArray(data.changed) &&
    data.changed.includes('dependencies')
  );
}

/**
 * Function isAssured
 *
 * @description
 * Whether no change to the list's edges can have been missed since the last completed read: the
 * delivery has been live since a read began and that read completed.
 *
 * @param {DependencyDelivery} delivery - The delivery state.
 * @returns {boolean} Whether the edges read are known to be current.
 */
function isAssured(delivery: DependencyDelivery): boolean {
  return delivery.live && delivery.covered;
}

/**
 * Function followDelivery
 *
 * @description
 * Watches the list's room and keeps `delivery` up to date. The delivery is live only while the
 * connection is `connected`, the room is joined and its watch has not failed, from the join
 * acknowledgement on (notices published earlier are never delivered); any other state, a
 * reconnection included, ends it, and only `RealtimeConnection.joined(room)` makes it live again
 * (a reconnection's room join may still be queued). Each time it becomes live the returned stream asks for a read,
 * which `covered` then waits for. Emits that request and each notice that can touch the edges.
 *
 * @param {RealtimeConnection | null} realtime - The connection, absent in a build without one.
 * @param {string} listId - The list watched.
 * @param {DependencyDelivery} delivery - The delivery state to maintain.
 * @param {Injector} injector - Where the connection's status signal is observed.
 * @returns {Observable<unknown>} The reads the delivery asks for and the relevant notices.
 */
function followDelivery(
  realtime: RealtimeConnection | null,
  listId: string,
  delivery: DependencyDelivery,
  injector: Injector,
): Observable<unknown> {
  if (realtime === null) return EMPTY;
  const room: RealtimeRoom = { kind: 'list', listId };
  const requests: Subject<void> = new Subject<void>();
  let joined: boolean = false;
  let failed: boolean = false;
  const update: () => void = (): void => {
    const live: boolean = joined && !failed && realtime.status() === 'connected';
    if (live === delivery.live) return;
    delivery.live = live;
    delivery.covered = false;
    if (live) {
      delivery.epoch++;
      requests.next();
    }
  };
  const notices: Observable<RealtimeChange> = realtime.watch(room).pipe(
    filter((notice: RealtimeChange): boolean => affectsDependencies(notice, listId)),
    catchError((): Observable<never> => {
      failed = true;
      update();
      return EMPTY;
    }),
  );
  const state: Observable<never> = merge(
    realtime.joined(room).pipe(
      tap((): void => {
        joined = true;
        update();
      }),
    ),
    toObservable(realtime.status, { injector }).pipe(
      tap((status: string): void => {
        if (status !== 'connected') joined = false;
        update();
      }),
    ),
    realtime.reconnected.pipe(
      switchMap((): Observable<void> => {
        // A reconnection ends the stretch, whatever the status signal saw. Only the room's own
        // join acknowledgement in this connection makes the delivery live again: `joined` emits
        // at once when it already came, else when the queued join is acknowledged.
        delivery.live = false;
        delivery.covered = false;
        joined = false;
        return realtime.joined(room).pipe(take(1));
      }),
      tap((): void => {
        joined = true;
        update();
      }),
    ),
  ).pipe(ignoreElements());
  return merge(requests, notices, state);
}

/**
 * Function longReturns
 *
 * @description
 * Emits when the tab becomes visible again after being hidden for `DEPENDENCY_AWAY_REFRESH_MS` or
 * more, when no hiding was seen, or when the delivery of the list's changes is not assured at that
 * moment (a socket that dropped while the tab was hidden may have missed notices, and none is
 * replayed).
 *
 * @param {Document} document - The page's document.
 * @param {() => boolean} assured - Whether no change can have been missed since the last read.
 * @returns {Observable<Event>} The qualifying `visibilitychange` events.
 */
function longReturns(document: Document, assured: () => boolean): Observable<Event> {
  let hiddenAt: number | null = null;
  return fromEvent(document, 'visibilitychange').pipe(
    filter((): boolean => {
      if (document.visibilityState !== 'visible') {
        hiddenAt ??= Date.now();
        return false;
      }
      const away: number = hiddenAt === null ? Infinity : Date.now() - hiddenAt;
      hiddenAt = null;
      return away >= DEPENDENCY_AWAY_REFRESH_MS || !assured();
    }),
  );
}

/**
 * Function currentDay
 *
 * @description
 * The current local day, at midnight.
 *
 * @returns {Date} The day.
 */
function currentDay(): Date {
  const now: Date = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * Constant initialState
 *
 * @description
 * Days, at the base width, around today, with the default folded groups.
 *
 * @type {GanttViewState}
 */
const initialState: GanttViewState = {
  scale: 'day',
  zoom: 1,
  range: null,
  _collapsed: {},
  today: new Date(0),
  _open: {},
  _listId: null,
  showDependencies: true,
};

/**
 * Constant DEFAULT_COLLAPSED
 *
 * @description
 * Groups folded until the user unfolds them: `Cancelled` by status, as in the `List` view.
 *
 * @type {Readonly<Record<GanttGrouping, readonly string[]>>}
 */
const DEFAULT_COLLAPSED: Readonly<Record<GanttGrouping, readonly string[]>> = {
  status: ['cancelled'],
  priority: [],
  assignee: [],
  all: [],
};

/**
 * Interface GanttViewStoreInstance
 *
 * @description
 * Public API of `GanttViewStore`.
 */
export interface GanttViewStoreInstance {
  // #region Properties
  /**
   * Property scale
   *
   * @description
   * The column unit.
   *
   * @type {Signal<CwTimelineScale>}
   * @readonly
   */
  readonly scale: Signal<CwTimelineScale>;

  /**
   * Property zoom
   *
   * @description
   * The width factor of the columns.
   *
   * @type {Signal<number>}
   * @readonly
   */
  readonly zoom: Signal<number>;

  /**
   * Property range
   *
   * @description
   * The period set, null for the scale's period around today.
   *
   * @type {Signal<CwTimelineRange | null>}
   * @readonly
   */
  readonly range: Signal<CwTimelineRange | null>;

  /**
   * Property window
   *
   * @description
   * The period shown, both days included.
   *
   * @type {Signal<CwTimelineRange>}
   * @readonly
   */
  readonly window: Signal<CwTimelineRange>;

  /**
   * Property today
   *
   * @description
   * The local day the period around today follows, for `cw-timeline`'s `today`.
   *
   * @type {Signal<Date>}
   * @readonly
   */
  readonly today: Signal<Date>;

  /**
   * Property canZoomIn
   *
   * @description
   * Whether a narrower step of the zoom ladder remains.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly canZoomIn: Signal<boolean>;

  /**
   * Property canZoomOut
   *
   * @description
   * Whether a wider step of the zoom ladder remains.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly canZoomOut: Signal<boolean>;

  /**
   * Property showDependencies
   *
   * @description
   * Current state of the toolbar's Dependencies toggle.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly showDependencies: Signal<boolean>;

  /**
   * Property dependencyRead
   *
   * @description
   * The secondary read of the current list's edges, independent of filters and date range.
   *
   * @type {ResourceRef<GanttDependencies | undefined>}
   * @readonly
   */
  readonly dependencyRead: ResourceRef<GanttDependencies | undefined>;

  /**
   * Property followList
   *
   * @description
   * Follows the route's list id when the component is reused.
   *
   * @type {SignalMethod<string>}
   * @readonly
   */
  readonly followList: SignalMethod<string>;
  // #endregion

  // #region Methods
  /**
   * Method setShowDependencies
   *
   * @description
   * Shows or hides the lines. Hiding stops the read and drops its edges; showing starts one read.
   *
   * @param {boolean} showDependencies - Whether to draw the arrows.
   */
  setShowDependencies(showDependencies: boolean): void;

  /**
   * Method refreshDependencies
   *
   * @description
   * Retries the current secondary read, supersedes a reload in flight or queues a refresh behind
   * the first one; nothing while the dependencies are hidden.
   */
  refreshDependencies(): void;

  /**
   * Method followScale
   *
   * @description
   * Records the scale `cw-timeline` set (J, S, M, Ctrl + wheel, `Fit`).
   *
   * @param {CwTimelineScale} scale - The scale.
   */
  followScale(scale: CwTimelineScale): void;

  /**
   * Method followZoom
   *
   * @description
   * Records the zoom `cw-timeline` set.
   *
   * @param {number} zoom - The width factor.
   */
  followZoom(zoom: number): void;

  /**
   * Method followRange
   *
   * @description
   * Records the period `cw-timeline` set (T, Page Up, Page Down, an off-window chip, `Fit`).
   *
   * @param {CwTimelineRange | null} range - The period.
   */
  followRange(range: CwTimelineRange | null): void;

  /**
   * Method pickScale
   *
   * @description
   * The scale switch and the menu's `Scale`: the scale at its base width, around today.
   *
   * @param {CwTimelineScale} scale - The scale.
   */
  pickScale(scale: CwTimelineScale): void;

  /**
   * Method zoomIn
   *
   * @description
   * One step narrower on the zoom ladder; a new scale keeps the middle of the period in view.
   */
  zoomIn(): void;

  /**
   * Method zoomOut
   *
   * @description
   * One step wider on the zoom ladder; a new scale keeps the middle of the period in view.
   */
  zoomOut(): void;

  /**
   * Method goToday
   *
   * @description
   * The scale's period around today, the current local day read again.
   */
  goToday(): void;

  /**
   * Method shift
   *
   * @description
   * The period before or after the one shown.
   *
   * @param {number} steps - Periods to move, negative to go back.
   */
  shift(steps: number): void;

  /**
   * Method collapsedOf
   *
   * @description
   * The folded groups of a grouping.
   *
   * @param {GanttGrouping} grouping - The grouping.
   * @returns {readonly string[]} The folded group values.
   */
  collapsedOf(grouping: GanttGrouping): readonly string[];

  /**
   * Method setCollapsed
   *
   * @description
   * Records the folded groups of a grouping.
   *
   * @param {GanttGrouping} grouping - The grouping.
   * @param {readonly string[]} values - The folded group values.
   */
  setCollapsed(grouping: GanttGrouping, values: readonly string[]): void;

  /**
   * Method subtasksOpen
   *
   * @description
   * Whether a task's subtasks show, once folded or unfolded by the user, else as the default.
   *
   * @param {string} taskKey - The parent task.
   * @param {boolean} fallback - Whether they show by default (`Unfolded under their parent`).
   * @returns {boolean} Whether they show.
   */
  subtasksOpen(taskKey: string, fallback: boolean): boolean;

  /**
   * Method setSubtasksOpen
   *
   * @description
   * Records that the user folded or unfolded a task's subtasks, kept while the view lives.
   *
   * @param {string} taskKey - The parent task.
   * @param {boolean} open - Whether they show.
   */
  setSubtasksOpen(taskKey: string, open: boolean): void;
  // #endregion
}

/**
 * Function createGanttViewStore
 *
 * @description
 * Creates the `Gantt` view's store.
 *
 * @returns {Type<GanttViewStoreInstance>} Injectable store constructor.
 */
function createGanttViewStore(): Type<GanttViewStoreInstance> {
  return signalStore(
    withState((): GanttViewState => ({ ...initialState, today: currentDay() })),
    withProps((store) => {
      const workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);
      const api: ListDependenciesApi = inject(ListDependenciesApi);
      const scope: Signal<DependencyScope | undefined> = computed(
        (): DependencyScope | undefined => {
          const listId: string | null = store._listId();
          return listId === null || !store.showDependencies()
            ? undefined
            : { listId, organizationId: workspace.organization().id };
        },
        {
          equal: (a, b): boolean =>
            a?.listId === b?.listId && a?.organizationId === b?.organizationId,
        },
      );
      const delivery: DependencyDelivery = { live: false, epoch: 0, covered: false };
      return {
        _dependencyScope: scope,
        _delivery: delivery,
        dependencyRead: resource({
          params: () => scope(),
          loader: async ({
            params,
            abortSignal,
          }: {
            params: DependencyScope;
            abortSignal: AbortSignal;
          }): Promise<GanttDependencies> => {
            const epoch: number = delivery.live ? delivery.epoch : -1;
            try {
              const read: GanttDependencies = await api.read(params.listId, abortSignal);
              if (!abortSignal.aborted && epoch === delivery.epoch && delivery.live) {
                delivery.covered = true;
              }
              return read;
            } catch (error: unknown) {
              if (!abortSignal.aborted) delivery.covered = false;
              throw error;
            }
          },
        }),
      };
    }),
    withComputed((store) => ({
      window: (): CwTimelineRange => store.range() ?? ganttWindow(store.scale(), store.today()),
      canZoomIn: (): boolean =>
        zoomIndexOf(store.scale(), store.zoom()) < GANTT_ZOOM_LADDER.length - 1,
      canZoomOut: (): boolean => zoomIndexOf(store.scale(), store.zoom()) > 0,
    })),
    withMethods((store) => {
      const opener: TaskDetailOpener = inject(TaskDetailOpener);
      const realtime: RealtimeConnection | null = inject(RealtimeConnection, { optional: true });
      const document: Document = inject(DOCUMENT);
      const injector: Injector = inject(Injector);
      let queuedScope: DependencyScope | undefined;
      const refreshDependencies: () => void = (): void => {
        if (!store.dependencyRead.reload() && store.dependencyRead.isLoading()) {
          queuedScope = store._dependencyScope();
        }
      };
      const zoomBy: (step: number) => void = (step: number): void => {
        const index: number = zoomIndexOf(store.scale(), store.zoom());
        const next: number = Math.max(0, Math.min(GANTT_ZOOM_LADDER.length - 1, index + step));
        if (next === index) return;
        const target: GanttZoomStep = GANTT_ZOOM_LADDER[next];
        if (target.scale === store.scale()) {
          patchState(store, { zoom: target.zoom });
          return;
        }
        const shown: CwTimelineRange = store.window();
        const middle: Date = addDays(
          shown.start,
          Math.floor(daysBetween(shown.start, shown.end) / 2),
        );
        patchState(store, {
          scale: target.scale,
          zoom: target.zoom,
          range: ganttWindow(target.scale, middle),
        });
      };
      return {
        followList: signalMethod<string>((listId: string): void => {
          patchState(store, { _listId: listId });
        }),
        setShowDependencies(showDependencies: boolean): void {
          patchState(store, { showDependencies });
        },
        refreshDependencies,
        _watchDependencies: rxMethod<DependencyScope | undefined>(
          pipe(
            switchMap((scope: DependencyScope | undefined): Observable<unknown> => {
              const delivery: DependencyDelivery = store._delivery;
              delivery.live = false;
              delivery.covered = false;
              delivery.epoch++;
              if (!scope) return EMPTY;
              return merge(
                followDelivery(realtime, scope.listId, delivery, injector),
                opener.dependenciesChanged,
                opener.dependenciesUncertain.pipe(
                  switchMap((): Observable<number> =>
                    merge(
                      ...DEPENDENCY_UNCERTAIN_FOLLOW_UPS_MS.map(
                        (delay: number): Observable<number> => timer(delay),
                      ),
                    ),
                  ),
                ),
                opener.changed,
                opener.closed.pipe(filter((): boolean => !isAssured(delivery))),
                longReturns(document, (): boolean => isAssured(delivery)),
              ).pipe(auditTime(DEPENDENCY_REFRESH_WINDOW_MS));
            }),
            tap(refreshDependencies),
          ),
        ),
        _settleDependencies: signalMethod<ResourceStatus>((status: ResourceStatus): void => {
          if (!queuedScope || status === 'loading' || status === 'reloading') return;
          const reread: boolean = queuedScope === store._dependencyScope();
          queuedScope = undefined;
          if (reread) store.dependencyRead.reload();
        }),
        followScale(scale: CwTimelineScale): void {
          patchState(store, { scale, today: currentDay() });
        },
        followZoom(zoom: number): void {
          patchState(store, { zoom });
        },
        followRange(range: CwTimelineRange | null): void {
          patchState(store, { range });
        },
        pickScale(scale: CwTimelineScale): void {
          patchState(store, { scale, zoom: 1, range: null, today: currentDay() });
        },
        zoomIn(): void {
          zoomBy(1);
        },
        zoomOut(): void {
          zoomBy(-1);
        },
        goToday(): void {
          patchState(store, { range: null, today: currentDay() });
        },
        shift(steps: number): void {
          patchState(store, { range: shiftGanttWindow(store.window(), store.scale(), steps) });
        },
        collapsedOf(grouping: GanttGrouping): readonly string[] {
          return store._collapsed()[grouping] ?? DEFAULT_COLLAPSED[grouping];
        },
        setCollapsed(grouping: GanttGrouping, values: readonly string[]): void {
          patchState(store, { _collapsed: { ...store._collapsed(), [grouping]: values } });
        },
        subtasksOpen(taskKey: string, fallback: boolean): boolean {
          return store._open()[taskKey] ?? fallback;
        },
        setSubtasksOpen(taskKey: string, open: boolean): void {
          patchState(store, { _open: { ...store._open(), [taskKey]: open } });
        },
      };
    }),
    withHooks({
      onInit(store): void {
        store._watchDependencies(store._dependencyScope);
        store._settleDependencies(store.dependencyRead.status);
      },
    }),
  );
}

/**
 * Constant GanttViewStore
 *
 * @description
 * The presentation of the `Gantt` view (`l/:listId/gantt`), route-scoped through
 * `GANTT_VIEW_PROVIDERS`: the scale, the zoom on the ladder of `GANTT_ZOOM_LADDER`, the period
 * shown (null for the scale's period around `today`, the local day read again by `Today` and each
 * scale change, so a view left open past midnight moves on), the folded groups of each grouping
 * (`Cancelled` by status until the user unfolds it), the subtasks the user folded or unfolded,
 * the current list's dependencies and whether their arrows are shown. The dependencies are read
 * only while shown and again, once per burst, on a relevant notice, a realtime reconnection, a
 * write of the task detail that can change the edges or an `Undo` of it, and the return of a tab
 * hidden for a while or while realtime is down; the detail's closing alone reads nothing.
 * Nothing is saved: leaving the view forgets it, as in the mockup. The tasks come from
 * `ListTasksStore`.
 *
 * @type {Type<GanttViewStoreInstance>}
 */
export const GanttViewStore: Type<GanttViewStoreInstance> = createGanttViewStore();
