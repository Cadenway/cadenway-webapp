import type { Route, Routes } from '@angular/router';
import { firstValueFrom, isObservable } from 'rxjs';

/**
 * Constant SEGMENTS
 *
 * @description
 * The first path segments already read, by the route table they were read from, so the lazy
 * feature routes are loaded once.
 *
 * @type {WeakMap<Routes, Promise<ReadonlySet<string>>>}
 */
const SEGMENTS: WeakMap<Routes, Promise<ReadonlySet<string>>> = new WeakMap<
  Routes,
  Promise<ReadonlySet<string>>
>();

/**
 * Function loadedRoutes
 *
 * @description
 * The routes a `loadChildren` callback gives, when it gives a route table (directly, as the
 * default export of a module, through a promise or an observable); none otherwise.
 *
 * @param {Route} route - A route with `loadChildren`.
 * @returns {Promise<Routes>} Its child routes, or an empty table.
 */
async function loadedRoutes(route: Route): Promise<Routes> {
  if (route.loadChildren === undefined) return [];
  const result: unknown = route.loadChildren();
  const loaded: unknown = isObservable(result) ? await firstValueFrom(result) : await result;
  if (Array.isArray(loaded)) return loaded as Routes;
  const module: Partial<Record<'default', unknown>> | null =
    typeof loaded === 'object' && loaded !== null ? loaded : null;
  return Array.isArray(module?.default) ? (module.default as Routes) : [];
}

/**
 * Function collect
 *
 * @description
 * Adds the first fixed segment of every route reachable without consuming a segment: a route
 * with a path gives its first segment unless it is a parameter or the wildcard; a route with an
 * empty path is walked into, its inline children and its lazy children alike.
 *
 * @param {Routes} routes - The table to read.
 * @param {Set<string>} names - The segments found so far.
 * @returns {Promise<void>} Resolves once the table and its lazy children are read.
 */
async function collect(routes: Routes, names: Set<string>): Promise<void> {
  for (const route of routes) {
    const path: string = route.path ?? '';
    if (path === '**') continue;
    if (path !== '') {
      const first: string = path.split('/')[0] ?? '';
      if (first !== '' && !first.startsWith(':')) names.add(first);
      continue;
    }
    await collect(route.children ?? [], names);
    await collect(await loadedRoutes(route), names);
  }
}

/**
 * Function workspaceSegments
 *
 * @description
 * The fixed first segments of the workspace below `/:org` (`organization`, `account`, `spaces`,
 * `l`, `t`, `docs`, `my-tasks`...), read from the route table itself, lazy feature routes
 * included, so a new feature route is counted without a hand-kept list. An organization whose
 * slug is one of them makes an old link of an organization named like the locale ambiguous.
 *
 * @param {Routes} routes - The children of the `:org` route.
 * @returns {Promise<ReadonlySet<string>>} The segments.
 */
export function workspaceSegments(routes: Routes): Promise<ReadonlySet<string>> {
  let segments: Promise<ReadonlySet<string>> | undefined = SEGMENTS.get(routes);
  if (segments === undefined) {
    const names: Set<string> = new Set<string>();
    segments = collect(routes, names).then((): ReadonlySet<string> => names);
    SEGMENTS.set(routes, segments);
  }
  return segments;
}
