import { Component, inject } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { CwSkeleton } from '@cadenway/ui/components/skeleton';

/**
 * Component App
 *
 * @description
 * Root component hosting the router outlet.
 */
@Component({
  imports: [RouterOutlet, CwSkeleton],
  selector: 'cw-root',
  templateUrl: './app.component.html',
})
export class App {
  // #region Properties
  /**
   * Property router
   *
   * @description
   * Tracks the first navigation while the session and organization guards resolve.
   *
   * @type {Router}
   * @readonly
   */
  protected readonly router: Router = inject(Router);
  // #endregion
}
