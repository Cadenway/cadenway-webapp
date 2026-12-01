import { inject, Service } from '@angular/core';
import { type OwnershipTransfer, OwnershipTransferService } from '@cadenway/api-client';
import { firstValueFrom, fromEvent, NEVER, type Observable, takeUntil } from 'rxjs';

import { readProblem } from '@core/api';

import type { PendingOwnershipTransfer } from '../../../models/ownership-transfer/ownership-transfer.interface';
import { toPendingTransfer } from '../../adapters/ownership-transfer/ownership-transfer.adapter';

/**
 * Service OwnershipTransferApi
 *
 * @description
 * The General section's access to the transfer of ownership of the current organization
 * (`OwnershipTransferService` of `openapi/public/organizations.yaml`), for its owner, by session.
 * A request needs a recent authentication (`403 auth.reauthentication-required`, which the caller
 * answers through Account's `ReauthenticationService`), carries the `Idempotency-Key` of its user
 * action and `If-Match` with the organization version the owner saw. Until organization-service
 * enables the transfers, every route answers `503 upstream.unavailable`. The organization pin is
 * added by Core's interceptor.
 */
@Service()
export class OwnershipTransferApi {
  // #region Properties
  /**
   * Property transfers
   *
   * @description
   * Generated transfer of ownership operations.
   *
   * @type {OwnershipTransferService}
   * @readonly
   */
  private readonly transfers: OwnershipTransferService = inject(OwnershipTransferService);
  // #endregion

  // #region Methods
  /**
   * Method current
   *
   * @description
   * Reads the latest transfer while pending or expired; null without one
   * (`404 ownership-transfer.not-found`). Aborting the signal cancels the read and rejects.
   *
   * @param {AbortSignal} [signal] - Cancels the read.
   * @returns {Promise<PendingOwnershipTransfer | null>} The transfer, or null.
   */
  public async current(signal?: AbortSignal): Promise<PendingOwnershipTransfer | null> {
    signal?.throwIfAborted();
    const aborted: Observable<Event> = signal === undefined ? NEVER : fromEvent(signal, 'abort');
    try {
      const transfer: OwnershipTransfer | null = await firstValueFrom(
        this.transfers.getOwnershipTransfer().pipe(takeUntil(aborted)),
        { defaultValue: null },
      );
      signal?.throwIfAborted();
      if (transfer === null) throw new Error('The transfer read ended without an answer.');
      return toPendingTransfer(transfer);
    } catch (error: unknown) {
      const problem: ReturnType<typeof readProblem> = readProblem(error);
      if (problem?.status === 404 && problem.code === 'ownership-transfer.not-found') return null;
      throw error;
    }
  }

  /**
   * Method request
   *
   * @description
   * Asks a member to become the owner, replacing a pending request.
   *
   * @param {string} memberId - The proposed owner's membership.
   * @param {number} version - The organization version the owner saw (`If-Match`).
   * @param {string} idempotencyKey - Key of this user action.
   * @returns {Promise<PendingOwnershipTransfer>} The pending transfer.
   */
  public async request(
    memberId: string,
    version: number,
    idempotencyKey: string,
  ): Promise<PendingOwnershipTransfer> {
    return toPendingTransfer(
      await firstValueFrom(
        this.transfers.requestOwnershipTransfer(
          { memberId },
          { headers: { 'Idempotency-Key': idempotencyKey, 'If-Match': `"${String(version)}"` } },
        ),
      ),
    );
  }

  /**
   * Method cancel
   *
   * @description
   * Cancels the pending transfer; without one, answers `204` all the same.
   *
   * @returns {Promise<void>} Resolves once cancelled.
   */
  public async cancel(): Promise<void> {
    await firstValueFrom(this.transfers.cancelOwnershipTransfer(), { defaultValue: undefined });
  }
  // #endregion
}
