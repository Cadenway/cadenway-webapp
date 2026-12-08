import {
  Component,
  computed,
  effect,
  input,
  linkedSignal,
  type InputSignal,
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
import { CwInput } from '@cadenway/ui/components/input';
import {
  CwDialog,
  CwDialogClose,
  CwDialogDescription,
  CwDialogFooter,
  CwDialogHeader,
  CwDialogTitle,
} from '@cadenway/ui/components/dialog';
import { CwSelect, CwSelectOption } from '@cadenway/ui/components/select';
import { NgIcon } from '@ng-icons/core';

import type { AssignableMemberRole } from '../../../models/member/member.interface';
import { memberRoleLabel } from '../../../models/member/member-role-label.util';
import { takesSingular } from '../../../models/member/plural-form.util';

/**
 * Constant EMAIL_PATTERN
 *
 * @description
 * A valid address as the contract checks it: the pattern of zod 4's `email()`, which
 * `@cadenway/contracts` applies to `InvitationBatch.emails` (`validators/public/members.js`).
 *
 * @type {RegExp}
 */
const EMAIL_PATTERN: RegExp =
  /^(?:[A-Za-z0-9_'+-]+\.)*[A-Za-z0-9_'+-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9-]*\.)+[A-Za-z]{2,}$/u;

/**
 * Constant EMAIL_MAX_LENGTH
 *
 * @description
 * Longest address the contract accepts (`Email`, 254 characters).
 *
 * @type {number}
 */
const EMAIL_MAX_LENGTH: number = 254;

/**
 * Constant MAX_ADDRESSES
 *
 * @description
 * Addresses one batch may invite (`InvitationBatch.emails`, 1 to 50).
 *
 * @type {number}
 */
const MAX_ADDRESSES: number = 50;

/**
 * Interface InviteModel
 *
 * @description
 * The fields of the invite form.
 */
interface InviteModel {
  // #region Properties
  /**
   * Property emails
   *
   * @description
   * Addresses as typed, separated by spaces, commas, semicolons or line breaks.
   *
   * @type {string}
   */
  emails: string;

  /**
   * Property role
   *
   * @description
   * Role of every address.
   *
   * @type {AssignableMemberRole}
   */
  role: AssignableMemberRole;
  // #endregion
}

/**
 * Interface ParsedAddresses
 *
 * @description
 * The typed addresses, split and checked.
 */
interface ParsedAddresses {
  // #region Properties
  /**
   * Property valid
   *
   * @description
   * Valid addresses, each once (compared without regard to case), in the order typed.
   *
   * @type {readonly string[]}
   * @readonly
   */
  readonly valid: readonly string[];

  /**
   * Property invalid
   *
   * @description
   * Parts that are not a valid address.
   *
   * @type {readonly string[]}
   * @readonly
   */
  readonly invalid: readonly string[];
  // #endregion
}

/**
 * Interface InviteRequest
 *
 * @description
 * What the dialog submits.
 */
export interface InviteRequest {
  // #region Properties
  /**
   * Property emails
   *
   * @description
   * Distinct valid addresses, 1 to 50.
   *
   * @type {readonly string[]}
   * @readonly
   */
  readonly emails: readonly string[];

  /**
   * Property role
   *
   * @description
   * Role of every address.
   *
   * @type {AssignableMemberRole}
   * @readonly
   */
  readonly role: AssignableMemberRole;
  // #endregion
}

/**
 * Interface RoleOption
 *
 * @description
 * A choice of the `Role` select.
 */
interface RoleOption {
  // #region Properties
  /**
   * Property value
   *
   * @description
   * The role.
   *
   * @type {AssignableMemberRole}
   * @readonly
   */
  readonly value: AssignableMemberRole;

  /**
   * Property label
   *
   * @description
   * The role name.
   *
   * @type {string}
   * @readonly
   */
  readonly label: string;

  /**
   * Property description
   *
   * @description
   * What the role gives access to.
   *
   * @type {string}
   * @readonly
   */
  readonly description: string;
  // #endregion
}

/**
 * Function parseAddresses
 *
 * @description
 * Splits what is typed on spaces, commas and semicolons, as the contract asks, and sorts the
 * addresses the contract accepts (zod's `email()`, at most 254 characters) from the rest.
 *
 * @param {string} text - The typed text.
 * @returns {ParsedAddresses} The addresses.
 */
export function parseAddresses(text: string): ParsedAddresses {
  const valid: string[] = [];
  const invalid: string[] = [];
  const seen: Set<string> = new Set<string>();
  for (const part of text.split(/[\s,;]+/u)) {
    if (part === '') continue;
    if (part.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(part)) {
      invalid.push(part);
      continue;
    }
    const key: string = part.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    valid.push(part);
  }
  return { valid, invalid };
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
 * Component InviteDialog
 *
 * @description
 * The dialog `Invite members` (`Organisation.dc.html` lines 661-670, logic lines 1874-1886):
 * `<n> seats available on the <plan> plan.` when the seats are known (an owner's), the
 * `Email addresses` input and a removable list with the count of valid addresses under it (`Add each address with
 * Enter or Add, or paste a list.`, where the mockup's textarea said to separate them with a comma or a line break, then `<n> valid addresses ·` and the seats left, `guests do not
 * take a seat`, or the shortage), the `Role` select (`Member`, `Administrator`, `Guest`, each with
 * what it gives) and `Cancel` / `Invite`. `Invite` stays enabled: an invalid submit shows the error
 * (no address, an invalid or refused one, more than 50, or more members than free seats) and
 * focuses the field. While `pending` the dialog cannot be closed, its fields are disabled and
 * `Invite` shows its spinner.
 * The form starts empty, as a member, each time the dialog opens, and the addresses the page
 * `kept` to send again replace the typed ones. Presentational: a valid submit emits `submitted`;
 * the page sends it and closes the dialog on success.
 */
@Component({
  selector: 'cw-invite-dialog',
  imports: [
    CwButton,
    CwDialog,
    CwDialogClose,
    CwDialogDescription,
    CwDialogFooter,
    CwDialogHeader,
    CwDialogTitle,
    CwInput,
    CwSelect,
    CwSelectOption,
    FormField,
    NgIcon,
  ],
  templateUrl: './invite-dialog.component.html',
})
export class InviteDialog {
  // #region Properties
  /**
   * Property open
   *
   * @description
   * Whether the dialog is open, `[(open)]`.
   *
   * @type {ModelSignal<boolean>}
   * @readonly
   */
  public readonly open: ModelSignal<boolean> = model<boolean>(false);

  /**
   * Property seatsFree
   *
   * @description
   * Seats left on the plan; null when the person may not read them (anyone but the owner).
   *
   * @type {InputSignal<number | null>}
   * @readonly
   */
  public readonly seatsFree: InputSignal<number | null> = input<number | null>(null);

  /**
   * Property planName
   *
   * @description
   * Name of the plan (`Team`), for the seats line.
   *
   * @type {InputSignal<string | null>}
   * @readonly
   */
  public readonly planName: InputSignal<string | null> = input<string | null>(null);

  /**
   * Property pending
   *
   * @description
   * Whether the invitations are being sent.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly pending: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property refused
   *
   * @description
   * Addresses the API refused as invalid on the last submit; the field names them while they stay.
   *
   * @type {InputSignal<readonly string[]>}
   * @readonly
   */
  public readonly refused: InputSignal<readonly string[]> = input<readonly string[]>([]);

  /**
   * Property kept
   *
   * @description
   * Addresses left to send again after the last submit; a new non-empty list replaces the typed
   * addresses, keeping the role, so `Invite` sends only them.
   *
   * @type {InputSignal<readonly string[]>}
   * @readonly
   */
  public readonly kept: InputSignal<readonly string[]> = input<readonly string[]>([]);

  /**
   * Property roleLocked
   *
   * @description
   * Whether a batch of unknown outcome was sent from this dialog: any of its addresses may already
   * be invited with the role sent, and a second send of one answers `already-invited` without
   * changing that role, so the role stays fixed, whatever the field holds, until the page closes
   * the dialog.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly roleLocked: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property submitted
   *
   * @description
   * Emits the addresses and the role of a valid submit.
   *
   * @type {OutputEmitterRef<InviteRequest>}
   * @readonly
   */
  public readonly submitted: OutputEmitterRef<InviteRequest> = output<InviteRequest>();

  /**
   * Property roles
   *
   * @description
   * Choices of the `Role` select (`Organisation.dc.html` line 886).
   *
   * @type {readonly RoleOption[]}
   * @readonly
   */
  protected readonly roles: readonly RoleOption[] = [
    {
      value: 'member',
      label: memberRoleLabel('member'),
      description: $localize`:@@organization.members.invite-role-member-description:Access to the shared spaces`,
    },
    {
      value: 'admin',
      label: memberRoleLabel('admin'),
      description: $localize`:@@organization.members.invite-role-admin-description:Manages members and settings`,
    },
    {
      value: 'guest',
      label: memberRoleLabel('guest'),
      description: $localize`:@@organization.members.invite-role-guest-description:Access to specific lists, free`,
    },
  ];

  /**
   * Property refusedShown
   *
   * @description
   * The refused addresses the field names: those of `refused`, until the addresses change or the
   * dialog opens again.
   *
   * @type {WritableSignal<readonly string[]>}
   * @readonly
   */
  protected readonly refusedShown: WritableSignal<readonly string[]> = linkedSignal<
    readonly string[]
  >((): readonly string[] => this.refused());

  /**
   * Property model
   *
   * @description
   * Values of the form.
   *
   * @type {WritableSignal<InviteModel>}
   * @readonly
   */
  protected readonly model: WritableSignal<InviteModel> = signal<InviteModel>({
    emails: '',
    role: 'member',
  });

  /**
   * Property addresses
   *
   * @description
   * Addresses added to this draft, in their original order.
   *
   * @type {WritableSignal<readonly string[]>}
   * @readonly
   */
  protected readonly addresses: WritableSignal<readonly string[]> = signal<readonly string[]>([]);

  /**
   * Property parsed
   *
   * @description
   * The typed addresses, split and checked.
   *
   * @type {Signal<ParsedAddresses>}
   * @readonly
   */
  protected readonly parsed: Signal<ParsedAddresses> = computed((): ParsedAddresses =>
    parseAddresses([...this.addresses(), this.model().emails].join(', ')),
  );

  /**
   * Property suggestion
   *
   * @description
   * An unfinished address completed using a domain already added to this draft.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly suggestion: Signal<string | null> = computed((): string | null => {
    const text: string = this.model().emails.trim();
    const separator: number = text.lastIndexOf('@');
    if (separator <= 0 || parseAddresses(text).invalid.length === 0 || /[\s,;]/u.test(text)) {
      return null;
    }
    for (const address of this.addresses()) {
      const candidate: string = text.slice(0, separator) + address.slice(address.lastIndexOf('@'));
      if (
        candidate.toLowerCase().startsWith(text.toLowerCase()) &&
        parseAddresses(candidate).valid.length === 1 &&
        !this.addresses().some(
          (email: string): boolean => email.toLowerCase() === candidate.toLowerCase(),
        )
      ) {
        return candidate;
      }
    }
    return null;
  });

  /**
   * Property inviteForm
   *
   * @description
   * The form: the addresses must hold at least one valid address (the contract's e-mail check, 254
   * characters at most), no invalid or refused one, at most 50, and, when the seats are known, no
   * more members or administrators than free seats. Both fields are disabled while `pending`, so
   * the addresses `kept` after the answer are those of the submitted form, with its role, and no
   * edit made meanwhile is lost.
   *
   * @type {FieldTree<InviteModel>}
   * @readonly
   */
  protected readonly inviteForm: FieldTree<InviteModel> = form(this.model, (path) => {
    disabled(path, { when: (): boolean => this.pending() });
    disabled(path.role, { when: (): boolean => this.roleLocked() });
    validate(path.emails, (context: FieldContext<string>) => {
      const { valid, invalid }: ParsedAddresses = parseAddresses(
        [...this.addresses(), context.value()].join(', '),
      );
      const refused: ReadonlySet<string> = new Set<string>(
        this.refusedShown().map((email: string): string => email.toLowerCase()),
      );
      const wrong: readonly string[] = [
        ...invalid,
        ...valid.filter((email: string): boolean => refused.has(email.toLowerCase())),
      ];
      if (wrong.length > 0) {
        const list: string = wrong.join(', ');
        return {
          kind: 'incomplete',
          message: $localize`:@@organization.members.invite-invalid:Check these addresses: ${list}:list:.`,
        };
      }
      if (valid.length === 0) {
        return {
          kind: 'required',
          message: $localize`:@@organization.members.invite-required:Enter at least one email address.`,
        };
      }
      if (valid.length > MAX_ADDRESSES) {
        return {
          kind: 'too-many',
          message: $localize`:@@organization.members.invite-too-many:Invite at most 50 addresses at a time.`,
        };
      }
      const free: number | null = this.seatsFree();
      if (free !== null && this.model().role !== 'guest' && valid.length > free) {
        return {
          kind: 'seats',
          message: $localize`:@@organization.members.invite-no-seats:Not enough free seats: add some from Billing.`,
        };
      }
      return undefined;
    });
  });

  /**
   * Property seatsLine
   *
   * @description
   * `<n> seats available on the <plan> plan.`; null when the seats are not known.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly seatsLine: Signal<string | null> = computed((): string | null => {
    const free: number | null = this.seatsFree();
    const plan: string | null = this.planName();
    if (free === null || plan === null) return null;
    return takesSingular(free)
      ? $localize`:@@organization.members.invite-seats-one:${free}:count: seat available on the ${plan}:plan: plan.`
      : $localize`:@@organization.members.invite-seats:${free}:count: seats available on the ${plan}:plan: plan.`;
  });

  /**
   * Property hint
   *
   * @description
   * The line under the addresses (`Organisation.dc.html` lines 1878-1881): how to add them,
   * or the valid count followed by what the seats allow when they are known.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly hint: Signal<string> = computed((): string => {
    const count: number = this.parsed().valid.length;
    if (count === 0) {
      return $localize`:@@organization.members.invite-hint:Add each address with Enter or Add, or paste a list.`;
    }
    const valid: string = takesSingular(count)
      ? $localize`:@@organization.members.invite-valid-one:${count}:count: valid address`
      : $localize`:@@organization.members.invite-valid:${count}:count: valid addresses`;
    if (this.model().role === 'guest') {
      const guests: string = $localize`:@@organization.members.invite-guests-free:guests do not take a seat`;
      return `${valid} · ${guests}`;
    }
    const free: number | null = this.seatsFree();
    if (free === null) return valid;
    if (count > free) {
      const only: string = takesSingular(free)
        ? $localize`:@@organization.members.invite-only-one:only ${free}:count: free seat: add some from Billing`
        : $localize`:@@organization.members.invite-only:only ${free}:count: free seats: add some from Billing`;
      return `${valid} · ${only}`;
    }
    const left: number = free - count;
    const after: string = takesSingular(left)
      ? $localize`:@@organization.members.invite-left-one:${left}:count: seat left afterwards`
      : $localize`:@@organization.members.invite-left:${left}:count: seats left afterwards`;
    return `${valid} · ${after}`;
  });

  /**
   * Property error
   *
   * @description
   * Message of the addresses field once touched or submitted; null otherwise.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly error: Signal<string | null> = computed((): string | null =>
    this.inviteForm.emails().touched()
      ? (this.inviteForm.emails().errors()[0]?.message ?? null)
      : null,
  );
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Empties the form, as a member, each time the dialog opens, replaces the addresses with the
   * kept ones whenever the page hands a new list, and forgets the refused addresses when it opens
   * and whenever the addresses change.
   *
   * @constructor
   */
  public constructor() {
    effect((): void => {
      if (!this.open()) return;
      untracked((): void => {
        this.model.set({ emails: '', role: 'member' });
        this.addresses.set([]);
        this.refusedShown.set([]);
        this.inviteForm().reset();
      });
    });
    effect((): void => {
      const kept: readonly string[] = this.kept();
      if (kept.length === 0) return;
      untracked((): void => {
        this.addresses.set(kept);
        this.model.update((model: InviteModel): InviteModel => ({ ...model, emails: '' }));
      });
    });
  }
  // #endregion

  // #region Methods
  /**
   * Method addAddresses
   *
   * @description
   * Adds valid typed addresses to the draft, leaving invalid text in the field for correction.
   */
  protected addAddresses(): void {
    if (this.pending()) return;
    const entered: ParsedAddresses = parseAddresses(this.model().emails);
    if (entered.invalid.length > 0) {
      this.inviteForm.emails().markAsTouched();
      this.inviteForm.emails().focusBoundControl();
      return;
    }
    this.addresses.set(this.parsed().valid);
    this.model.update((model: InviteModel): InviteModel => ({ ...model, emails: '' }));
    this.inviteForm.emails().focusBoundControl();
  }

  /**
   * Method addOnEnter
   *
   * @description
   * Adds the field's addresses without submitting the invitation batch.
   *
   * @param {Event} event - The keyboard event.
   */
  protected addOnEnter(event: Event): void {
    if (event instanceof KeyboardEvent && event.isComposing) return;
    event.preventDefault();
    const suggestion: string | null = this.suggestion();
    if (suggestion === null) this.addAddresses();
    else this.completeAddress(suggestion);
  }

  /**
   * Method completeAddress
   *
   * @description
   * Completes the input with a suggested address for confirmation.
   *
   * @param {string} address - The suggested address.
   */
  protected completeAddress(address: string): void {
    this.model.update((model: InviteModel): InviteModel => ({ ...model, emails: address }));
    this.inviteForm.emails().focusBoundControl();
  }

  /**
   * Method pasteAddresses
   *
   * @description
   * Preserves multiline email lists pasted into the single-line field.
   *
   * @param {ClipboardEvent} event - The paste event.
   */
  protected pasteAddresses(event: ClipboardEvent): void {
    const text: string = event.clipboardData?.getData('text/plain') ?? '';
    const field: EventTarget | null = event.currentTarget;
    if (!(field instanceof HTMLInputElement) || !/[\r\n]/u.test(text)) return;
    event.preventDefault();
    this.refusedShown.set([]);
    field.setRangeText(
      text.replace(/[\r\n]+/gu, ', '),
      field.selectionStart ?? field.value.length,
      field.selectionEnd ?? field.value.length,
      'end',
    );
    this.model.update((model: InviteModel): InviteModel => ({ ...model, emails: field.value }));
  }

  /**
   * Method removeAddress
   *
   * @description
   * Removes an added address and returns focus to the input.
   *
   * @param {string} address - The address to remove.
   */
  protected removeAddress(address: string): void {
    this.addresses.update((addresses: readonly string[]): readonly string[] =>
      addresses.filter((email: string): boolean => email !== address),
    );
    this.refusedShown.set([]);
    this.inviteForm.emails().focusBoundControl();
  }

  /**
   * Method removeAddressLabel
   *
   * @description
   * Names the remove action for an address.
   *
   * @param {string} address - The address to remove.
   * @returns {string} The accessible action name.
   */
  protected removeAddressLabel(address: string): string {
    return $localize`:@@organization.members.invite-remove:Remove ${address}:email:`;
  }

  /**
   * Method send
   *
   * @description
   * Emits a valid submit, or shows the error and focuses the field.
   *
   * @param {Event} event - The form submission.
   * @returns {Promise<void>} Resolves once checked.
   */
  protected async send(event: Event): Promise<void> {
    event.preventDefault();
    if (this.pending()) return;
    await submit(this.inviteForm, {
      action: (): Promise<void> => {
        this.submitted.emit({ emails: this.parsed().valid, role: this.model().role });
        return Promise.resolve();
      },
      onInvalid: (fields: FieldTree<InviteModel>): void => {
        focusFirstError(fields);
      },
    });
  }
  // #endregion
}
