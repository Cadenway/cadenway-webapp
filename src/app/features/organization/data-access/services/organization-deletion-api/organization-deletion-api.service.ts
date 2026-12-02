import { inject, Service } from '@angular/core';
import {
  type OrganizationDeletionImpact as OrganizationDeletionImpactDto,
  type OrganizationDeletionScheduled,
  OrganizationDeletionService,
  type OwnedOrganizationDeletionPage,
} from '@cadenway/api-client';
import { firstValueFrom, fromEvent, NEVER, type Observable, takeUntil } from 'rxjs';

import type {
  OrganizationDeletionImpact,
  ScheduledOrganizationDeletion,
} from '../../../models/organization-deletion/organization-deletion.interface';
import {
  toDeletionImpact,
  toScheduledDeletion,
} from '../../adapters/organization-deletion/organization-deletion.adapter';

/**
 * Constant PAGE_SIZE
 *
 * @description
 * Pending deletions read per page, the most the contract allows.
 *
 * @type {number}
 */
const PAGE_SIZE: number = 100;

/**
 * Service OrganizationDeletionApi
 *
 * @description
 * The General section's access to the deletion of the current organization
 * (`OrganizationDeletionService` of `openapi/public/organizations.yaml`), for its owner, by
 * session. The impact read and the scheduling carry the organization pin, added by Core's
 * interceptor (`ORGANIZATION_PIN_OPERATIONS`). The scheduling needs a recent authentication
 * (`403 auth.reauthentication-required`, which the caller answers through Account's
 * `ReauthenticationService`), the `Idempotency-Key` of its user action and `If-Match` with the
 * organization version the owner saw. Until organization-service enables the deletion, every route
 * answers `503 upstream.unavailable`.
 */
@Service()
export class OrganizationDeletionApi {
  // #region Properties
  /**
   * Property deletions
   *
   * @description
   * Generated organization deletion operations.
   *
   * @type {OrganizationDeletionService}
   * @readonly
   */
  private readonly deletions: OrganizationDeletionService = inject(OrganizationDeletionService);
  // #endregion

  // #region Methods
  /**
   * Method impact
   *
   * @description
   * Reads what the deletion removes. Aborting the signal cancels the read and rejects.
   *
   * @param {AbortSignal} [signal] - Cancels the read.
   * @returns {Promise<OrganizationDeletionImpact>} The impact, a part the gateway could not read
   * being null.
   */
  public async impact(signal?: AbortSignal): Promise<OrganizationDeletionImpact> {
    signal?.throwIfAborted();
    const aborted: Observable<Event> = signal === undefined ? NEVER : fromEvent(signal, 'abort');
    const impact: OrganizationDeletionImpactDto | null = await firstValueFrom(
      this.deletions.getOrganizationDeletionImpact().pipe(takeUntil(aborted)),
      { defaultValue: null },
    );
    signal?.throwIfAborted();
    if (impact === null) throw new Error('The deletion impact read ended without an answer.');
    return toDeletionImpact(impact);
  }

  /**
   * Method schedule
   *
   * @description
   * Schedules the deletion of the current organization in 30 days. The name is compared by the
   * gateway once trimmed (`422 organization.deletion-confirmation-mismatch`).
   *
   * @param {string} confirmationName - The name typed to confirm.
   * @param {number} version - The organization version the owner saw (`If-Match`).
   * @param {string} idempotencyKey - Key of this user action.
   * @returns {Promise<string>} When the organization will be deleted for good (`deleteAt`).
   */
  public async schedule(
    confirmationName: string,
    version: number,
    idempotencyKey: string,
  ): Promise<string> {
    const scheduled: OrganizationDeletionScheduled = await firstValueFrom(
      this.deletions.scheduleOrganizationDeletion(
        { confirmationName },
        { headers: { 'Idempotency-Key': idempotencyKey, 'If-Match': `"${String(version)}"` } },
      ),
    );
    return scheduled.deleteAt;
  }

  /**
   * Method pending
   *
   * @description
   * Lists every pending deletion of the organizations the person owns, following the pages: it
   * works without a current organization, so it tells whether a scheduling whose answer was lost
   * went through.
   *
   * @returns {Promise<readonly ScheduledOrganizationDeletion[]>} The pending deletions.
   */
  public async pending(): Promise<readonly ScheduledOrganizationDeletion[]> {
    const items: ScheduledOrganizationDeletion[] = [];
    let cursor: string | undefined;
    do {
      const page: OwnedOrganizationDeletionPage = await firstValueFrom(
        this.deletions.listOwnedOrganizationDeletions({ cursor, limit: PAGE_SIZE }),
      );
      items.push(...page.items.map(toScheduledDeletion));
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);
    return items;
  }
  // #endregion
}
