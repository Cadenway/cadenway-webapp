import { inject, Service } from '@angular/core';
import { type InvitationLink, InvitationLinkService } from '@cadenway/api-client';
import { firstValueFrom, fromEvent, NEVER, type Observable, takeUntil } from 'rxjs';

import { readProblem } from '@core/api';

import type {
  InvitationLinkSettings,
  OrganizationInvitationLink,
} from '../../../models/invitation-link/invitation-link.interface';
import {
  toInvitationLink,
  toInvitationLinkCreation,
} from '../../adapters/invitation-link/invitation-link.adapter';

/**
 * Service InvitationLinkApi
 *
 * @description
 * The Members section's access to the reusable invitation link of the current organization
 * (`InvitationLinkService` of `openapi/public/members.yaml`), owner and administrators only, by
 * session. The creation and the regeneration each give a new token, so each carries the
 * `Idempotency-Key` of its user action: the same key replays the original answer and its token
 * without rotating again, or answers `409 invitation-link.replay-superseded` once a later change
 * replaced that link. The organization pin is added by Core's interceptor.
 */
@Service()
export class InvitationLinkApi {
  // #region Properties
  /**
   * Property links
   *
   * @description
   * Generated invitation link operations.
   *
   * @type {InvitationLinkService}
   * @readonly
   */
  private readonly links: InvitationLinkService = inject(InvitationLinkService);
  // #endregion

  // #region Methods
  /**
   * Method current
   *
   * @description
   * Reads the link, expired or not; null when there is none (`404 invitation-link.not-found`,
   * the switch is off). Aborting the signal cancels the read and rejects.
   *
   * @param {AbortSignal} [signal] - Cancels the read.
   * @returns {Promise<OrganizationInvitationLink | null>} The link, or null.
   */
  public async current(signal?: AbortSignal): Promise<OrganizationInvitationLink | null> {
    signal?.throwIfAborted();
    const aborted: Observable<Event> = signal === undefined ? NEVER : fromEvent(signal, 'abort');
    try {
      const link: InvitationLink | null = await firstValueFrom(
        this.links.getInvitationLink().pipe(takeUntil(aborted)),
        { defaultValue: null },
      );
      signal?.throwIfAborted();
      if (link === null) throw new Error('The invitation link read ended without an answer.');
      return toInvitationLink(link);
    } catch (error: unknown) {
      const problem: ReturnType<typeof readProblem> = readProblem(error);
      if (problem?.status === 404 && problem.code === 'invitation-link.not-found') return null;
      throw error;
    }
  }

  /**
   * Method create
   *
   * @description
   * Turns the link on with new settings, replacing any link; its token works at once.
   *
   * @param {InvitationLinkSettings} settings - The settings.
   * @param {string} idempotencyKey - Key of this user action.
   * @returns {Promise<OrganizationInvitationLink>} The new link.
   */
  public async create(
    settings: InvitationLinkSettings,
    idempotencyKey: string,
  ): Promise<OrganizationInvitationLink> {
    return toInvitationLink(
      await firstValueFrom(
        this.links.createInvitationLink(toInvitationLinkCreation(settings), {
          headers: { 'Idempotency-Key': idempotencyKey },
        }),
      ),
    );
  }

  /**
   * Method regenerate
   *
   * @description
   * Gives the link a new token with its settings, its days starting again; the previous token
   * stops working at once.
   *
   * @param {string} idempotencyKey - Key of this user action.
   * @returns {Promise<OrganizationInvitationLink>} The regenerated link.
   */
  public async regenerate(idempotencyKey: string): Promise<OrganizationInvitationLink> {
    return toInvitationLink(
      await firstValueFrom(
        this.links.regenerateInvitationLink({}, { headers: { 'Idempotency-Key': idempotencyKey } }),
      ),
    );
  }

  /**
   * Method disable
   *
   * @description
   * Turns the link off; disabling it again answers `204` too.
   *
   * @returns {Promise<void>} Resolves once disabled.
   */
  public async disable(): Promise<void> {
    await firstValueFrom(this.links.disableInvitationLink(), { defaultValue: undefined });
  }
  // #endregion
}
