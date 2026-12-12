import {
  Component,
  computed,
  DestroyRef,
  inject,
  type OnInit,
  type Signal,
  signal,
  type WritableSignal,
} from '@angular/core';
import { type FieldTree, form, FormField, pattern, required, submit } from '@angular/forms/signals';
import { Router, RouterLink, type UrlTree } from '@angular/router';
import { CwAlert, CwAlertDescription } from '@cadenway/ui/components/alert';
import { CwButton } from '@cadenway/ui/components/button';
import { CwCard } from '@cadenway/ui/components/card';
import {
  CwInputOtp,
  CwInputOtpGroup,
  CwInputOtpSeparator,
  CwInputOtpSlot,
} from '@cadenway/ui/components/input-otp';
import { CwSpinner } from '@cadenway/ui/components/spinner';
import { NgIcon } from '@ng-icons/core';

import type { DesktopHandoffFailure } from '../../../models/desktop-handoff/desktop-handoff.interface';
import {
  type DesktopHandoffExit,
  DesktopHandoffStore,
} from '../../../state/desktop-handoff/desktop-handoff.store';
import {
  DESKTOP_PAGE_EXIT,
  type DesktopPageExit,
} from '../../../state/desktop-handoff/desktop-page-exit.token';
import { desktopFailureMessage } from '../../../utils/desktop-handoff/desktop-handoff-message.util';
import { focusFirstError } from '../../../utils/form-focus/form-focus.util';

/**
 * Interface SsoCodeModel
 *
 * @description
 * The authenticator code of `sso-and-authenticator-app`.
 */
interface SsoCodeModel {
  // #region Properties
  /**
   * Property code
   *
   * @description
   * The 6-digit code.
   *
   * @type {string}
   */
  code: string;
  // #endregion
}

/**
 * Class DesktopApprovalContinuePage
 *
 * @description
 * `/auth/desktop/approve/continue`, where the company SSO returns after confirming the person for
 * a desktop sign-in. It reads what the sign-in page kept in this tab, asks the authenticator code
 * first for `sso-and-authenticator-app`, finishes once, issues the code and hands it to the
 * desktop window. Without a usable record (none, malformed, or older than 10 minutes) it shows
 * the expired state; the record is cleared on every outcome.
 */
@Component({
  selector: 'cw-desktop-approval-continue-page',
  imports: [
    CwAlert,
    CwAlertDescription,
    CwButton,
    CwCard,
    CwInputOtp,
    CwInputOtpGroup,
    CwInputOtpSeparator,
    CwInputOtpSlot,
    CwSpinner,
    FormField,
    NgIcon,
    RouterLink,
  ],
  providers: [DesktopHandoffStore],
  templateUrl: './desktop-approval-continue-page.component.html',
})
export class DesktopApprovalContinuePage implements OnInit {
  // #region Properties
  /**
   * Property handoff
   *
   * @description
   * State of this confirmation.
   *
   * @type {DesktopHandoffStore}
   * @readonly
   */
  protected readonly handoff: DesktopHandoffStore = inject(DesktopHandoffStore);

  /**
   * Property router
   *
   * @description
   * Application router.
   *
   * @type {Router}
   * @readonly
   */
  private readonly router: Router = inject(Router);

  /**
   * Property exit
   *
   * @description
   * Leaves the application for the desktop window.
   *
   * @type {DesktopPageExit}
   * @readonly
   */
  private readonly exit: DesktopPageExit = inject(DESKTOP_PAGE_EXIT);

  /**
   * Property destroyRef
   *
   * @description
   * The page's lifetime.
   *
   * @type {DestroyRef}
   * @readonly
   */
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  /**
   * Property model
   *
   * @description
   * The typed code.
   *
   * @type {WritableSignal<SsoCodeModel>}
   * @readonly
   */
  private readonly model: WritableSignal<SsoCodeModel> = signal({ code: '' });

  /**
   * Property codeForm
   *
   * @description
   * The authenticator code form.
   *
   * @type {FieldTree<SsoCodeModel>}
   * @readonly
   */
  protected readonly codeForm: FieldTree<SsoCodeModel> = form(this.model, (path) => {
    const message: string = $localize`:@@auth.desktop.sign-in.code-required:Enter the 6 digits of the code.`;
    required(path.code, { message });
    pattern(path.code, /^\d{6}$/u, { message });
  });

  /**
   * Property restart
   *
   * @description
   * The sign-in page of the same challenge and state, to confirm again.
   *
   * @type {Signal<UrlTree | null>}
   * @readonly
   */
  protected readonly restart: Signal<UrlTree | null> = computed(() => {
    const path: string | null = this.handoff.restartPath();
    return path === null ? null : this.router.parseUrl(path);
  });

  /**
   * Property message
   *
   * @description
   * The failure to show, or null.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly message: Signal<string | null> = computed(() => {
    const failure: DesktopHandoffFailure | null = this.handoff.failure();
    return failure === null
      ? null
      : desktopFailureMessage(failure, this.handoff.remainingAttempts(), this.handoff.retryAt());
  });
  // #endregion

  // #region Methods
  /**
   * Method ngOnInit
   *
   * @description
   * Reads the kept record and finishes, or asks the code first.
   */
  public ngOnInit(): void {
    void this.resume();
  }

  /**
   * Method sendCode
   *
   * @description
   * Finishes with the authenticator code.
   *
   * @param {Event} event - The form's submission.
   */
  protected async sendCode(event: Event): Promise<void> {
    event.preventDefault();
    if (this.handoff.pending()) return;
    await submit(this.codeForm, {
      action: async () => {
        const code: string = this.model().code;
        this.codeForm().reset({ code: '' });
        await this.follow(await this.handoff.finishSso(code));
      },
      onInvalid: (fields: FieldTree<SsoCodeModel>) => {
        focusFirstError(fields);
      },
    });
  }

  /**
   * Method retry
   *
   * @description
   * Asks the code again after `unavailable`.
   */
  protected async retry(): Promise<void> {
    await this.follow(await this.handoff.retry());
  }

  /**
   * Method resume
   *
   * @description
   * Starts from the kept record, on entry and again after the tab's storage refused to remove it.
   */
  protected async resume(): Promise<void> {
    await this.follow(await this.handoff.resume());
  }

  /**
   * Method follow
   *
   * @description
   * Goes where the store asks.
   *
   * @param {DesktopHandoffExit | null} exit - Where to go, or null to stay.
   */
  private async follow(exit: DesktopHandoffExit | null): Promise<void> {
    if (exit === null || this.destroyRef.destroyed) return;
    if (exit.kind === 'sign-in') {
      await this.router.navigate(['/login'], {
        queryParams: { next: this.handoff.restartPath() ?? undefined },
      });
      return;
    }
    this.exit(exit.url);
  }
  // #endregion
}
