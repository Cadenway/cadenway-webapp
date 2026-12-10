import { Component, inject, type OnInit, signal, type WritableSignal } from '@angular/core';
import { Router } from '@angular/router';
import { CwToastService } from '@cadenway/ui/components/toast';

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
 * receipt cookie the gateway just set. Opened as that page's window (`SsoReauthenticationWindows`
 * recognises the nonce it holds), it signals the return to the opener and closes, saying the
 * person can close the window should the browser keep it open. Visited directly, there is no
 * confirmation in progress to finish: it toasts that the confirmation expired and opens
 * `Security and sign-in` in place of itself. The mockup draws no such page, so its copy is the
 * application's own. The page renders in the settings shell, in the account column.
 */
@Component({
  selector: 'cw-account-sso-reauthentication-page',
  templateUrl: './sso-reauthentication-page.component.html',
})
export class SsoReauthenticationPage implements OnInit {
  // #region Properties
  /**
   * Property windows
   *
   * @description
   * Tells the provider's window from a direct visit and signals the return.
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
   * Property router
   *
   * @description
   * Opens `Security and sign-in` after a direct visit.
   *
   * @type {Router}
   * @readonly
   */
  private readonly router: Router = inject(Router);

  /**
   * Property toasts
   *
   * @description
   * Says that the confirmation expired after a direct visit.
   *
   * @type {CwToastService}
   * @readonly
   */
  private readonly toasts: CwToastService = inject(CwToastService);

  /**
   * Property returned
   *
   * @description
   * Whether this is the provider's window and the return was signalled to its opener.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly returned: WritableSignal<boolean> = signal(false);
  // #endregion

  // #region Methods
  /**
   * Method ngOnInit
   *
   * @description
   * Signals the return when this is the provider's window, else leaves for `Security and
   * sign-in`.
   */
  public ngOnInit(): void {
    if (this.windows.signalReturn()) {
      this.returned.set(true);
      return;
    }
    void this.leave();
  }

  /**
   * Method leave
   *
   * @description
   * Opens `Security and sign-in` of the organization in place of the page, then toasts that the
   * confirmation expired.
   *
   * @returns {Promise<void>} Resolves once the toast is shown.
   */
  private async leave(): Promise<void> {
    await this.router.navigateByUrl(`/${this.workspace.organization().slug}/account/security`, {
      replaceUrl: true,
    });
    this.toasts.error(
      $localize`:@@account.sso-reauthentication.refused:Your identity could not be confirmed`,
      {
        description: $localize`:@@account.sso-reauthentication.expired:The confirmation expired. Start again.`,
      },
    );
  }
  // #endregion
}
