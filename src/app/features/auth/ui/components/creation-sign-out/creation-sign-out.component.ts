import { Component, inject } from '@angular/core';
import { CwButton } from '@cadenway/ui/components/button';
import { NgIcon } from '@ng-icons/core';

import { SignOut } from '../../../services/sign-out/sign-out.service';
import { OrganizationCreateStore } from '../../../state/organization-create/organization-create.store';

/**
 * Component CreationSignOut
 *
 * @description
 * The header's `Sign out` of organization creation (`Organisations.dc.html`), before the theme
 * button. It closes the session through the route's `OrganizationCreateStore`, which refuses it
 * while a request of the creation is on its way and holds a creation waiting to be sent again
 * while it runs, then forgets the person's device data (a pending creation included: an explicit
 * sign-out ends it) and opens the signed-out screen, even if the person left the form while the
 * request was pending. A refusal leaves the session open and the creation page shows the error. It is a
 * layout slot contribution, not a page component, so it injects the route's store itself.
 */
@Component({
  selector: 'cw-creation-sign-out',
  imports: [CwButton, NgIcon],
  host: { class: 'flex items-center' },
  template: `
    <button
      cwButton
      type="button"
      variant="ghost"
      class="text-muted-foreground hover:text-foreground"
      [disabled]="creation.sending() || creation.signingOut()"
      (click)="signOut()"
    >
      <ng-icon name="phosphorSignOutBold" aria-hidden="true" />
      <span i18n="@@auth.organizations.sign-out">Sign out</span>
    </button>
  `,
})
export class CreationSignOut {
  // #region Properties
  /**
   * Property signedOut
   *
   * @description
   * Forgets device data and opens the signed-out screen once the session is closed.
   *
   * @type {SignOut}
   * @readonly
   */
  private readonly signedOut: SignOut = inject(SignOut);

  /**
   * Property creation
   *
   * @description
   * Route state that keeps sign-out and organization creation from overlapping.
   *
   * @type {OrganizationCreateStore}
   * @readonly
   */
  protected readonly creation: OrganizationCreateStore = inject(OrganizationCreateStore);
  // #endregion

  // #region Methods
  /**
   * Method signOut
   *
   * @description
   * Closes the session, then opens the signed-out screen.
   *
   * @returns {Promise<void>} Resolves once the attempt settled.
   */
  protected async signOut(): Promise<void> {
    if (await this.creation.signOut()) {
      await this.signedOut.leaveLocally();
    }
  }
  // #endregion
}
