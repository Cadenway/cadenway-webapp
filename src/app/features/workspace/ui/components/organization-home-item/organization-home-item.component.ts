import { Component, computed, inject, type Signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  CwAppRailGroup,
  CwAppRailItem,
  CwAppRailSeparator,
} from '@cadenway/ui/components/app-rail';

import { CwLogo } from '@cadenway/ui/components/logo';

import type { WorkspaceContextPort } from '../../../ports/workspace-context/workspace-context-port.interface';
import { WORKSPACE_CONTEXT } from '../../../ports/workspace-context/workspace-context.token';

/**
 * Component OrganizationHomeItem
 *
 * @description
 * The top of the settings rail (mockup `Compte.dc.html` lines 18-22): the 24 px Cadenway logo,
 * as on the application shell's rail, with `Back to the application` as the tooltip and
 * `Cadenway, back to the application` as the accessible name, which opens the workspace's home
 * `/<slug>`, then the rail separator. It is desktop-only: below 768 px it leaves the bottom tab
 * bar, where the settings navigation's `Back to the application` link already opens the
 * workspace. It follows an organization switch in place through the workspace port. Its host is
 * `display: contents`, so its group joins the rail's layout.
 */
@Component({
  selector: 'cw-organization-home-item',
  imports: [CwAppRailGroup, CwAppRailItem, CwAppRailSeparator, CwLogo, RouterLink],
  host: { class: 'contents' },
  template: `
    <cw-app-rail-group desktopOnly>
      <a
        cwAppRailItem
        class="mb-1"
        [routerLink]="link()"
        tooltip="Back to the application"
        i18n-tooltip="@@workspace.settings.back-to-app"
        data-testid="settings-organization-home"
      >
        <span cwAppRailItemMedia class="contents">
          <cw-logo [size]="24" decorative />
        </span>
        <ng-container i18n="@@workspace.settings.app-home"
          >Cadenway, back to the application</ng-container
        >
      </a>
    </cw-app-rail-group>
    <cw-app-rail-separator />
  `,
})
export class OrganizationHomeItem {
  // #region Properties
  /**
   * Property workspace
   *
   * @description
   * Workspace context whose home the logo opens.
   *
   * @type {WorkspaceContextPort}
   * @readonly
   */
  private readonly workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);

  /**
   * Property link
   *
   * @description
   * Commands of the workspace home.
   *
   * @type {Signal<readonly string[]>}
   * @readonly
   */
  protected readonly link: Signal<readonly string[]> = computed((): readonly string[] => [
    '/',
    this.workspace.organization().slug,
  ]);
  // #endregion
}
