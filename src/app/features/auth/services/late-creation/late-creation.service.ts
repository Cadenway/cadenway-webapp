import { Service, type Signal, signal, type WritableSignal } from '@angular/core';

import type { OrganizationChoice } from '../../models/organization/organization.interface';

/**
 * Interface PendingCreation
 *
 * @description
 * An organization creation that got no answer within its bound and may still be applied.
 */
export interface PendingCreation {
  // #region Properties
  /**
   * Property accountId
   *
   * @description
   * The account that asked for the creation.
   *
   * @type {string}
   * @readonly
   */
  readonly accountId: string;

  /**
   * Property name
   *
   * @description
   * The submitted organization name.
   *
   * @type {string}
   * @readonly
   */
  readonly name: string;

  /**
   * Property ownedBefore
   *
   * @description
   * Ids of the organizations the account owned when the creation was submitted, or null when
   * that read had not answered or failed. Only an owned organization of the submitted name that
   * is not among them can be the new one; without them, only the creation's own answer ends the
   * pending state.
   *
   * @type {readonly string[] | null}
   * @readonly
   */
  readonly ownedBefore: readonly string[] | null;
  // #endregion
}

/**
 * Interface CreationSettlement
 *
 * @description
 * How a pending creation ended once its late answer arrived. Each settlement is a new object, so
 * a reader can tell two settlements apart.
 */
export interface CreationSettlement {
  // #region Properties
  /**
   * Property accountId
   *
   * @description
   * The account that asked for the creation.
   *
   * @type {string}
   * @readonly
   */
  readonly accountId: string;

  /**
   * Property created
   *
   * @description
   * The created organization, or null when the creation failed or the account changed meanwhile.
   *
   * @type {OrganizationChoice | null}
   * @readonly
   */
  readonly created: OrganizationChoice | null;
  // #endregion
}

/**
 * Service LateCreation
 *
 * @description
 * Relays an organization creation whose outcome is unknown (`CreationOutcomeUnknownError`) from
 * the creation page, which has already left for the chooser, to the chooser open meanwhile. While
 * the creation is `pending`, the chooser says it may still be under way and the creation refuses a
 * second one for the same account. Its late answer clears `pending` and publishes a `settled`
 * value; the chooser then reads the recovery records again and reloads its list. A chooser list
 * that shows a new owned organization of that name, absent from the `ownedBefore` snapshot,
 * reconciles it too (`reconcile`); without a snapshot only the answer does. It lives in memory: after a reload,
 * only the recovery records the creation stored for a late success remain (`AuthStorageService`).
 */
@Service()
export class LateCreation {
  // #region Properties
  /**
   * Property pendingState
   *
   * @description
   * The creation awaiting its late answer, or null.
   *
   * @type {WritableSignal<PendingCreation | null>}
   * @readonly
   */
  private readonly pendingState: WritableSignal<PendingCreation | null> = signal(null);

  /**
   * Property settledState
   *
   * @description
   * The last settlement, or null before any.
   *
   * @type {WritableSignal<CreationSettlement | null>}
   * @readonly
   */
  private readonly settledState: WritableSignal<CreationSettlement | null> = signal(null);

  /**
   * Property pending
   *
   * @description
   * The creation awaiting its late answer, or null.
   *
   * @type {Signal<PendingCreation | null>}
   * @readonly
   */
  public readonly pending: Signal<PendingCreation | null> = this.pendingState.asReadonly();

  /**
   * Property settled
   *
   * @description
   * The last settlement of a pending creation, or null before any.
   *
   * @type {Signal<CreationSettlement | null>}
   * @readonly
   */
  public readonly settled: Signal<CreationSettlement | null> = this.settledState.asReadonly();
  // #endregion

  // #region Methods
  /**
   * Method follow
   *
   * @description
   * Marks a creation as pending until its late answer settles, then publishes that answer. A
   * later creation replaces the pending one; the earlier answer is still published.
   *
   * @param {PendingCreation} creation - The creation without an answer.
   * @param {Promise<OrganizationChoice | null>} late - Its organization once the late answer
   * confirms it and the caller has recorded it, else null. A rejection counts as null.
   */
  public follow(creation: PendingCreation, late: Promise<OrganizationChoice | null>): void {
    this.pendingState.set(creation);
    void late
      .catch((): null => null)
      .then((created: OrganizationChoice | null): void => {
        if (this.pendingState() === creation) this.pendingState.set(null);
        this.settledState.set({ accountId: creation.accountId, created });
      });
  }

  /**
   * Method reconcile
   *
   * @description
   * Ends the pending state of a creation that a read of the organizations already shows; its late
   * answer is still published.
   *
   * @param {PendingCreation} creation - The creation the read showed.
   */
  public reconcile(creation: PendingCreation): void {
    if (this.pendingState() === creation) this.pendingState.set(null);
  }
  // #endregion
}
