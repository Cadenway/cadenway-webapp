import { Component, inject, type Signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { NgIcon } from '@ng-icons/core';

import { SpacesNavigationStore } from '../../../state/spaces-navigation/spaces-navigation.store';
import { injectOrganizationSlug } from '../../../utils/workspace-route/workspace-route.util';

/**
 * Component SidebarFooterLinks
 *
 * @description
 * The `Trash` and `Archives` rows of the sidebar footer (`App.dc.html` lines 263-264),
 * between the plan line and `Keyboard shortcuts`: each links to its screen of the organization
 * and shows its count once read (`SpacesNavigationStore.trashCount` and `archiveCount`); a count
 * not read yet or whose read failed is left out, the row still links. A `sidebarFooter` slot
 * contribution; its host is `display: contents`.
 */
@Component({
  selector: 'cw-sidebar-footer-links',
  imports: [NgIcon, RouterLink, RouterLinkActive],
  host: { class: 'contents' },
  template: `
    <a
      routerLinkActive="bg-selected font-medium text-foreground"
      ariaCurrentWhenActive="page"
      [routerLink]="['/', slug(), 'trash']"
      class="flex min-h-7 items-center gap-2 rounded-md px-2 text-xs transition-colors not-aria-[current=page]:text-muted-foreground aria-[current=page]:hover:bg-selected hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset motion-reduce:transition-none"
      data-testid="sidebar-trash"
    >
      <ng-icon size="0.875rem" name="phosphorTrashBold" aria-hidden="true" />
      <ng-container i18n="@@spaces.footer.trash">Trash</ng-container>
      @if (navigation.trashCount.hasValue()) {
        <span class="ml-auto tabular-nums">{{ navigation.trashCount.value() }}</span>
      }
    </a>
    <a
      routerLinkActive="bg-selected font-medium text-foreground"
      ariaCurrentWhenActive="page"
      [routerLink]="['/', slug(), 'archives']"
      class="flex min-h-7 items-center gap-2 rounded-md px-2 text-xs transition-colors not-aria-[current=page]:text-muted-foreground aria-[current=page]:hover:bg-selected hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset motion-reduce:transition-none"
      data-testid="sidebar-archives"
    >
      <ng-icon size="0.875rem" name="phosphorArchiveBold" aria-hidden="true" />
      <ng-container i18n="@@spaces.footer.archives">Archives</ng-container>
      @if (navigation.archiveCount.hasValue()) {
        <span class="ml-auto tabular-nums">{{ navigation.archiveCount.value() }}</span>
      }
    </a>
  `,
})
export class SidebarFooterLinks {
  // #region Properties
  /**
   * Property navigation
   *
   * @description
   * The workspace's spaces navigation, which reads the counts.
   *
   * @type {InstanceType<typeof SpacesNavigationStore>}
   * @readonly
   */
  protected readonly navigation: InstanceType<typeof SpacesNavigationStore> =
    inject(SpacesNavigationStore);

  /**
   * Property slug
   *
   * @description
   * Organization slug of the route.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly slug: Signal<string> = injectOrganizationSlug();
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Starts the trash and archive counts, which only this footer shows.
   *
   * @constructor
   */
  public constructor() {
    this.navigation.request(['counts']);
  }
  // #endregion
}
