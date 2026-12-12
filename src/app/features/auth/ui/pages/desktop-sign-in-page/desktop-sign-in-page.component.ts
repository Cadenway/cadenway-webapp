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
import { ActivatedRoute, Router } from '@angular/router';
import { CwAlert, CwAlertDescription } from '@cadenway/ui/components/alert';
import { CwAvatar } from '@cadenway/ui/components/avatar';
import { CwButton } from '@cadenway/ui/components/button';
import { CwCard } from '@cadenway/ui/components/card';
import { CwInputGroupInput } from '@cadenway/ui/components/input-group';
import {
  CwInputOtp,
  CwInputOtpGroup,
  CwInputOtpSeparator,
  CwInputOtpSlot,
} from '@cadenway/ui/components/input-otp';
import { CwSpinner } from '@cadenway/ui/components/spinner';
import { NgIcon } from '@ng-icons/core';

import { LocaleService } from '@core/locale';

import type {
  DesktopApprovalMethod,
  DesktopApprovalProof,
  DesktopHandoffFailure,
} from '../../../models/desktop-handoff/desktop-handoff.interface';
import type { SignedInAccount } from '../../../models/session/session.interface';
import { AuthFlowStore, type StepResult } from '../../../state/auth-flow/auth-flow.store';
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
import { PasswordField } from '../../components/password-field/password-field.component';

/**
 * Interface IdentityModel
 *
 * @description
 * What the person types to confirm who they are; never kept once sent.
 */
interface IdentityModel {
  // #region Properties
  /**
   * Property password
   *
   * @description
   * The account password, for `password`.
   *
   * @type {string}
   */
  password: string;

  /**
   * Property code
   *
   * @description
   * The authenticator code.
   *
   * @type {string}
   */
  code: string;

  /**
   * Property emailCode
   *
   * @description
   * The e-mail code.
   *
   * @type {string}
   */
  emailCode: string;
  // #endregion
}

/**
 * Constant SIX_DIGITS
 *
 * @description
 * A 6-digit code.
 *
 * @type {RegExp}
 */
const SIX_DIGITS: RegExp = /^\d{6}$/u;

/**
 * Class DesktopSignInPage
 *
 * @description
 * `/auth/desktop/sign-in?challenge=&state=`, in the person's browser with a session: the page a
 * Cadenway Desktop window opens to sign in. The person compares the confirmation code with the
 * window's, confirms who they are with the method the gateway asks for, and the page hands a
 * single-use code to the window through `cadenway://auth/callback`. A link without a
 * well-formed challenge or state, and a refused code comparison, send nothing.
 */
@Component({
  selector: 'cw-desktop-sign-in-page',
  imports: [
    CwAlert,
    CwAlertDescription,
    CwAvatar,
    CwButton,
    CwCard,
    CwInputGroupInput,
    CwInputOtp,
    CwInputOtpGroup,
    CwInputOtpSeparator,
    CwInputOtpSlot,
    CwSpinner,
    FormField,
    NgIcon,
    PasswordField,
  ],
  providers: [DesktopHandoffStore],
  templateUrl: './desktop-sign-in-page.component.html',
})
export class DesktopSignInPage implements OnInit {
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
   * Property flow
   *
   * @description
   * Sign-in flow, for the signed-in account and to change account.
   *
   * @type {AuthFlowStore}
   * @readonly
   */
  private readonly flow: AuthFlowStore = inject(AuthFlowStore);

  /**
   * Property route
   *
   * @description
   * The page's route, for the link's query.
   *
   * @type {ActivatedRoute}
   * @readonly
   */
  private readonly route: ActivatedRoute = inject(ActivatedRoute);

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
   * Property locale
   *
   * @description
   * The language choice, remembered before leaving for the company SSO.
   *
   * @type {LocaleService}
   * @readonly
   */
  private readonly locale: LocaleService = inject(LocaleService);

  /**
   * Property exit
   *
   * @description
   * Leaves the application for the desktop window or the company SSO.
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
   * Property account
   *
   * @description
   * The signed-in account the session will open with.
   *
   * @type {Signal<SignedInAccount | null>}
   * @readonly
   */
  protected readonly account: Signal<SignedInAccount | null> = this.flow.account;

  /**
   * Property switching
   *
   * @description
   * Whether the session is being closed to change account.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly switching: WritableSignal<boolean> = signal(false);

  /**
   * Property switchFailed
   *
   * @description
   * Whether closing the session to change account failed.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly switchFailed: WritableSignal<boolean> = signal(false);

  /**
   * Property showPassword
   *
   * @description
   * Whether the password shows in clear.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly showPassword: WritableSignal<boolean> = signal(false);

  /**
   * Property model
   *
   * @description
   * What the person typed.
   *
   * @type {WritableSignal<IdentityModel>}
   * @readonly
   */
  private readonly model: WritableSignal<IdentityModel> = signal({
    password: '',
    code: '',
    emailCode: '',
  });

  /**
   * Property identityForm
   *
   * @description
   * The proof form; only the fields of the method are checked.
   *
   * @type {FieldTree<IdentityModel>}
   * @readonly
   */
  protected readonly identityForm: FieldTree<IdentityModel> = form(this.model, (path) => {
    const method: () => DesktopApprovalMethod | null = (): DesktopApprovalMethod | null =>
      this.handoff.method();
    const codeMessage: string = $localize`:@@auth.desktop.sign-in.code-required:Enter the 6 digits of the code.`;
    required(path.password, {
      when: () => method() === 'password',
      message: $localize`:@@auth.desktop.sign-in.password-required:Enter your password.`,
    });
    required(path.code, {
      when: () => method() === 'code' || method() === 'email-code-and-authenticator-app',
      message: codeMessage,
    });
    pattern(path.code, SIX_DIGITS, { message: codeMessage });
    required(path.emailCode, {
      when: () => method() === 'email-code' || method() === 'email-code-and-authenticator-app',
      message: codeMessage,
    });
    pattern(path.emailCode, SIX_DIGITS, { message: codeMessage });
  });

  /**
   * Property needsEmailCode
   *
   * @description
   * Whether the method takes an e-mail code.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly needsEmailCode: Signal<boolean> = computed(() => {
    const method: DesktopApprovalMethod | null = this.handoff.method();
    return method === 'email-code' || method === 'email-code-and-authenticator-app';
  });

  /**
   * Property needsCode
   *
   * @description
   * Whether the method takes an authenticator code.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly needsCode: Signal<boolean> = computed(() => {
    const method: DesktopApprovalMethod | null = this.handoff.method();
    return method === 'code' || method === 'email-code-and-authenticator-app';
  });

  /**
   * Property usesSso
   *
   * @description
   * Whether the method confirms at the company SSO.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly usesSso: Signal<boolean> = computed(() => {
    const method: DesktopApprovalMethod | null = this.handoff.method();
    return method === 'sso' || method === 'sso-and-authenticator-app';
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
   * Reads the link's challenge and state.
   */
  public ngOnInit(): void {
    const query: Readonly<Record<string, unknown>> = this.route.snapshot.queryParams;
    void this.handoff.open(query['challenge'], query['state']);
  }

  /**
   * Method confirmCode
   *
   * @description
   * The codes match: reads the methods to confirm with.
   */
  protected async confirmCode(): Promise<void> {
    await this.follow(await this.handoff.confirmCode());
  }

  /**
   * Method refuse
   *
   * @description
   * The codes differ.
   */
  protected refuse(): void {
    this.handoff.refuse();
  }

  /**
   * Method send
   *
   * @description
   * Sends the proof of the method, or starts the company SSO.
   *
   * @param {Event} event - The form's submission.
   */
  protected async send(event: Event): Promise<void> {
    event.preventDefault();
    if (this.handoff.pending()) return;
    if (this.usesSso()) {
      await this.continueWithSso();
      return;
    }
    await submit(this.identityForm, {
      action: async () => {
        const proof: DesktopApprovalProof | null = this.proof();
        if (proof === null) return;
        const exit: DesktopHandoffExit | null = await this.handoff.approve(proof);
        // A proof is typed again after any answer: none stays on the page past its request.
        this.clearProof();
        await this.follow(exit);
      },
      onInvalid: (fields: FieldTree<IdentityModel>) => {
        focusFirstError(fields);
      },
    });
  }

  /**
   * Method requestEmailCode
   *
   * @description
   * Sends an e-mail code to the account's verified address.
   */
  protected async requestEmailCode(): Promise<void> {
    await this.follow(await this.handoff.requestEmailCode());
  }

  /**
   * Method continueWithSso
   *
   * @description
   * Starts the confirmation at the company SSO, in this tab.
   */
  protected async continueWithSso(): Promise<void> {
    await this.follow(await this.handoff.startSso());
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
   * Method changeAccount
   *
   * @description
   * Closes this browser's session and signs in again, back to this page.
   */
  protected async changeAccount(): Promise<void> {
    if (this.switching()) return;
    this.switching.set(true);
    this.switchFailed.set(false);
    const result: StepResult = await this.flow.signOut();
    if (this.destroyRef.destroyed) return;
    this.switching.set(false);
    if (!result.ok) {
      this.switchFailed.set(true);
      return;
    }
    await this.toSignIn();
  }

  /**
   * Method proof
   *
   * @description
   * The proof of the method from what was typed.
   *
   * @returns {DesktopApprovalProof | null} The proof, or null for an SSO method.
   */
  private proof(): DesktopApprovalProof | null {
    const { password, code, emailCode }: IdentityModel = this.model();
    switch (this.handoff.method()) {
      case 'password':
        return { password };
      case 'code':
        return { code };
      case 'email-code':
        return { emailCode };
      case 'email-code-and-authenticator-app':
        return { emailCode, code };
      default:
        return null;
    }
  }

  /**
   * Method clearProof
   *
   * @description
   * Empties the typed proof.
   */
  private clearProof(): void {
    this.identityForm().reset({ password: '', code: '', emailCode: '' });
  }

  /**
   * Method follow
   *
   * @description
   * Goes where the store asks: the sign-in screen, the desktop window or the company SSO.
   *
   * @param {DesktopHandoffExit | null} exit - Where to go, or null to stay.
   */
  private async follow(exit: DesktopHandoffExit | null): Promise<void> {
    if (exit === null || this.destroyRef.destroyed) return;
    switch (exit.kind) {
      case 'sign-in':
        await this.toSignIn();
        return;
      case 'callback':
        this.exit(exit.url);
        return;
      case 'provider':
        this.locale.remember();
        this.exit(exit.url);
        return;
    }
  }

  /**
   * Method toSignIn
   *
   * @description
   * Opens the sign-in screen, back to this page once signed in.
   */
  private async toSignIn(): Promise<void> {
    await this.router.navigate(['/login'], { queryParams: { next: this.router.url } });
  }
  // #endregion
}
