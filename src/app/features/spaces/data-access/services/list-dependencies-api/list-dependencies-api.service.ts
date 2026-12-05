import { inject, Service } from '@angular/core';
import { type ListDependencyPage, ListsService } from '@cadenway/api-client';
import type { CwDependency } from '@cadenway/ui/components/timeline';

import type { GanttDependencies } from '../../../models/gantt-timeline/gantt-timeline.interface';
import { toRouteError } from '../../adapters/route-error/route-error.adapter';
import { abortableRead } from '../../utils/abortable-read/abortable-read.util';

/**
 * Constant DEPENDENCY_PAGE_LIMIT
 *
 * @description
 * Largest page supported by the list dependency endpoint.
 *
 * @type {number}
 */
const DEPENDENCY_PAGE_LIMIT: number = 100;

/**
 * Constant DEPENDENCY_PAGE_CAP
 *
 * @description
 * Bounds the work of one chart read even when the list has many thousands of edges.
 *
 * @type {number}
 */
const DEPENDENCY_PAGE_CAP: number = 50;

/**
 * Service ListDependenciesApi
 *
 * @description
 * Reads directed edges at list scope, independently of the visible task filters.
 */
@Service()
export class ListDependenciesApi {
  // #region Properties
  /**
   * Property lists
   *
   * @description
   * Generated list operations.
   *
   * @type {ListsService}
   * @readonly
   */
  private readonly lists: ListsService = inject(ListsService);
  // #endregion

  // #region Methods
  /**
   * Method read
   *
   * @description
   * Collects the edges by cursor and reports whether the chart's read cap left pages unread.
   *
   * @param {string} listId - List to read.
   * @param {AbortSignal} signal - Cancels the current request and any following pages.
   * @returns {Promise<GanttDependencies>} The directed edges, in page order.
   * @throws {Error} The typed list read error.
   */
  public async read(listId: string, signal: AbortSignal): Promise<GanttDependencies> {
    const edges: Map<string, CwDependency> = new Map<string, CwDependency>();
    let cursor: string | null = null;
    try {
      for (let index: number = 0; index < DEPENDENCY_PAGE_CAP; index++) {
        const page: ListDependencyPage = await abortableRead(
          this.lists.listListDependencies(
            listId,
            { limit: DEPENDENCY_PAGE_LIMIT, ...(cursor === null ? {} : { cursor }) },
            { cache: 'no-store' },
          ),
          signal,
        );
        for (const edge of page.items) {
          edges.set(edge.id, { from: edge.blockerKey, to: edge.blockedKey });
        }
        cursor = page.nextCursor;
        if (cursor === null) break;
      }
      return { edges: [...edges.values()], truncated: cursor !== null };
    } catch (error: unknown) {
      throw toRouteError(error, 'list', listId);
    }
  }
  // #endregion
}
