import { inject, LOCALE_ID, type Type } from '@angular/core';
import type { Routes } from '@angular/router';
import { provideCadenwayIcons } from '@cadenway/icons';
import { provideCwLocale } from '@cadenway/ui/core';

import { provideCadenwayUiLabels } from '@core/ui-labels';

/**
 * Constant INTAKE_ROUTES
 *
 * @description
 * The public request form of a list, mounted below `/f` by `APP_ROUTES`: `:publicKey` is the
 * opaque key of its publication, the only part of the link the editor copies. The page needs no
 * session and renders without a shell, so the route provides the icons, the application-wide
 * brick labels and the bricks' locale (the build's `LOCALE_ID`, which the layouts provide
 * elsewhere) itself, so its date picker and file sizes follow `/fr/`; a failed read renders the
 * default error boundary.
 *
 * @type {Routes}
 */
export const INTAKE_ROUTES: Routes = [
  {
    path: ':publicKey',
    providers: [
      provideCadenwayIcons(),
      provideCadenwayUiLabels(),
      provideCwLocale(() => inject(LOCALE_ID)),
    ],
    title: $localize`:@@intake.route.title:Request form`,
    loadComponent: async (): Promise<Type<unknown>> =>
      (await import('./ui/pages/intake-page/intake-page.component')).IntakePage,
  },
];
