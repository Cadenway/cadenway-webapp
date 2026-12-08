import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  type InputSignal,
  resource,
  type ResourceLoaderParams,
  type ResourceRef,
  type Signal,
  signal,
  type WritableSignal,
  viewChild,
} from '@angular/core';
import {
  email,
  type FieldTree,
  form,
  FormField,
  minLength,
  required,
  submit,
  type ValidationError,
} from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { CwAlert, CwAlertDescription } from '@cadenway/ui/components/alert';
import { CwButton } from '@cadenway/ui/components/button';
import { CwCard } from '@cadenway/ui/components/card';
import { CwCheckbox } from '@cadenway/ui/components/checkbox';
import { CwInput } from '@cadenway/ui/components/input';
import { CwInputGroupInput } from '@cadenway/ui/components/input-group';
import {
  CwPasswordStrength,
  CwPasswordStrengthLevel,
} from '@cadenway/ui/components/password-strength';
import { NgIcon } from '@ng-icons/core';

import { RuntimeConfigStore } from '@core/config';
import { LocaleService } from '@core/locale';

import type { AuthProblem } from '../../../models/auth-problem/auth-problem.interface';
import type { FederatedProvider } from '../../../models/session/session.interface';
import { AuthFlowStore, type StepResult } from '../../../state/auth-flow/auth-flow.store';
import { focusFirstError, serverError } from '../../../utils/form-focus/form-focus.util';
import { PasswordField } from '../../components/password-field/password-field.component';
import { ProviderButtons } from '../../components/provider-buttons/provider-buttons.component';

/**
 * Constant PASSWORD_MIN_LENGTH
 *
 * @description
 * The gateway's only password rule: 12 characters at least, no composition rule.
 *
 * @type {number}
 */
const PASSWORD_MIN_LENGTH: number = 12;

/**
 * Interface SignupModel
 *
 * @description
 * Values of the sign-up form.
 */
interface SignupModel {
  // #region Properties
  /**
   * Property name
   *
   * @description
   * Full name.
   *
   * @type {string}
   */
  name: string;

  /**
   * Property email
   *
   * @description
   * Work address.
   *
   * @type {string}
   */
  email: string;

  /**
   * Property password
   *
   * @description
   * New password, kept in memory until the address is verified.
   *
   * @type {string}
   */
  password: string;

  /**
   * Property acceptTerms
   *
   * @description
   * Acceptance of the terms of use and privacy policy.
   *
   * @type {boolean}
   */
  acceptTerms: boolean;
  // #endregion
}

/**
 * Component SignupPage
 *
 * @description
 * Account creation of `Inscription.dc.html` (`/signup`): name, work address, password with
 * `cw-password-strength` and the acceptance of the terms. GitHub sign-up is shown only when the
 * deployment offers it. A taken address shows a sign-in link; an email sign-up opens verification.
 */
@Component({
  selector: 'cw-signup-page',
  imports: [
    CwAlert,
    CwAlertDescription,
    CwButton,
    CwCard,
    CwCheckbox,
    CwInput,
    CwInputGroupInput,
    CwPasswordStrength,
    CwPasswordStrengthLevel,
    FormField,
    NgIcon,
    PasswordField,
    ProviderButtons,
    RouterLink,
  ],
  templateUrl: './signup-page.component.html',
})
export class SignupPage {
  // #region Properties
  /**
   * Property reason
   *
   * @description
   * The `?reason=` query parameter; `sign-up-replaced` says the previous sign-up of the address
   * was replaced and must be made again.
   *
   * @type {InputSignal<string | undefined>}
   * @readonly
   */
  public readonly reason: InputSignal<string | undefined> = input<string | undefined>();

  /**
   * Property flow
   *
   * @description
   * Flow state that keeps the pending sign-up.
   *
   * @type {AuthFlowStore}
   * @readonly
   */
  protected readonly flow: AuthFlowStore = inject(AuthFlowStore);

  /**
   * Property loginQuery
   *
   * @description
   * The query of the link to the sign-in screen: the path kept for after sign-in, as `?next=`,
   * so an invitation link's join page (`/invite/link`) still opens once signed in; none without
   * one. Read when the page opens, as the sign-up screen keeps the path as it is.
   *
   * @type {{ readonly next?: string }}
   * @readonly
   */
  protected readonly loginQuery: { readonly next?: string } = ((
    next: string | null,
  ): { readonly next?: string } => (next === null ? {} : { next }))(this.flow.returnUrl());

  /**
   * Property siteUrl
   *
   * @description
   * Public site of the terms and privacy pages, or null.
   *
   * @type {string | null}
   * @readonly
   */
  protected readonly siteUrl: string | null = inject(RuntimeConfigStore).config().siteUrl ?? null;

  /**
   * Property router
   *
   * @description
   * Opens the verification screen.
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

  /**
   * Property locale
   *
   * @description
   * Remembers the build locale for the return from GitHub.
   *
   * @type {LocaleService}
   * @readonly
   */
  private readonly locale: LocaleService = inject(LocaleService);

  /**
   * Property termsCheckbox
   *
   * @description
   * Moves focus to the terms checkbox when GitHub is selected without acceptance.
   *
   * @type {Signal<CwCheckbox>}
   * @readonly
   */
  private readonly termsCheckbox: Signal<CwCheckbox> = viewChild.required(CwCheckbox);

  /**
   * Property providersRead
   *
   * @description
   * Discovers sign-up support separately from the sign-in providers.
   *
   * @type {ResourceRef<readonly FederatedProvider[] | undefined>}
   * @readonly
   */
  private readonly providersRead: ResourceRef<readonly FederatedProvider[] | undefined> = resource({
    loader: async ({
      abortSignal,
    }: ResourceLoaderParams<unknown>): Promise<readonly FederatedProvider[]> => {
      try {
        return await this.flow.enabledSignUpProviders(
          AbortSignal.any([abortSignal, AbortSignal.timeout(8_000)]),
        );
      } catch {
        return [];
      }
    },
  });

  /**
   * Property providers
   *
   * @description
   * Providers that can create an account from this page.
   *
   * @type {Signal<readonly FederatedProvider[]>}
   * @readonly
   */
  protected readonly providers: Signal<readonly FederatedProvider[]> = computed(() =>
    this.providersRead.hasValue()
      ? this.providersRead.value().filter((provider) => provider === 'github')
      : [],
  );

  /**
   * Property model
   *
   * @description
   * Form values.
   *
   * @type {WritableSignal<SignupModel>}
   * @readonly
   */
  protected readonly model: WritableSignal<SignupModel> = signal({
    name: '',
    email: '',
    password: '',
    acceptTerms: false,
  });

  /**
   * Property signupForm
   *
   * @description
   * Requires a name, a valid address, a 12-character password and the terms.
   *
   * @type {FieldTree<SignupModel>}
   * @readonly
   */
  protected readonly signupForm: FieldTree<SignupModel> = form(this.model, (path) => {
    required(path.name, { message: $localize`:@@auth.signup.name-required:Enter your full name.` });
    const emailMessage: string = $localize`:@@auth.signup.email-invalid:Enter a valid work email address.`;
    required(path.email, { message: emailMessage });
    email(path.email, { message: emailMessage });
    const passwordMessage: string = $localize`:@@auth.signup.password-short:Choose a password of at least 12 characters.`;
    required(path.password, { message: passwordMessage });
    minLength(path.password, PASSWORD_MIN_LENGTH, { message: passwordMessage });
    required(path.acceptTerms, {
      message: $localize`:@@auth.signup.terms-required:Accept the terms to create your account.`,
    });
  });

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
   * Property problem
   *
   * @description
   * A refusal that concerns no field.
   *
   * @type {WritableSignal<AuthProblem | null>}
   * @readonly
   */
  protected readonly problem: WritableSignal<AuthProblem | null> = signal(null);
  // #endregion

  // #region Methods
  /**
   * Method emailTaken
   *
   * @description
   * Whether the address field holds the `email-taken` refusal, shown with its link.
   *
   * @returns {boolean} Whether the address is taken.
   */
  protected emailTaken(): boolean {
    return this.signupForm
      .email()
      .errors()
      .some((error: ValidationError) => error.kind === 'server');
  }

  /**
   * Method startProvider
   *
   * @description
   * Starts GitHub sign-up once the person has accepted the terms.
   *
   * @param {FederatedProvider} provider - The selected provider.
   * @returns {Promise<void>} Resolves after processing the start response.
   */
  protected async startProvider(provider: FederatedProvider): Promise<void> {
    if (provider !== 'github') return;
    this.signupForm.acceptTerms().markAsTouched();
    const accepted: boolean = this.model().acceptTerms;
    if (this.signupForm.acceptTerms().invalid() || accepted !== true) {
      this.termsCheckbox().focus();
      return;
    }
    this.problem.set(null);
    const result: StepResult<string> | null = await this.flow.startFederatedSignUp(accepted);
    if (result === null || this.destroyRef.destroyed) return;
    if (!result.ok) {
      this.problem.set(result.problem);
      return;
    }
    this.locale.remember();
    window.location.assign(result.value);
  }

  /**
   * Method create
   *
   * @description
   * Creates the account and opens `/signup/verify`.
   *
   * @param {Event} event - The submit event.
   * @returns {Promise<void>} Resolves once handled.
   */
  protected async create(event: Event): Promise<void> {
    event.preventDefault();
    this.problem.set(null);
    await submit(this.signupForm, {
      action: async (fields: FieldTree<SignupModel>) => {
        const value: SignupModel = this.model();
        const result: StepResult = await this.flow.signUp({
          name: value.name.trim(),
          email: value.email.trim(),
          password: value.password,
          acceptTerms: value.acceptTerms,
        });
        if (result.ok) {
          if (!this.destroyRef.destroyed) await this.router.navigateByUrl('/signup/verify');
          return undefined;
        }
        switch (result.problem.code) {
          case 'auth.email-taken':
            return serverError(
              fields.email,
              $localize`:@@auth.signup.email-taken:An account already uses this address: sign in.`,
            );
          case 'auth.password-too-short':
            return serverError(
              fields.password,
              $localize`:@@auth.signup.password-short:Choose a password of at least 12 characters.`,
            );
          case 'auth.password-compromised':
            return serverError(
              fields.password,
              $localize`:@@auth.signup.password-compromised:This password appears in a list of compromised passwords: choose another one.`,
            );
          default:
            this.problem.set(result.problem);
            return undefined;
        }
      },
      onInvalid: (fields: FieldTree<SignupModel>) => {
        focusFirstError(fields);
      },
    });
    focusFirstError(this.signupForm);
  }
  // #endregion
}
