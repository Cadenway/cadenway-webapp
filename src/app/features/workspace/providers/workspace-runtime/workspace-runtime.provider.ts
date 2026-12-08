import { DOCUMENT } from '@angular/common';
import {
  ApplicationRef,
  computed,
  DestroyRef,
  type EnvironmentProviders,
  inject,
  provideEnvironmentInitializer,
  type Provider,
  type Signal,
} from '@angular/core';
import {
  type ActivatedRouteSnapshot,
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  Router,
} from '@angular/router';
import { type Subscription } from 'rxjs';

import { OrganizationPin } from '@core/api';
import {
  provideRealtime,
  REALTIME_ORGANIZATION,
  REALTIME_TERMINAL_FAILURE,
  REALTIME_TICKET_SOURCE,
} from '@core/realtime';

import { WorkspaceRealtime } from '../../data-access/services/workspace-realtime/workspace-realtime.service';
import type { WorkspaceContextPort } from '../../ports/workspace-context/workspace-context-port.interface';
import {
  organizationChoiceRedirect,
  signInRedirect,
} from '../../navigation/access-redirect/access-redirect.util';
import { WORKSPACE_CONTEXT } from '../../ports/workspace-context/workspace-context.token';
import { WORKSPACE_REFRESH } from '../../ports/workspace-refresh/workspace-refresh.token';
import { WorkspaceRefresh } from './workspace-refresh.service';
import {
  WORKSPACE_RECOVERY_NAVIGATION,
  WorkspaceRevalidation,
} from './workspace-revalidation.service';

/**
 * Function shouldRevalidateWorkspace
 *
 * @description
 * Reruns guards on organization changes or a requested recovery, but not query-only navigation.
 * Angular invokes this predicate in the future route's injection context.
 *
 * @param {ActivatedRouteSnapshot} from - Previous workspace route.
 * @param {ActivatedRouteSnapshot} to - Future workspace route.
 * @returns {boolean} Whether guards and resolvers should run.
 */
export function shouldRevalidateWorkspace(
  from: ActivatedRouteSnapshot,
  to: ActivatedRouteSnapshot,
): boolean {
  const requested: boolean = inject(WorkspaceRevalidation).consume();
  return requested || from.paramMap.get('org') !== to.paramMap.get('org');
}

/**
 * Function provideWorkspaceRuntime
 *
 * @description
 * Provides realtime credentials, context-change recovery and `WORKSPACE_REFRESH` (a recovery the
 * features ask for) for the workspace route. The resolver
 * commits the pin after verification; this initializer clears it with the route injector.
 *
 * The recovery retries itself with a backoff while the context stays stale, so it stops with the
 * route injector or with the application, whichever is destroyed first: the router destroys a
 * route injector only on a later navigation, and one left alive at teardown would otherwise keep
 * rescheduling recoveries against a destroyed router.
 *
 * @returns {(Provider | EnvironmentProviders)[]} Workspace-scoped runtime providers.
 */
export function provideWorkspaceRuntime(): (Provider | EnvironmentProviders)[] {
  return [
    ...provideRealtime(),
    WorkspaceRevalidation,
    WorkspaceRefresh,
    { provide: WORKSPACE_REFRESH, useExisting: WorkspaceRefresh },
    {
      provide: REALTIME_TICKET_SOURCE,
      useFactory: (): (() => Promise<string>) => {
        const service: WorkspaceRealtime = inject(WorkspaceRealtime);
        return () => service.issueTicket();
      },
    },
    {
      provide: REALTIME_ORGANIZATION,
      useFactory: (): Signal<string | null> => {
        const context: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);
        return computed(() => context.organization().id);
      },
    },
    {
      provide: REALTIME_TERMINAL_FAILURE,
      useFactory: (): ((status: 401 | 403) => void) => {
        const router: Router = inject(Router);
        return (status: 401 | 403): void => {
          void router.navigateByUrl(
            status === 401
              ? signInRedirect(router, router.url)
              : organizationChoiceRedirect(router),
          );
        };
      },
    },
    provideEnvironmentInitializer(() => {
      const pin: OrganizationPin = inject(OrganizationPin);
      const router: Router = inject(Router);
      const revalidation: WorkspaceRevalidation = inject(WorkspaceRevalidation);
      let recovering: boolean = false;
      let disposed: boolean = false;
      let retryAttempts: number = 0;
      let retryAfter: number = 0;
      let retryTimer: ReturnType<typeof setTimeout> | undefined;
      const document: Document = inject(DOCUMENT);
      const recover: () => void = () => {
        if (recovering || router.currentNavigation()) return;
        recovering = true;
        revalidation.request();
        const finish: () => void = () => {
          if (disposed) return;
          recovering = false;
          if (pin.stale()) {
            const delay: number = Math.min(1000 * 2 ** Math.min(retryAttempts++, 5), 30000);
            retryAfter = Date.now() + delay;
            clearTimeout(retryTimer);
            retryTimer = setTimeout(() => {
              retryTimer = undefined;
              foreground();
            }, delay);
          }
          foreground();
        };
        void router
          .navigateByUrl(router.url, {
            onSameUrlNavigation: 'reload',
            info: WORKSPACE_RECOVERY_NAVIGATION,
          })
          .then(finish, finish);
      };
      const foreground: () => void = () => {
        if (
          pin.stale() &&
          !disposed &&
          !recovering &&
          !router.currentNavigation() &&
          document.visibilityState === 'visible' &&
          document.hasFocus()
        ) {
          const delay: number = retryAfter - Date.now();
          if (delay > 0) {
            retryTimer ??= setTimeout(() => {
              retryTimer = undefined;
              foreground();
            }, delay);
            return;
          }
          clearTimeout(retryTimer);
          retryTimer = undefined;
          recover();
        }
      };
      const staleSubscription: Subscription = pin.becameStale.subscribe(foreground);
      const verifiedSubscription: Subscription = pin.organizationVerified.subscribe(() => {
        retryAttempts = 0;
        retryAfter = 0;
        clearTimeout(retryTimer);
        retryTimer = undefined;
      });
      const navigationSubscription: Subscription = router.events.subscribe((event) => {
        if (
          event instanceof NavigationEnd ||
          event instanceof NavigationCancel ||
          event instanceof NavigationError ||
          event instanceof NavigationSkipped
        ) {
          queueMicrotask(foreground);
        }
      });
      document.addEventListener('visibilitychange', foreground);
      document.defaultView?.addEventListener('focus', foreground);
      const dispose: () => void = () => {
        if (disposed) return;
        disposed = true;
        clearTimeout(retryTimer);
        retryTimer = undefined;
        document.removeEventListener('visibilitychange', foreground);
        document.defaultView?.removeEventListener('focus', foreground);
        staleSubscription.unsubscribe();
        verifiedSubscription.unsubscribe();
        navigationSubscription.unsubscribe();
        pin.set(null);
      };
      const stopWithApplication: () => void = inject(ApplicationRef)
        .injector.get(DestroyRef)
        .onDestroy(dispose);
      inject(DestroyRef).onDestroy(() => {
        stopWithApplication();
        dispose();
      });
    }),
  ];
}
