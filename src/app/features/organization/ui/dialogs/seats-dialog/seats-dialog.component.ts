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
import { CwButton } from '@cadenway/ui/components/button';
import {
  CwDialog,
  CwDialogClose,
  CwDialogDescription,
  CwDialogFooter,
  CwDialogHeader,
  CwDialogTitle,
} from '@cadenway/ui/components/dialog';
import { CwNumberField } from '@cadenway/ui/components/number-field';
import { NgIcon } from '@ng-icons/core';

/**
 * Constant MAX_SEATS
 *
 * @description
 * Most seats a self-service subscription may ask for (`BillingSeatQuantityRequest`).
 *
 * @type {number}
 */
const MAX_SEATS: number = 10_000;

/**
 * Component SeatsDialog
 *
 * @description
 * `Manage seats` of `Organisation.dc.html` lines 672-687: the seats to bill in a `cw-number-field`
 * labelled `Seats`, typed or changed one by one with `Remove a seat` and `Add a seat`, never below
 * the seats in use (nor one) nor above 10,000,
 * and the hint: `No change.`, `+<n> seats, billed pro rata from today.` or
 * `<n> seats removed at the next renewal.`. Each open starts from the billed seats. `error` shows
 * a refusal under the hint (seats in use above the request, seats that cannot change).
 *
 * Presentational: `Update seats` emits the quantity; the page closes the dialog once Billing
 * answered. While `pending`, the dialog and its controls wait.
 */
@Component({
  selector: 'cw-seats-dialog',
  imports: [
    CwButton,
    CwDialog,
    CwDialogClose,
    CwDialogDescription,
    CwDialogFooter,
    CwDialogHeader,
    CwDialogTitle,
    CwNumberField,
    NgIcon,
  ],
  templateUrl: './seats-dialog.component.html',
})
export class SeatsDialog {
  // #region Properties
  /**
   * Property open
   *
   * @description
   * Whether the dialog is open.
   *
   * @type {ModelSignal<boolean>}
   * @readonly
   */
  public readonly open: ModelSignal<boolean> = model<boolean>(false);

  /**
   * Property billed
   *
   * @description
   * Seats billed for the current period.
   *
   * @type {InputSignal<number>}
   * @readonly
   */
  public readonly billed: InputSignal<number> = input.required<number>();

  /**
   * Property used
   *
   * @description
   * Seats in use, the least the owner may keep.
   *
   * @type {InputSignal<number>}
   * @readonly
   */
  public readonly used: InputSignal<number> = input.required<number>();

  /**
   * Property pending
   *
   * @description
   * Whether the change waits for Billing.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly pending: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property error
   *
   * @description
   * A refusal to show under the hint, or null.
   *
   * @type {InputSignal<string | null>}
   * @readonly
   */
  public readonly error: InputSignal<string | null> = input<string | null>(null);

  /**
   * Property submitted
   *
   * @description
   * Emitted with the seats to bill.
   *
   * @type {OutputEmitterRef<number>}
   * @readonly
   */
  public readonly submitted: OutputEmitterRef<number> = output<number>();

  /**
   * Property draft
   *
   * @description
   * The seats shown.
   *
   * @type {WritableSignal<number>}
   * @readonly
   */
  protected readonly draft: WritableSignal<number> = signal<number>(1);

  /**
   * Property minimum
   *
   * @description
   * The least seats: those in use, at least one.
   *
   * @type {Signal<number>}
   * @readonly
   */
  protected readonly minimum: Signal<number> = computed((): number => Math.max(1, this.used()));

  /**
   * Property maximum
   *
   * @description
   * The most seats self-service accepts.
   *
   * @type {number}
   * @readonly
   */
  protected readonly maximum: number = MAX_SEATS;

  /**
   * Property hint
   *
   * @description
   * What the change does.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly hint: Signal<string> = computed((): string => {
    const difference: number = this.draft() - this.billed();
    if (difference === 0) return $localize`:@@organization.billing.seats-hint-none:No change.`;
    if (difference > 0) {
      return difference === 1
        ? $localize`:@@organization.billing.seats-hint-more-one:+1 seat, billed pro rata from today.`
        : $localize`:@@organization.billing.seats-hint-more:+${difference}:count: seats, billed pro rata from today.`;
    }
    const removed: number = -difference;
    return removed === 1
      ? $localize`:@@organization.billing.seats-hint-fewer-one:1 seat removed at the next renewal.`
      : $localize`:@@organization.billing.seats-hint-fewer:${removed}:count: seats removed at the next renewal.`;
  });
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Starts each open from the billed seats.
   *
   * @constructor
   */
  public constructor() {
    effect((): void => {
      if (!this.open()) return;
      untracked((): void => {
        this.draft.set(this.billed());
      });
    });
  }
  // #endregion

  // #region Methods
  /**
   * Method pick
   *
   * @description
   * Takes the seats the field committed, kept within the bounds; an emptied field keeps the seats
   * shown.
   *
   * @param {number | null} seats - The field's value.
   */
  protected pick(seats: number | null): void {
    if (seats === null || !Number.isFinite(seats)) return;
    this.draft.set(Math.min(this.maximum, Math.max(this.minimum(), Math.round(seats))));
  }

  /**
   * Method save
   *
   * @description
   * Emits the seats to bill, unless the change waits.
   */
  protected save(): void {
    if (!this.pending()) this.submitted.emit(this.draft());
  }
  // #endregion
}
