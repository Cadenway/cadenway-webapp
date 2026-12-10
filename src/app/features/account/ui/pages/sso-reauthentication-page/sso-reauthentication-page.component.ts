import { Component, computed, inject, type OnInit, type Signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CwButton } from '@cadenway/ui/components/button';

import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import { SsoReauthenticationWindows } from '../../../services/sso-reauthentication-window/sso-reauthentication-window.service';

/**
 * Component SsoReauthenticationPage
 *
 * @description
 * Where the company SSO returns after a confirmation of identity
 * (`/:org/account/reauthentication/continue`; the gateway sends the browser to the slug-less
 * `/auth/reauthentication/continue`, which Workspace redirects here in the session's
 * organization). It never finishes the confirmation: the page whose action waits does, with the
 * receipt cookie the gateway just set. On load it signals, on the same-origin channel, the return
 * of the attempt the `cw_sso_reauth_attempt` cookie names (`SsoReauthenticationWindows.signalReturn`;
 * nothing without the cookie) and closes the window when the browser lets it, which it does for
 * the window the dialog opened. Should the window stay open, or after a direct visit (the signal
 * then changes nothing: the waiting dialog's finish finds no receipt and keeps waiting for its
 * real return), it says the person can close it and links to `Security and sign-in`. The mockup draws no such page, so its copy is the application's own.
 * The page renders in the settings shell, in the account column.
 */
@Component({
  selector: 'cw-account-sso-reauthentication-page',
  imports: [CwButton, RouterLink],
  templateUrl: './sso-reauthentication-page.component.html',
})
export class SsoReauthenticationPage implements OnInit {
  // #region Properties
  /**
   * Property windows
   *
   * @description
   * Signals the return to the page that waits.
   *
   * @type {SsoReauthenticationWindows}
   * @readonly
   */
  private readonly windows: SsoReauthenticationWindows = inject(SsoReauthenticationWindows);

  /**
   * Property workspace
   *
   * @description
   * The workspace, for the address of `Security and sign-in`.
   *
   * @type {WorkspaceContextPort}
   * @readonly
   */
  private readonly workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);

  /**
   * Property securityLink
   *
   * @description
   * The address of `Security and sign-in` in the organization.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly securityLink: Signal<string> = computed(
    (): string => `/${this.workspace.organization().slug}/account/security`,
  );
  // #endregion

  // #region Methods
  /**
   * Method ngOnInit
   *
   * @description
   * Signals the return and closes the window when it can.
   */
  public ngOnInit(): void {
    this.windows.signalReturn();
  }
  // #endregion
}
