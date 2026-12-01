import type { OwnershipTransfer } from '@cadenway/api-client';

import type { PendingOwnershipTransfer } from '../../../models/ownership-transfer/ownership-transfer.interface';

/**
 * Function toPendingTransfer
 *
 * @description
 * Keeps what the danger zone shows of a transfer.
 *
 * @param {OwnershipTransfer} transfer - The transfer.
 * @returns {PendingOwnershipTransfer} The transfer shown.
 */
export function toPendingTransfer(transfer: OwnershipTransfer): PendingOwnershipTransfer {
  return {
    id: transfer.id,
    expired: transfer.status === 'expired',
    recipientMemberId: transfer.to.memberId,
    recipientName: transfer.to.name,
    expiresAt: transfer.expiresAt,
  };
}
