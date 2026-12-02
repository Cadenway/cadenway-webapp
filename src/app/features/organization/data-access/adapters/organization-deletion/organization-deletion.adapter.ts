import type {
  OrganizationDeletionImpact as OrganizationDeletionImpactDto,
  OwnedOrganizationDeletion,
} from '@cadenway/api-client';

import type {
  OrganizationDeletionImpact,
  ScheduledOrganizationDeletion,
} from '../../../models/organization-deletion/organization-deletion.interface';

/**
 * Function toDeletionImpact
 *
 * @description
 * Keeps the numbers the danger zone shows. A part `partial` names (`content` for the spaces and
 * tasks, `storage` for the files) is null even if a number came with it, so a text never shows a
 * count the gateway says is incomplete; a part a later contract adds is ignored.
 *
 * @param {OrganizationDeletionImpactDto} impact - The gateway's answer.
 * @returns {OrganizationDeletionImpact} The impact shown.
 */
export function toDeletionImpact(
  impact: OrganizationDeletionImpactDto,
): OrganizationDeletionImpact {
  const contentMissing: boolean = impact.partial.includes('content');
  const storageMissing: boolean = impact.partial.includes('storage');
  return {
    members: impact.members,
    guests: impact.guests,
    spaces: contentMissing ? null : impact.spaces,
    tasks: contentMissing ? null : impact.tasks,
    storageBytes: storageMissing ? null : impact.storageBytes,
  };
}

/**
 * Function toScheduledDeletion
 *
 * @description
 * Keeps what the General page checks of a pending deletion listed for the owner.
 *
 * @param {OwnedOrganizationDeletion} deletion - A listed deletion.
 * @returns {ScheduledOrganizationDeletion} The deletion.
 */
export function toScheduledDeletion(
  deletion: OwnedOrganizationDeletion,
): ScheduledOrganizationDeletion {
  return {
    id: deletion.id,
    organizationId: deletion.organizationId,
    deleteAt: deletion.deleteAt,
  };
}
