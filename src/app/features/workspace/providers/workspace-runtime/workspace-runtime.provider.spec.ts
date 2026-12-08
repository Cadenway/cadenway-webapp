import { DOCUMENT } from '@angular/common';
import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type Event as RouterEvent, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { OrganizationPin } from '@core/api';

import { provideWorkspaceRuntime } from './workspace-runtime.provider';

/**
 * Function workspaceScope
 *
 * @description
 * Creates the workspace route's injector, as the router does, under the test application, with
 * a visible and focused tab and a router whose same-address recovery always succeeds.
 *
 * @returns {{ scope: EnvironmentInjector; pin: OrganizationPin; navigate: Mock }} The route
 * injector, its organization pin and the recovery navigation spy.
 */
function workspaceScope(): { scope: EnvironmentInjector; pin: OrganizationPin; navigate: Mock } {
  const tab: Document = document.implementation.createHTMLDocument('Workspace tab');
  vi.spyOn(tab, 'visibilityState', 'get').mockReturnValue('visible');
  vi.spyOn(tab, 'hasFocus').mockReturnValue(true);
  const navigate: Mock = vi.fn(() => Promise.resolve(true));
  const scope: EnvironmentInjector = createEnvironmentInjector(
    [
      OrganizationPin,
      { provide: DOCUMENT, useValue: tab },
      {
        provide: Router,
        useValue: {
          url: '/atelier-nord',
          currentNavigation: () => null,
          navigateByUrl: navigate,
          events: new Subject<RouterEvent>(),
        },
      },
      ...provideWorkspaceRuntime(),
    ],
    TestBed.inject(EnvironmentInjector),
  );
  const pin: OrganizationPin = scope.get(OrganizationPin);
  pin.set('org-atelier-nord');
  return { scope, pin, navigate };
}

describe('provideWorkspaceRuntime', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps retrying the recovery of a stale context with a growing delay', async () => {
    const { scope, pin, navigate }: ReturnType<typeof workspaceScope> = workspaceScope();

    pin.markStale();
    await vi.advanceTimersByTimeAsync(0);
    expect(navigate).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1000);
    expect(navigate).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect(navigate).toHaveBeenCalledTimes(3);

    scope.destroy();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(navigate).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops retrying with the application even when the route injector is left alive', async () => {
    const { scope, pin, navigate }: ReturnType<typeof workspaceScope> = workspaceScope();

    pin.markStale();
    await vi.advanceTimersByTimeAsync(0);
    expect(navigate).toHaveBeenCalledOnce();
    TestBed.resetTestingModule();

    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(navigate).toHaveBeenCalledOnce();
    expect((): void => {
      scope.destroy();
    }).not.toThrow();
  });
});
