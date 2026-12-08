import { effect, linkedSignal, type Signal, type WritableSignal } from '@angular/core';
import type { StatusKey } from '@cadenway/contracts';

/**
 * Constant STATUS_ORIGIN_RETAIN_MS
 *
 * @description
 * How long a row mounted again after a status change keeps drawing the change from its previous
 * status, in milliseconds: `App.dc.html` retains `statusFx` for 900 ms across a change of group.
 *
 * @type {number}
 */
export const STATUS_ORIGIN_RETAIN_MS: number = 900;

/**
 * Interface StatusSnapshot
 *
 * @description
 * Visible statuses scoped to one list, including any optimistic changes.
 */
interface StatusSnapshot {
  // #region Properties
  /**
   * Property listId
   *
   * @description
   * List that supplied the tasks. Switching lists discards the previous snapshot.
   *
   * @type {string}
   * @readonly
   */
  readonly listId: string;

  /**
   * Property statuses
   *
   * @description
   * Last visible status of each task in this snapshot.
   *
   * @type {ReadonlyMap<string, StatusKey>}
   * @readonly
   */
  readonly statuses: ReadonlyMap<string, StatusKey>;
  // #endregion
}

/**
 * Interface StatusOrigin
 *
 * @description
 * The departure icon and the deadline after which a newly mounted row should use its current icon.
 */
interface StatusOrigin {
  // #region Properties
  /**
   * Property from
   *
   * @description
   * Shape shown immediately before the current status.
   *
   * @type {StatusKey}
   * @readonly
   */
  readonly from: StatusKey;

  /**
   * Property expires
   *
   * @description
   * Time in milliseconds after which remounting must draw the current status directly.
   *
   * @type {number}
   * @readonly
   */
  readonly expires: number;
  // #endregion
}

/**
 * Function injectStatusOrigin
 *
 * @description
 * Lets a cell remounted by editing or regrouping continue a recent status change. One timer per
 * view expires the oldest transitions, including when a later click replaces a previous change.
 * Newly loaded tasks and tasks from a new list start with their current status.
 *
 * @param {Signal<string>} listId - List currently displayed by the view.
 * @param {Function} rows - Tasks and their displayed statuses, in the view's current order.
 * @returns {Function} The previous visible status of the identified task during its transition.
 */
export function injectStatusOrigin(
  listId: Signal<string>,
  rows: () => readonly { readonly task: { readonly key: string }; readonly status: StatusKey }[],
): (key: string) => StatusKey | undefined {
  const origins: WritableSignal<ReadonlyMap<string, StatusOrigin>> = linkedSignal<
    StatusSnapshot,
    ReadonlyMap<string, StatusOrigin>
  >({
    source: (): StatusSnapshot => ({
      listId: listId(),
      statuses: new Map(rows().map((row) => [row.task.key, row.status])),
    }),
    computation: (next, previous): ReadonlyMap<string, StatusOrigin> => {
      const current: Map<string, StatusOrigin> = new Map<string, StatusOrigin>();
      if (previous?.source.listId !== next.listId) return current;
      const now: number = Date.now();
      for (const [key, status] of next.statuses) {
        const before: StatusKey | undefined = previous.source.statuses.get(key);
        const origin: StatusOrigin | undefined = previous.value.get(key);
        if (before !== undefined && before !== status) {
          current.set(key, { from: before, expires: now + STATUS_ORIGIN_RETAIN_MS });
        } else if (origin && origin.expires > now) {
          current.set(key, origin);
        }
      }
      return current;
    },
  });
  effect((onCleanup): void => {
    const active: ReadonlyMap<string, StatusOrigin> = origins();
    if (active.size === 0) return;
    let earliest: number = Infinity;
    for (const { expires } of active.values()) earliest = Math.min(earliest, expires);
    const timer: ReturnType<typeof setTimeout> = setTimeout(
      (): void => {
        const now: number = Date.now();
        origins.update(
          (entries) => new Map([...entries].filter((entry) => entry[1].expires > now)),
        );
      },
      Math.max(0, earliest - Date.now()),
    );
    onCleanup((): void => {
      clearTimeout(timer);
    });
  });
  return (key: string): StatusKey | undefined => origins().get(key)?.from;
}
