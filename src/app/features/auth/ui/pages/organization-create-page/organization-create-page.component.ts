import { DOCUMENT, formatNumber } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  inject,
  Injector,
  input,
  type InputSignal,
  LOCALE_ID,
  type Signal,
  signal,
  viewChild,
  type WritableSignal,
} from '@angular/core';
import {
  disabled,
  type FieldContext,
  type FieldTree,
  form,
  FormField,
  required,
  submit,
  validate,
  type ValidationError,
} from '@angular/forms/signals';
import { Router, RouterLink, UrlTree } from '@angular/router';
import {
  CreateOrganizationBody,
  createOrganizationBodyInviteEmailsMax,
  createOrganizationBodyNameMax,
} from '@cadenway/contracts/validators/public/organizations';
import { CwAlert, CwAlertDescription } from '@cadenway/ui/components/alert';
import { CwBadge } from '@cadenway/ui/components/badge';
import { CwButton } from '@cadenway/ui/components/button';
import { CwCard } from '@cadenway/ui/components/card';
import { CwInput } from '@cadenway/ui/components/input';
import { CwRadioGroup, CwRadioGroupItem } from '@cadenway/ui/components/radio-group';
import { CwSelect, CwSelectOption } from '@cadenway/ui/components/select';
import { CwStep, CwStepper, provideCwStepperLabels } from '@cadenway/ui/components/stepper';
import { NgIcon } from '@ng-icons/core';

import { initialsOf } from '@shared/initials';

import type { PrimaryUse, TeamSize } from '../../../models/organization/organization.interface';
import { AuthStorageService } from '../../../services/auth-storage/auth-storage.service';
import { AuthFlowStore } from '../../../state/auth-flow/auth-flow.store';
import type { OrganizationCreationBody } from '../../../models/organization-creation/organization-creation.interface';
import {
  type CreationResult,
  OrganizationCreateStore,
  type ShownRecovery,
} from '../../../state/organization-create/organization-create.store';
import {
  createdOrganizationState,
  readStoredCreatedOrganization,
  creationOutcomeState,
  storedCreatedOrganization,
  storedLostLogo,
  type UnresolvedCreation,
} from '../../../utils/created-organization/created-organization.util';
import { serverError } from '../../../utils/form-focus/form-focus.util';
import { slugFromName } from '../../../utils/slug/slug.util';

/**
 * Constant MAX_LOGO_BYTES
 *
 * @description
 * Largest logo the gateway accepts: 5 MiB.
 *
 * @type {number}
 */
const MAX_LOGO_BYTES: number = 5 * 1024 * 1024;

/**
 * Constant LOGO_TYPES
 *
 * @description
 * Logo formats the gateway accepts.
 *
 * @type {readonly string[]}
 */
const LOGO_TYPES: readonly string[] = ['image/png', 'image/svg+xml'];

/**
 * Type CreationStep
 *
 * @description
 * The organization, team and invitation steps, in order.
 *
 * @type {0 | 1 | 2}
 */
type CreationStep = 0 | 1 | 2;

/**
 * Type FormProblem
 *
 * @description
 * A refusal shown above the form rather than on a field: `unavailable` for any failure without
 * its own wording, `clock` for `422 idempotency.key-expired` on the first sending of a key (the
 * device clock is wrong, nothing was created), `creation-limit` for
 * `429 organization.keyed-creation-limit-reached` on a first sending (nothing was created),
 * `storage` when the tab's storage could not keep the pending creation, which was then not sent.
 *
 * @type {'unavailable' | 'clock' | 'creation-limit' | 'storage'}
 */
type FormProblem = 'unavailable' | 'clock' | 'creation-limit' | 'storage';

/**
 * Function isInviteAddress
 *
 * @description
 * Checks an address against the creation contract, including its length limit.
 *
 * @param {string} address - The trimmed address.
 * @returns {boolean} Whether the gateway accepts the address format.
 */
function isInviteAddress(address: string): boolean {
  return CreateOrganizationBody.shape.inviteEmails.unwrap().element.safeParse(address).success;
}

/**
 * Function splitAddresses
 *
 * @description
 * Reads both a single address and a pasted list of addresses.
 *
 * @param {string} text - The invitation field.
 * @returns {string[]} Addresses in the input order.
 */
function splitAddresses(text: string): string[] {
  return text.split(/[\s,;]+/u).filter((address: string) => address !== '');
}

/**
 * Interface InviteModel
 *
 * @description
 * The address being entered before it is added to the invitations.
 */
interface InviteModel {
  // #region Properties
  /**
   * Property email
   *
   * @description
   * The current invitation input.
   *
   * @type {string}
   */
  email: string;
  // #endregion
}

/**
 * Interface CreateModel
 *
 * @description
 * Values of the creation form.
 */
interface CreateModel {
  // #region Properties
  /**
   * Property name
   *
   * @description
   * Organization name.
   *
   * @type {string}
   */
  name: string;

  /**
   * Property teamSize
   *
   * @description
   * Team size.
   *
   * @type {TeamSize}
   */
  teamSize: TeamSize;

  /**
   * Property primaryUse
   *
   * @description
   * Main use.
   *
   * @type {PrimaryUse}
   */
  primaryUse: PrimaryUse;
  // #endregion
}

/**
 * Component OrganizationCreatePage
 *
 * @description
 * Organization creation of `Organisations.dc.html` (`/organizations/new`): logo, name with the
 * generated address preview `app.<domain>/<slug>`, team size, main use and invitations across
 * three steps. The
 * gateway's address refusals (`organization.slug-invalid`, `organization.slug-reserved`,
 * `organization.slug-taken`) show on the name. Once created, the session moves to the new
 * organization, its logo is uploaded, and `/<slug>?onboarding=start` opens the onboarding
 * assistant; when the logo could not be uploaded the address also carries
 * `notice=logo-upload-failed`, added to the query the destination already has, which the home
 * screen explains. When the organization was created but the session could not move to it,
 * `/organizations` opens with the created organization in the navigation state, so the chooser
 * offers it instead of sending the person back here; the tab also keeps it, and its lost logo,
 * for the signed-in account (`AuthStorageService`), so a reload or a later visit of the chooser
 * still offers it. A creation is keyed (`OrganizationCreateStore`): while it waits to be sent
 * again the page says why, and a creation the tab keeps pending for the signed-in account is
 * shown again on the last step and resumed when the page opens. A creation whose outcome cannot
 * be known opens `/organizations` with a notice, so the person checks their organizations before
 * submitting again. While a creation runs, `My organizations` is disabled; while a request is on
 * its way or the header's sign-out runs, the route's `canDeactivate` guard refuses to leave the
 * page.
 */
@Component({
  selector: 'cw-organization-create-page',
  imports: [
    CwAlert,
    CwAlertDescription,
    CwBadge,
    CwButton,
    CwCard,
    CwInput,
    CwRadioGroup,
    CwRadioGroupItem,
    CwSelect,
    CwSelectOption,
    CwStep,
    CwStepper,
    FormField,
    NgIcon,
    RouterLink,
  ],
  providers: [
    provideCwStepperLabels(() => ({
      step: $localize`:@@auth.organization-create.stepper.step:step`,
      done: $localize`:@@auth.organization-create.stepper.done:done`,
      current: $localize`:@@auth.organization-create.stepper.current:current`,
      todo: $localize`:@@auth.organization-create.stepper.todo:to come`,
      error: $localize`:@@auth.organization-create.stepper.error:failed`,
      optional: $localize`:@@auth.organization-create.stepper.optional:(optional)`,
      position: $localize`:@@auth.organization-create.stepper.position:Step`,
      of: $localize`:@@auth.organization-create.stepper.of:of`,
      ariaLabel: $localize`:@@auth.organization-create.stepper.label:Steps`,
    })),
  ],
  templateUrl: './organization-create-page.component.html',
})
export class OrganizationCreatePage {
  // #region Properties
  /**
   * Property first
   *
   * @description
   * The `?first=true` entry used when there is no organization to go back to.
   *
   * @type {InputSignal<string | undefined>}
   * @readonly
   */
  public readonly first: InputSignal<string | undefined> = input<string | undefined>();

  /**
   * Property store
   *
   * @description
   * Creation state.
   *
   * @type {OrganizationCreateStore}
   * @readonly
   */
  protected readonly store: OrganizationCreateStore = inject(OrganizationCreateStore);

  /**
   * Property router
   *
   * @description
   * Opens the new workspace.
   *
   * @type {Router}
   * @readonly
   */
  private readonly router: Router = inject(Router);

  /**
   * Property flow
   *
   * @description
   * Flow state with the session's account, whose pending creation the page shows again.
   *
   * @type {AuthFlowStore}
   * @readonly
   */
  private readonly flow: AuthFlowStore = inject(AuthFlowStore);

  /**
   * Property authStorage
   *
   * @description
   * The tab storage keeping a created organization the session could not move to.
   *
   * @type {AuthStorageService}
   * @readonly
   */
  private readonly authStorage: AuthStorageService = inject(AuthStorageService);

  /**
   * Property destroyRef
   *
   * @description
   * Revokes the logo preview and keeps a late answer from navigating after the page closed.
   *
   * @type {DestroyRef}
   * @readonly
   */
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  /**
   * Property injector
   *
   * @description
   * Render context used to focus the newly opened step.
   *
   * @type {Injector}
   * @readonly
   */
  private readonly injector: Injector = inject(Injector);

  /**
   * Property stepHeading
   *
   * @description
   * The current step heading, focused after moving between steps.
   *
   * @type {Signal<ElementRef<HTMLHeadingElement>>}
   * @readonly
   */
  private readonly stepHeading: Signal<ElementRef<HTMLHeadingElement>> =
    viewChild.required<ElementRef<HTMLHeadingElement>>('stepHeading');

  /**
   * Property step
   *
   * @description
   * The current step of the draft.
   *
   * @type {WritableSignal<CreationStep>}
   * @readonly
   */
  protected readonly step: WritableSignal<CreationStep> = signal(0);

  /**
   * Property steps
   *
   * @description
   * Localized labels of the three steps, in order.
   *
   * @type {readonly [string, string, string]}
   * @readonly
   */
  protected readonly steps: readonly [string, string, string] = [
    $localize`:@@auth.organization-create.step-organization:Organization`,
    $localize`:@@auth.organization-create.step-team:Team`,
    $localize`:@@auth.organization-create.step-invitations:Invitations`,
  ];

  /**
   * Property initials
   *
   * @description
   * The mark of the draft name, shown in the empty logo box (`Aa` while the name is blank).
   *
   * @type {(name: string) => string}
   * @readonly
   */
  protected readonly initials: (name: string) => string = initialsOf;

  /**
   * Property host
   *
   * @description
   * Host of the application, the prefix of the address preview.
   *
   * @type {string}
   * @readonly
   */
  protected readonly host: string = inject(DOCUMENT).location.host;

  /**
   * Property locale
   *
   * @description
   * Locale of the page, for the logo size's decimal separator.
   *
   * @type {string}
   * @readonly
   */
  private readonly locale: string = inject(LOCALE_ID);

  /**
   * Property slugInvalidMessage
   *
   * @description
   * Refusal of an address shorter than 2 characters.
   *
   * @type {string}
   * @readonly
   */
  private readonly slugInvalidMessage: string = $localize`:@@auth.organization-create.slug-invalid:This name gives no valid address: use at least 2 letters or digits.`;

  /**
   * Property placeholderSlug
   *
   * @description
   * Address shown while the name gives none.
   *
   * @type {string}
   * @readonly
   */
  protected readonly placeholderSlug: string = $localize`:@@auth.organization-create.slug-placeholder:your-organization`;

  /**
   * Property model
   *
   * @description
   * Form values.
   *
   * @type {WritableSignal<CreateModel>}
   * @readonly
   */
  protected readonly model: WritableSignal<CreateModel> = signal({
    name: '',
    teamSize: '6-20',
    primaryUse: 'product-engineering',
  });

  /**
   * Property createForm
   *
   * @description
   * Requires a valid trimmed name whose address has at least two characters.
   *
   * @type {FieldTree<CreateModel>}
   * @readonly
   */
  protected readonly createForm: FieldTree<CreateModel> = form(this.model, (path) => {
    required(path.name, {
      message: $localize`:@@auth.organization-create.name-required:Enter the name of the organization.`,
    });
    validate(path.name, (context: FieldContext<string>) => {
      const name: string = context.value().trim();
      if (context.value() !== '' && name === '') {
        return {
          kind: 'required',
          message: $localize`:@@auth.organization-create.name-required:Enter the name of the organization.`,
        };
      }
      if (name.length > createOrganizationBodyNameMax) {
        return {
          kind: 'maxLength',
          message: $localize`:@@auth.organization-create.name-too-long:Use 120 characters at most.`,
        };
      }
      return undefined;
    });
    validate(path.name, (context: FieldContext<string>) =>
      context.value().trim() !== '' && slugFromName(context.value()).length < 2
        ? { kind: 'slug', message: this.slugInvalidMessage }
        : undefined,
    );
  });

  /**
   * Property inviteEmails
   *
   * @description
   * Distinct validated addresses, in the order they were added.
   *
   * @type {WritableSignal<readonly string[]>}
   * @readonly
   */
  protected readonly inviteEmails: WritableSignal<readonly string[]> = signal([]);

  /**
   * Property inviteModel
   *
   * @description
   * The invitation email being typed.
   *
   * @type {WritableSignal<InviteModel>}
   * @readonly
   */
  private readonly inviteModel: WritableSignal<InviteModel> = signal({ email: '' });

  /**
   * Property inviteProblem
   *
   * @description
   * A gateway refusal concerning the invitation list.
   *
   * @type {WritableSignal<string | null>}
   * @readonly
   */
  private readonly inviteProblem: WritableSignal<string | null> = signal(null);

  /**
   * Property inviteForm
   *
   * @description
   * Validates a pending address without requiring an invitation.
   *
   * @type {FieldTree<InviteModel>}
   * @readonly
   */
  protected readonly inviteForm: FieldTree<InviteModel> = form(this.inviteModel, (path) => {
    disabled(path.email, { when: (): boolean => this.store.creating() || this.store.signingOut() });
    validate(path.email, (context: FieldContext<string>) => {
      const addresses: readonly string[] = splitAddresses(context.value());
      if (addresses.length === 0) return undefined;
      if (!addresses.every(isInviteAddress)) {
        return {
          kind: 'email',
          message: $localize`:@@auth.organization-create.invites-invalid:Enter a valid email address.`,
        };
      }
      const additions: readonly string[] = this.newInvites(addresses);
      if (additions.length === 0) {
        return {
          kind: 'duplicate',
          message: $localize`:@@auth.organization-create.invite-duplicate:This email address is already in the list.`,
        };
      }
      if (this.inviteEmails().length + additions.length > createOrganizationBodyInviteEmailsMax) {
        return {
          kind: 'capacity',
          message: $localize`:@@auth.organization-create.invite-maximum:You can add up to ${createOrganizationBodyInviteEmailsMax}:count: email addresses.`,
        };
      }
      return undefined;
    });
  });

  /**
   * Property inviteError
   *
   * @description
   * The refusal to show under the invitation input, if any.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly inviteError: Signal<string | null> = computed(() =>
    this.inviteForm.email().touched()
      ? (this.inviteForm.email().errors()[0]?.message ?? this.inviteProblem())
      : this.inviteProblem(),
  );

  /**
   * Property inviteSuggestion
   *
   * @description
   * Completes an unfinished domain using only addresses already added to this draft.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly inviteSuggestion: Signal<string | null> = computed(() => {
    const email: string = this.inviteModel().email.trim();
    const separator: number = email.lastIndexOf('@');
    if (separator <= 0 || isInviteAddress(email)) return null;

    const prefix: string = email.toLowerCase();
    for (const added of this.inviteEmails()) {
      const suggestion: string = email.slice(0, separator) + added.slice(added.lastIndexOf('@'));
      if (
        suggestion.toLowerCase().startsWith(prefix) &&
        isInviteAddress(suggestion) &&
        !this.hasInvite(suggestion)
      ) {
        return suggestion;
      }
    }
    return null;
  });

  /**
   * Property slug
   *
   * @description
   * Address derived from the name, as the gateway derives it.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly slug: Signal<string> = computed(() => slugFromName(this.model().name));

  /**
   * Property logo
   *
   * @description
   * Chosen logo and its preview URL, or null.
   *
   * @type {WritableSignal<{ readonly file: File; readonly url: string } | null>}
   * @readonly
   */
  protected readonly logo: WritableSignal<{ readonly file: File; readonly url: string } | null> =
    signal(null);

  /**
   * Property logoError
   *
   * @description
   * Whether the last chosen file was refused.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly logoError: WritableSignal<boolean> = signal(false);

  /**
   * Property problem
   *
   * @description
   * The last creation's refusal shown above the form, or null.
   *
   * @type {WritableSignal<FormProblem | null>}
   * @readonly
   */
  protected readonly problem: WritableSignal<FormProblem | null> = signal(null);

  /**
   * Property signInAgain
   *
   * @description
   * Query of the sign-in link shown while a creation waits for its account: the page to come back
   * to, which resumes it.
   *
   * @type {{ readonly next: string }}
   * @readonly
   */
  protected readonly signInAgain: { readonly next: string } = { next: '/organizations/new' };

  /**
   * Property sizes
   *
   * @description
   * Team size choices, in mockup order.
   *
   * @type {readonly { readonly value: TeamSize; readonly label: string; readonly hint: string; readonly icon: string }[]}
   * @readonly
   */
  protected readonly sizes: readonly {
    readonly value: TeamSize;
    readonly label: string;
    readonly hint: string;
    readonly icon: string;
  }[] = [
    {
      value: '1-5',
      label: '1–5',
      hint: $localize`:@@auth.organization-create.size-small:Small team`,
      icon: 'phosphorUserBold',
    },
    {
      value: '6-20',
      label: '6–20',
      hint: $localize`:@@auth.organization-create.size-team:Team`,
      icon: 'phosphorUsersBold',
    },
    {
      value: '21-100',
      label: '21–100',
      hint: $localize`:@@auth.organization-create.size-teams:Several teams`,
      icon: 'phosphorUsersThreeBold',
    },
    {
      value: 'over-100',
      label: '100+',
      hint: $localize`:@@auth.organization-create.size-company:Company`,
      icon: 'phosphorBuildingsBold',
    },
  ];

  /**
   * Property uses
   *
   * @description
   * Main use choices, in mockup order.
   *
   * @type {readonly { readonly value: PrimaryUse; readonly label: string }[]}
   * @readonly
   */
  protected readonly uses: readonly { readonly value: PrimaryUse; readonly label: string }[] = [
    {
      value: 'product-engineering',
      label: $localize`:@@auth.organization-create.use-product:Product and engineering`,
    },
    {
      value: 'agency-client-projects',
      label: $localize`:@@auth.organization-create.use-agency:Agency and client projects`,
    },
    {
      value: 'marketing-content',
      label: $localize`:@@auth.organization-create.use-marketing:Marketing and content`,
    },
    {
      value: 'operations-support',
      label: $localize`:@@auth.organization-create.use-operations:Operations and support`,
    },
    { value: 'other', label: $localize`:@@auth.organization-create.use-other:Other` },
  ];

  /**
   * Property shownOutcomes
   *
   * @description
   * The unresolved creations the page warns about, and the account they belong to: at first those
   * of the signed-in account, then those a submission's admission found for the account the
   * session read confirmed (`recovery`). Shown above the form, they count as seen: the next
   * submission for that account sends its new key.
   *
   * @type {WritableSignal<{ readonly accountId: string | null; readonly outcomes: readonly UnresolvedCreation[] }>}
   * @readonly
   */
  private readonly shownOutcomes: WritableSignal<{
    readonly accountId: string | null;
    readonly outcomes: readonly UnresolvedCreation[];
  }> = signal(
    ((): {
      readonly accountId: string | null;
      readonly outcomes: readonly UnresolvedCreation[];
    } => {
      const accountId: string | null = this.flow.account()?.id ?? null;
      return {
        accountId,
        outcomes: accountId === null ? [] : this.authStorage.creationOutcomes(accountId),
      };
    })(),
  );

  /**
   * Property unresolvedNotices
   *
   * @description
   * For each unresolved creation the page shows (`shownOutcomes`: an unanswered creation ended
   * unknown, a sign-out during it, or a possible duplicate), a warning above the form that links to
   * the chooser, so the person checks their organizations before creating it again. It stays until
   * they dismiss it on the chooser.
   *
   * @type {Signal<readonly { key: string; text: string }[]>}
   * @readonly
   */
  protected readonly unresolvedNotices: Signal<readonly { key: string; text: string }[]> = computed(
    (): readonly { key: string; text: string }[] =>
      this.shownOutcomes().outcomes.map(
        ({ key, name }: UnresolvedCreation): { key: string; text: string } => ({
          key,
          text: $localize`:@@auth.organization-create.unresolved:An earlier attempt to create ${name}:name: may already have created it. Check your organizations before creating it again.`,
        }),
      ),
  );
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Revokes the logo preview with the page. When the tab records an organization the signed-in
   * account created but has not opened yet (a reload after the creation, before the session moved
   * to it), opens the chooser, which offers it, rather than a form that could create it again.
   * Otherwise shows again, on the last step, a creation the tab keeps pending for the signed-in
   * account, then resumes it with its own key and body. When the session could not be read, a
   * submission whose read then names an account with a pending creation shows and resumes that
   * creation rather than sending the draft.
   *
   * @constructor
   */
  public constructor() {
    this.destroyRef.onDestroy(() => {
      this.revokeLogo();
    });
    const accountId: string | null = this.flow.account()?.id ?? null;
    if (accountId !== null && this.createdNotOpened(accountId)) {
      afterNextRender(
        (): void => {
          void this.open('/organizations');
        },
        { injector: this.injector },
      );
      return;
    }
    const pending: OrganizationCreationBody | null = this.store.pendingBody(accountId);
    if (pending !== null) this.showPending(pending);
  }
  // #endregion

  // #region Methods
  /**
   * Method showPending
   *
   * @description
   * Shows a creation the tab keeps pending on the last step, in place of any draft, then resumes
   * it with its own key and body once rendered.
   *
   * @param {OrganizationCreationBody} body - The pending creation's body.
   */
  private showPending(body: OrganizationCreationBody): void {
    this.model.set({
      name: body.name,
      teamSize: body.teamSize,
      primaryUse: body.primaryUse,
    });
    this.inviteEmails.set(body.inviteEmails ?? []);
    this.step.set(2);
    afterNextRender(
      (): void => {
        void this.resume();
      },
      { injector: this.injector },
    );
  }

  /**
   * Method createdNotOpened
   *
   * @description
   * Whether the tab records an organization the account created and has not opened yet.
   *
   * @param {string} accountId - The signed-in account.
   * @returns {boolean} Whether such a record is kept for it.
   */
  private createdNotOpened(accountId: string): boolean {
    const stored: string | null = this.authStorage.createdOrganization(accountId);
    return (
      stored !== null &&
      typeof readStoredCreatedOrganization(stored, accountId, Date.now()) !== 'string'
    );
  }

  /**
   * Method pickLogo
   *
   * @description
   * Keeps a PNG or SVG of at most 5 MiB and previews it; refuses anything else.
   *
   * @param {Event} event - The file input change.
   */
  protected pickLogo(event: Event): void {
    const input: EventTarget | null = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    const file: File | undefined = input.files?.[0];
    if (file === undefined) return;
    if (!LOGO_TYPES.includes(file.type) || file.size > MAX_LOGO_BYTES) {
      this.logoError.set(true);
      input.value = '';
      return;
    }
    this.revokeLogo();
    this.logo.set({ file, url: URL.createObjectURL(file) });
    this.logoError.set(false);
  }

  /**
   * Method removeLogo
   *
   * @description
   * Drops the chosen logo.
   *
   * @param {HTMLInputElement} input - The file input, focused again.
   */
  protected removeLogo(input: HTMLInputElement): void {
    this.revokeLogo();
    this.logo.set(null);
    this.logoError.set(false);
    input.value = '';
    input.focus();
  }

  /**
   * Method logoAlt
   *
   * @description
   * Alternative text of the logo preview.
   *
   * @param {File} file - The logo.
   * @returns {string} The text.
   */
  protected logoAlt(file: File): string {
    return $localize`:@@auth.organization-create.logo-alt:Logo preview: ${file.name}:name:`;
  }

  /**
   * Method logoSize
   *
   * @description
   * Size of the logo for its caption, as `Organisations.dc.html` writes it: bytes below 1 KiB,
   * whole kilobytes below 1 MiB, megabytes with one decimal above, in the page's locale.
   *
   * @param {File} file - The logo.
   * @returns {string} The localized size.
   */
  protected logoSize(file: File): string {
    const bytes: number = file.size;
    if (bytes < 1024) {
      return $localize`:@@auth.organization-create.size-bytes:${bytes}:count: bytes`;
    }
    if (bytes < 1_048_576) {
      const kilobytes: number = Math.round(bytes / 1024);
      return $localize`:@@auth.organization-create.size-kb:${kilobytes}:count: KB`;
    }
    const megabytes: string = formatNumber(bytes / 1_048_576, this.locale, '1.1-1');
    return $localize`:@@auth.organization-create.size-mb:${megabytes}:count: MB`;
  }

  /**
   * Method previousStep
   *
   * @description
   * Returns to the preceding step without changing the draft.
   */
  protected previousStep(): void {
    const step: CreationStep = this.step();
    if (step > 0) this.showStep(step === 2 ? 1 : 0);
  }

  /**
   * Method completeInvite
   *
   * @description
   * Fills the proposed address so it can be checked before being added.
   *
   * @param {string} address - The suggested address.
   */
  protected completeInvite(address: string): void {
    this.inviteModel.set({ email: address });
    this.inviteForm.email().focusBoundControl();
  }

  /**
   * Method addInviteOnEnter
   *
   * @description
   * Lets Enter act on a typed address without submitting the organization.
   *
   * @param {Event} event - The key pressed in the invitation field.
   */
  protected addInviteOnEnter(event: Event): void {
    if (event instanceof KeyboardEvent && event.isComposing) return;
    event.preventDefault();
    const suggestion: string | null = this.inviteSuggestion();
    if (suggestion === null) this.addInvite();
    else this.completeInvite(suggestion);
  }

  /**
   * Method addInvite
   *
   * @description
   * Adds the address to the draft and keeps the field ready for the next one.
   */
  protected addInvite(): void {
    this.commitInvite();
    this.inviteForm.email().focusBoundControl();
  }

  /**
   * Method pasteInvites
   *
   * @description
   * Preserves multiline lists pasted into the single-line input.
   *
   * @param {Event} event - The paste in the invitation field.
   */
  protected pasteInvites(event: Event): void {
    if (!(event instanceof ClipboardEvent)) return;
    const text: string = event.clipboardData?.getData('text/plain') ?? '';
    const field: EventTarget | null = event.currentTarget;
    if (!(field instanceof HTMLInputElement) || !/[\r\n]/u.test(text)) return;
    event.preventDefault();
    field.setRangeText(
      splitAddresses(text).join(', '),
      field.selectionStart ?? field.value.length,
      field.selectionEnd ?? field.value.length,
      'end',
    );
    this.inviteModel.set({ email: field.value });
  }

  /**
   * Method removeInvite
   *
   * @description
   * Removes a pending invitation from the draft.
   *
   * @param {string} address - The address to remove.
   */
  protected removeInvite(address: string): void {
    this.inviteEmails.update((addresses: readonly string[]) =>
      addresses.filter((email: string) => email !== address),
    );
    this.inviteProblem.set(null);
    this.inviteForm.email().focusBoundControl();
  }

  /**
   * Method removeInviteLabel
   *
   * @description
   * Names the remove button after its invitation address.
   *
   * @param {string} email - The address in the draft.
   * @returns {string} The accessible name.
   */
  protected removeInviteLabel(email: string): string {
    return $localize`:@@auth.organization-create.invite-remove:Remove ${email}:email:`;
  }

  /**
   * Method create
   *
   * @description
   * Advances the draft, then creates the organization on the last step only.
   *
   * @param {Event} event - The submit event.
   * @returns {Promise<void>} Resolves once handled.
   */
  protected async create(event: Event): Promise<void> {
    event.preventDefault();
    if (this.store.signingOut() || this.store.creating()) return;
    this.problem.set(null);
    const step: CreationStep = this.step();
    if (step === 0) {
      const name: ReturnType<FieldTree<string>> = this.createForm.name();
      name.markAsTouched();
      if (name.invalid()) name.focusBoundControl();
      else this.showStep(1);
      return;
    }
    if (step === 1) {
      this.showStep(2);
      return;
    }
    if (!this.commitInvite()) return;
    this.inviteProblem.set(null);

    await submit(this.createForm, {
      action: async (fields: FieldTree<CreateModel>) => {
        const value: CreateModel = this.model();
        const result: CreationResult = await this.store.create(
          {
            name: value.name.trim(),
            teamSize: value.teamSize,
            primaryUse: value.primaryUse,
            inviteEmails: this.inviteEmails(),
            logo: this.logo()?.file ?? null,
          },
          this.shownRecovery(),
        );
        return this.settle(result, fields);
      },
      onInvalid: (): void => {
        this.showStep(0, true);
      },
    });
  }

  /**
   * Method resume
   *
   * @description
   * Resumes the creation the tab keeps pending, shown again in the form, and settles it like a
   * submission, so that a refusal lands on its field.
   *
   * @returns {Promise<void>} Resolves once handled.
   */
  private async resume(): Promise<void> {
    await submit(this.createForm, {
      action: async (fields: FieldTree<CreateModel>) => {
        const result: CreationResult | null = await this.store.resume(this.shownRecovery());
        return result === null ? undefined : this.settle(result, fields);
      },
    });
  }

  /**
   * Method settle
   *
   * @description
   * Shows how a creation ended: opens the workspace, hands a created organization the session
   * could not move to over to the chooser for its account, shows and resumes a creation the tab
   * kept pending for the account instead of the draft, keeps one created while another account
   * signed in for its own account (the chooser shows it to that account only) and opens the
   * chooser without a word about it, opens the chooser with a notice when the outcome is not
   * known, opens the chooser or warns above the form when the confirmed account keeps recovery
   * state not shown yet, or shows a refusal on its field or above the form.
   *
   * @param {CreationResult} result - How the creation ended.
   * @param {FieldTree<CreateModel>} fields - The submitted form.
   * @returns {Promise<ValidationError.WithOptionalFieldTree | undefined>} A field error, if any.
   */
  private async settle(
    result: CreationResult,
    fields: FieldTree<CreateModel>,
  ): Promise<ValidationError.WithOptionalFieldTree | undefined> {
    switch (result.kind) {
      case 'opened': {
        const destination: UrlTree = this.router.parseUrl(result.destination);
        // The recovery goes only once the navigation actually landed on the organization (or the
        // chooser), with the pending entry kept when the organization could not be recorded: a
        // page left meanwhile, a navigation refused, or one a guard redirected elsewhere, keeps
        // both, so the chooser offers it or the next visit replays its key. A lost logo stays
        // until the person dismisses it on the chooser.
        let opened: boolean;
        if (result.unresolved !== null) {
          opened = await this.open(result.destination, creationOutcomeState(result.unresolved));
        } else {
          opened = await this.open(
            result.logoFailed && result.destination !== '/organizations'
              ? new UrlTree(
                  destination.root,
                  { ...destination.queryParams, notice: 'logo-upload-failed' },
                  destination.fragment,
                )
              : destination,
          );
        }
        if (opened && this.landedOn(destination)) {
          this.authStorage.keepCreatedOrganization(result.accountId, null);
          if (result.pendingKey !== null) this.authStorage.forgetPendingCreation(result.pendingKey);
        }
        return undefined;
      }
      case 'created-not-opened': {
        const now: number = Date.now();
        this.authStorage.keepCreatedOrganization(
          result.accountId,
          storedCreatedOrganization(result.created, result.accountId, now),
        );
        if (result.logoLost) {
          this.authStorage.keepLostLogo(
            result.accountId,
            result.created.id,
            storedLostLogo(result.created, result.accountId, now),
          );
        }
        await this.open(
          '/organizations',
          createdOrganizationState(result.created, result.accountId, result.logoLost),
        );
        return undefined;
      }
      case 'other-account': {
        const now: number = Date.now();
        this.authStorage.keepCreatedOrganization(
          result.accountId,
          storedCreatedOrganization(result.created, result.accountId, now),
        );
        if (result.logoLost) {
          this.authStorage.keepLostLogo(
            result.accountId,
            result.created.id,
            storedLostLogo(result.created, result.accountId, now),
          );
        }
        await this.open('/organizations');
        return undefined;
      }
      case 'pending':
        this.showPending(result.body);
        return undefined;
      case 'unsaved':
        this.problem.set('storage');
        return undefined;
      case 'uncertain':
        await this.open('/organizations', creationOutcomeState(result.unresolved));
        return undefined;
      case 'recovery':
        // An organization created but not opened is offered by the chooser only; unresolved
        // creations are warned about above the form, which then counts as seen.
        if (result.created) {
          await this.open('/organizations');
          return undefined;
        }
        this.shownOutcomes.set({ accountId: result.accountId, outcomes: result.outcomes });
        return undefined;
      case 'held':
      case 'stopped':
        return undefined;
      case 'refused':
        return this.refuse(result.problem.code, fields);
    }
  }

  /**
   * Method shownRecovery
   *
   * @description
   * What the page shows of an account's recovery state, for the admission of a new key.
   *
   * @returns {ShownRecovery | null} The shown unresolved creations, or null before any account is
   * known.
   */
  private shownRecovery(): ShownRecovery | null {
    const {
      accountId,
      outcomes,
    }: { readonly accountId: string | null; readonly outcomes: readonly UnresolvedCreation[] } =
      this.shownOutcomes();
    return accountId === null
      ? null
      : {
          accountId,
          outcomeKeys: outcomes.map((outcome: UnresolvedCreation): string => outcome.key),
        };
  }

  /**
   * Method refuse
   *
   * @description
   * Shows a refusal of the creation: the address refusals on the name, the invitation allowance on
   * the invitations, the others above the form.
   *
   * @param {string | null} code - The problem code.
   * @param {FieldTree<CreateModel>} fields - The submitted form.
   * @returns {ValidationError.WithOptionalFieldTree | undefined} A field error, if any.
   */
  private refuse(
    code: string | null,
    fields: FieldTree<CreateModel>,
  ): ValidationError.WithOptionalFieldTree | undefined {
    switch (code) {
      case 'organization.slug-invalid':
        return this.showNameError(fields.name, this.slugInvalidMessage);
      case 'organization.slug-reserved':
        return this.showNameError(
          fields.name,
          $localize`:@@auth.organization-create.slug-reserved:This address is reserved: choose another name.`,
        );
      case 'organization.slug-taken':
        return this.showNameError(
          fields.name,
          $localize`:@@auth.organization-create.slug-taken:This address is already used: choose another name.`,
        );
      case 'invitation.daily-limit-reached':
        this.inviteProblem.set(
          $localize`:@@auth.organization-create.invites-limit:Too many invitations today: invite fewer people, or invite them later from the settings.`,
        );
        this.inviteForm.email().focusBoundControl();
        return undefined;
      case 'idempotency.key-expired':
        this.problem.set('clock');
        return undefined;
      case 'organization.keyed-creation-limit-reached':
        this.problem.set('creation-limit');
        return undefined;
      default:
        this.problem.set('unavailable');
        return undefined;
    }
  }

  /**
   * Method hasInvite
   *
   * @description
   * Looks for an already entered address regardless of case.
   *
   * @param {string} address - The trimmed address.
   * @returns {boolean} Whether the draft contains that address.
   */
  private hasInvite(address: string): boolean {
    const key: string = address.toLowerCase();
    return this.inviteEmails().some((email: string) => email.toLowerCase() === key);
  }

  /**
   * Method newInvites
   *
   * @description
   * Keeps new, distinct addresses from the input, preserving their order and original case.
   *
   * @param {readonly string[]} addresses - The addresses under consideration.
   * @returns {readonly string[]} The addresses to append.
   */
  private newInvites(addresses: readonly string[]): readonly string[] {
    const used: Set<string> = new Set<string>(
      this.inviteEmails().map((address: string) => address.toLowerCase()),
    );
    return addresses.filter((address: string) => {
      const key: string = address.toLowerCase();
      if (used.has(key)) return false;
      used.add(key);
      return true;
    });
  }

  /**
   * Method commitInvite
   *
   * @description
   * Adds a valid pending address, accepts an empty field and focuses any invalid input.
   *
   * @returns {boolean} Whether the draft can proceed.
   */
  private commitInvite(): boolean {
    const field: ReturnType<FieldTree<string>> = this.inviteForm.email();
    if (field.invalid()) {
      field.markAsTouched();
      field.focusBoundControl();
      return false;
    }
    const additions: readonly string[] = this.newInvites(splitAddresses(field.value()));
    if (additions.length > 0) {
      this.inviteEmails.update((addresses: readonly string[]) => [...addresses, ...additions]);
      this.inviteModel.set({ email: '' });
      this.inviteProblem.set(null);
    }
    this.inviteForm().reset();
    return true;
  }

  /**
   * Method showStep
   *
   * @description
   * Moves to the selected step and focuses its heading, or the name after a refused creation.
   *
   * @param {CreationStep} step - The step to show.
   * @param {boolean} [focusName] - Whether to focus the name instead of the heading.
   */
  private showStep(step: CreationStep, focusName: boolean = false): void {
    if (this.destroyRef.destroyed) return;
    this.step.set(step);
    afterNextRender(
      (): void => {
        if (focusName) this.createForm.name().focusBoundControl();
        else this.stepHeading().nativeElement.focus();
      },
      { injector: this.injector },
    );
  }

  /**
   * Method showNameError
   *
   * @description
   * Returns to the name with a server validation error attached to it.
   *
   * @param {FieldTree<string>} name - The organization name field.
   * @param {string} message - The localized refusal.
   * @returns {ValidationError.WithOptionalFieldTree} The error applied by Signal Forms.
   */
  private showNameError(
    name: FieldTree<string>,
    message: string,
  ): ValidationError.WithOptionalFieldTree {
    this.showStep(0, true);
    return serverError(name, message);
  }

  /**
   * Method open
   *
   * @description
   * Opens a path unless the page closed meanwhile.
   *
   * @param {string | UrlTree} path - The application path.
   * @param {Record<string, unknown>} [state] - Navigation state handed to the opened page.
   * @returns {Promise<boolean>} Whether the navigation happened: false when the page closed first,
   * or the router refused or cancelled it; rejects when the navigation failed.
   */
  private async open(path: string | UrlTree, state?: Record<string, unknown>): Promise<boolean> {
    if (this.destroyRef.destroyed) return false;
    const navigated: boolean = await this.router.navigateByUrl(
      path,
      state ? { replaceUrl: true, state } : { replaceUrl: true },
    );
    return navigated;
  }

  /**
   * Method landedOn
   *
   * @description
   * Whether the router's current address has the path of a destination, its query and fragment
   * aside: a navigation that resolves true may have been redirected elsewhere by a guard.
   *
   * @param {UrlTree} destination - The requested address.
   * @returns {boolean} Whether the current address is on that path.
   */
  private landedOn(destination: UrlTree): boolean {
    const path: (tree: UrlTree) => string = (tree: UrlTree): string =>
      this.router.serializeUrl(new UrlTree(tree.root));
    return path(this.router.parseUrl(this.router.url)) === path(destination);
  }

  /**
   * Method revokeLogo
   *
   * @description
   * Releases the preview URL of the chosen logo.
   */
  private revokeLogo(): void {
    const current: { readonly file: File; readonly url: string } | null = this.logo();
    if (current !== null) URL.revokeObjectURL(current.url);
  }
  // #endregion
}
