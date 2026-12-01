import {
  Component,
  computed,
  effect,
  input,
  type InputSignal,
  model,
  type ModelSignal,
  output,
  type OutputEmitterRef,
  type Signal,
  signal,
  untracked,
  type WritableSignal,
} from '@angular/core';
import { CwAlert, CwAlertActions, CwAlertDescription } from '@cadenway/ui/components/alert';
import { CwButton } from '@cadenway/ui/components/button';
import {
  CwDialog,
  CwDialogClose,
  CwDialogDescription,
  CwDialogFooter,
  CwDialogHeader,
  CwDialogTitle,
} from '@cadenway/ui/components/dialog';
import { CwSelect, CwSelectGroup, CwSelectOption } from '@cadenway/ui/components/select';
import { CwSkeleton } from '@cadenway/ui/components/skeleton';

import { initialsOf } from '@shared/initials';

import type { TransferCandidate } from '../../../models/ownership-transfer/ownership-transfer.interface';

/**
 * Component TransferOwnershipDialog
 *
 * @description
 * The owner's `Transfer ownership of <organization>?` dialog (`Organisation.dc.html` lines
 * 695-702): the mockup's text, the `New owner` picker grouped into `Administrators` then
 * `Members` (guests and the owner are never offered), the first one chosen, and its note, then
 * `Cancel` and `Transfer ownership`, which emits the chosen membership (`submitted`). While the
 * candidates are read, a skeleton replaces the picker; a failed read shows an inline error with
 * `Retry` (`retried`); an organization without administrators or members says nobody can become
 * the owner and keeps `Transfer ownership` disabled, as the mockup's `transferBlocked`. The dialog
 * cannot close while its request is sent (`pending`).
 */
@Component({
  selector: 'cw-transfer-ownership-dialog',
  imports: [
    CwAlert,
    CwAlertActions,
    CwAlertDescription,
    CwButton,
    CwDialog,
    CwDialogClose,
    CwDialogDescription,
    CwDialogFooter,
    CwDialogHeader,
    CwDialogTitle,
    CwSelect,
    CwSelectGroup,
    CwSelectOption,
    CwSkeleton,
  ],
  templateUrl: './transfer-ownership-dialog.component.html',
})
export class TransferOwnershipDialog {
  // #region Properties
  /**
   * Property open
   *
   * @description
   * Whether the dialog shows.
   *
   * @type {ModelSignal<boolean>}
   * @readonly
   */
  public readonly open: ModelSignal<boolean> = model<boolean>(false);

  /**
   * Property organizationName
   *
   * @description
   * Name of the organization, in the title.
   *
   * @type {InputSignal<string>}
   * @readonly
   */
  public readonly organizationName: InputSignal<string> = input<string>('');

  /**
   * Property candidates
   *
   * @description
   * The administrators and members, null until read.
   *
   * @type {InputSignal<readonly TransferCandidate[] | null>}
   * @readonly
   */
  public readonly candidates: InputSignal<readonly TransferCandidate[] | null> = input<
    readonly TransferCandidate[] | null
  >(null);

  /**
   * Property failed
   *
   * @description
   * Whether the candidates could not be read.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly failed: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property pending
   *
   * @description
   * Whether the request is being sent.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly pending: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property submitted
   *
   * @description
   * Emits the membership of the proposed owner.
   *
   * @type {OutputEmitterRef<string>}
   * @readonly
   */
  public readonly submitted: OutputEmitterRef<string> = output<string>();

  /**
   * Property retried
   *
   * @description
   * Emits when `Retry` of a failed read is pressed.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly retried: OutputEmitterRef<void> = output();

  /**
   * Property chosen
   *
   * @description
   * The membership chosen, or null.
   *
   * @type {WritableSignal<string | null>}
   * @readonly
   */
  protected readonly chosen: WritableSignal<string | null> = signal<string | null>(null);

  /**
   * Property administrators
   *
   * @description
   * The administrators, first in the picker.
   *
   * @type {Signal<readonly TransferCandidate[]>}
   * @readonly
   */
  protected readonly administrators: Signal<readonly TransferCandidate[]> = computed(
    (): readonly TransferCandidate[] =>
      (this.candidates() ?? []).filter(
        (candidate: TransferCandidate) => candidate.role === 'admin',
      ),
  );

  /**
   * Property members
   *
   * @description
   * The members, after the administrators.
   *
   * @type {Signal<readonly TransferCandidate[]>}
   * @readonly
   */
  protected readonly members: Signal<readonly TransferCandidate[]> = computed(
    (): readonly TransferCandidate[] =>
      (this.candidates() ?? []).filter(
        (candidate: TransferCandidate) => candidate.role === 'member',
      ),
  );

  /**
   * Property title
   *
   * @description
   * `Transfer ownership of <organization>?`.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly title: Signal<string> = computed((): string => {
    const name: string = this.organizationName();
    return $localize`:@@organization.general.transfer-dialog-title:Transfer ownership of ${name}:organization:?`;
  });

  /**
   * Property blocked
   *
   * @description
   * Whether `Transfer ownership` is disabled: nobody chosen, or the request under way.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly blocked: Signal<boolean> = computed(
    (): boolean => this.chosen() === null || this.pending(),
  );
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Chooses the first candidate, administrators first, as the mockup does, whenever the candidates
   * arrive and the choice is not among them.
   *
   * @constructor
   */
  public constructor() {
    effect((): void => {
      const ordered: readonly TransferCandidate[] = [...this.administrators(), ...this.members()];
      untracked((): void => {
        const chosen: string | null = this.chosen();
        if (!ordered.some((candidate: TransferCandidate) => candidate.memberId === chosen)) {
          this.chosen.set(ordered[0]?.memberId ?? null);
        }
      });
    });
  }
  // #endregion

  // #region Methods
  /**
   * Method initials
   *
   * @description
   * The initials of a candidate.
   *
   * @param {TransferCandidate} candidate - The candidate.
   * @returns {string} The initials.
   */
  protected initials(candidate: TransferCandidate): string {
    return initialsOf(candidate.name);
  }

  /**
   * Method pick
   *
   * @description
   * Keeps the candidate chosen.
   *
   * @param {string | null} memberId - The membership.
   */
  protected pick(memberId: string | null): void {
    this.chosen.set(memberId);
  }

  /**
   * Method send
   *
   * @description
   * Emits the chosen membership.
   *
   * @param {Event} event - The form's submit event.
   */
  protected send(event: Event): void {
    event.preventDefault();
    const chosen: string | null = this.chosen();
    if (chosen !== null && !this.pending()) this.submitted.emit(chosen);
  }
  // #endregion
}
