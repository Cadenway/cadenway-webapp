import { computed, inject, type Signal, type Type } from '@angular/core';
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

import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import { LargestFilesApi } from '../../data-access/services/largest-files-api/largest-files-api.service';
import type {
  LargestFile,
  LargestFilePage,
} from '../../models/largest-file/largest-file.interface';

/**
 * Constant LARGEST_FILES_PAGE_SIZE
 *
 * @description
 * Files asked per request, and files gathered before a read stops: the mockup lists the 20
 * largest files (`Organisation.dc.html`, `Les 20 plus gros fichiers`).
 *
 * @type {number}
 */
export const LARGEST_FILES_PAGE_SIZE: number = 20;

/**
 * Constant LARGEST_FILES_MAX_PAGES
 *
 * @description
 * Pages one read follows at most. A page may hold fewer files than asked, or none, before the
 * end (`nextCursor` still set), so a read follows the cursor until it gathered a page's worth of
 * files; past this many pages it stops and `Show more` continues, so a long run of empty pages
 * never keeps the dialog loading.
 *
 * @type {number}
 */
export const LARGEST_FILES_MAX_PAGES: number = 10;

/**
 * Interface LargestFilesState
 *
 * @description
 * The rows read so far and where the next read starts.
 */
interface LargestFilesState {
  // #region Properties
  /**
   * Property _items
   *
   * @description
   * The files read so far for `_organizationId`, the largest first.
   *
   * @type {readonly LargestFile[]}
   * @readonly
   */
  readonly _items: readonly LargestFile[];

  /**
   * Property _active
   *
   * @description
   * Whether the dialog is open: an organization change then reads the new organization's list.
   *
   * @type {boolean}
   * @readonly
   */
  readonly _active: boolean;

  /**
   * Property _cursor
   *
   * @description
   * Cursor of the next page, null before the first read and once the list ended.
   *
   * @type {string | null}
   * @readonly
   */
  readonly _cursor: string | null;

  /**
   * Property _ended
   *
   * @description
   * Whether a page answered without a next cursor: every file was read.
   *
   * @type {boolean}
   * @readonly
   */
  readonly _ended: boolean;

  /**
   * Property _started
   *
   * @description
   * Whether a read was started since the dialog opened.
   *
   * @type {boolean}
   * @readonly
   */
  readonly _started: boolean;

  /**
   * Property loading
   *
   * @description
   * Whether a read is on its way.
   *
   * @type {boolean}
   * @readonly
   */
  readonly loading: boolean;

  /**
   * Property _failed
   *
   * @description
   * Whether the latest read failed (`503 task.visibility-unavailable` among others).
   *
   * @type {boolean}
   * @readonly
   */
  readonly _failed: boolean;

  /**
   * Property _organizationId
   *
   * @description
   * The organization the rows belong to.
   *
   * @type {string | null}
   * @readonly
   */
  readonly _organizationId: string | null;
  // #endregion
}

/**
 * Constant initialState
 *
 * @description
 * Nothing read.
 *
 * @type {LargestFilesState}
 */
const initialState: LargestFilesState = {
  _items: [],
  _active: false,
  _cursor: null,
  _ended: false,
  _started: false,
  loading: false,
  _failed: false,
  _organizationId: null,
};

/**
 * Interface LargestFilesStoreInstance
 *
 * @description
 * The public face of `LargestFilesStore`.
 */
interface LargestFilesStoreInstance {
  // #region Properties
  /**
   * Property items
   *
   * @description
   * The files read so far, the largest first.
   *
   * @type {Signal<readonly LargestFile[]>}
   * @readonly
   */
  readonly items: Signal<readonly LargestFile[]>;

  /**
   * Property loading
   *
   * @description
   * Whether a read is on its way.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly loading: Signal<boolean>;

  /**
   * Property failed
   *
   * @description
   * Whether the latest read failed.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly failed: Signal<boolean>;

  /**
   * Property empty
   *
   * @description
   * Whether the list ended without any file: only a page without a next cursor ends it, never an
   * empty page.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly empty: Signal<boolean>;

  /**
   * Property hasMore
   *
   * @description
   * Whether files may follow those read (`Show more`).
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly hasMore: Signal<boolean>;

  /**
   * Property totalBytes
   *
   * @description
   * Size of the files read so far.
   *
   * @type {Signal<number>}
   * @readonly
   */
  readonly totalBytes: Signal<number>;
  // #endregion

  // #region Methods
  /**
   * Method start
   *
   * @description
   * Reads the list from its first page again, dropping what an earlier opening read.
   *
   * @returns {Promise<void>} Resolves once the read settled.
   */
  start(): Promise<void>;

  /**
   * Method stop
   *
   * @description
   * Marks the dialog closed: a read under way is dropped and an organization change no longer
   * reads the list.
   */
  stop(): void;

  /**
   * Method more
   *
   * @description
   * Reads the files that follow, from the cursor reached; after a failure it is the `Retry`, from
   * the page that failed.
   *
   * @returns {Promise<void>} Resolves once the read settled.
   */
  more(): Promise<void>;
  // #endregion
}

/**
 * Function createLargestFilesStore
 *
 * @description
 * Builds `LargestFilesStore`, typed by its public face.
 *
 * @returns {Type<LargestFilesStoreInstance>} The store class.
 */
function createLargestFilesStore(): Type<LargestFilesStoreInstance> {
  return signalStore(
    withState(initialState),
    withProps(() => ({
      _api: inject(LargestFilesApi),
      _workspace: inject<WorkspaceContextPort>(WORKSPACE_CONTEXT),
      _run: { current: 0 },
    })),
    withComputed((store) => {
      const shown: Signal<boolean> = computed(
        (): boolean => store._organizationId() === store._workspace.organization().id,
      );
      const items: Signal<readonly LargestFile[]> = computed((): readonly LargestFile[] =>
        shown() ? store._items() : [],
      );
      const failed: Signal<boolean> = computed((): boolean => shown() && store._failed());
      return {
        items,
        failed,
        empty: (): boolean => shown() && store._ended() && !failed() && items().length === 0,
        hasMore: (): boolean =>
          shown() && store._started() && !store._ended() && !store.loading() && !failed(),
        totalBytes: (): number =>
          items().reduce((sum: number, file: LargestFile): number => sum + file.sizeBytes, 0),
      };
    }),
    withMethods((store) => {
      const read: () => Promise<void> = async (): Promise<void> => {
        const run: number = ++store._run.current;
        const organizationId: string = store._workspace.organization().id;
        const live: () => boolean = (): boolean =>
          run === store._run.current && store._workspace.organization().id === organizationId;
        patchState(store, { loading: true, _failed: false, _started: true });
        let cursor: string | null = store._cursor();
        let items: readonly LargestFile[] = store._items();
        let gathered: number = 0;
        try {
          for (let pages: number = 0; pages < LARGEST_FILES_MAX_PAGES; pages += 1) {
            const page: LargestFilePage = await store._api.page(cursor, LARGEST_FILES_PAGE_SIZE);
            if (!live()) return;
            if (page.nextCursor !== null && page.nextCursor === cursor) {
              throw new Error('The largest files cursor did not move.');
            }
            items = [...items, ...page.items];
            gathered += page.items.length;
            cursor = page.nextCursor;
            patchState(store, { _items: items, _cursor: cursor, _ended: cursor === null });
            if (cursor === null || gathered >= LARGEST_FILES_PAGE_SIZE) break;
          }
          patchState(store, { loading: false });
        } catch {
          if (live()) patchState(store, { loading: false, _failed: true });
        }
      };
      const start: () => Promise<void> = async (): Promise<void> => {
        patchState(store, {
          ...initialState,
          _active: true,
          _organizationId: store._workspace.organization().id,
        });
        await read();
      };
      return {
        _follow: signalMethod<string>((organizationId: string): void => {
          if (store._organizationId() === null || store._organizationId() === organizationId) {
            return;
          }
          if (store._active()) {
            void start();
            return;
          }
          store._run.current += 1;
          patchState(store, initialState);
        }),
        start,
        stop(): void {
          store._run.current += 1;
          patchState(store, { _active: false, loading: false });
        },
        async more(): Promise<void> {
          if (
            store.loading() ||
            store._ended() ||
            store._organizationId() !== store._workspace.organization().id
          ) {
            return;
          }
          await read();
        },
      };
    }),
    withHooks({
      onInit(store): void {
        store._follow(computed((): string => store._workspace.organization().id));
      },
    }),
  );
}

/**
 * Constant LargestFilesStore
 *
 * @description
 * The rows of the largest files dialog of Organization › Quotas (`listLargestAttachments`),
 * provided by `LargestFilesDialog`, which starts a read at each opening. A read follows the
 * cursor page by page, appending each page in its order, until it gathered
 * `LARGEST_FILES_PAGE_SIZE` files, the list ended (no `nextCursor`) or
 * `LARGEST_FILES_MAX_PAGES` pages were read; a page with fewer files, or none, never ends the
 * list. A cursor answered back unchanged fails the read rather than loop. A failed read keeps
 * the rows of the pages already answered and its `Retry` (`more`) reads again the page that
 * failed.
 * A read started for another organization, or before the dialog opened again, is dropped. The
 * rows, the summary and a failure belong to the organization read: they show nothing as soon as
 * the workspace shows another one, and the store then reads the new organization's list from its
 * first page while the dialog is open (or forgets the old rows while it is closed).
 *
 * @type {Type<LargestFilesStoreInstance>}
 */
export const LargestFilesStore: Type<LargestFilesStoreInstance> = createLargestFilesStore();
