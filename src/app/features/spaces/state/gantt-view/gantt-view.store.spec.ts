import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Subject } from 'rxjs';

import { type RealtimeChange, RealtimeConnection } from '@core/realtime';
import { TaskDetailOpener } from '@features/task';
import { WORKSPACE_CONTEXT } from '@features/workspace/ports/workspace-context';

import type { GanttDependencies } from '../../models/gantt-timeline/gantt-timeline.interface';
import { ListDependenciesApi } from '../../data-access/services/list-dependencies-api/list-dependencies-api.service';
import { GanttViewStore, type GanttViewStoreInstance } from './gantt-view.store';

describe('GanttViewStore', () => {
  /**
   * Function setup
   *
   * @description
   * Provides the store on Thursday 26 November 2026.
   *
   * @returns {GanttViewStoreInstance} The store.
   */
  function setup(): GanttViewStoreInstance {
    TestBed.configureTestingModule({
      providers: [
        GanttViewStore,
        provideRouter([]),
        { provide: ListDependenciesApi, useValue: { read: vi.fn() } },
        {
          provide: WORKSPACE_CONTEXT,
          useValue: { organization: signal({ id: 'org-atelier-nord', slug: 'atelier-nord' }) },
        },
      ],
    });
    return TestBed.inject(GanttViewStore);
  }

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 10, 26, 10, 30), toFake: ['Date'] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows three weeks of days around today until a period is set', () => {
    const store: GanttViewStoreInstance = setup();

    expect(store.scale()).toBe('day');
    expect(store.range()).toBeNull();
    expect(store.window()).toEqual({
      start: new Date(2026, 10, 23),
      end: new Date(2026, 11, 13),
    });
    expect(store.canZoomIn()).toBe(true);
    expect(store.canZoomOut()).toBe(true);
  });

  it('moves the period by a week and back to today', () => {
    const store: GanttViewStoreInstance = setup();

    store.shift(1);
    expect(store.window()).toEqual({
      start: new Date(2026, 10, 30),
      end: new Date(2026, 11, 20),
    });

    store.goToday();
    expect(store.range()).toBeNull();
  });

  it('zooms along the ladder and keeps the middle of the period when the scale changes', () => {
    const store: GanttViewStoreInstance = setup();
    store.shift(4);

    store.zoomIn();
    expect([store.scale(), store.zoom()]).toEqual(['day', 1.5]);

    store.zoomOut();
    store.zoomOut();
    expect(store.scale()).toBe('week');
    expect(store.zoom()).toBe(1.5);
    expect(store.window()).toEqual({
      start: new Date(2026, 11, 14),
      end: new Date(2027, 2, 7),
    });
  });

  it('stops at both ends of the ladder', () => {
    const store: GanttViewStoreInstance = setup();

    for (let step: number = 0; step < 10; step++) store.zoomIn();
    expect([store.scale(), store.zoom(), store.canZoomIn()]).toEqual(['day', 3, false]);

    for (let step: number = 0; step < 10; step++) store.zoomOut();
    expect([store.scale(), store.zoom(), store.canZoomOut()]).toEqual(['month', 1, false]);
  });

  it('picks a scale at its base width around today', () => {
    const store: GanttViewStoreInstance = setup();
    store.zoomIn();
    store.shift(-2);

    store.pickScale('month');

    expect([store.scale(), store.zoom(), store.range()]).toEqual(['month', 1, null]);
    expect(store.window()).toEqual({
      start: new Date(2026, 9, 1),
      end: new Date(2027, 2, 31),
    });
  });

  it('records what the timeline sets', () => {
    const store: GanttViewStoreInstance = setup();
    const range: { start: Date; end: Date } = {
      start: new Date(2026, 10, 1),
      end: new Date(2027, 0, 23),
    };

    store.followScale('week');
    store.followZoom(1);
    store.followRange(range);

    expect([store.scale(), store.zoom(), store.window()]).toEqual(['week', 1, range]);
  });

  it('folds Cancelled by status until the user changes the folded groups', () => {
    const store: GanttViewStoreInstance = setup();

    expect(store.collapsedOf('status')).toEqual(['cancelled']);
    expect(store.collapsedOf('priority')).toEqual([]);

    store.setCollapsed('status', ['done']);
    store.setCollapsed('priority', ['basse']);

    expect(store.collapsedOf('status')).toEqual(['done']);
    expect(store.collapsedOf('priority')).toEqual(['basse']);
    expect(store.collapsedOf('assignee')).toEqual([]);
  });

  it('reads the current day again on Today and on a scale change after midnight', () => {
    vi.setSystemTime(new Date(2026, 10, 29, 23, 50));
    const store: GanttViewStoreInstance = setup();
    expect(store.today()).toEqual(new Date(2026, 10, 29));
    expect(store.window().start).toEqual(new Date(2026, 10, 23));

    vi.setSystemTime(new Date(2026, 10, 30, 0, 10));
    store.goToday();
    expect(store.today()).toEqual(new Date(2026, 10, 30));
    expect(store.window()).toEqual({
      start: new Date(2026, 10, 30),
      end: new Date(2026, 11, 20),
    });

    vi.setSystemTime(new Date(2027, 0, 1, 0, 5));
    store.pickScale('month');
    expect(store.window()).toEqual({
      start: new Date(2026, 11, 1),
      end: new Date(2027, 4, 31),
    });

    vi.setSystemTime(new Date(2027, 0, 4, 0, 5));
    store.followScale('day');
    expect(store.today()).toEqual(new Date(2027, 0, 4));
  });

  it('keeps the subtasks the user folded or unfolded, else the default', () => {
    const store: GanttViewStoreInstance = setup();

    expect(store.subtasksOpen('CAD-482', false)).toBe(false);
    expect(store.subtasksOpen('CAD-482', true)).toBe(true);

    store.setSubtasksOpen('CAD-482', true);
    store.setSubtasksOpen('CAD-483', false);

    expect(store.subtasksOpen('CAD-482', false)).toBe(true);
    expect(store.subtasksOpen('CAD-483', true)).toBe(false);
  });

  describe('dependency reads', () => {
    /**
     * Type RealtimeStatus
     *
     * @description
     * The states of the realtime connection.
     *
     * @type {'disabled' | 'connecting' | 'connected' | 'reconnecting'}
     */
    type RealtimeStatus = 'disabled' | 'connecting' | 'connected' | 'reconnecting';

    /**
     * Interface Pending
     *
     * @description
     * A dependency read the fake api has not answered yet.
     */
    interface Pending {
      // #region Properties
      /**
       * Property resolve
       *
       * @description
       * Answers the read.
       *
       * @type {(edges: GanttDependencies) => void}
       * @readonly
       */
      readonly resolve: (edges: GanttDependencies) => void;
      // #endregion
    }

    /**
     * Interface ReadsHarness
     *
     * @description
     * The store and the controls of its fake collaborators.
     */
    interface ReadsHarness {
      // #region Properties
      /**
       * Property store
       *
       * @description
       * The store under test.
       *
       * @type {GanttViewStoreInstance}
       * @readonly
       */
      readonly store: GanttViewStoreInstance;

      /**
       * Property read
       *
       * @description
       * The fake dependency read.
       *
       * @type {Mock}
       * @readonly
       */
      readonly read: Mock;

      /**
       * Property pending
       *
       * @description
       * The reads waiting for an answer, oldest first.
       *
       * @type {Pending[]}
       * @readonly
       */
      readonly pending: Pending[];

      /**
       * Property notices
       *
       * @description
       * The list's realtime room.
       *
       * @type {Subject<RealtimeChange>}
       * @readonly
       */
      readonly notices: Subject<RealtimeChange>;

      /**
       * Property opener
       *
       * @description
       * The task detail opener.
       *
       * @type {TaskDetailOpener}
       * @readonly
       */
      readonly opener: TaskDetailOpener;

      /**
       * Property status
       *
       * @description
       * The realtime connection's state.
       *
       * @type {WritableSignal<RealtimeStatus>}
       * @readonly
       */
      readonly status: WritableSignal<RealtimeStatus>;

      /**
       * Property reconnected
       *
       * @description
       * Emits when the realtime connection came back.
       *
       * @type {Subject<void>}
       * @readonly
       */
      readonly reconnected: Subject<void>;
      // #endregion
    }
    let visibility: DocumentVisibilityState = 'visible';

    /**
     * Function edges
     *
     * @description
     * Builds a dependency answer with one edge.
     *
     * @param {string} from - Blocker key.
     * @returns {GanttDependencies} The answer.
     */
    function edges(from: string): GanttDependencies {
      return { edges: [{ from, to: 'CAD-490' }], truncated: false };
    }

    /**
     * Function notice
     *
     * @description
     * Builds a realtime notice.
     *
     * @param {string} type - Notice type.
     * @param {unknown} data - Notice payload.
     * @returns {RealtimeChange} The notice.
     */
    function notice(type: string, data: unknown): RealtimeChange {
      return { id: crypto.randomUUID(), type, at: new Date().toISOString(), data };
    }

    /**
     * Function settle
     *
     * @description
     * Runs the effects and the microtasks the store's reactions wait on.
     *
     * @returns {Promise<void>} Resolves once they ran.
     */
    async function settle(): Promise<void> {
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(0);
      TestBed.tick();
    }

    /**
     * Function setupReads
     *
     * @description
     * Provides the store with a fake dependency read answering on demand, a realtime room and the
     * real task detail opener, and follows the list list-1.
     *
     * @param {boolean} shown - Whether the dependencies are shown from the start.
     * @param {boolean} [withRealtime] - Whether a realtime connection is provided.
     * @returns {Promise<ReadsHarness>} The store and the controls of its collaborators.
     */
    async function setupReads(shown: boolean, withRealtime: boolean = true): Promise<ReadsHarness> {
      const pending: Pending[] = [];
      const read: Mock = vi.fn(
        (): Promise<GanttDependencies> =>
          new Promise<GanttDependencies>((resolve): void => {
            pending.push({ resolve });
          }),
      );
      const notices: Subject<RealtimeChange> = new Subject<RealtimeChange>();
      const status: WritableSignal<RealtimeStatus> = signal<RealtimeStatus>('connected');
      const reconnected: Subject<void> = new Subject<void>();
      TestBed.configureTestingModule({
        providers: [
          GanttViewStore,
          provideRouter([]),
          { provide: ListDependenciesApi, useValue: { read } },
          ...(withRealtime
            ? [
                {
                  provide: RealtimeConnection,
                  useValue: { watch: vi.fn(() => notices), status, reconnected },
                },
              ]
            : []),
          {
            provide: WORKSPACE_CONTEXT,
            useValue: { organization: signal({ id: 'org-atelier-nord', slug: 'atelier-nord' }) },
          },
        ],
      });
      const store: GanttViewStoreInstance = TestBed.inject(GanttViewStore);
      const opener: TaskDetailOpener = TestBed.inject(TaskDetailOpener);
      if (!shown) store.setShowDependencies(false);
      store.followList('list-1');
      await settle();
      return { store, read, pending, notices, opener, status, reconnected };
    }

    /**
     * Function answerLatest
     *
     * @description
     * Answers the newest read still waiting.
     *
     * @param {ReadsHarness} harness - The harness.
     * @param {GanttDependencies} answer - The answer.
     * @returns {Promise<void>} Resolves once the store took it.
     */
    async function answerLatest(harness: ReadsHarness, answer: GanttDependencies): Promise<void> {
      harness.pending[harness.pending.length - 1].resolve(answer);
      await settle();
    }

    /**
     * Function changeVisibility
     *
     * @description
     * Switches the document's visibility and tells the page.
     *
     * @param {DocumentVisibilityState} state - The new state.
     */
    function changeVisibility(state: DocumentVisibilityState): void {
      visibility = state;
      document.dispatchEvent(new Event('visibilitychange'));
    }

    beforeEach(() => {
      vi.useRealTimers();
      vi.useFakeTimers({ now: new Date(2026, 10, 26, 10, 30) });
      visibility = 'visible';
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: (): DocumentVisibilityState => visibility,
      });
    });

    afterEach(() => {
      Reflect.deleteProperty(document, 'visibilityState');
    });

    it('reads nothing while the dependencies are hidden, whatever happens to the list', async () => {
      const harness: ReadsHarness = await setupReads(false);

      harness.notices.next(notice('list.tasks-changed.v1', { listId: 'list-1' }));
      harness.opener.notifyDependenciesChanged('CAD-482');
      harness.opener.notifyChanged('CAD-482');
      await harness.opener.open('CAD-482');
      await harness.opener.close();
      changeVisibility('hidden');
      await vi.advanceTimersByTimeAsync(60_000);
      changeVisibility('visible');
      await vi.advanceTimersByTimeAsync(5_000);

      expect(harness.read).not.toHaveBeenCalled();
    });

    it('reads once when the dependencies are shown and again each time they are shown anew', async () => {
      const harness: ReadsHarness = await setupReads(false);

      harness.store.setShowDependencies(true);
      await settle();
      expect(harness.read).toHaveBeenCalledTimes(1);
      expect(harness.read).toHaveBeenCalledWith('list-1', expect.any(AbortSignal));
      await answerLatest(harness, edges('CAD-481'));
      expect(harness.store.dependencyRead.value()).toEqual(edges('CAD-481'));

      harness.store.setShowDependencies(false);
      await settle();
      harness.store.setShowDependencies(true);
      await settle();

      expect(harness.read).toHaveBeenCalledTimes(2);
    });

    it('reads once at the start when the dependencies are shown', async () => {
      const harness: ReadsHarness = await setupReads(true);

      expect(harness.read).toHaveBeenCalledTimes(1);
    });

    it('reads nothing when a task detail closes without a change to the dependencies', async () => {
      const harness: ReadsHarness = await setupReads(true);
      await answerLatest(harness, edges('CAD-481'));

      await harness.opener.open('CAD-482');
      await harness.opener.close();
      await vi.advanceTimersByTimeAsync(5_000);
      await settle();

      expect(harness.read).toHaveBeenCalledTimes(1);
    });

    it('reads once for a dependency written from the task detail and once for an Undo', async () => {
      const harness: ReadsHarness = await setupReads(true);
      await answerLatest(harness, edges('CAD-481'));

      harness.opener.notifyDependenciesChanged('CAD-482');
      await vi.advanceTimersByTimeAsync(1_000);
      await settle();
      expect(harness.read).toHaveBeenCalledTimes(2);
      await answerLatest(harness, edges('CAD-482'));

      harness.opener.notifyChanged('CAD-482');
      await vi.advanceTimersByTimeAsync(1_000);
      await settle();
      expect(harness.read).toHaveBeenCalledTimes(3);
    });

    it('reads once for a burst of notices and ignores the ones that cannot touch the edges', async () => {
      const harness: ReadsHarness = await setupReads(true);
      await answerLatest(harness, edges('CAD-481'));

      harness.notices.next(notice('task.updated.v1', { changed: ['title'] }));
      harness.notices.next(notice('list.tasks-changed.v1', { listId: 'list-2' }));
      await vi.advanceTimersByTimeAsync(5_000);
      expect(harness.read).toHaveBeenCalledTimes(1);

      for (let index: number = 0; index < 6; index++) {
        harness.notices.next(notice('list.tasks-changed.v1', { listId: 'list-1' }));
        harness.notices.next(notice('task.updated.v1', { changed: ['dependencies'] }));
        await vi.advanceTimersByTimeAsync(100);
      }
      harness.opener.notifyDependenciesChanged('CAD-482');
      await vi.advanceTimersByTimeAsync(2_000);
      await settle();

      expect(harness.read).toHaveBeenCalledTimes(2);
    });

    it('never runs two reads at once and queues a single one behind the read in flight', async () => {
      const harness: ReadsHarness = await setupReads(true);
      await answerLatest(harness, edges('CAD-481'));

      harness.notices.next(notice('list.tasks-changed.v1', { listId: 'list-1' }));
      await vi.advanceTimersByTimeAsync(1_000);
      await settle();
      expect(harness.read).toHaveBeenCalledTimes(2);

      for (let index: number = 0; index < 3; index++) {
        harness.notices.next(notice('list.tasks-changed.v1', { listId: 'list-1' }));
        await vi.advanceTimersByTimeAsync(1_000);
        await settle();
      }
      expect(harness.read).toHaveBeenCalledTimes(2);

      await answerLatest(harness, edges('CAD-482'));
      expect(harness.read).toHaveBeenCalledTimes(3);

      await answerLatest(harness, edges('CAD-483'));
      await vi.advanceTimersByTimeAsync(5_000);
      expect(harness.read).toHaveBeenCalledTimes(3);
      expect(harness.store.dependencyRead.value()).toEqual(edges('CAD-483'));
    });

    it('ignores the late answer of a read that another list superseded', async () => {
      const harness: ReadsHarness = await setupReads(true);
      expect(harness.read).toHaveBeenCalledTimes(1);

      harness.store.followList('list-2');
      await settle();
      expect(harness.read).toHaveBeenCalledTimes(2);
      expect(harness.read.mock.calls[1][0]).toBe('list-2');

      harness.pending[1].resolve(edges('CAD-482'));
      await settle();
      harness.pending[0].resolve(edges('CAD-481'));
      await settle();

      expect(harness.store.dependencyRead.value()).toEqual(edges('CAD-482'));
    });
    it('reads once when the tab returns shortly after a realtime drop that missed a change', async () => {
      const harness: ReadsHarness = await setupReads(true);
      await answerLatest(harness, edges('CAD-481'));

      changeVisibility('hidden');
      await vi.advanceTimersByTimeAsync(3_000);
      harness.status.set('reconnecting');
      await vi.advanceTimersByTimeAsync(3_000);
      harness.status.set('connected');
      harness.reconnected.next();
      changeVisibility('visible');
      await vi.advanceTimersByTimeAsync(2_000);
      await settle();

      expect(harness.read).toHaveBeenCalledTimes(2);
      await answerLatest(harness, edges('CAD-482'));
      await vi.advanceTimersByTimeAsync(5_000);
      expect(harness.read).toHaveBeenCalledTimes(2);
    });

    it('reads on a short return while realtime is still down, then once more when it is back', async () => {
      const harness: ReadsHarness = await setupReads(true);
      await answerLatest(harness, edges('CAD-481'));

      changeVisibility('hidden');
      await vi.advanceTimersByTimeAsync(3_000);
      harness.status.set('reconnecting');
      changeVisibility('visible');
      await vi.advanceTimersByTimeAsync(2_000);
      await settle();
      expect(harness.read).toHaveBeenCalledTimes(2);
      await answerLatest(harness, edges('CAD-482'));

      harness.status.set('connected');
      harness.reconnected.next();
      await vi.advanceTimersByTimeAsync(2_000);
      await settle();
      expect(harness.read).toHaveBeenCalledTimes(3);
    });

    it('reads again after a realtime reconnection while the tab stays visible', async () => {
      const harness: ReadsHarness = await setupReads(true);
      await answerLatest(harness, edges('CAD-481'));

      harness.reconnected.next();
      harness.reconnected.next();
      await vi.advanceTimersByTimeAsync(2_000);
      await settle();

      expect(harness.read).toHaveBeenCalledTimes(2);
    });

    it('reads nothing after a reconnection while the dependencies are hidden', async () => {
      const harness: ReadsHarness = await setupReads(false);

      harness.reconnected.next();
      changeVisibility('hidden');
      harness.status.set('reconnecting');
      changeVisibility('visible');
      await vi.advanceTimersByTimeAsync(5_000);

      expect(harness.read).not.toHaveBeenCalled();
    });

    it('reads on every tab return when no realtime connection exists', async () => {
      const harness: ReadsHarness = await setupReads(true, false);
      await answerLatest(harness, edges('CAD-481'));

      changeVisibility('hidden');
      await vi.advanceTimersByTimeAsync(2_000);
      changeVisibility('visible');
      await vi.advanceTimersByTimeAsync(2_000);
      await settle();

      expect(harness.read).toHaveBeenCalledTimes(2);
    });
    it('reads again, once, when the tab returns after a long absence only', async () => {
      const harness: ReadsHarness = await setupReads(true);
      await answerLatest(harness, edges('CAD-481'));

      changeVisibility('hidden');
      await vi.advanceTimersByTimeAsync(5_000);
      changeVisibility('visible');
      await vi.advanceTimersByTimeAsync(2_000);
      await settle();
      expect(harness.read).toHaveBeenCalledTimes(1);

      changeVisibility('hidden');
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      changeVisibility('visible');
      await vi.advanceTimersByTimeAsync(2_000);
      await settle();
      expect(harness.read).toHaveBeenCalledTimes(2);
    });
  });
});
