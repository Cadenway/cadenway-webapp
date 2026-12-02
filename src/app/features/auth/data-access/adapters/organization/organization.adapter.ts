import type {
  InvitationLinkPreview as InvitationLinkPreviewDto,
  JoinedOrganization,
  MyOrganization,
  Organization,
  OwnedOrganizationDeletion as OwnedOrganizationDeletionDto,
  ReceivedInvitation as ReceivedInvitationDto,
  ReceivedOwnershipTransfer as ReceivedOwnershipTransferDto,
} from '@cadenway/api-client';

import type {
  InvitationLinkPreview,
  OrganizationChoice,
  OwnedOrganizationDeletion,
  ReceivedInvitation,
  ReceivedOwnershipTransfer,
} from '../../../models/organization/organization.interface';

/**
 * Function organizationChoice
 *
 * @description
 * Keeps the fields the chooser shows of an organization of the caller.
 *
 * @param {MyOrganization | JoinedOrganization | Organization} organization - A listed, joined or
 * created organization.
 * @returns {OrganizationChoice} The chooser entry.
 */
export function organizationChoice(
  organization: MyOrganization | JoinedOrganization | Organization,
): OrganizationChoice {
  return {
    id: organization.id,
    name: organization.name,
    slug: organization.slug,
    role: organization.role,
    memberCount: organization.memberCount,
    plan: organization.plan,
    deletion:
      'deletion' in organization && organization.deletion
        ? { id: organization.deletion.id, deleteAt: organization.deletion.deleteAt }
        : null,
  };
}

/**
 * Function ownedOrganizationDeletion
 *
 * @description
 * Keeps what the chooser shows of a pending deletion of an organization the person owns.
 *
 * @param {OwnedOrganizationDeletionDto} deletion - A listed deletion.
 * @returns {OwnedOrganizationDeletion} The chooser entry.
 */
export function ownedOrganizationDeletion(
  deletion: OwnedOrganizationDeletionDto,
): OwnedOrganizationDeletion {
  return {
    id: deletion.id,
    organizationId: deletion.organizationId,
    organizationName: deletion.name,
    deleteAt: deletion.deleteAt,
  };
}

/**
 * Function receivedInvitation
 *
 * @description
 * Keeps the fields the chooser shows of an invitation addressed to the caller.
 *
 * @param {ReceivedInvitationDto} invitation - The invitation as the gateway lists it.
 * @returns {ReceivedInvitation} The chooser entry.
 */
export function receivedInvitation(invitation: ReceivedInvitationDto): ReceivedInvitation {
  return {
    id: invitation.id,
    organizationName: invitation.organization.name,
    role: invitation.role,
    inviterName: invitation.invitedBy.name,
    expiresAt: invitation.expiresAt,
  };
}

/**
 * Function invitationLinkPreview
 *
 * @description
 * Keeps what the join page shows of a working invitation link.
 *
 * @param {InvitationLinkPreviewDto} preview - The inspection's answer.
 * @returns {InvitationLinkPreview} The preview.
 */
export function invitationLinkPreview(preview: InvitationLinkPreviewDto): InvitationLinkPreview {
  return {
    organizationId: preview.organization.id,
    organizationName: preview.organization.name,
    description: preview.organization.description,
    memberCount: preview.organization.memberCount,
    role: preview.role,
    allowedEmailDomain: preview.allowedEmailDomain,
    expiresAt: preview.expiresAt,
  };
}

/**
 * Function receivedOwnershipTransfer
 *
 * @description
 * Keeps what the chooser shows of a transfer of ownership proposed to the person.
 *
 * @param {ReceivedOwnershipTransferDto} transfer - A pending transfer.
 * @returns {ReceivedOwnershipTransfer} The chooser entry.
 */
export function receivedOwnershipTransfer(
  transfer: ReceivedOwnershipTransferDto,
): ReceivedOwnershipTransfer {
  return {
    id: transfer.id,
    organizationId: transfer.organization.id,
    organizationName: transfer.organization.name,
    organizationSlug: transfer.organization.slug,
    requesterName: transfer.requestedBy.name,
    expiresAt: transfer.expiresAt,
  };
}
