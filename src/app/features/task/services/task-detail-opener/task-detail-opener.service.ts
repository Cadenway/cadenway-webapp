import { computed, inject, Service, signal, type Signal, type WritableSignal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { type Event, NavigationEnd, Router } from '@angular/router';
import { filter, map, type Observable, Subject, tap } from 'rxjs';

import { isUnknownWriteOutcome } from '@core/api';

import type {
  TaskDetailOpenOptions,
  TaskDetailPreview,
  TaskDetailTab,
} from '../../models/task-detail/task-detail.interface';
import { TaskVersionConflict } from '../../models/task-write-error/task-write-error.model';

/**
 * Constant TASK_DETAIL_PARAM
 *
 * @description
 * The query parameter that opens a task's detail over the current page (`?task=CAD-482`).
 *
 * @type {string}
 */
export const TASK_DETAIL_PARAM: string = 'task';

/**
 * Constant TASK_KEY_PATTERN
 *
 * @description
 * A task key as the contracts define it (`TaskKey` in `@cadenway/contracts`: a 2 to 5 letter
 * prefix, a dash and a number from 1): the only values of `?task=` the detail opens.
 *
 * @type {RegExp}
 */
const TASK_KEY_PATTERN: RegExp = /^[A-Z]{2,5}-[1-9][0-9]{0,8}$/u;

/**
 * Service TaskDetailOpener
 *
 * @description
 * Opens and closes the task detail, a dialog over the current page driven by `?task=<KEY>`
 * (the shareable link stays `/:org/t/<KEY>`). `open` merges the parameter into the current
 * address, keeping the path and the other parameters; `close` removes it the same way. The detail
 * host (`withTaskDetail()`) reads `taskKey`. A screen that already shows the task (a list row)
 * gives a preview, shown in the header while the detail is read, and may ask for a tab
 * (`{ tab: 'subtasks' }`) or for the time tracking panel. The detail takes each request once.
 * The preview and these requests stay out of the address and are replaced on the next opening.
 * `closed` names each task whose detail closed or gave way to another, `changed` each task an
 * `Undo` of the detail restored, and `dependenciesChanged` each task whose detail session wrote
 * something that can change the edges a view draws, for the view under it.
 */
@Service()
export class TaskDetailOpener {
  // #region Properties
  /**
   * Property router
   *
   * @description
   * Router whose address carries the parameter.
   *
   * @type {Router}
   * @readonly
   */
  private readonly router: Router = inject(Router);

  /**
   * Property previews
   *
   * @description
   * What the screen that opened the task gave of it, or null.
   *
   * @type {WritableSignal<TaskDetailPreview | null>}
   * @readonly
   */
  private readonly previews: WritableSignal<TaskDetailPreview | null> =
    signal<TaskDetailPreview | null>(null);

  /**
   * Property tabRequest
   *
   * @description
   * The tab the last `open` asked for, with the key it was asked for, until the column takes it.
   *
   * @type {{ readonly key: string; readonly tab: TaskDetailTab } | null}
   */
  private tabRequest: { readonly key: string; readonly tab: TaskDetailTab } | null = null;

  /**
   * Property timeRequest
   *
   * @description
   * The pending request to open the time tracking panel for a task. It stays observable when the
   * task is already open and navigating to the same address skips navigation.
   *
   * @type {WritableSignal<{ readonly key: string } | null>}
   * @readonly
   */
  private readonly timeRequest: WritableSignal<{ readonly key: string } | null> = signal<{
    readonly key: string;
  } | null>(null);

  /**
   * Property shownKey
   *
   * @description
   * The task the address opened after the last navigation, to tell when its detail goes away.
   *
   * @type {string | null}
   */
  private shownKey: string | null = this.readKey();

  /**
   * Property departures
   *
   * @description
   * Keys of the tasks whose detail closed or gave way to another task.
   *
   * @type {Subject<string>}
   * @readonly
   */
  private readonly departures: Subject<string> = new Subject<string>();

  /**
   * Property closed
   *
   * @description
   * Emits the key of a task whose detail closed (`close`, Back, an archive or a deletion) or gave
   * way to another task, so the view under it reads its rows again: the detail's writes (status,
   * fields, moves, archive, trash) reach the view without realtime this way.
   *
   * @type {Observable<string>}
   * @readonly
   */
  public readonly closed: Observable<string> = this.departures.asObservable();

  /**
   * Property changes
   *
   * @description
   * Keys of the tasks a confirmed change from the detail affects after its dialog closed.
   *
   * @type {Subject<string>}
   * @readonly
   */
  private readonly changes: Subject<string> = new Subject<string>();

  /**
   * Property changed
   *
   * @description
   * Emits the key of a task changed from the detail once its dialog may be gone (the `Undo` of an
   * archive or a deletion restored it), so the view under it reads its rows again and the task
   * shows there again.
   *
   * @type {Observable<string>}
   * @readonly
   */
  public readonly changed: Observable<string> = this.changes.asObservable();

  /**
   * Property dependencyChanges
   *
   * @description
   * Keys of the tasks whose dependencies the detail added or removed.
   *
   * @type {Subject<string>}
   * @readonly
   */
  private readonly dependencyChanges: Subject<string> = new Subject<string>();

  /**
   * Property staleEdges
   *
   * @description
   * Keys of the tasks whose open detail session wrote something that can change the edges (see
   * `notifyDependenciesChanged`); each is reported once when its detail closes or gives way.
   *
   * @type {Set<string>}
   * @readonly
   */
  private readonly staleEdges: Set<string> = new Set<string>();

  /**
   * Property dependenciesChanged
   *
   * @description
   * Emits the key of a task whose detail session wrote something that can change the dependency
   * edges a view draws: a dependency added or removed, a move to another list, an archive or a
   * deletion, each confirmed or of unknown outcome. While that task's detail is open the report
   * waits and is emitted once when the detail closes or gives way, however many such writes
   * there were; a write settling with no detail open for the task is emitted at once. A detail
   * that closes without such a write emits nothing, so a view that draws the edges does not read
   * them again for each close.
   *
   * @type {Observable<string>}
   * @readonly
   */
  public readonly dependenciesChanged: Observable<string> = this.dependencyChanges.asObservable();

  /**
   * Property uncertainDependencyChanges
   *
   * @description
   * Keys of the tasks whose reported edge write had an unknown outcome.
   *
   * @type {Subject<string>}
   * @readonly
   */
  private readonly uncertainDependencyChanges: Subject<string> = new Subject<string>();

  /**
   * Property uncertainEdges
   *
   * @description
   * Keys among `staleEdges` whose open detail session had a write of unknown outcome; reported
   * with them when the detail closes or gives way.
   *
   * @type {Set<string>}
   * @readonly
   */
  private readonly uncertainEdges: Set<string> = new Set<string>();

  /**
   * Property dependenciesUncertain
   *
   * @description
   * Emits, right after its `dependenciesChanged` report, the key of a task whose edge write had
   * an unknown outcome (`notifyDependenciesWriteFailed`): the gateway may still commit it after
   * the view's next read, so a view that draws the edges reads them again a bounded number of
   * times later.
   *
   * @type {Observable<string>}
   * @readonly
   */
  public readonly dependenciesUncertain: Observable<string> =
    this.uncertainDependencyChanges.asObservable();

  /**
   * Property taskKey
   *
   * @description
   * Key of the task the address opens (`?task=`), or null; updated after each navigation.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  public readonly taskKey: Signal<string | null> = toSignal(
    this.router.events.pipe(
      filter((event: Event): event is NavigationEnd => event instanceof NavigationEnd),
      map((): string | null => this.readKey()),
      tap((key: string | null): void => {
        const left: string | null = this.shownKey;
        this.shownKey = key;
        if (left !== null && left !== key) {
          if (this.timeRequest()?.key === left) this.timeRequest.set(null);
          if (this.staleEdges.delete(left)) {
            this.dependencyChanges.next(left);
            if (this.uncertainEdges.delete(left)) this.uncertainDependencyChanges.next(left);
          }
          this.departures.next(left);
        }
      }),
    ),
    { initialValue: this.readKey() },
  );

  /**
   * Property isOpen
   *
   * @description
   * Whether a task detail is open (the `N` shortcut does not create while it is).
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  public readonly isOpen: Signal<boolean> = computed((): boolean => this.taskKey() !== null);

  /**
   * Property preview
   *
   * @description
   * The preview of the open task, when the screen that opened it gave one for that key.
   *
   * @type {Signal<TaskDetailPreview | null>}
   * @readonly
   */
  public readonly preview: Signal<TaskDetailPreview | null> = computed(
    (): TaskDetailPreview | null => {
      const preview: TaskDetailPreview | null = this.previews();
      return preview?.key === this.taskKey() ? preview : null;
    },
  );
  // #endregion

  // #region Methods
  /**
   * Method open
   *
   * @description
   * Opens a task's detail over the current page and merges `?task=<KEY>` into the address.
   * The detail takes any tab and time tracking requests once.
   *
   * @param {string} taskKey - Key of the task.
   * @param {TaskDetailPreview} [preview] - What the opening screen shows of it.
   * @param {TaskDetailOpenOptions} [options] - The tab or time tracking panel to open.
   * @returns {Promise<boolean>} Whether the navigation succeeded.
   */
  public async open(
    taskKey: string,
    preview?: TaskDetailPreview,
    options?: TaskDetailOpenOptions,
  ): Promise<boolean> {
    this.previews.set(preview?.key === taskKey ? preview : null);
    this.tabRequest = options?.tab ? { key: taskKey, tab: options.tab } : null;
    const timeRequest: { readonly key: string } | null = options?.openTime
      ? { key: taskKey }
      : null;
    this.timeRequest.set(timeRequest);
    try {
      return await this.router.navigate([], {
        queryParams: { [TASK_DETAIL_PARAM]: taskKey },
        queryParamsHandling: 'merge',
      });
    } finally {
      if (timeRequest && this.timeRequest() === timeRequest && this.readKey() !== taskKey) {
        this.timeRequest.set(null);
      }
    }
  }

  /**
   * Method close
   *
   * @description
   * Closes the detail: removes `?task=` from the address, an invalid value included, keeping the
   * other parameters.
   *
   * @returns {Promise<boolean>} Whether the navigation succeeded.
   */
  public close(): Promise<boolean> {
    this.previews.set(null);
    this.tabRequest = null;
    this.timeRequest.set(null);
    if (this.readParam() === null) return Promise.resolve(true);
    return this.router.navigate([], {
      queryParams: { [TASK_DETAIL_PARAM]: null },
      queryParamsHandling: 'merge',
    });
  }

  /**
   * Method notifyChanged
   *
   * @description
   * Reports a confirmed change of a task to the `changed` listeners; called by the detail.
   *
   * @param {string} taskKey - Key of the task changed.
   */
  public notifyChanged(taskKey: string): void {
    this.changes.next(taskKey);
  }

  /**
   * Method notifyDependenciesChanged
   *
   * @description
   * Reports a write of a task that can change the dependency edges (a dependency added or
   * removed, a move to another list, an archive or a deletion) to the `dependenciesChanged`
   * listeners; called by the detail once the write is confirmed or its outcome is unknown. While
   * the task's detail is open the report is kept for its closing.
   *
   * @param {string} taskKey - Key of the task written.
   */
  public notifyDependenciesChanged(taskKey: string): void {
    this.reportEdges(taskKey, false);
  }

  /**
   * Method notifyDependenciesWriteFailed
   *
   * @description
   * Reports a failed write that can change the dependency edges when it may still have been
   * applied: no answer, an unreadable `2xx`, a `408`, a `5xx` or a request still being processed
   * (`isUnknownWriteOutcome`). A definite refusal (another `4xx`) and a version conflict prove
   * nothing was written and report nothing. The report also reaches `dependenciesUncertain`.
   *
   * @param {string} taskKey - Key of the task written.
   * @param {unknown} error - The failure of the write.
   */
  public notifyDependenciesWriteFailed(taskKey: string, error: unknown): void {
    if (error instanceof TaskVersionConflict || !isUnknownWriteOutcome(error)) return;
    this.reportEdges(taskKey, true);
  }

  /**
   * Method reportEdges
   *
   * @description
   * Emits an edge report at once, or keeps it for the closing of the task's open detail; an
   * uncertain report is also emitted to `dependenciesUncertain`, after the plain one.
   *
   * @param {string} taskKey - Key of the task written.
   * @param {boolean} uncertain - Whether the write's outcome is unknown.
   */
  private reportEdges(taskKey: string, uncertain: boolean): void {
    if (this.shownKey === taskKey) {
      this.staleEdges.add(taskKey);
      if (uncertain) this.uncertainEdges.add(taskKey);
      return;
    }
    this.dependencyChanges.next(taskKey);
    if (uncertain) this.uncertainDependencyChanges.next(taskKey);
  }

  /**
   * Method takeTab
   *
   * @description
   * The tab the last `open` asked for this task, once: a later rendering of the column (another
   * opening, Back to the same address) starts on `Details` again.
   *
   * @param {string} taskKey - Key of the task the column shows.
   * @returns {TaskDetailTab | null} The requested tab, or null.
   */
  public takeTab(taskKey: string): TaskDetailTab | null {
    const request: { readonly key: string; readonly tab: TaskDetailTab } | null = this.tabRequest;
    if (request?.key !== taskKey) return null;
    this.tabRequest = null;
    return request.tab;
  }

  /**
   * Method hasTimeRequest
   *
   * @description
   * Whether a time tracking request is pending for the task whose detail is active. Reads
   * signals only, so a template or a `computed` can follow it; `takeTime` consumes it.
   *
   * @param {string} taskKey - Key of the task the detail shows.
   * @returns {boolean} Whether the time tracking panel is requested.
   */
  public hasTimeRequest(taskKey: string): boolean {
    return this.timeRequest()?.key === taskKey && this.taskKey() === taskKey;
  }

  /**
   * Method takeTime
   *
   * @description
   * Consumes the pending time tracking request when the matching task's detail is active.
   *
   * @param {string} taskKey - Key of the task the detail shows.
   * @returns {boolean} Whether a request was pending.
   */
  public takeTime(taskKey: string): boolean {
    if (!this.hasTimeRequest(taskKey)) return false;
    this.timeRequest.set(null);
    return true;
  }

  /**
   * Method readKey
   *
   * @description
   * Reads the task key from the current address; a blank value or one that is not a task key
   * (`TASK_KEY_PATTERN`) opens nothing.
   *
   * @returns {string | null} The key, or null.
   */
  private readKey(): string | null {
    const key: string | undefined = this.readParam()?.trim();
    return key !== undefined && TASK_KEY_PATTERN.test(key) ? key : null;
  }

  /**
   * Method readParam
   *
   * @description
   * Reads the raw `?task=` value of the current address.
   *
   * @returns {string | null} The value, or null without the parameter.
   */
  private readParam(): string | null {
    return this.router.parseUrl(this.router.url).queryParamMap.get(TASK_DETAIL_PARAM) ?? null;
  }
  // #endregion
}
