import {
  Component,
  computed,
  effect,
  input,
  type InputSignal,
  linkedSignal,
  model,
  type ModelSignal,
  output,
  type OutputEmitterRef,
  type Signal,
  signal,
  untracked,
  type WritableSignal,
} from '@angular/core';
import {
  disabled,
  type FieldContext,
  type FieldTree,
  form,
  FormField,
  submit,
  validate,
  type ValidationError,
} from '@angular/forms/signals';
import { CwButton } from '@cadenway/ui/components/button';
import {
  CwDialog,
  CwDialogClose,
  CwDialogDescription,
  CwDialogFooter,
  CwDialogHeader,
  CwDialogTitle,
} from '@cadenway/ui/components/dialog';
import { CwInput } from '@cadenway/ui/components/input';
import { CwTextarea } from '@cadenway/ui/components/textarea';
import { NgIcon } from '@ng-icons/core';

import type { SalesRequest } from '../../../models/subscription-details/subscription-details.interface';
import type { SalesRequestField } from '../../../state/sales-request/sales-request.store';

/**
 * Constant EMAIL_PATTERN
 *
 * @description
 * A plausible address; Billing checks the format (`format: email`).
 *
 * @type {RegExp}
 */
const EMAIL_PATTERN: RegExp = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/u;

/**
 * Constant TEAM_SIZE_MAX
 *
 * @description
 * Largest team size the contract accepts.
 *
 * @type {number}
 */
const TEAM_SIZE_MAX: number = 1_000_000;

/**
 * Interface SalesModel
 *
 * @description
 * The fields of the request as typed.
 */
interface SalesModel {
  // #region Properties
  /**
   * Property teamSize
   *
   * @description
   * Expected number of members, as typed; empty when not given.
   *
   * @type {string}
   */
  teamSize: string;

  /**
   * Property contactEmail
   *
   * @description
   * Address to answer; empty for the account's address.
   *
   * @type {string}
   */
  contactEmail: string;

  /**
   * Property message
   *
   * @description
   * Free text for the sales team.
   *
   * @type {string}
   */
  message: string;
  // #endregion
}

/**
 * Constant REFUSED_MESSAGES
 *
 * @description
 * The error of a field Billing refused (`400 request.invalid`).
 *
 * @type {Readonly<Record<SalesRequestField, string>>}
 */
const REFUSED_MESSAGES: Readonly<Record<SalesRequestField, string>> = {
  teamSize: $localize`:@@organization.billing.sales-team-size-invalid:Enter a number of members from 1 to 1,000,000.`,
  contactEmail: $localize`:@@organization.billing.sales-email-invalid:Enter a valid email address.`,
  message: $localize`:@@organization.billing.sales-message-too-long:Write at most 2,000 characters.`,
};

/**
 * Function modelOf
 *
 * @description
 * The fields of a request as typed.
 *
 * @param {SalesRequest} request - The request.
 * @returns {SalesModel} The fields.
 */
function modelOf(request: SalesRequest): SalesModel {
  return {
    teamSize: request.teamSize === null ? '' : String(request.teamSize),
    contactEmail: request.contactEmail,
    message: request.message,
  };
}

/**
 * Function focusFirstError
 *
 * @description
 * Focuses the first invalid field.
 *
 * @template T
 * @param {FieldTree<T>} fields - The form.
 */
function focusFirstError<T>(fields: FieldTree<T>): void {
  const first: ValidationError.WithFieldTree | undefined = fields().errorSummary().at(0);
  first?.fieldTree().focusBoundControl();
}

/**
 * Component SalesRequestDialog
 *
 * @description
 * `Contact the sales team` on the Enterprise card (`Organisation.dc.html` line 1901, which sends
 * the request in one click): the dialog offers the optional members of
 * `BillingSalesRequestSubmission`, the team size, the address to answer (the account's verified
 * address when empty) and a message, so an empty form sends the mockup's one-click request.
 * Each field shows its error after touch or submit; an invalid submit focuses the first invalid
 * field. Billing's refusals show on their field: `refused` (from `400 request.invalid`) and
 * `emailRequired` (`409 billing.contact-email-required`), until the field changes.
 *
 * While a request of unknown outcome is `kept`, the form shows it, locked: `Try again` sends the
 * same request (`retried`), and changing it needs the explicit `Discard and send a new request`
 * (`discarded`), after which the fields unlock with its values and the next send takes a new key.
 *
 * Presentational: `Send the request` emits the request; the page closes the dialog once Billing
 * answered.
 */
@Component({
  selector: 'cw-sales-request-dialog',
  imports: [
    CwButton,
    CwDialog,
    CwDialogClose,
    CwDialogDescription,
    CwDialogFooter,
    CwDialogHeader,
    CwDialogTitle,
    CwInput,
    CwTextarea,
    FormField,
    NgIcon,
  ],
  templateUrl: './sales-request-dialog.component.html',
})
export class SalesRequestDialog {
  // #region Properties
  /**
   * Property open
   *
   * @description
   * Whether the dialog is open.
   *
   * @type {ModelSignal<boolean>}
   * @readonly
   */
  public readonly open: ModelSignal<boolean> = model<boolean>(false);

  /**
   * Property pending
   *
   * @description
   * Whether the request waits for Billing.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly pending: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property refused
   *
   * @description
   * Fields Billing refused.
   *
   * @type {InputSignal<readonly SalesRequestField[]>}
   * @readonly
   */
  public readonly refused: InputSignal<readonly SalesRequestField[]> = input<
    readonly SalesRequestField[]
  >([]);

  /**
   * Property emailRequired
   *
   * @description
   * Whether Billing needs an address to answer.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly emailRequired: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property kept
   *
   * @description
   * The request whose answer was lost, which locks the form, or null.
   *
   * @type {InputSignal<SalesRequest | null>}
   * @readonly
   */
  public readonly kept: InputSignal<SalesRequest | null> = input<SalesRequest | null>(null);

  /**
   * Property retried
   *
   * @description
   * Emitted by `Try again` while a request is kept.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly retried: OutputEmitterRef<void> = output();

  /**
   * Property discarded
   *
   * @description
   * Emitted by `Discard and send a new request`.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly discarded: OutputEmitterRef<void> = output();

  /**
   * Property submitted
   *
   * @description
   * Emitted with the request to send.
   *
   * @type {OutputEmitterRef<SalesRequest>}
   * @readonly
   */
  public readonly submitted: OutputEmitterRef<SalesRequest> = output<SalesRequest>();

  /**
   * Property refusedShown
   *
   * @description
   * Billing's refusals still shown: a field's refusal ends once it changes.
   *
   * @type {WritableSignal<readonly SalesRequestField[]>}
   * @readonly
   */
  private readonly refusedShown: WritableSignal<readonly SalesRequestField[]> = linkedSignal<
    readonly SalesRequestField[]
  >((): readonly SalesRequestField[] => [
    ...this.refused(),
    ...(this.emailRequired() ? (['contactEmail'] as const) : []),
  ]);

  /**
   * Property model
   *
   * @description
   * The fields as typed.
   *
   * @type {WritableSignal<SalesModel>}
   * @readonly
   */
  protected readonly model: WritableSignal<SalesModel> = signal<SalesModel>({
    teamSize: '',
    contactEmail: '',
    message: '',
  });

  /**
   * Property salesForm
   *
   * @description
   * The form: every field optional, the team size a whole number from 1 to 1,000,000, the address
   * plausible and at most 254 characters, the message at most 2,000.
   *
   * @type {FieldTree<SalesModel>}
   * @readonly
   */
  protected readonly salesForm: FieldTree<SalesModel> = form(this.model, (path) => {
    disabled(path, { when: (): boolean => this.pending() || this.kept() !== null });
    validate(path.teamSize, (context: FieldContext<string>) => {
      const text: string = context.value().trim();
      if (this.refusedShown().includes('teamSize')) {
        return { kind: 'refused', message: REFUSED_MESSAGES.teamSize };
      }
      if (text === '') return undefined;
      const size: number = Number(text);
      return /^\d+$/u.test(text) && size >= 1 && size <= TEAM_SIZE_MAX
        ? undefined
        : { kind: 'range', message: REFUSED_MESSAGES.teamSize };
    });
    validate(path.contactEmail, (context: FieldContext<string>) => {
      const text: string = context.value().trim();
      if (this.emailRequired() && this.refusedShown().includes('contactEmail') && text === '') {
        return {
          kind: 'required',
          message: $localize`:@@organization.billing.sales-email-required:Enter the address the sales team should answer: your account has no verified address.`,
        };
      }
      if (this.refusedShown().includes('contactEmail')) {
        return { kind: 'refused', message: REFUSED_MESSAGES.contactEmail };
      }
      if (text === '') return undefined;
      return text.length <= 254 && EMAIL_PATTERN.test(text)
        ? undefined
        : { kind: 'email', message: REFUSED_MESSAGES.contactEmail };
    });
    validate(path.message, (context: FieldContext<string>) =>
      this.refusedShown().includes('message') || context.value().trim().length > 2000
        ? { kind: 'length', message: REFUSED_MESSAGES.message }
        : undefined,
    );
  });

  /**
   * Property teamSizeError
   *
   * @description
   * The team size's error once touched, or null.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly teamSizeError: Signal<string | null> = computed((): string | null =>
    this.salesForm.teamSize().touched()
      ? (this.salesForm.teamSize().errors()[0]?.message ?? null)
      : null,
  );

  /**
   * Property emailError
   *
   * @description
   * The address's error once touched, or null.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly emailError: Signal<string | null> = computed((): string | null =>
    this.salesForm.contactEmail().touched() || this.refusedShown().includes('contactEmail')
      ? (this.salesForm.contactEmail().errors()[0]?.message ?? null)
      : null,
  );

  /**
   * Property messageError
   *
   * @description
   * The message's error once touched, or null.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly messageError: Signal<string | null> = computed((): string | null =>
    this.salesForm.message().touched()
      ? (this.salesForm.message().errors()[0]?.message ?? null)
      : null,
  );
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Empties the form at each open and ends a field's refusal once it changes.
   *
   * @constructor
   */
  public constructor() {
    effect((): void => {
      if (!this.open()) return;
      untracked((): void => {
        const kept: SalesRequest | null = this.kept();
        this.model.set(
          kept === null ? { teamSize: '', contactEmail: '', message: '' } : modelOf(kept),
        );
        this.refusedShown.set([]);
        this.salesForm().reset();
      });
    });
    effect((): void => {
      const kept: SalesRequest | null = this.kept();
      if (kept === null) return;
      untracked((): void => {
        this.model.set(modelOf(kept));
      });
    });
    let typed: SalesModel | null = null;
    effect((): void => {
      const current: SalesModel = this.model();
      untracked((): void => {
        if (typed !== null) {
          const changed: readonly SalesRequestField[] = (
            ['teamSize', 'contactEmail', 'message'] as const
          ).filter((field: SalesRequestField): boolean => typed?.[field] !== current[field]);
          if (changed.length > 0) {
            this.refusedShown.update(
              (fields: readonly SalesRequestField[]): readonly SalesRequestField[] =>
                fields.filter((field: SalesRequestField): boolean => !changed.includes(field)),
            );
          }
        }
        typed = current;
      });
    });
  }
  // #endregion

  // #region Methods
  /**
   * Method send
   *
   * @description
   * Emits the request once the form is valid, else focuses the first invalid field.
   *
   * @param {Event} event - The form's submit event.
   * @returns {Promise<void>} Resolves once handled.
   */
  protected async send(event: Event): Promise<void> {
    event.preventDefault();
    if (this.pending()) return;
    if (this.kept() !== null) {
      this.retried.emit();
      return;
    }
    await submit(this.salesForm, {
      action: (): Promise<void> => {
        const { teamSize, contactEmail, message }: SalesModel = this.model();
        this.submitted.emit({
          teamSize: teamSize.trim() === '' ? null : Number(teamSize.trim()),
          contactEmail: contactEmail.trim(),
          message: message.trim(),
        });
        return Promise.resolve();
      },
      onInvalid: (fields: FieldTree<SalesModel>): void => {
        focusFirstError(fields);
      },
    });
  }
  // #endregion
}
