import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  inject,
  Injector,
  type OnInit,
  type Signal,
  signal,
  type WritableSignal,
} from '@angular/core';
import { type FieldTree, form, FormField, pattern, required, submit } from '@angular/forms/signals';
import { Router } from '@angular/router';
import { CwButton } from '@cadenway/ui/components/button';
import {
  CwInputOtp,
  CwInputOtpGroup,
  CwInputOtpSeparator,
  CwInputOtpSlot,
} from '@cadenway/ui/components/input-otp';
import { CwSpinner } from '@cadenway/ui/components/spinner';
import { CwToastService } from '@cadenway/ui/components/toast';
import { NgIcon } from '@ng-icons/core';

import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import type {
  SsoReauthenticationOutcome,
  SsoReauthenticationRefusal,
  SsoReauthenticationReturn,
} from '../../../models/reauthentication/reauthentication.interface';
import { ReauthenticationService } from '../../../reauthentication/reauthentication.service';
import { SsoReauthenticationReturns } from '../../../services/sso-reauthentication-return/sso-reauthentication-return.service';

/**
 * Interface CodeModel
 *
 * @description
 * Value of the authenticator code form.
 */
interface CodeModel {
  // #region Properties
  /**
   * Property code
   *
   * @description
   * The 6 digits the authenticator app shows.
   *
   * @type {string}
   */
  code: string;
  // #endregion
}

/**
 * Function refusalText
 *
 * @description
 * The line that says why the confirmation at the company SSO opened no window.
 *
 * @param {SsoReauthenticationRefusal} reason - The reason.
 * @returns {string} The text.
 */
function refusalText(reason: SsoReauthenticationRefusal): string {
  switch (reason) {
    case 'expired':
      return $localize`:@@account.sso-reauthentication.expired:The confirmation expired. Start again.`;
    case 'failed':
      return $localize`:@@account.sso-reauthentication.failed:The confirmation with your SSO failed. Try again later.`;
    case 'code-incorrect':
      return $localize`:@@account.sso-reauthentication.code-incorrect:Incorrect or already used code. Start again.`;
    case 'locked':
      return $localize`:@@account.sso-reauthentication.locked:Too many attempts. Try again in 15 minutes.`;
    case 'unavailable':
      return $localize`:@@account.sso-reauthentication.unavailable:The service is unavailable. Try again in a moment.`;
  }
}

/**
 * Component SsoReauthenticationPage
 *
 * @description
 * The return from the company SSO after a confirmation of identity
 * (`/:org/account/reauthentication/continue`; the gateway sends the browser to the slug-less
 * `/auth/reauthentication/continue`, which Workspace redirects here in the session's
 * organization). It takes, once, the address of the pending action and the method the tab kept
 * before leaving (`SsoReauthenticationReturns`). For `sso` it finishes at once while it says
 * `Confirming your identity…`; for `sso-and-authenticator-app` it first asks for the 6-digit code
 * of the authenticator app, with `Cancel`, which goes back without finishing. The finish redeems
 * the HttpOnly continuation cookie through `ReauthenticationService.finishSso`, then the page
 * opens the kept address in place of itself: a confirmed window toasts that the person can finish
 * the action, a refusal toasts why (by problem `code`; every refusal spent the receipt, so the
 * person starts again), and an ended session goes to sign-in with the kept address as `next`.
 * Without a usable kept return (another tab, an expired return, a refused storage) it finishes
 * nothing, toasts that the confirmation expired and opens `Security and sign-in`. The mockup draws
 * no such page, so its copy is the application's own. The page renders in the settings shell, in
 * the account column.
 */
@Component({
  selector: 'cw-account-sso-reauthentication-page',
  imports: [
    CwButton,
    CwInputOtp,
    CwInputOtpGroup,
    CwInputOtpSeparator,
    CwInputOtpSlot,
    CwSpinner,
    FormField,
    NgIcon,
  ],
  templateUrl: './sso-reauthentication-page.component.html',
})
export class SsoReauthenticationPage implements OnInit {
  // #region Properties
  /**
   * Property reauthentication
   *
   * @description
   * Finishes the confirmation.
   *
   * @type {ReauthenticationService}
   * @readonly
   */
  private readonly reauthentication: ReauthenticationService = inject(ReauthenticationService);

  /**
   * Property returns
   *
   * @description
   * The return the tab kept before leaving for the identity provider.
   *
   * @type {SsoReauthenticationReturns}
   * @readonly
   */
  private readonly returns: SsoReauthenticationReturns = inject(SsoReauthenticationReturns);

  /**
   * Property workspace
   *
   * @description
   * The workspace, for the address of `Security and sign-in` when no return was kept.
   *
   * @type {WorkspaceContextPort}
   * @readonly
   */
  private readonly workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);

  /**
   * Property router
   *
   * @description
   * Opens the kept address, or sign-in.
   *
   * @type {Router}
   * @readonly
   */
  private readonly router: Router = inject(Router);

  /**
   * Property toasts
   *
   * @description
   * Says how the confirmation ended once the kept address is open.
   *
   * @type {CwToastService}
   * @readonly
   */
  private readonly toasts: CwToastService = inject(CwToastService);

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

  /**
   * Property injector
   *
   * @description
   * Injector scheduling the focus of the code field once it is rendered.
   *
   * @type {Injector}
   * @readonly
   */
  private readonly injector: Injector = inject(Injector);

  /**
   * Property kept
   *
   * @description
   * The return taken at start, or null when none was usable.
   *
   * @type {WritableSignal<SsoReauthenticationReturn | null>}
   * @readonly
   */
  private readonly kept: WritableSignal<SsoReauthenticationReturn | null> = signal(null);

  /**
   * Property pending
   *
   * @description
   * Whether the finish is on its way.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly pending: WritableSignal<boolean> = signal(false);

  /**
   * Property asksCode
   *
   * @description
   * Whether the page asks for the authenticator code before finishing.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly asksCode: Signal<boolean> = computed(
    (): boolean => this.kept()?.method === 'sso-and-authenticator-app',
  );

  /**
   * Property codeModel
   *
   * @description
   * Value of the code form.
   *
   * @type {WritableSignal<CodeModel>}
   * @readonly
   */
  private readonly codeModel: WritableSignal<CodeModel> = signal({ code: '' });

  /**
   * Property codeForm
   *
   * @description
   * The code form; the code is 6 digits.
   *
   * @type {FieldTree<CodeModel>}
   * @readonly
   */
  protected readonly codeForm: FieldTree<CodeModel> = form(this.codeModel, (path) => {
    const message: string = $localize`:@@account.sso-reauthentication.code-required:Enter the 6 digits of the code.`;
    required(path.code, { message });
    pattern(path.code, /^\d{6}$/u, { message });
  });

  /**
   * Property codeError
   *
   * @description
   * The validation message of the code field, once it was touched.
   *
   * @type {Signal<string | undefined>}
   * @readonly
   */
  protected readonly codeError: Signal<string | undefined> = computed((): string | undefined =>
    this.codeForm.code().touched() ? this.codeForm.code().errors()[0]?.message : undefined,
  );
  // #endregion

  // #region Methods
  /**
   * Method ngOnInit
   *
   * @description
   * Takes the kept return, then finishes at once for `sso`, asks for the code for
   * `sso-and-authenticator-app`, or goes back when none was kept.
   */
  public ngOnInit(): void {
    const kept: SsoReauthenticationReturn | null = this.returns.take();
    this.kept.set(kept);
    if (kept === null) {
      void this.leave({ kind: 'refused', reason: 'expired' });
      return;
    }
    if (kept.method === 'sso') {
      void this.finish(null);
      return;
    }
    afterNextRender(
      (): void => {
        this.codeForm.code().focusBoundControl();
      },
      { injector: this.injector },
    );
  }

  /**
   * Method confirm
   *
   * @description
   * Submits the authenticator code, or shows its error and focuses it.
   *
   * @param {Event} event - The form submission.
   * @returns {Promise<void>} Resolves once the finish answered.
   */
  protected async confirm(event: Event): Promise<void> {
    event.preventDefault();
    if (this.pending()) return;
    await submit(this.codeForm, {
      action: () => this.finish(this.codeModel().code),
      onInvalid: (fields: FieldTree<CodeModel>) => {
        fields.code().focusBoundControl();
      },
    });
  }

  /**
   * Method cancel
   *
   * @description
   * Goes back to the pending action without finishing; the unused receipt expires.
   *
   * @returns {Promise<void>} Resolves once the address is open.
   */
  protected async cancel(): Promise<void> {
    if (this.pending()) return;
    await this.router.navigateByUrl(this.returnUrl(), { replaceUrl: true });
  }

  /**
   * Method finish
   *
   * @description
   * Finishes the confirmation, then leaves with its outcome.
   *
   * @param {string | null} code - The authenticator code, or null for `sso`.
   * @returns {Promise<void>} Resolves once the next address is open.
   */
  private async finish(code: string | null): Promise<void> {
    this.pending.set(true);
    const outcome: SsoReauthenticationOutcome = await this.reauthentication.finishSso(code);
    if (this.destroyRef.destroyed) return;
    await this.leave(outcome);
  }

  /**
   * Method leave
   *
   * @description
   * Opens the kept address in place of the page and says how the confirmation ended, or opens
   * sign-in when the session ended.
   *
   * @param {SsoReauthenticationOutcome} outcome - The outcome.
   * @returns {Promise<void>} Resolves once the next address is open.
   */
  private async leave(outcome: SsoReauthenticationOutcome): Promise<void> {
    const returnUrl: string = this.returnUrl();
    if (outcome.kind === 'signed-out') {
      await this.router.navigate(['/login'], {
        queryParams: { next: returnUrl },
        replaceUrl: true,
      });
      return;
    }
    await this.router.navigateByUrl(returnUrl, { replaceUrl: true });
    if (outcome.kind === 'confirmed') {
      this.toasts.success($localize`:@@account.sso-reauthentication.confirmed:Identity confirmed`, {
        description: $localize`:@@account.sso-reauthentication.confirmed-text:You can now finish your action.`,
      });
      return;
    }
    this.toasts.error(
      $localize`:@@account.sso-reauthentication.refused:Your identity could not be confirmed`,
      { description: refusalText(outcome.reason) },
    );
  }

  /**
   * Method returnUrl
   *
   * @description
   * The kept address of the pending action, else `Security and sign-in` of the organization.
   *
   * @returns {string} An application path.
   */
  private returnUrl(): string {
    return this.kept()?.returnUrl ?? `/${this.workspace.organization().slug}/account/security`;
  }
  // #endregion
}
