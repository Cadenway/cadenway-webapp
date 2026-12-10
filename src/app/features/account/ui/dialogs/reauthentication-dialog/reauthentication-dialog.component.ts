import {
  afterNextRender,
  Component,
  computed,
  effect,
  inject,
  Injector,
  signal,
  type Signal,
  untracked,
  type WritableSignal,
} from '@angular/core';
import {
  type FieldTree,
  form,
  FormField,
  pattern,
  required,
  submit,
  type ValidationError,
} from '@angular/forms/signals';
import { CwButton } from '@cadenway/ui/components/button';
import {
  CwDialog,
  CwDialogDescription,
  CwDialogFooter,
  CwDialogHeader,
  CwDialogTitle,
  provideCwDialogLabels,
} from '@cadenway/ui/components/dialog';
import { CwInput } from '@cadenway/ui/components/input';
import {
  CwInputOtp,
  CwInputOtpGroup,
  CwInputOtpSeparator,
  CwInputOtpSlot,
  provideCwInputOtpLabels,
} from '@cadenway/ui/components/input-otp';
import { NgIcon } from '@ng-icons/core';

import type {
  ReauthenticationFailure,
  ReauthenticationMethod,
  ReauthenticationPrompt,
  SsoReauthenticationStage,
} from '../../../models/reauthentication/reauthentication.interface';
import { ReauthenticationService } from '../../../reauthentication/reauthentication.service';
import {
  type CountdownClock,
  createCountdownClock,
  formatCountdown,
  secondsUntil,
} from '../../../utils/resend-countdown/resend-countdown.util';

/**
 * Type ProofField
 *
 * @description
 * A field of the dialog that takes a proof: the password, the authenticator code or the code sent
 * by email.
 *
 * @type {'password' | 'code' | 'email-code'}
 */
type ProofField = 'password' | 'code' | 'email-code';

/**
 * Constant PROOF_FIELDS
 *
 * @description
 * Every field that takes a proof.
 *
 * @type {readonly ProofField[]}
 */
const PROOF_FIELDS: readonly ProofField[] = ['password', 'code', 'email-code'];

/**
 * Interface PasswordModel
 *
 * @description
 * Value of the password form.
 */
interface PasswordModel {
  // #region Properties
  /**
   * Property password
   *
   * @description
   * The current password.
   *
   * @type {string}
   */
  password: string;
  // #endregion
}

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
 * Function focusFirstError
 *
 * @description
 * Moves focus to the first invalid field after an invalid submit.
 *
 * @template T
 * @param {FieldTree<T>} fields - The submitted form.
 */
function focusFirstError<T>(fields: FieldTree<T>): void {
  const first: ValidationError.WithFieldTree | undefined = fields().errorSummary().at(0);
  first?.fieldTree().focusBoundControl();
}

/**
 * Component ReauthenticationDialog
 *
 * @description
 * The dialog `ReauthenticationService` opens when a guarded operation needs a recent
 * authentication: `Confirm it's you`, then the current password, or the 6-digit code of the
 * authenticator app for an account with two-step verification, with `Cancel` and `Confirm`. The
 * mockup draws no such dialog, so its copy is the application's own. Submit stays enabled while
 * the field is invalid: an invalid submit shows the error and focuses the field; while the answer
 * is checked it shows its spinner (`loading`, so it keeps focus) and the dialog cannot be closed.
 * A refused answer shows its reason under the field (wrong password or code with the attempts
 * left, 15-minute lockout, gateway unavailable), empties only the field that was refused and
 * focuses it again: with the combined challenge, a wrong authenticator code keeps the email code,
 * which Identity still holds as valid. An account of the company SSO sees no field: `Continue with
 * SSO` opens the identity provider in a window of its own, from the click so that it is not
 * blocked, and the dialog waits, still cancellable, while the person confirms there (saying, for
 * `sso-and-authenticator-app`, that the authenticator code follows). While it waits, `Open the
 * window again` starts a new attempt in a new window, saying that the earlier one will no longer
 * work. When an attempt started in another window replaces it, the dialog says so and offers
 * `Continue with SSO` to start again here. Once the provider returned, `sso` closes the dialog by itself and
 * `sso-and-authenticator-app` asks for the authenticator code. A blocked window asks to allow
 * pop-ups; an expired wait, a refused start or a refused finish brings back `Continue with SSO`
 * with the reason. `Resend code` counts down to the latest
 * `resendAvailableAt` the gateway gave (the receipt's, or the wait of a throttled request), expired
 * code or not. One message is shown, by precedence: lockout, throttling (its wait, or unknown when
 * the gateway gave none), expired email code (its `expiresAt` passed, or Identity refused it as
 * expired, which stays so until a new receipt), the validation message of a touched field, then
 * the refusal of the last answer (a resend that got no answer says a new code may have been sent
 * and empties the email code typed). A throttling is announced once in the live region; its
 * countdown is shown beside it. Closing it (`Cancel`, Escape, the close button) cancels the waiting operation. It is a
 * settings shell `overlays` contribution.
 */
@Component({
  selector: 'cw-reauthentication-dialog',
  imports: [
    CwButton,
    CwDialog,
    CwDialogDescription,
    CwDialogFooter,
    CwDialogHeader,
    CwDialogTitle,
    CwInput,
    CwInputOtp,
    CwInputOtpGroup,
    CwInputOtpSeparator,
    CwInputOtpSlot,
    FormField,
    NgIcon,
  ],
  providers: [
    provideCwDialogLabels(() => ({ close: $localize`:@@account.reauthentication.close:Close` })),
    provideCwInputOtpLabels(() => ({
      ariaLabel: $localize`:@@account.reauthentication.code-label:Authentication code`,
    })),
  ],
  templateUrl: './reauthentication-dialog.component.html',
})
export class ReauthenticationDialog {
  // #region Properties
  /**
   * Property reauthentication
   *
   * @description
   * The question and the answer of the waiting operation.
   *
   * @type {ReauthenticationService}
   * @readonly
   */
  private readonly reauthentication: ReauthenticationService = inject(ReauthenticationService);

  /**
   * Property prompt
   *
   * @description
   * The question shown, or null while the dialog is closed.
   *
   * @type {Signal<ReauthenticationPrompt | null>}
   * @readonly
   */
  protected readonly prompt: Signal<ReauthenticationPrompt | null> = this.reauthentication.prompt;

  /**
   * Property method
   *
   * @description
   * What the dialog asks for, the password by default.
   *
   * @type {Signal<ReauthenticationMethod>}
   * @readonly
   */
  protected readonly method: Signal<ReauthenticationMethod> = computed(
    (): ReauthenticationMethod => this.prompt()?.method ?? 'password',
  );

  /**
   * Property passwordModel
   *
   * @description
   * Value of the password form.
   *
   * @type {WritableSignal<PasswordModel>}
   * @readonly
   */
  private readonly passwordModel: WritableSignal<PasswordModel> = signal({ password: '' });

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
   * Property emailCodeModel
   *
   * @description
   * The verification code sent to the verified email address.
   *
   * @type {WritableSignal<CodeModel>}
   * @readonly
   */
  private readonly emailCodeModel: WritableSignal<CodeModel> = signal({ code: '' });

  /**
   * Property passwordForm
   *
   * @description
   * The password form; the password is required.
   *
   * @type {FieldTree<PasswordModel>}
   * @readonly
   */
  protected readonly passwordForm: FieldTree<PasswordModel> = form(this.passwordModel, (path) => {
    required(path.password, {
      message: $localize`:@@account.reauthentication.password-required:Enter your password.`,
    });
  });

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
    const message: string = $localize`:@@account.reauthentication.code-required:Enter the 6 digits of the code.`;
    required(path.code, { message });
    pattern(path.code, /^\d{6}$/u, { message });
  });

  /**
   * Property emailCodeForm
   *
   * @description
   * The email code form, validated independently of the authenticator code.
   *
   * @type {FieldTree<CodeModel>}
   * @readonly
   */
  protected readonly emailCodeForm: FieldTree<CodeModel> = form(this.emailCodeModel, (path) => {
    const message: string = $localize`:@@account.reauthentication.code-required:Enter the 6 digits of the code.`;
    required(path.code, { message });
    pattern(path.code, /^\d{6}$/u, { message });
  });

  /**
   * Property needsEmailCode
   *
   * @description
   * Whether this confirmation requires an email code.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly needsEmailCode: Signal<boolean> = computed(
    (): boolean =>
      this.method() === 'email-code' || this.method() === 'email-code-and-authenticator-app',
  );

  /**
   * Property usesSso
   *
   * @description
   * Whether this confirmation happens at the company SSO, which the dialog only starts: it shows
   * no field and offers `Continue with SSO`.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly usesSso: Signal<boolean> = computed(
    (): boolean => this.method() === 'sso' || this.method() === 'sso-and-authenticator-app',
  );

  /**
   * Property ssoStage
   *
   * @description
   * Where the confirmation at the company SSO stands, `start` for the other methods.
   *
   * @type {Signal<SsoReauthenticationStage>}
   * @readonly
   */
  protected readonly ssoStage: Signal<SsoReauthenticationStage> = computed(
    (): SsoReauthenticationStage => this.prompt()?.ssoStage ?? 'start',
  );

  /**
   * Property asksSsoCode
   *
   * @description
   * Whether the provider returned a `sso-and-authenticator-app` confirmation, which the
   * authenticator code finishes.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly asksSsoCode: Signal<boolean> = computed(
    (): boolean => this.method() === 'sso-and-authenticator-app' && this.ssoStage() === 'returned',
  );

  /**
   * Property clock
   *
   * @description
   * The clock of the resend countdown and of the code's expiry.
   *
   * @type {CountdownClock}
   * @readonly
   */
  private readonly clock: CountdownClock = createCountdownClock();

  /**
   * Property resendIn
   *
   * @description
   * The whole seconds before another code can be requested; 0 once it can.
   *
   * @type {Signal<number>}
   * @readonly
   */
  protected readonly resendIn: Signal<number> = computed((): number =>
    secondsUntil(this.prompt()?.resendAvailableAt ?? null, this.clock.now()),
  );

  /**
   * Property resendWait
   *
   * @description
   * The countdown shown in `Resend code in m:ss`.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly resendWait: Signal<string> = computed((): string =>
    formatCountdown(this.resendIn()),
  );

  /**
   * Property emailExpired
   *
   * @description
   * Whether the code sent by email can no longer be used: its `expiresAt` passed, or Identity
   * refused it as expired (which the prompt remembers until a new receipt arrives).
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly emailExpired: Signal<boolean> = computed((): boolean => {
    const prompt: ReauthenticationPrompt | null = this.prompt();
    if (prompt === null) return false;
    return (
      prompt.emailExpired ||
      (!prompt.deliveryUncertain &&
        prompt.emailDelivery !== null &&
        prompt.emailDelivery.expiresAt <= this.clock.now())
    );
  });

  /**
   * Property emailCodeShown
   *
   * @description
   * Whether the email code field and `Confirm` show: once a receipt arrived, or when a request
   * got no answer and a code may have reached the inbox (Identity then decides on the code typed).
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly emailCodeShown: Signal<boolean> = computed(
    (): boolean =>
      this.needsEmailCode() &&
      ((this.prompt()?.emailDelivery ?? null) !== null ||
        this.prompt()?.deliveryUncertain === true),
  );

  /**
   * Property resendDisabled
   *
   * @description
   * Whether `Resend code` waits: while a request runs, and until the latest `resendAvailableAt`
   * the gateway gave (the receipt's, or the wait of a throttled request), whether or not the code
   * expired.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly resendDisabled: Signal<boolean> = computed(
    (): boolean => this.prompt()?.pending === true || this.resendIn() > 0,
  );

  /**
   * Property urgentFailure
   *
   * @description
   * What the person must know before anything else, by precedence: the lockout, then the
   * throttling while its wait runs or when the gateway gave none (a throttling whose wait is over
   * is not shown), then the expiry of the email code. Null when none applies.
   *
   * @type {Signal<ReauthenticationFailure | null>}
   * @readonly
   */
  private readonly urgentFailure: Signal<ReauthenticationFailure | null> = computed(
    (): ReauthenticationFailure | null => {
      const prompt: ReauthenticationPrompt | null = this.prompt();
      const failure: ReauthenticationFailure | null = prompt?.failure ?? null;
      if (failure === 'locked') return failure;
      if (
        failure === 'email-code-throttled' &&
        (this.resendIn() > 0 || prompt?.resendAvailableAt === null)
      ) {
        return failure;
      }
      return this.emailExpired() ? 'email-code-expired' : null;
    },
  );

  /**
   * Property fieldError
   *
   * @description
   * The validation message of the field the method asks for, once it was touched.
   *
   * @type {Signal<string | undefined>}
   * @readonly
   */
  private readonly fieldError: Signal<string | undefined> = computed((): string | undefined => {
    if (this.needsEmailCode() && this.emailCodeForm.code().touched()) {
      if (this.emailCodeForm.code().invalid())
        return this.emailCodeForm.code().errors()[0]?.message;
    }
    if (
      this.method() === 'code' ||
      this.method() === 'email-code-and-authenticator-app' ||
      this.asksSsoCode()
    ) {
      return this.codeForm.code().touched() ? this.codeForm.code().errors()[0]?.message : undefined;
    }
    return this.passwordForm.password().touched()
      ? this.passwordForm.password().errors()[0]?.message
      : undefined;
  });

  /**
   * Property shownFieldError
   *
   * @description
   * The validation message the dialog shows: after the lockout, the throttling and the expiry of
   * the email code in the order of precedence, which hide it.
   *
   * @type {Signal<string | undefined>}
   * @readonly
   */
  protected readonly shownFieldError: Signal<string | undefined> = computed(
    (): string | undefined => (this.urgentFailure() === null ? this.fieldError() : undefined),
  );

  /**
   * Property shownFailure
   *
   * @description
   * The refusal the dialog explains, by one precedence for all its messages: the lockout, the
   * throttling wait, the expiry of the email code, then the validation message of a field
   * (`shownFieldError`, which stands in for this one), then the refusal of the last answer (wrong
   * password or code, unavailable gateway). An expired code hides the refusal of an earlier
   * answer, which no longer helps the person.
   *
   * @type {Signal<ReauthenticationFailure | null>}
   * @readonly
   */
  protected readonly shownFailure: Signal<ReauthenticationFailure | null> = computed(
    (): ReauthenticationFailure | null => {
      const urgent: ReauthenticationFailure | null = this.urgentFailure();
      if (urgent !== null) return urgent;
      const failure: ReauthenticationFailure | null = this.prompt()?.failure ?? null;
      return failure === 'email-code-throttled' ? null : failure;
    },
  );

  /**
   * Property injector
   *
   * @description
   * Injector scheduling the focus move after a refusal is rendered.
   *
   * @type {Injector}
   * @readonly
   */
  private readonly injector: Injector = inject(Injector);
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Resets the proof fields when the question changes. After an email request or a refused
   * answer, clears and focuses only the field that needs input. Focuses the authenticator code
   * once the company SSO returned. Keeps the countdown clock on the time the prompt waits for.
   *
   * @constructor
   */
  public constructor() {
    let checking: boolean = false;
    let settled: ReauthenticationPrompt | null = null;
    effect((): void => {
      const prompt: ReauthenticationPrompt | null = this.prompt();
      if (prompt?.pending === true) {
        checking = true;
        return;
      }
      const answered: boolean = checking && prompt !== null;
      const before: ReauthenticationPrompt | null = settled;
      checking = false;
      settled = prompt;
      untracked((): void => {
        if (answered && prompt !== null) this.settle(prompt, before);
        else this.clear(PROOF_FIELDS);
      });
    });

    effect((): void => {
      if (!this.asksSsoCode()) return;
      untracked((): void => {
        this.focus('code');
      });
    });

    effect((): void => {
      const prompt: ReauthenticationPrompt | null = this.prompt();
      const until: number = Math.max(
        prompt?.resendAvailableAt ?? 0,
        prompt?.emailDelivery?.expiresAt ?? 0,
      );
      untracked((): void => {
        this.clock.start(Number.isFinite(until) ? until : 0);
      });
    });
  }
  // #endregion

  // #region Methods
  /**
   * Method send
   *
   * @description
   * Submits the field of the current method, or shows its error and focuses it.
   *
   * @param {Event} event - The form submission.
   * @returns {Promise<void>} Resolves once the answer is checked.
   */
  protected async send(event: Event): Promise<void> {
    event.preventDefault();
    if (this.prompt()?.pending === true) return;
    if (this.asksSsoCode()) {
      await submit(this.codeForm, {
        action: () => this.reauthentication.confirmSsoCode(this.codeModel().code),
        onInvalid: (fields: FieldTree<CodeModel>) => {
          focusFirstError(fields);
        },
      });
      return;
    }
    if (this.usesSso()) {
      this.continueWithSso();
      return;
    }
    if (this.needsEmailCode()) {
      if (!this.emailCodeShown()) return;
      await submit(this.emailCodeForm, {
        action: async () => {
          if (this.method() === 'email-code-and-authenticator-app') {
            await submit(this.codeForm, {
              action: () =>
                this.reauthentication.answer({
                  emailCode: this.emailCodeModel().code,
                  code: this.codeModel().code,
                }),
              onInvalid: (fields: FieldTree<CodeModel>) => {
                focusFirstError(fields);
              },
            });
            return;
          }
          await this.reauthentication.answer({ emailCode: this.emailCodeModel().code });
        },
        onInvalid: (fields: FieldTree<CodeModel>) => {
          focusFirstError(fields);
        },
      });
      return;
    }
    if (this.method() === 'code') {
      await submit(this.codeForm, {
        action: () => this.reauthentication.answer({ code: this.codeModel().code }),
        onInvalid: (fields: FieldTree<CodeModel>) => {
          focusFirstError(fields);
        },
      });
      return;
    }
    await submit(this.passwordForm, {
      action: () => this.reauthentication.answer({ password: this.passwordModel().password }),
      onInvalid: (fields: FieldTree<PasswordModel>) => {
        focusFirstError(fields);
      },
    });
  }

  /**
   * Method requestEmailCode
   *
   * @description
   * Requests or resends a verification code to the account's verified address.
   *
   * @returns {Promise<void>} Resolves when the request completes.
   */
  protected async requestEmailCode(): Promise<void> {
    await this.reauthentication.requestEmailCode();
  }

  /**
   * Method continueWithSso
   *
   * @description
   * Starts the confirmation at the company SSO. It runs synchronously within the click, so the
   * provider's window opens before anything is awaited and the browser does not block it.
   */
  protected continueWithSso(): void {
    void this.reauthentication.continueWithSso();
  }

  /**
   * Method reopenSso
   *
   * @description
   * Starts a new confirmation in a new window while one waits, from the click, so the browser
   * does not block it; the earlier window no longer works, as the dialog says.
   */
  protected reopenSso(): void {
    void this.reauthentication.reopenSso();
  }

  /**
   * Method openChanged
   *
   * @description
   * Cancels the waiting operation when the dialog closes itself (Escape, the close button).
   *
   * @param {boolean} open - The dialog's new open state.
   */
  protected openChanged(open: boolean): void {
    if (!open) this.reauthentication.cancel();
  }

  /**
   * Method cancel
   *
   * @description
   * Cancels the waiting operation from the `Cancel` button.
   */
  protected cancel(): void {
    this.reauthentication.cancel();
  }

  /**
   * Method settle
   *
   * @description
   * Applies the outcome of a request or an answer to the fields: only the field Identity refused
   * is emptied and focused. With the combined challenge the email code stays after a wrong
   * authenticator code, which Identity keeps valid on purpose; a new receipt empties the email
   * code only, and so does a request that got no answer (a code may have been sent, so the typed
   * one may be stale); a throttled request or an unavailable gateway empties nothing.
   *
   * @param {ReauthenticationPrompt} prompt - The prompt once the request ended.
   * @param {ReauthenticationPrompt | null} before - The prompt before the request.
   */
  private settle(prompt: ReauthenticationPrompt, before: ReauthenticationPrompt | null): void {
    switch (prompt.failure) {
      case null:
        if (this.usesSso()) return;
        if (prompt.emailDelivery !== null && prompt.emailDelivery !== before?.emailDelivery) {
          this.clear(['email-code']);
          this.focus('email-code');
        } else {
          this.clear(PROOF_FIELDS);
          this.focus(this.primaryField());
        }
        return;
      case 'password-incorrect':
        this.clear(['password']);
        this.focus('password');
        return;
      case 'code-incorrect':
        this.clear(['code']);
        this.focus('code');
        return;
      case 'email-code-incorrect':
      case 'email-code-expired':
        this.clear(['email-code']);
        this.focus('email-code');
        return;
      case 'email-code-unconfirmed':
        this.clear(['email-code']);
        this.focus('email-code');
        return;
      case 'email-code-throttled':
        if (prompt.emailDelivery !== null || prompt.deliveryUncertain) this.focus('email-code');
        return;
      case 'sso-popup-blocked':
      case 'sso-failed':
      case 'sso-expired':
      case 'sso-code-incorrect':
        this.clear(['code']);
        return;
      case 'locked':
        this.clear(PROOF_FIELDS);
        this.focus(this.primaryField());
        return;
      case 'unavailable':
        this.focus(this.primaryField());
        return;
    }
  }

  /**
   * Method primaryField
   *
   * @description
   * The field the current method asks for first.
   *
   * @returns {ProofField} The field.
   */
  private primaryField(): ProofField {
    if (this.method() === 'code' || this.asksSsoCode()) return 'code';
    return this.needsEmailCode() ? 'email-code' : 'password';
  }

  /**
   * Method clear
   *
   * @description
   * Empties fields and forgets that they were touched.
   *
   * @param {readonly ProofField[]} fields - The fields to empty.
   */
  private clear(fields: readonly ProofField[]): void {
    if (fields.includes('password')) this.passwordForm().reset({ password: '' });
    if (fields.includes('code')) this.codeForm().reset({ code: '' });
    if (fields.includes('email-code')) this.emailCodeForm().reset({ code: '' });
  }

  /**
   * Method focus
   *
   * @description
   * Moves focus to a field once the dialog has rendered it.
   *
   * @param {ProofField} field - The field to focus.
   */
  private focus(field: ProofField): void {
    afterNextRender(
      (): void => {
        switch (field) {
          case 'password':
            this.passwordForm.password().focusBoundControl();
            return;
          case 'code':
            this.codeForm.code().focusBoundControl();
            return;
          case 'email-code':
            this.emailCodeForm.code().focusBoundControl();
            return;
        }
      },
      { injector: this.injector },
    );
  }
  // #endregion
}
