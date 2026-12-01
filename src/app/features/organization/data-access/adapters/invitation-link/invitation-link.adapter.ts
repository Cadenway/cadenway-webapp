import type { InvitationLink, InvitationLinkCreation } from '@cadenway/api-client';

import type {
  InvitationLinkSettings,
  OrganizationInvitationLink,
} from '../../../models/invitation-link/invitation-link.interface';

/**
 * Function toInvitationLink
 *
 * @description
 * Maps the invitation link of the API to the one the Members section shows.
 *
 * @param {InvitationLink} link - The link.
 * @returns {OrganizationInvitationLink} The link shown.
 */
export function toInvitationLink(link: InvitationLink): OrganizationInvitationLink {
  return {
    id: link.id,
    token: link.token,
    role: link.role,
    validityDays: link.validityDays,
    allowedEmailDomain: link.allowedEmailDomain,
    expired: link.status === 'expired',
    expiresAt: link.expiresAt,
  };
}

/**
 * Function toInvitationLinkCreation
 *
 * @description
 * The body of a creation: the role `member`, the days and the domain, or none.
 *
 * @param {InvitationLinkSettings} settings - The settings chosen.
 * @returns {InvitationLinkCreation} The body.
 */
export function toInvitationLinkCreation(settings: InvitationLinkSettings): InvitationLinkCreation {
  return {
    role: 'member',
    validityDays: settings.validityDays,
    allowedEmailDomain: settings.allowedEmailDomain,
  };
}
