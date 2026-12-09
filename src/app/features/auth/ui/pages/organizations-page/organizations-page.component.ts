import { DatePipe, Location, NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  type InputSignal,
  type Signal,
  signal,
  type WritableSignal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CwAlert, CwAlertDescription } from '@cadenway/ui/components/alert';
import { CwBadge } from '@cadenway/ui/components/badge';
import { CwButton } from '@cadenway/ui/components/button';
import { CwCard } from '@cadenway/ui/components/card';
import {
  CwEmpty,
  CwEmptyContent,
  CwEmptyDescription,
  CwEmptyHeader,
  CwEmptyMedia,
  CwEmptyTitle,
} from '@cadenway/ui/components/empty';
import { CwSkeleton } from '@cadenway/ui/components/skeleton';
import { NgIcon } from '@ng-icons/core';

import { initialsOf } from '@shared/initials';

import type { AuthProblem } from '../../../models/auth-problem/auth-problem.interface';
import type {
  OrganizationChoice,
  OrganizationRole,
  OwnedOrganizationDeletion,
  PendingOrganizationDeletion,
  ReceivedInvitation,
  ReceivedOwnershipTransfer,
} from '../../../models/organization/organization.interface';
import { SignOut } from '../../../services/sign-out/sign-out.service';
import { AuthFlowStore, type StepResult } from '../../../state/auth-flow/auth-flow.store';
import { OrganizationChoiceStore } from '../../../state/organization-choice/organization-choice.store';
import {
  type DeletionCancellation,
  OwnedDeletionsStore,
  type OwnedDeletionsStoreInstance,
} from '../../../state/owned-deletions/owned-deletions.store';
import {
  type ReceivedTransferAnswer,
  ReceivedTransfersStore,
  type ReceivedTransfersStoreInstance,
} from '../../../state/received-transfers/received-transfers.store';
import {
  type CreatedOrganizationRecovery,
  createdOrganizationOf,
  creationOutcomeOf,
  type LostLogo,
  type UnresolvedCreation,
  withoutCreatedOrganization,
} from '../../../utils/created-organization/created-organization.util';

/**
 * Function creationOutcomeText
 *
 * @description
 * What the chooser says of a creation whose outcome stays unresolved.
 *
 * @param {UnresolvedCreation} unresolved - The creation.
 * @returns {string} The notice.
 */
function creationOutcomeText(unresolved: UnresolvedCreation): string {
  switch (unresolved.outcome) {
    case 'key-reused':
      return $localize`:@@auth.organizations.creation-may-exist:An earlier attempt may already have created this organization. Check your organizations below before creating it again.`;
    case 'unknown':
      return $localize`:@@auth.organizations.creation-unknown:The organization may or may not have been created. Check your organizations below before creating it again.`;
    case 'duplicate':
      return $localize`:@@auth.organizations.creation-duplicate:${unresolved.name}:name: was created, but an earlier attempt may have created it too. Check your organizations below for a duplicate.`;
  }
}

/**
 * Interface TransferNotice
 *
 * @description
 * How the last answer to a transfer of ownership ended.
 */
interface TransferNotice {
  // #region Properties
  /**
   * Property text
   *
   * @description
   * What happened.
   *
   * @type {string}
   * @readonly
   */
  readonly text: string;

  /**
   * Property error
   *
   * @description
   * Whether it reads as an error.
   *
   * @type {boolean}
   * @readonly
   */
  readonly error: boolean;

  /**
   * Property roleOf
   *
   * @description
   * The organization whose role in it the notice adds, from the organizations read again; null
   * for none.
   *
   * @type {{ readonly id: string; readonly name: string } | null}
   * @readonly
   */
  readonly roleOf: { readonly id: string; readonly name: string } | null;
  // #endregion
}

/**
 * Interface DeletionNotice
 *
 * @description
 * How the last cancellation of a deletion ended.
 */
interface DeletionNotice {
  // #region Properties
  /**
   * Property text
   *
   * @description
   * What happened.
   *
   * @type {string}
   * @readonly
   */
  readonly text: string;

  /**
   * Property error
   *
   * @description
   * Whether it reads as an error.
   *
   * @type {boolean}
   * @readonly
   */
  readonly error: boolean;
  // #endregion
}

/**
 * Component OrganizationsPage
 *
 * @description
 * The chooser of `Organisations.dc.html` (`/organizations`): the account of the session, the
 * invitations addressed to it (`Accept`, `Refuse` with `Undo`), its organizations, `Create an
 * organization` and `Sign out`. Choosing an organization moves the session to it and
 * opens `/<slug>`. An invitation named by `?invitation=` stands out. A failed list shows
 * `This page could not be loaded` with `Retry`; a lost session returns to `/login`. An
 * account without organizations sees `No organization yet` above `Create an organization`: the
 * chooser never opens the creation on its own (a new account goes there from its sign-up).
 *
 * An organization the person owns whose deletion is scheduled (its `deletion`, or listed by
 * `GET /v1/me/organization-deletions`) cannot be opened: its row says `Deletion scheduled for
 * <date>` and offers `Cancel deletion`, which cancels it and reads the organizations and the
 * deletions again. The mockup draws no such row.
 */
@Component({
  selector: 'cw-organizations-page',
  imports: [
    CwAlert,
    CwAlertDescription,
    CwBadge,
    CwButton,
    CwCard,
    CwEmpty,
    CwEmptyContent,
    CwEmptyDescription,
    CwEmptyHeader,
    CwEmptyMedia,
    CwEmptyTitle,
    CwSkeleton,
    DatePipe,
    NgIcon,
    NgTemplateOutlet,
    RouterLink,
  ],
  providers: [OrganizationChoiceStore, ReceivedTransfersStore, OwnedDeletionsStore],
  templateUrl: './organizations-page.component.html',
})
export class OrganizationsPage {
  // #region Properties
  /**
   * Property invitation
   *
   * @description
   * The `?invitation=` query parameter of an e-mail link, highlighted in the list.
   *
   * @type {InputSignal<string | undefined>}
   * @readonly
   */
  public readonly invitation: InputSignal<string | undefined> = input<string | undefined>();

  /**
   * Property store
   *
   * @description
   * Chooser state.
   *
   * @type {OrganizationChoiceStore}
   * @readonly
   */
  protected readonly store: OrganizationChoiceStore = inject(OrganizationChoiceStore);

  /**
   * Property flow
   *
   * @description
   * Flow state with the session's account.
   *
   * @type {AuthFlowStore}
   * @readonly
   */
  protected readonly flow: AuthFlowStore = inject(AuthFlowStore);

  /**
   * Property router
   *
   * @description
   * Opens the workspace or the sign-in screens.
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
   * Property signedOut
   *
   * @description
   * Leaves the device once the session is closed: forgets the person's data and opens
   * `/logged-out`, whether or not the chooser is still shown.
   *
   * @type {SignOut}
   * @readonly
   */
  private readonly signedOut: SignOut = inject(SignOut);

  /**
   * Property location
   *
   * @description
   * Replaces the history entry once the created organization is taken from it.
   *
   * @type {Location}
   * @readonly
   */
  private readonly location: Location = inject(Location);

  /**
   * Property handedOver
   *
   * @description
   * The organization the person has just created while the session could not move to it, and
   * whether its chosen logo was lost, handed over once by the creation page in the navigation
   * state, or null. The history entry is then rewritten without it; the creation page also keeps
   * it in the tab's storage, which the store reads back after a reload or a later visit.
   *
   * @type {CreatedOrganizationRecovery | null}
   * @readonly
   */
  private readonly handedOver: CreatedOrganizationRecovery | null = createdOrganizationOf(
    this.router.currentNavigation()?.extras.state,
  );

  /**
   * Property creationOutcome
   *
   * @description
   * The creation whose outcome stays unresolved, handed over once in the navigation state by the
   * creation page, bound to the account that submitted it, or null. The history entry is then
   * rewritten without it; the store takes it only for the confirmed account, else the record the
   * tab keeps for that account.
   *
   * @type {UnresolvedCreation | null}
   * @readonly
   */
  private readonly creationOutcome: UnresolvedCreation | null = creationOutcomeOf(
    this.router.currentNavigation()?.extras.state,
  );

  /**
   * Property creationOutcomeNotices
   *
   * @description
   * Tells the confirmed account, above its organizations, for each creation whose outcome stays
   * unresolved, that it may already have created the organization, that its outcome is unknown, or
   * that it may have been created twice, so they check the list before submitting again
   * (`organizations.yaml`, "Automatic sending"). Each stays, across reloads, until dismissed.
   *
   * @type {Signal<readonly { key: string; text: string }[]>}
   * @readonly
   */
  protected readonly creationOutcomeNotices: Signal<readonly { key: string; text: string }[]> =
    computed((): readonly { key: string; text: string }[] =>
      this.store.creationOutcomes().map((unresolved: UnresolvedCreation) => ({
        key: unresolved.key,
        text: creationOutcomeText(unresolved),
      })),
    );

  /**
   * Property createdNotice
   *
   * @description
   * Says that the created organization could not be opened yet, while it is offered as the
   * recovery, or null.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly createdNotice: Signal<string | null> = computed((): string | null => {
    const name: string | undefined = this.store.recovery()?.name;
    return name === undefined
      ? null
      : $localize`:@@auth.organizations.created-not-opened:${name}:name: was created but could not be opened yet. Open it below to continue.`;
  });

  /**
   * Property createdLogoNotices
   *
   * @description
   * Says, for each created organization whose chosen logo was not saved, that it was not, one
   * notice per creation. They do not depend on the recovery: each shows even when its organization
   * is already listed, across reloads, until the person dismisses it.
   *
   * @type {Signal<readonly { organizationId: string; text: string }[]>}
   * @readonly
   */
  protected readonly createdLogoNotices: Signal<
    readonly { organizationId: string; text: string }[]
  > = computed((): readonly { organizationId: string; text: string }[] =>
    this.store
      .lostLogos()
      .map(({ organizationId, name }: LostLogo): { organizationId: string; text: string } => ({
        organizationId,
        text: $localize`:@@auth.organizations.created-logo-lost:The logo of ${name}:name: was not saved: you can add it later from the organization settings.`,
      })),
  );

  /**
   * Property noOrganization
   *
   * @description
   * Whether a successful read shows no organization at all (none listed, no pending deletion, no
   * recovery), which the chooser says above `Create an organization`.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly noOrganization: Signal<boolean> = computed(
    (): boolean =>
      this.store.organizations.hasValue() &&
      this.store.choices().length === 0 &&
      this.store.recovery() === null &&
      this.scheduledOnly().length === 0,
  );

  /**
   * Property signingOut
   *
   * @description
   * Whether the sign-out is running.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly signingOut: WritableSignal<boolean> = signal(false);

  /**
   * Property signOutFailed
   *
   * @description
   * Whether the last sign-out failed.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly signOutFailed: WritableSignal<boolean> = signal(false);

  /**
   * Property actionMessage
   *
   * @description
   * Alert of a refused action.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly actionMessage: Signal<string | null> = computed(() => {
    const problem: AuthProblem | undefined = this.store.failure()?.problem;
    if (problem === undefined || problem.status === 401) return null;
    if (problem.code === 'organization.mfa-required') {
      return $localize`:@@auth.organizations.mfa-required:This organization requires two-step verification.`;
    }
    if (problem.status === 404) {
      return $localize`:@@auth.organizations.gone:This organization is no longer available. Refresh the list.`;
    }
    return $localize`:@@auth.organizations.action-failed:The action is unavailable. Try again in a moment.`;
  });

  /**
   * Property roles
   *
   * @description
   * Role labels.
   *
   * @type {Readonly<Record<OrganizationRole, string>>}
   * @readonly
   */
  protected readonly roles: Readonly<Record<OrganizationRole, string>> = {
    owner: $localize`:@@auth.role.owner:Owner`,
    admin: $localize`:@@auth.role.admin:Administrator`,
    member: $localize`:@@auth.role.member:Member`,
    guest: $localize`:@@auth.role.guest:Guest`,
  };

  /**
   * Property plans
   *
   * @description
   * Plan labels; an unknown plan shows its key.
   *
   * @type {Readonly<Record<string, string>>}
   * @readonly
   */
  protected readonly plans: Readonly<Record<string, string>> = {
    free: $localize`:@@auth.plan.free:Free`,
    team: $localize`:@@auth.plan.team:Team`,
    enterprise: $localize`:@@auth.plan.enterprise:Enterprise`,
  };

  /**
   * Property initials
   *
   * @description
   * The square mark of an organization or an invitation.
   *
   * @type {(name: string) => string}
   * @readonly
   */
  protected readonly initials: (name: string) => string = initialsOf;

  /**
   * Property transfers
   *
   * @description
   * The transfers of ownership proposed to the person, answered here: the mockup has no page for
   * the proposed owner.
   *
   * @type {ReceivedTransfersStoreInstance}
   * @readonly
   */
  protected readonly transfers: ReceivedTransfersStoreInstance = inject(ReceivedTransfersStore);

  /**
   * Property transferNotice
   *
   * @description
   * How the last answer to a transfer ended, or null; `error` for a failure, `roleOf` the
   * organization whose role the organizations read again must tell.
   *
   * @type {WritableSignal<TransferNotice | null>}
   * @readonly
   */
  protected readonly transferNotice: WritableSignal<TransferNotice | null> = signal(null);

  /**
   * Property transferRoleUnconfirmed
   *
   * @description
   * Whether the notice names an organization whose role the organizations read again could not
   * tell, their read having failed: a failed read proves no membership, so the notice offers
   * `Retry` instead of saying the person is not a member.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly transferRoleUnconfirmed: Signal<boolean> = computed(
    (): boolean =>
      (this.transferNotice()?.roleOf ?? null) !== null &&
      !this.store.organizations.isLoading() &&
      this.store.loadProblem() !== null,
  );

  /**
   * Property transferNoticeText
   *
   * @description
   * The notice's text, followed, when it names an organization, by the person's role there as
   * the organizations read again show it (only that read confirms an acceptance whose outcome
   * was unknown).
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly transferNoticeText: Signal<string | null> = computed((): string | null => {
    const notice: TransferNotice | null = this.transferNotice();
    if (notice === null) return null;
    if (notice.roleOf === null) return notice.text;
    const organization: string = notice.roleOf.name;
    if (this.transferRoleUnconfirmed()) {
      return `${notice.text} ${$localize`:@@auth.organizations.transfer-role-failed:Your role in ${organization}:organization: could not be confirmed: the organizations could not be loaded.`}`;
    }
    if (this.store.organizations.isLoading()) {
      return `${notice.text} ${$localize`:@@auth.organizations.transfer-role-checking:Checking your role in ${organization}:organization:…`}`;
    }
    const choice: OrganizationChoice | undefined = this.store
      .choices()
      .find((item: OrganizationChoice) => item.id === notice.roleOf?.id);
    if (choice === undefined) {
      return `${notice.text} ${$localize`:@@auth.organizations.transfer-role-none:You are not a member of ${organization}:organization:.`}`;
    }
    const role: string = this.roles[choice.role];
    return `${notice.text} ${$localize`:@@auth.organizations.transfer-role:Your role in ${organization}:organization:: ${role}:role:.`}`;
  });

  /**
   * Property deletions
   *
   * @description
   * The pending deletions of the organizations the person owns, cancelled here.
   *
   * @type {OwnedDeletionsStoreInstance}
   * @readonly
   */
  protected readonly deletions: OwnedDeletionsStoreInstance = inject(OwnedDeletionsStore);

  /**
   * Property scheduledOnly
   *
   * @description
   * The pending deletions of organizations neither the organization list nor the recovery shows
   * (a list read before the scheduling, or a release that leaves the owner's entry out), shown
   * after it; a recovered organization shows its own pending deletion in its row.
   *
   * @type {Signal<readonly OwnedOrganizationDeletion[]>}
   * @readonly
   */
  protected readonly scheduledOnly: Signal<readonly OwnedOrganizationDeletion[]> = computed(
    (): readonly OwnedOrganizationDeletion[] =>
      !this.store.organizations.isLoading() && this.store.loadProblem() === null
        ? this.deletions
            .listed()
            .filter(
              (deletion: OwnedOrganizationDeletion) =>
                deletion.organizationId !== this.store.recovery()?.id &&
                !this.store
                  .choices()
                  .some((choice: OrganizationChoice) => choice.id === deletion.organizationId),
            )
        : [],
  );

  /**
   * Property deletionNotice
   *
   * @description
   * How the last cancellation of a deletion ended, or null.
   *
   * @type {WritableSignal<DeletionNotice | null>}
   * @readonly
   */
  protected readonly deletionNotice: WritableSignal<DeletionNotice | null> = signal(null);
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Offers an organization just created (handed over now, or kept by the tab for the signed-in
   * account) and says that its logo was lost until dismissed, then returns to `/login` when the session is
   * gone. The chooser never opens the creation on its own.
   *
   * @constructor
   */
  public constructor() {
    this.store.restoreCreated(
      this.flow.account()?.id ?? null,
      this.handedOver,
      this.creationOutcome,
    );
    afterNextRender(() => {
      if (this.handedOver !== null || this.creationOutcome !== null) {
        this.location.replaceState(
          this.location.path(),
          '',
          withoutCreatedOrganization(this.location.getState()),
        );
      }
    });
    effect(() => {
      if (
        this.store.loadProblem()?.status === 401 ||
        this.store.invitationsProblem()?.status === 401 ||
        this.store.failure()?.problem.status === 401
      ) {
        void this.router.navigateByUrl('/login', { replaceUrl: true });
      }
    });
  }
  // #endregion
  // #region Methods
  /**
   * Method plan
   *
   * @description
   * Label of a plan.
   *
   * @param {string} key - Plan key.
   * @returns {string} Its label.
   */
  protected plan(key: string): string {
    return this.plans[key] ?? key;
  }

  /**
   * Method roleOf
   *
   * @description
   * Label of the person's role in an organization.
   *
   * @param {OrganizationChoice} organization - The organization.
   * @returns {string} The role label.
   */
  protected roleOf(organization: OrganizationChoice): string {
    return this.roles[organization.role];
  }

  /**
   * Method choose
   *
   * @description
   * Moves the session to an organization and opens its workspace.
   *
   * @param {OrganizationChoice} organization - The organization.
   * @returns {Promise<void>} Resolves once handled.
   */
  protected async choose(organization: OrganizationChoice): Promise<void> {
    const destination: string | null = await this.store.choose(organization);
    if (destination !== null && !this.destroyRef.destroyed) {
      await this.router.navigateByUrl(destination, { replaceUrl: true });
    }
  }

  /**
   * Method deletionOf
   *
   * @description
   * The pending deletion of an organization: its own `deletion`, else the one the owner's pending
   * deletions list for it.
   *
   * @param {OrganizationChoice} organization - The organization.
   * @returns {PendingOrganizationDeletion | null} The deletion, or null when none is pending.
   */
  protected deletionOf(organization: OrganizationChoice): PendingOrganizationDeletion | null {
    return (
      organization.deletion ??
      this.deletions
        .listed()
        .find(
          (deletion: OwnedOrganizationDeletion) => deletion.organizationId === organization.id,
        ) ??
      null
    );
  }

  /**
   * Method cancelDeletion
   *
   * @description
   * Cancels the pending deletion of an organization and says how it ended; once cancelled, or no
   * longer cancellable, the organizations are read again, so the row opens it again or leaves.
   *
   * @param {PendingOrganizationDeletion} deletion - The deletion.
   * @param {string} organizationId - The organization.
   * @param {string} organization - Name of the organization.
   * @returns {Promise<void>} Resolves once settled.
   */
  protected async cancelDeletion(
    deletion: PendingOrganizationDeletion,
    organizationId: string,
    organization: string,
  ): Promise<void> {
    this.deletionNotice.set(null);
    const outcome: DeletionCancellation = await this.deletions.cancel(deletion.id, organizationId);
    if (this.destroyRef.destroyed) return;
    switch (outcome) {
      case 'cancelled':
        this.store.reload();
        this.deletionNotice.set({
          text: $localize`:@@auth.organizations.deletion-cancelled:Deletion of ${organization}:organization: cancelled.`,
          error: false,
        });
        return;
      case 'deleted':
        this.store.reload();
        this.deletionNotice.set({
          text: $localize`:@@auth.organizations.deletion-done:${organization}:organization: was deleted for good: its deletion could no longer be cancelled.`,
          error: true,
        });
        return;
      case 'gone':
        this.store.reload();
        this.deletionNotice.set({
          text: $localize`:@@auth.organizations.deletion-gone:The deletion of ${organization}:organization: can no longer be cancelled.`,
          error: true,
        });
        return;
      case 'unavailable':
        this.deletionNotice.set({
          text: $localize`:@@auth.organizations.deletion-unavailable:Cancelling a deletion is unavailable right now. Try again in a moment.`,
          error: true,
        });
        return;
      case 'uncertain':
        this.deletionNotice.set({
          text: $localize`:@@auth.organizations.deletion-uncertain:The cancellation of ${organization}:organization: may not be recorded yet. Check the list again in a moment.`,
          error: true,
        });
        return;
      case 'failed':
        this.deletionNotice.set({
          text: $localize`:@@auth.organizations.deletion-cancel-failed:The deletion could not be cancelled. Try again.`,
          error: true,
        });
        return;
      default:
        return;
    }
  }

  /**
   * Method isNew
   *
   * @description
   * Whether an organization was joined during this visit.
   *
   * @param {OrganizationChoice} organization - The organization.
   * @returns {boolean} Whether it shows `New`.
   */
  protected isNew(organization: OrganizationChoice): boolean {
    return (
      this.store.recovery()?.id === organization.id ||
      this.store.joined().some((item: OrganizationChoice) => item.id === organization.id)
    );
  }

  /**
   * Method refusedLabel
   *
   * @description
   * Status of a refused invitation.
   *
   * @param {ReceivedInvitation} invitation - The invitation.
   * @returns {string} The status.
   */
  protected refusedLabel(invitation: ReceivedInvitation): string {
    return $localize`:@@auth.organizations.refused:Invitation from ${invitation.organizationName}:organization: refused. ${invitation.inviterName}:inviter: can send you a new one.`;
  }

  /**
   * Method transferLabel
   *
   * @description
   * The line of a transfer proposed to the person, as the contract words it (`Camille Martin
   * offers you to become the owner of Atelier Nord`).
   *
   * @param {ReceivedOwnershipTransfer} transfer - The transfer.
   * @returns {string} The line.
   */
  protected transferLabel(transfer: ReceivedOwnershipTransfer): string {
    const organization: string = transfer.organizationName;
    const requester: string | null = transfer.requesterName;
    return requester === null
      ? $localize`:@@auth.organizations.transfer-anonymous:You are offered to become the owner of ${organization}:organization:`
      : $localize`:@@auth.organizations.transfer:${requester}:requester: offers you to become the owner of ${organization}:organization:`;
  }

  /**
   * Method answerTransfer
   *
   * @description
   * Accepts or declines a transfer and says how it ended; an acceptance reads the organizations
   * again, which now show the person as owner. An answer of unknown outcome is never called a
   * failure: what the transfers read again show is said, and for an acceptance that left the
   * transfer no longer pending, the role the organizations read again show.
   *
   * @param {ReceivedOwnershipTransfer} transfer - The transfer.
   * @param {boolean} accept - Whether to accept it.
   * @returns {Promise<void>} Resolves once settled.
   */
  protected async answerTransfer(
    transfer: ReceivedOwnershipTransfer,
    accept: boolean,
  ): Promise<void> {
    this.transferNotice.set(null);
    const answer: ReceivedTransferAnswer = accept
      ? await this.transfers.accept(transfer)
      : await this.transfers.decline(transfer);
    if (this.destroyRef.destroyed) return;
    const organization: string = transfer.organizationName;
    const gone: string = $localize`:@@auth.organizations.transfer-gone:This transfer of ${organization}:organization: is no longer pending.`;
    const roleOf: { readonly id: string; readonly name: string } = {
      id: transfer.organizationId,
      name: organization,
    };
    switch (answer) {
      case 'accepted':
        this.store.reload();
        this.transferNotice.set({
          text: $localize`:@@auth.organizations.transfer-accepted:You are now the owner of ${organization}:organization:.`,
          error: false,
          roleOf: null,
        });
        return;
      case 'declined':
        this.transferNotice.set({
          text: $localize`:@@auth.organizations.transfer-declined:Transfer of ${organization}:organization: declined.`,
          error: false,
          roleOf: null,
        });
        return;
      case 'gone':
      case 'unsettled-gone':
        // An acceptance may be what ended it: the organizations read again tell the role.
        if (accept) this.store.reload();
        this.transferNotice.set({ text: gone, error: false, roleOf: accept ? roleOf : null });
        return;
      case 'unsettled-pending':
        this.transferNotice.set({
          text: $localize`:@@auth.organizations.transfer-unsettled-pending:Your answer about ${organization}:organization: may not be recorded yet: the transfer still shows as pending.`,
          error: true,
          roleOf: null,
        });
        return;
      case 'unsettled':
        if (accept) this.store.reload();
        this.transferNotice.set({
          text: $localize`:@@auth.organizations.transfer-unsettled:Your answer about ${organization}:organization: may not have been recorded. The transfers are read again.`,
          error: true,
          roleOf: accept ? roleOf : null,
        });
        return;
      case 'failed':
        this.transferNotice.set({
          text: $localize`:@@auth.organizations.transfer-failed:Your answer could not be sent. Try again.`,
          error: true,
          roleOf: null,
        });
        return;
      default:
        return;
    }
  }

  /**
   * Method signOut
   *
   * @description
   * Closes the session, then forgets the person's device data and opens `/logged-out` through
   * `SignOut.leaveLocally()`, even when the chooser closed meanwhile.
   *
   * @returns {Promise<void>} Resolves once handled.
   */
  protected async signOut(): Promise<void> {
    if (this.signingOut()) return;
    this.signingOut.set(true);
    this.signOutFailed.set(false);
    const result: StepResult = await this.flow.signOut();
    this.signingOut.set(false);
    if (!result.ok) {
      this.signOutFailed.set(true);
      return;
    }
    await this.signedOut.leaveLocally();
  }
  // #endregion
}
