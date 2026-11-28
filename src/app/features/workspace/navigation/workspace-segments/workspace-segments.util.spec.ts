import type { Route, Routes } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { WORKSPACE_ROUTES } from '../../workspace.routes';
import { workspaceSegments } from './workspace-segments.util';

describe('workspaceSegments', () => {
  it('reads the fixed first segments of the workspace, lazy feature routes included', async () => {
    const workspace: Route | undefined = WORKSPACE_ROUTES.find(
      (route: Route) => route.path === ':org',
    );

    const segments: ReadonlySet<string> = await workspaceSegments(workspace?.children ?? []);

    for (const name of [
      'account',
      'organization',
      'spaces',
      'l',
      't',
      'docs',
      'd',
      'my-tasks',
      'dashboards',
      'goals',
      'trash',
      'archives',
    ]) {
      expect(segments).toContain(name);
    }
    expect([...segments].some((name: string) => name.startsWith(':') || name === '**')).toBe(false);
  });

  it('walks empty paths, skips parameters and the wildcard, and loads each table once', async () => {
    const lazy: () => Promise<Routes> = vi.fn(() =>
      Promise.resolve([{ path: 'reports/:id' }, { path: ':slug' }]),
    );
    const routes: Routes = [
      { path: '', children: [{ path: 'inline' }, { path: '', loadChildren: lazy }] },
      { path: '', loadChildren: () => of([{ path: 'observed' }]) },
      { path: '**' },
    ];

    await expect(workspaceSegments(routes)).resolves.toEqual(
      new Set(['inline', 'reports', 'observed']),
    );
    await workspaceSegments(routes);

    expect(lazy).toHaveBeenCalledOnce();
  });
});
