import { Component, DestroyRef, inject, type OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { CwSpinner } from '@cadenway/ui/components/spinner';

import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import { SignInProviderLinkOutcome } from '../../../services/sign-in-provider-link-outcome/sign-in-provider-link-outcome.service';

/**
 * Component SignInProviderLinkPage
 *
 * @description
 * The return from a provider after `Link` (`/:org/account/security/sign-in-providers/continue`;
 * the gateway sends the browser to the slug-less `/account/security/sign-in-providers/continue`,
 * which Workspace redirects here in the session's organization). It finishes the link once
 * through `SignInProviderLinkOutcome` (an empty body that redeems the HttpOnly continuation
 * cookie) while it says `Linking the provider…`, then opens `Security and sign-in` in place of
 * itself, whose `Sign-in providers` card shows the outcome: a success toast, or the refusal as a
 * notice. The page renders in the settings shell, in the account column.
 */
@Component({
  selector: 'cw-account-sign-in-provider-link-page',
  imports: [CwSpinner],
  template: `
    <div class="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8">
      <h1
        class="text-2xl font-semibold tracking-tight"
        tabindex="-1"
        data-route-focus
        i18n="@@account.security.provider-continue-heading"
      >
        Linking a provider
      </h1>
      <p
        role="status"
        class="flex items-center gap-2 text-sm text-muted-foreground"
        data-testid="provider-continue-pending"
      >
        <svg cwSpinner class="size-4" aria-hidden="true"></svg>
        <span i18n="@@account.security.provider-continue-pending">Linking the provider…</span>
      </p>
    </div>
  `,
})
export class SignInProviderLinkPage implements OnInit {
  // #region Properties
  /**
   * Property continuation
   *
   * @description
   * Finishes the link and carries its outcome to the card.
   *
   * @type {SignInProviderLinkOutcome}
   * @readonly
   */
  private readonly continuation: SignInProviderLinkOutcome = inject(SignInProviderLinkOutcome);

  /**
   * Property workspace
   *
   * @description
   * The workspace, for the account the link belongs to and the organization's address.
   *
   * @type {WorkspaceContextPort}
   * @readonly
   */
  private readonly workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);

  /**
   * Property router
   *
   * @description
   * Opens the security section.
   *
   * @type {Router}
   * @readonly
   */
  private readonly router: Router = inject(Router);

  /**
   * Property destroyRef
   *
   * @description
   * Keeps a late answer from navigating after the page closed.
   *
   * @type {DestroyRef}
   * @readonly
   */
  private readonly destroyRef: DestroyRef = inject(DestroyRef);
  // #endregion

  // #region Methods
  /**
   * Method ngOnInit
   *
   * @description
   * Finishes the link, then opens the security section.
   */
  public ngOnInit(): void {
    void this.start();
  }

  /**
   * Method start
   *
   * @description
   * Runs the asynchronous part of the page's start. The outcome is kept even when the page
   * closed meanwhile, so the card still shows it.
   *
   * @returns {Promise<void>} Resolves once handled.
   */
  private async start(): Promise<void> {
    await this.continuation.finish(this.workspace.user().id);
    if (this.destroyRef.destroyed) return;
    await this.router.navigate(['/', this.workspace.organization().slug, 'account', 'security'], {
      replaceUrl: true,
    });
  }
  // #endregion
}
