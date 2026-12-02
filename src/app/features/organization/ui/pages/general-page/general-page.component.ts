import { DOCUMENT } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
  type Signal,
  signal,
  untracked,
  viewChild,
  type WritableSignal,
} from '@angular/core';
import {
  disabled,
  type FieldContext,
  type FieldTree,
  form,
  submit,
  validate,
  type ValidationError,
} from '@angular/forms/signals';
import { type Navigation, Router } from '@angular/router';
import { CwAlert, CwAlertActions, CwAlertDescription } from '@cadenway/ui/components/alert';
import { CwButton } from '@cadenway/ui/components/button';
import { CwCard, CwCardContent, CwCardHeader, CwCardTitle } from '@cadenway/ui/components/card';
import { provideCwDialogLabels } from '@cadenway/ui/components/dialog';
import { CwSkeleton } from '@cadenway/ui/components/skeleton';
import { CwToastService } from '@cadenway/ui/components/toast';

import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';
import {
  WORKSPACE_REFRESH,
  type WorkspaceRefreshPort,
} from '@features/workspace/ports/workspace-refresh';
import { DiscardChangesDialog } from '@features/workspace/ui/dialogs/discard-changes-dialog';
import { type UnsavedChanges, warnBeforeUnload } from '@shared/unsaved-changes';

import type {
  OrganizationField,
  OrganizationFieldRefusal,
  OrganizationLanguageOption,
  OrganizationLogoOutcome,
  OrganizationProfile,
  OrganizationProfileChange,
  OrganizationProfileForm,
  OrganizationSaveResult,
} from '../../../models/organization/organization-profile.interface';
import type { TransferCandidate } from '../../../models/ownership-transfer/ownership-transfer.interface';
import {
  type OrganizationDeletionOutcome,
  OrganizationDeletionStore,
  type OrganizationDeletionStoreInstance,
} from '../../../state/organization-deletion/organization-deletion.store';
import { OrganizationProfileStore } from '../../../state/organization-profile/organization-profile.store';
import {
  type OwnershipTransferOutcome,
  OwnershipTransferStore,
  type OwnershipTransferStoreInstance,
} from '../../../state/ownership-transfer/ownership-transfer.store';
import { OrganizationDeletionRow } from '../../components/organization-deletion-row/organization-deletion-row.component';
import { OrganizationForm } from '../../components/organization-form/organization-form.component';
import { OrganizationLogo } from '../../components/organization-logo/organization-logo.component';
import { OwnershipTransferCard } from '../../components/ownership-transfer-card/ownership-transfer-card.component';
import { DeleteOrganizationDialog } from '../../dialogs/delete-organization-dialog/delete-organization-dialog.component';
import { TransferOwnershipDialog } from '../../dialogs/transfer-ownership-dialog/transfer-ownership-dialog.component';

/**
 * Constant ORGANIZATION_PICKER
 *
 * @description
 * Auth's organization picker, where the owner finds a scheduled deletion and may cancel it.
 *
 * @type {string}
 */
const ORGANIZATION_PICKER: string = '/organizations';

/**
 * Constant DESCRIPTION_LIMIT
 *
 * @description
 * The longest description the contract accepts, in characters.
 *
 * @type {number}
 */
const DESCRIPTION_LIMIT: number = 280;

/**
 * Constant NAME_LIMIT
 *
 * @description
 * The longest name the contract accepts, in characters.
 *
 * @type {number}
 */
const NAME_LIMIT: number = 120;

/**
 * Constant WEBSITE_LIMIT
 *
 * @description
 * The longest website the contract accepts, in characters.
 *
 * @type {number}
 */
const WEBSITE_LIMIT: number = 2048;

/**
 * Constant SLUG_PATTERN
 *
 * @description
 * An address of 2 to 63 lowercase letters, digits and single dashes (`Slug`).
 *
 * @type {RegExp}
 */
const SLUG_PATTERN: RegExp = /^(?=.{2,63}$)[a-z0-9]+(-[a-z0-9]+)*$/u;

/**
 * Constant FORM_FIELDS
 *
 * @description
 * The fields of the `Identity` form, merged one by one.
 *
 * @type {readonly OrganizationField[]}
 */
const FORM_FIELDS: readonly OrganizationField[] = [
  'name',
  'slug',
  'description',
  'website',
  'defaultLanguage',
];

/**
 * Interface Snapshot
 *
 * @description
 * The saved organization as the form shows it: the draft's base.
 */
interface Snapshot {
  // #region Properties
  /**
   * Property id
   *
   * @description
   * The organization, or null while none is read.
   *
   * @type {string | null}
   * @readonly
   */
  readonly id: string | null;

  /**
   * Property value
   *
   * @description
   * Its form value.
   *
   * @type {OrganizationProfileForm}
   * @readonly
   */
  readonly value: OrganizationProfileForm;
  // #endregion
}

/**
 * Function formOf
 *
 * @description
 * The form value of a saved organization, empty while none is read.
 *
 * @param {OrganizationProfile | null} profile - The saved organization.
 * @returns {OrganizationProfileForm} What the form starts from.
 */
function formOf(profile: OrganizationProfile | null): OrganizationProfileForm {
  return {
    name: profile?.name ?? '',
    slug: profile?.slug ?? '',
    description: profile?.description ?? '',
    website: profile?.website ?? '',
    defaultLanguage: profile?.defaultLanguage ?? null,
  };
}

/**
 * Function sameValue
 *
 * @description
 * Whether two values of a field mean the same: texts are compared trimmed, as they are sent.
 *
 * @param {OrganizationProfileForm} a - A form value.
 * @param {OrganizationProfileForm} b - Another form value.
 * @param {OrganizationField} field - The field.
 * @returns {boolean} True when the field means the same in both.
 */
function sameValue(
  a: OrganizationProfileForm,
  b: OrganizationProfileForm,
  field: OrganizationField,
): boolean {
  const left: string | null = a[field];
  const right: string | null = b[field];
  return typeof left === 'string' && typeof right === 'string'
    ? left.trim() === right.trim()
    : left === right;
}

/**
 * Function sameForm
 *
 * @description
 * Whether two form values are exactly equal, so a read that changes only the logo or the version
 * is no change of the base.
 *
 * @param {OrganizationProfileForm} a - A value.
 * @param {OrganizationProfileForm} b - Another value.
 * @returns {boolean} True when every field is equal.
 */
function sameForm(a: OrganizationProfileForm, b: OrganizationProfileForm): boolean {
  return FORM_FIELDS.every((field: OrganizationField): boolean => a[field] === b[field]);
}

/**
 * Function mergeDraft
 *
 * @description
 * The draft once the saved organization moved from `base` to `fresh`: a field the person changed
 * from the base keeps their edit, any other takes the fresh value.
 *
 * @param {OrganizationProfileForm} base - The saved value the draft started from.
 * @param {OrganizationProfileForm} draft - The draft.
 * @param {OrganizationProfileForm} fresh - The saved value now.
 * @returns {OrganizationProfileForm} The merged draft.
 */
function mergeDraft(
  base: OrganizationProfileForm,
  draft: OrganizationProfileForm,
  fresh: OrganizationProfileForm,
): OrganizationProfileForm {
  const pick: <K extends OrganizationField>(field: K) => OrganizationProfileForm[K] = <
    K extends OrganizationField,
  >(
    field: K,
  ): OrganizationProfileForm[K] => (sameValue(draft, base, field) ? fresh[field] : draft[field]);
  return {
    name: pick('name'),
    slug: pick('slug'),
    description: pick('description'),
    website: pick('website'),
    defaultLanguage: pick('defaultLanguage'),
  };
}

/**
 * Function collisions
 *
 * @description
 * The fields both the person and someone else changed from the base, to different values.
 *
 * @param {OrganizationProfileForm} base - The saved value the draft started from.
 * @param {OrganizationProfileForm} draft - The draft.
 * @param {OrganizationProfileForm} fresh - The saved value now.
 * @returns {readonly OrganizationField[]} The colliding fields.
 */
function collisions(
  base: OrganizationProfileForm,
  draft: OrganizationProfileForm,
  fresh: OrganizationProfileForm,
): readonly OrganizationField[] {
  return FORM_FIELDS.filter(
    (field: OrganizationField): boolean =>
      !sameValue(draft, base, field) &&
      !sameValue(fresh, base, field) &&
      !sameValue(fresh, draft, field),
  );
}

/**
 * Function optional
 *
 * @description
 * An optional text as sent: trimmed, null when empty.
 *
 * @param {string} value - The text as typed.
 * @returns {string | null} The text to send.
 */
function optional(value: string): string | null {
  const trimmed: string = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * Function changeBetween
 *
 * @description
 * What the form changes from the saved organization: the name and address trimmed, an empty
 * description or website as null, and the language once one is picked.
 *
 * @param {OrganizationProfile | null} saved - The saved organization.
 * @param {OrganizationProfileForm} edited - The form value.
 * @returns {OrganizationProfileChange} The members that differ; empty when nothing does.
 */
function changeBetween(
  saved: OrganizationProfile | null,
  edited: OrganizationProfileForm,
): OrganizationProfileChange {
  if (saved === null) return {};
  const name: string = edited.name.trim();
  const slug: string = edited.slug.trim();
  const description: string | null = optional(edited.description);
  const website: string | null = optional(edited.website);
  return {
    ...(name === saved.name ? {} : { name }),
    ...(slug === saved.slug ? {} : { slug }),
    ...(description === saved.description ? {} : { description }),
    ...(website === saved.website ? {} : { website }),
    ...(edited.defaultLanguage === null || edited.defaultLanguage === saved.defaultLanguage
      ? {}
      : { defaultLanguage: edited.defaultLanguage }),
  };
}

/**
 * Function isWebAddress
 *
 * @description
 * Whether a text is an absolute `https` or `http` address, the only schemes the contract accepts.
 *
 * @param {string} value - The text.
 * @returns {boolean} True for an absolute web address.
 */
function isWebAddress(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url: URL = new URL(value);
  return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname !== '';
}

/**
 * Function withSlug
 *
 * @description
 * An application address with its first segment, the organization, replaced; null when it does not
 * start with `from`.
 *
 * @param {string} url - The address (`/atelier-nord/organization/members?from=menu`).
 * @param {string} from - The old slug.
 * @param {string} to - The new slug.
 * @returns {string | null} The address below the new slug.
 */
function withSlug(url: string, from: string, to: string): string | null {
  const prefix: string = `/${from}`;
  if (!url.startsWith(prefix)) return null;
  const rest: string = url.slice(prefix.length);
  if (rest !== '' && !['/', '?', '#', '('].includes(rest.charAt(0))) return null;
  return `/${to}${rest}`;
}

/**
 * Component GeneralPage
 *
 * @description
 * The organization settings section `Organization profile` (mockup `Organisation.dc.html` lines
 * 130-180, logic lines 1751-1789), for the owner and administrators. It shows the part the
 * contract serves, the `Identity` card: the logo (`OrganizationLogo`), then the form
 * (`OrganizationForm`) with `Name`, `Address`, `Description (optional)`, `Website` and
 * `Default language`, and the `Unsaved changes` footer with `Cancel` and `Save`, then, for the
 * owner, the `Danger zone` with the transfer of ownership and the deletion of the organization
 * (gap B12). The verified domains card (gap B10) is not rendered.
 *
 * The draft is kept apart from the saved organization it started from. When a read brings a newer
 * organization (after a logo change or a stale version), each field the person changed keeps their
 * edit and every other takes the new value; a field someone else changed to another value
 * meanwhile toasts the conflict instead of the logo's success. The draft starts over only after a
 * successful save, `Cancel`, or for another organization.
 *
 * The logo applies at once, as in the mockup: a PNG or SVG of at most 5 MiB is uploaded and toasts
 * `Logo updated` with its file name, `Remove` toasts `Logo removed` with the initials, a refused
 * file toasts why, and the file input takes the focus afterwards. `Save` sends only what changed
 * through the page's `OrganizationProfileStore` and toasts `Organization updated`, then asks the
 * workspace to verify the organization again (`WORKSPACE_REFRESH`) so the shells show the new
 * name. Once a save or a read shows an address other than the workspace's, the page opens it: a
 * navigation the person started meanwhile is let go to another organization, or redirected below
 * the new address; otherwise `/<new slug>/organization/general` replaces the old address, keeping
 * the query. An invalid submit shows the errors and focuses the first invalid field; an address
 * used by another organization or kept by the application, and a field the gateway refuses, show
 * on that field; a stale version toasts the conflict; any other refusal toasts the failure and
 * keeps the edits; a changed organization context and a switch to another organization keep them
 * silently.
 *
 * While the organization loads, a skeleton of the card shows (`Loading the section`); a failed
 * read reaches the route's error boundary, whose `Retry` runs the route again. A reread after a
 * write that fails (a logo change, a stale version, a save whose answer was lost) never does: the
 * last confirmed organization and the draft stay, no success is toasted, and an inline alert says
 * the organization could not be refreshed, with `Retry`. The route guards
 * the unsaved edits with `unsavedChangesGuard`, which asks through `cw-discard-changes-dialog`
 * once a save on its way has settled (never for the page's own move to its new address, which
 * keeps the draft), and the page asks the browser to confirm closing or reloading the tab while
 * they last.
 */
@Component({
  selector: 'cw-organization-general-page',
  imports: [
    CwAlert,
    CwAlertActions,
    CwAlertDescription,
    CwButton,
    CwCard,
    CwCardContent,
    CwCardHeader,
    CwCardTitle,
    CwSkeleton,
    DeleteOrganizationDialog,
    DiscardChangesDialog,
    OrganizationDeletionRow,
    OrganizationForm,
    OrganizationLogo,
    OwnershipTransferCard,
    TransferOwnershipDialog,
  ],
  providers: [
    OrganizationProfileStore,
    OwnershipTransferStore,
    OrganizationDeletionStore,
    provideCwDialogLabels(() => ({
      close: $localize`:@@organization.general.dialog-close:Close`,
    })),
  ],
  templateUrl: './general-page.component.html',
})
export class GeneralPage implements UnsavedChanges {
  // #region Properties
  /**
   * Property store
   *
   * @description
   * The current organization, its logo and their changes.
   *
   * @type {InstanceType<typeof OrganizationProfileStore>}
   * @readonly
   */
  protected readonly store: InstanceType<typeof OrganizationProfileStore> =
    inject(OrganizationProfileStore);

  /**
   * Property workspace
   *
   * @description
   * The workspace's organization, whose address the page follows.
   *
   * @type {WorkspaceContextPort}
   * @readonly
   */
  private readonly workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);

  /**
   * Property workspaceRefresh
   *
   * @description
   * Asks the workspace to verify the organization again after a save.
   *
   * @type {WorkspaceRefreshPort}
   * @readonly
   */
  private readonly workspaceRefresh: WorkspaceRefreshPort = inject(WORKSPACE_REFRESH);

  /**
   * Property toasts
   *
   * @description
   * Toasts of the settings shell, for the outcome of a save or a logo change.
   *
   * @type {CwToastService}
   * @readonly
   */
  private readonly toasts: CwToastService = inject(CwToastService);

  /**
   * Property router
   *
   * @description
   * Opens the section at its new address after a slug change.
   *
   * @type {Router}
   * @readonly
   */
  private readonly router: Router = inject(Router);

  /**
   * Property destroyRef
   *
   * @description
   * Tells whether the page is still shown once a submit ends.
   *
   * @type {DestroyRef}
   * @readonly
   */
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  /**
   * Property discard
   *
   * @description
   * The confirmation shown before unsaved edits are lost.
   *
   * @type {Signal<DiscardChangesDialog>}
   * @readonly
   */
  private readonly discard: Signal<DiscardChangesDialog> = viewChild.required(DiscardChangesDialog);

  /**
   * Property logoControl
   *
   * @description
   * The logo row, focused once a logo change ends.
   *
   * @type {Signal<OrganizationLogo | undefined>}
   * @readonly
   */
  private readonly logoControl: Signal<OrganizationLogo | undefined> = viewChild(OrganizationLogo);

  /**
   * Property followingInPlace
   *
   * @description
   * Whether the page is moving itself to the organization's new address: the page stays, and so
   * does the draft, so leaving is not asked.
   *
   * @type {boolean}
   */
  private followingInPlace: boolean = false;

  /**
   * Property host
   *
   * @description
   * The page host shown before the slug, as the organization row shows it.
   *
   * @type {string}
   * @readonly
   */
  protected readonly host: string = inject(DOCUMENT).location.host;

  /**
   * Property descriptionLimit
   *
   * @description
   * The longest description, shown in the count.
   *
   * @type {number}
   * @readonly
   */
  protected readonly descriptionLimit: number = DESCRIPTION_LIMIT;

  /**
   * Property languages
   *
   * @description
   * The options of `Default language`, in the mockup's order (`LANG_OPTS`), each in its own
   * language.
   *
   * @type {readonly OrganizationLanguageOption[]}
   * @readonly
   */
  protected readonly languages: readonly OrganizationLanguageOption[] = [
    { value: 'fr', label: $localize`:@@organization.general.language-fr:Français`, flag: 'flagFr' },
    { value: 'en', label: $localize`:@@organization.general.language-en:English`, flag: 'flagGb' },
    { value: 'de', label: $localize`:@@organization.general.language-de:Deutsch`, flag: 'flagDe' },
  ];

  /**
   * Property messages
   *
   * @description
   * The field errors, shared by the form's rules and the gateway's refusals.
   *
   * @type {{ readonly name: string; readonly nameTooLong: string; readonly slug: string; readonly slugTaken: string; readonly slugReserved: string; readonly description: string; readonly website: string; readonly language: string }}
   * @readonly
   */
  private readonly messages: {
    readonly name: string;
    readonly nameTooLong: string;
    readonly slug: string;
    readonly slugTaken: string;
    readonly slugReserved: string;
    readonly description: string;
    readonly website: string;
    readonly language: string;
  } = {
    name: $localize`:@@organization.general.name-required:Enter the name of the organization.`,
    nameTooLong: $localize`:@@organization.general.name-too-long:Use 120 characters at most.`,
    slug: $localize`:@@organization.general.slug-invalid:Use 2 to 63 lowercase letters, digits and single dashes.`,
    slugTaken: $localize`:@@organization.general.slug-taken:This address is already used by another organization.`,
    slugReserved: $localize`:@@organization.general.slug-reserved:This address is reserved: choose another one.`,
    description: $localize`:@@organization.general.description-too-long:Use 280 characters at most.`,
    website: $localize`:@@organization.general.website-invalid:Enter a full address starting with https://, such as https://example.com.`,
    language: $localize`:@@organization.general.language-invalid:Choose one of the languages.`,
  };

  /**
   * Property snapshot
   *
   * @description
   * The saved organization as the form shows it, the draft's base; a read that changes only the
   * logo or the version leaves it equal.
   *
   * @type {Signal<Snapshot>}
   * @readonly
   */
  private readonly snapshot: Signal<Snapshot> = computed(
    (): Snapshot => {
      const profile: OrganizationProfile | null = this.store.current();
      return { id: profile?.id ?? null, value: formOf(profile) };
    },
    { equal: (a: Snapshot, b: Snapshot): boolean => a.id === b.id && sameForm(a.value, b.value) },
  );

  /**
   * Property model
   *
   * @description
   * The draft. It starts from the saved organization, starts over for another organization, and
   * otherwise merges a newer saved organization field by field (`mergeDraft`).
   *
   * @type {WritableSignal<OrganizationProfileForm>}
   * @readonly
   */
  private readonly model: WritableSignal<OrganizationProfileForm> = linkedSignal<
    Snapshot,
    OrganizationProfileForm
  >({
    source: this.snapshot,
    computation: (
      next: Snapshot,
      previous?: { source: Snapshot; value: OrganizationProfileForm },
    ): OrganizationProfileForm =>
      previous === undefined || next.id === null || previous.source.id !== next.id
        ? next.value
        : mergeDraft(previous.source.value, previous.value, next.value),
  });

  /**
   * Property profileForm
   *
   * @description
   * The `Identity` form; its fields are disabled while a save runs.
   *
   * @type {FieldTree<OrganizationProfileForm>}
   * @readonly
   */
  protected readonly profileForm: FieldTree<OrganizationProfileForm> = form(this.model, (path) => {
    disabled(path, { when: (): boolean => this.store.saving() });
    validate(path.name, (context: FieldContext<string>) => {
      const name: string = context.value().trim();
      if (name === '') return { kind: 'required', message: this.messages.name };
      return name.length > NAME_LIMIT
        ? { kind: 'maxLength', message: this.messages.nameTooLong }
        : undefined;
    });
    validate(path.slug, (context: FieldContext<string>) =>
      SLUG_PATTERN.test(context.value().trim())
        ? undefined
        : { kind: 'pattern', message: this.messages.slug },
    );
    validate(path.description, (context: FieldContext<string>) =>
      context.value().trim().length > DESCRIPTION_LIMIT
        ? { kind: 'maxLength', message: this.messages.description }
        : undefined,
    );
    validate(path.website, (context: FieldContext<string>) => {
      const website: string = context.value().trim();
      return website === '' || (website.length <= WEBSITE_LIMIT && isWebAddress(website))
        ? undefined
        : { kind: 'url', message: this.messages.website };
    });
  });

  /**
   * Property change
   *
   * @description
   * What a save would send.
   *
   * @type {Signal<OrganizationProfileChange>}
   * @readonly
   */
  private readonly change: Signal<OrganizationProfileChange> = computed(
    (): OrganizationProfileChange => changeBetween(this.store.current(), this.model()),
  );

  /**
   * Property dirty
   *
   * @description
   * Whether the edits differ from the saved organization; typing a value back makes it clean.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly dirty: Signal<boolean> = computed(
    (): boolean => Object.keys(this.change()).length > 0,
  );

  /**
   * Property transfers
   *
   * @description
   * The transfer of ownership, read and written for the owner only.
   *
   * @type {OwnershipTransferStoreInstance}
   * @readonly
   */
  protected readonly transfers: OwnershipTransferStoreInstance = inject(OwnershipTransferStore);

  /**
   * Property transferOpen
   *
   * @description
   * Whether the transfer dialog shows.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly transferOpen: WritableSignal<boolean> = signal<boolean>(false);

  /**
   * Property transferCandidates
   *
   * @description
   * The candidates of the transfer dialog, null until read.
   *
   * @type {Signal<readonly TransferCandidate[] | null>}
   * @readonly
   */
  protected readonly transferCandidates: Signal<readonly TransferCandidate[] | null> = computed(
    (): readonly TransferCandidate[] | null =>
      this.transfers.candidates.hasValue() ? this.transfers.candidates.value() : null,
  );

  /**
   * Property deletion
   *
   * @description
   * The deletion of the organization, read and scheduled for the owner only.
   *
   * @type {OrganizationDeletionStoreInstance}
   * @readonly
   */
  protected readonly deletion: OrganizationDeletionStoreInstance =
    inject(OrganizationDeletionStore);

  /**
   * Property deletionOpen
   *
   * @description
   * Whether the deletion confirmation shows.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly deletionOpen: WritableSignal<boolean> = signal<boolean>(false);

  /**
   * Property deletionMismatch
   *
   * @description
   * Whether the gateway refused the name of the last scheduling, until the confirmation closes.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly deletionMismatch: WritableSignal<boolean> = signal<boolean>(false);

  /**
   * Property leavingDeleted
   *
   * @description
   * Whether the page leaves for the organization picker once the deletion is scheduled: the
   * organization is gone for everyone, so unsaved edits are not asked about.
   *
   * @type {boolean}
   */
  private leavingDeleted: boolean = false;
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Asks the browser to confirm leaving the tab while edits are unsaved, and closes the transfer
   * and deletion dialogs when the workspace organization changes, so that no request is sent for
   * another one.
   *
   * @constructor
   */
  public constructor() {
    warnBeforeUnload((): boolean => this.dirty() && !this.leavingDeleted);
    let followed: string | null = null;
    effect((): void => {
      const organizationId: string = this.workspace.organization().id;
      untracked((): void => {
        if (followed !== null && followed !== organizationId) {
          this.transferOpen.set(false);
          this.deletionOpen.set(false);
        }
        followed = organizationId;
      });
    });
    effect((): void => {
      if (!this.deletionOpen()) this.deletionMismatch.set(false);
    });
  }
  // #endregion

  // #region Methods
  /**
   * Method hasUnsavedChanges
   *
   * @description
   * Whether leaving would lose edits.
   *
   * @returns {boolean} True while the form differs from the saved organization.
   */
  public hasUnsavedChanges(): boolean {
    return this.dirty();
  }

  /**
   * Method confirmDiscard
   *
   * @description
   * Asks whether to discard the unsaved edits. The page's own move to the organization's new
   * address keeps the page and the draft, so it goes without asking, and so does the move to the
   * organization picker once the organization's deletion is scheduled. A save already on its way may
   * still be applied, so the page first waits for it to settle: once accepted, nothing is unsaved
   * and the navigation goes; once refused, the person is asked.
   *
   * @returns {Promise<boolean>} Resolves true on `Discard`, once the edits are saved, or for the
   * page's own move; false on `Keep editing`.
   */
  public async confirmDiscard(): Promise<boolean> {
    if (this.followingInPlace || this.leavingDeleted) return true;
    await this.store.sent();
    if (!this.dirty()) return true;
    return this.discard().ask();
  }

  /**
   * Method cancel
   *
   * @description
   * Drops the edits and shows the saved organization again.
   */
  protected cancel(): void {
    this.restart();
  }

  /**
   * Method save
   *
   * @description
   * Submits the form: an invalid one shows its errors and focuses the first, a valid one sends the
   * change and toasts its outcome; refused fields show their error and the first is focused.
   *
   * @returns {Promise<void>} Resolves once the submit ended.
   */
  protected async save(): Promise<void> {
    await submit(this.profileForm, {
      action: async (
        fields: FieldTree<OrganizationProfileForm>,
      ): Promise<ValidationError.WithOptionalFieldTree[] | undefined> => {
        const change: OrganizationProfileChange = this.change();
        const result: OrganizationSaveResult = await this.store.save(change);
        switch (result.outcome) {
          case 'saved':
            this.restart();
            this.toasts.success($localize`:@@organization.general.saved:Organization updated`, {
              description: $localize`:@@organization.general.saved-text:Members see the new name and address.`,
            });
            if (this.store.movedTo() !== null) this.followAddress();
            else void this.workspaceRefresh.refresh();
            return undefined;
          case 'refused':
            return result.refusals.map(
              (refusal: OrganizationFieldRefusal): ValidationError.WithOptionalFieldTree => ({
                kind: 'server',
                message: this.refusalMessage(refusal),
                fieldTree: fields[refusal.field],
              }),
            );
          case 'outdated':
            this.toastConflict();
            this.followAddress();
            return undefined;
          case 'failed':
            this.toasts.error(
              $localize`:@@organization.general.save-failed:The organization could not be saved`,
            );
            return undefined;
          case 'unreconciled':
          case 'skipped':
          case 'cancelled':
          case 'context-changed':
            return undefined;
        }
      },
      onInvalid: (fields: FieldTree<OrganizationProfileForm>): void => {
        this.focusFirstError(fields);
      },
    });
    if (!this.destroyRef.destroyed) this.focusFirstError(this.profileForm);
  }

  /**
   * Method pickLogo
   *
   * @description
   * Uploads a picked logo and toasts the outcome, or the conflict when the organization read
   * afterwards changed a field the person also edited.
   *
   * @param {File} file - The picked file.
   * @returns {Promise<void>} Resolves once the change ended.
   */
  protected async pickLogo(file: File): Promise<void> {
    const base: OrganizationProfileForm = this.snapshot().value;
    const outcome: OrganizationLogoOutcome = await this.store.uploadLogo(file);
    if (outcome === 'updated' && !this.collided(base)) {
      this.toasts.success($localize`:@@organization.general.logo-updated:Logo updated`, {
        description: $localize`:@@organization.general.logo-updated-text:${file.name}:file: shows in the sidebar and emails.`,
      });
    } else if (outcome !== 'updated') {
      this.toastLogoFailure(outcome);
    }
    this.afterLogoChange(outcome);
  }

  /**
   * Method removeLogo
   *
   * @description
   * Removes the logo and toasts the outcome with the initials shown instead, or the conflict when
   * the organization read afterwards changed a field the person also edited.
   *
   * @returns {Promise<void>} Resolves once the change ended.
   */
  protected async removeLogo(): Promise<void> {
    const base: OrganizationProfileForm = this.snapshot().value;
    const outcome: OrganizationLogoOutcome = await this.store.removeLogo();
    if (outcome === 'removed' && !this.collided(base)) {
      const initials: string = this.store.current()?.initials ?? '';
      this.toasts.success($localize`:@@organization.general.logo-removed:Logo removed`, {
        description: $localize`:@@organization.general.logo-removed-text:The initials ${initials}:initials: show instead.`,
      });
    } else if (outcome !== 'removed') {
      this.toastLogoFailure(outcome);
    }
    this.afterLogoChange(outcome);
  }

  /**
   * Method refreshAgain
   *
   * @description
   * Reads the organization again after a failed reread (`Retry`); the draft keeps the person's
   * edits, the conflict is toasted when someone else changed one of them, and a new address is
   * opened.
   *
   * @returns {Promise<void>} Resolves once the read ended.
   */
  protected async refreshAgain(): Promise<void> {
    const base: OrganizationProfileForm = this.snapshot().value;
    if (!(await this.store.retryRefresh()) || this.destroyRef.destroyed) return;
    this.collided(base);
    this.followAddress();
  }

  /**
   * Method openTransfer
   *
   * @description
   * Opens the transfer dialog and reads its candidates again.
   */
  protected openTransfer(): void {
    this.transfers.loadCandidates();
    this.transferOpen.set(true);
  }

  /**
   * Method submitTransfer
   *
   * @description
   * Asks the member chosen to become the owner, from the organization version shown, and says
   * how it ended: the mockup's `Transfer request sent` / `<name> must accept it within 7 days.`
   * closes the dialog; a request of unknown outcome keeps it open, as sending the same request
   * again is safe; a stale version reads the organization again; a recipient no longer eligible
   * or gone keeps it open for another choice; unavailable transfers close it. A closed
   * reauthentication dialog and a dropped request say nothing.
   *
   * @param {string} memberId - The proposed owner.
   * @returns {Promise<void>} Resolves once settled.
   */
  protected async submitTransfer(memberId: string): Promise<void> {
    const organization: OrganizationProfile | null = this.store.current();
    if (organization === null) return;
    const name: string =
      this.transferCandidates()?.find(
        (candidate: TransferCandidate) => candidate.memberId === memberId,
      )?.name ?? '';
    const outcome: OwnershipTransferOutcome = await this.transfers.request(
      memberId,
      organization.version,
    );
    switch (outcome) {
      case 'done':
        this.transferOpen.set(false);
        this.toasts.success(
          $localize`:@@organization.general.transfer-sent:Transfer request sent`,
          {
            description: $localize`:@@organization.general.transfer-sent-text:${name}:name: must accept it within 7 days.`,
          },
        );
        return;
      case 'uncertain':
        this.toasts.warning(
          $localize`:@@organization.general.transfer-uncertain:The transfer request may not have been sent`,
          {
            description: $localize`:@@organization.general.transfer-uncertain-text:Sending it again to the same person is safe.`,
          },
        );
        return;
      case 'superseded':
        this.transferOpen.set(false);
        this.toasts.info(
          $localize`:@@organization.general.transfer-superseded:The transfer changed meanwhile`,
          {
            description: $localize`:@@organization.general.transfer-superseded-text:The current request is shown.`,
          },
        );
        return;
      case 'outdated':
        this.toasts.warning(
          $localize`:@@organization.general.transfer-outdated:The organization changed meanwhile`,
          {
            description: $localize`:@@organization.general.transfer-outdated-text:Its latest version is loaded: review it, then try again.`,
          },
        );
        await this.refreshAgain();
        return;
      case 'ineligible':
      case 'member-gone':
        this.toasts.error(
          $localize`:@@organization.general.transfer-ineligible:This person can no longer become the owner`,
          {
            description: $localize`:@@organization.general.transfer-ineligible-text:Only administrators and members of the organization can. Choose someone else.`,
          },
        );
        return;
      case 'unavailable':
        this.transferOpen.set(false);
        this.toasts.error(
          $localize`:@@organization.general.transfer-unavailable-title:The transfer of ownership is not available yet`,
          {
            description: $localize`:@@organization.general.transfer-unavailable-text:Try again later.`,
          },
        );
        return;
      case 'failed':
        this.toasts.error(
          $localize`:@@organization.general.transfer-failed-title:The transfer request could not be sent`,
          {
            description: $localize`:@@organization.general.transfer-failed-text:Try again in a moment.`,
          },
        );
        return;
      case 'dropped':
        this.transferOpen.set(false);
        return;
      default:
        return;
    }
  }

  /**
   * Method cancelTransfer
   *
   * @description
   * Cancels the pending transfer (`Transfer request cancelled`); a refusal or an unknown outcome
   * says so, the transfer being read again for the latter.
   *
   * @returns {Promise<void>} Resolves once settled.
   */
  protected async cancelTransfer(): Promise<void> {
    const outcome: OwnershipTransferOutcome = await this.transfers.cancel();
    if (outcome === 'done') {
      this.toasts.success(
        $localize`:@@organization.general.transfer-cancelled:Transfer request cancelled`,
      );
    } else if (outcome === 'uncertain' || outcome === 'failed' || outcome === 'unavailable') {
      this.toasts.error(
        $localize`:@@organization.general.transfer-cancel-failed:The transfer request could not be cancelled`,
        {
          description: $localize`:@@organization.general.transfer-failed-text:Try again in a moment.`,
        },
      );
    }
  }

  /**
   * Method openDeletion
   *
   * @description
   * Opens the deletion confirmation.
   */
  protected openDeletion(): void {
    this.deletionMismatch.set(false);
    this.deletionOpen.set(true);
  }

  /**
   * Method submitDeletion
   *
   * @description
   * Schedules the deletion of the organization with the name typed (equal to the saved name once
   * trimmed, which the confirmation checks) and the organization version shown, then says how it
   * ended. A scheduled deletion, or one already pending, opens the organization picker, where the
   * owner may cancel it; a scheduling of unknown outcome keeps the confirmation open, as sending
   * it again is safe; a name or a version that changed meanwhile reads the organization again, the
   * name showing its error in the confirmation; a deletion not served yet closes it. A closed
   * reauthentication dialog and a dropped scheduling say nothing.
   *
   * @returns {Promise<void>} Resolves once settled.
   */
  protected async submitDeletion(): Promise<void> {
    const organization: OrganizationProfile | null = this.store.current();
    if (organization === null) return;
    this.deletionMismatch.set(false);
    const outcome: OrganizationDeletionOutcome = await this.deletion.schedule(
      organization.name.trim(),
      organization.version,
    );
    switch (outcome) {
      case 'scheduled':
        this.leavingDeleted = true;
        this.deletionOpen.set(false);
        await this.router.navigateByUrl(ORGANIZATION_PICKER, { replaceUrl: true });
        return;
      case 'uncertain':
        this.toasts.warning(
          $localize`:@@organization.general.delete-uncertain:The deletion may not have been scheduled`,
          {
            description: $localize`:@@organization.general.delete-uncertain-text:Confirming it again is safe.`,
          },
        );
        return;
      case 'superseded':
        this.toasts.warning(
          $localize`:@@organization.general.delete-superseded:The deletion changed meanwhile`,
          {
            description: $localize`:@@organization.general.delete-superseded-text:It was cancelled since. Confirm again to delete the organization.`,
          },
        );
        return;
      case 'mismatch':
        this.deletionMismatch.set(true);
        await this.refreshAgain();
        return;
      case 'outdated':
        this.toasts.warning(
          $localize`:@@organization.general.transfer-outdated:The organization changed meanwhile`,
          {
            description: $localize`:@@organization.general.transfer-outdated-text:Its latest version is loaded: review it, then try again.`,
          },
        );
        await this.refreshAgain();
        return;
      case 'unavailable':
        this.deletionOpen.set(false);
        this.toasts.error(
          $localize`:@@organization.general.delete-unavailable-title:The deletion of the organization is not available yet`,
          {
            description: $localize`:@@organization.general.transfer-unavailable-text:Try again later.`,
          },
        );
        return;
      case 'failed':
        this.toasts.error(
          $localize`:@@organization.general.delete-failed-title:The organization could not be deleted`,
          {
            description: $localize`:@@organization.general.transfer-failed-text:Try again in a moment.`,
          },
        );
        return;
      case 'dropped':
        this.deletionOpen.set(false);
        return;
      default:
        return;
    }
  }

  /**
   * Method restart
   *
   * @description
   * Starts the draft over from the saved organization, untouched.
   */
  private restart(): void {
    this.model.set(this.snapshot().value);
    this.profileForm().reset();
  }

  /**
   * Method collided
   *
   * @description
   * Toasts the conflict when the saved organization, read again since `base`, changed a field the
   * draft also changed, to another value. The draft is the one when the read settled, edits made
   * while the write ran included: a field the person changed keeps their value in it.
   *
   * @param {OrganizationProfileForm} base - The saved value before the write.
   * @returns {boolean} True when a conflict was toasted.
   */
  private collided(base: OrganizationProfileForm): boolean {
    if (collisions(base, this.model(), this.snapshot().value).length === 0) return false;
    this.toastConflict();
    return true;
  }

  /**
   * Method afterLogoChange
   *
   * @description
   * Once a logo change ended on the page shown: the file input takes the focus back, and a new
   * address the read brought is opened.
   *
   * @param {OrganizationLogoOutcome} outcome - How the change ended.
   */
  private afterLogoChange(outcome: OrganizationLogoOutcome): void {
    if (this.destroyRef.destroyed || outcome === 'skipped' || outcome === 'cancelled') return;
    this.logoControl()?.focus();
    this.followAddress();
  }

  /**
   * Method toastConflict
   *
   * @description
   * Toasts that someone else changed the organization; the fields the person did not change show
   * the latest version.
   */
  private toastConflict(): void {
    this.toasts.error(
      $localize`:@@organization.general.conflict:The organization changed in the meantime`,
      {
        description: $localize`:@@organization.general.conflict-text:Its latest version shows where you changed nothing: check your edits, then save.`,
      },
    );
  }

  /**
   * Method toastLogoFailure
   *
   * @description
   * Toasts why a logo change did not apply; a skipped or cancelled change and a changed
   * organization context, which the workspace recovery handles, toast nothing.
   *
   * @param {OrganizationLogoOutcome} outcome - How the change ended.
   */
  private toastLogoFailure(outcome: OrganizationLogoOutcome): void {
    switch (outcome) {
      case 'unsupported':
        this.toasts.error($localize`:@@organization.general.logo-unsupported:Unsupported format`, {
          description: $localize`:@@organization.general.logo-unsupported-text:Choose a PNG or SVG image.`,
        });
        break;
      case 'unreadable':
        this.toasts.error($localize`:@@organization.general.logo-unreadable:Import failed`, {
          description: $localize`:@@organization.general.logo-unreadable-text:The browser could not read this file.`,
        });
        break;
      case 'too-large':
        this.toasts.error($localize`:@@organization.general.logo-too-large:File too large`, {
          description: $localize`:@@organization.general.logo-too-large-text:Choose an image of 5 MB at most.`,
        });
        break;
      case 'invalid-image':
        this.toasts.error($localize`:@@organization.general.logo-invalid:Image refused`, {
          description: $localize`:@@organization.general.logo-invalid-text:Choose a square still image of 4,096 px per side at most.`,
        });
        break;
      case 'outdated':
        this.toasts.error(
          $localize`:@@organization.general.conflict:The organization changed in the meantime`,
          {
            description: $localize`:@@organization.general.logo-conflict-text:Its latest version is shown: change the logo again.`,
          },
        );
        break;
      case 'failed':
        this.toasts.error(
          $localize`:@@organization.general.logo-failed:The logo could not be changed`,
          {
            description: $localize`:@@organization.general.logo-failed-text:Try again in a moment.`,
          },
        );
        break;
      case 'updated':
      case 'removed':
      case 'unreconciled':
      case 'skipped':
      case 'cancelled':
      case 'context-changed':
        break;
    }
  }

  /**
   * Method refusalMessage
   *
   * @description
   * The error a refused field shows: the address's own reasons, else the field's rule.
   *
   * @param {OrganizationFieldRefusal} refusal - The refusal.
   * @returns {string} The message.
   */
  private refusalMessage(refusal: OrganizationFieldRefusal): string {
    if (refusal.reason === 'slug-taken') return this.messages.slugTaken;
    if (refusal.reason === 'slug-reserved') return this.messages.slugReserved;
    const messages: Readonly<Record<OrganizationField, string>> = {
      name: this.messages.name,
      slug: this.messages.slug,
      description: this.messages.description,
      website: this.messages.website,
      defaultLanguage: this.messages.language,
    };
    return messages[refusal.field];
  }

  /**
   * Method focusFirstError
   *
   * @description
   * Focuses the first field showing an error.
   *
   * @param {FieldTree<OrganizationProfileForm>} fields - The form.
   */
  private focusFirstError(fields: FieldTree<OrganizationProfileForm>): void {
    fields().errorSummary().at(0)?.fieldTree().focusBoundControl();
  }

  /**
   * Method followAddress
   *
   * @description
   * Opens the organization's address once the saved organization shows one other than the
   * workspace's. A navigation the person started meanwhile is let go when it leaves for another
   * organization, and otherwise redirected below the new address; without one, the page moves
   * itself, replacing the old address in the history (it no longer opens the organization) and
   * keeping the query and the fragment. The `/:org` guards then verify the organization again.
   * The navigation starts before this method returns.
   */
  private followAddress(): void {
    const moved: string | null = this.store.movedTo();
    if (moved === null || this.destroyRef.destroyed) return;
    const old: string = this.workspace.organization().slug;
    const pending: Navigation | null = this.router.currentNavigation();
    if (pending !== null) {
      const target: string = this.router.serializeUrl(pending.finalUrl ?? pending.extractedUrl);
      const redirected: string | null = withSlug(target, old, moved);
      if (redirected !== null) void this.router.navigateByUrl(redirected, { replaceUrl: true });
      return;
    }
    const here: string | null = withSlug(this.router.url, old, moved);
    if (here === null) return;
    this.followingInPlace = true;
    void this.router
      .navigateByUrl(here, { replaceUrl: true })
      .catch((): boolean => false)
      .finally((): void => {
        this.followingInPlace = false;
      });
  }
  // #endregion
}
