import {
  afterNextRender,
  Component,
  computed,
  effect,
  inject,
  Injector,
  input,
  LOCALE_ID,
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
 * the seats in use (nor one) nor above 10,000, and the hint: `No change.`, `+<n> seats, billed pro rata from today.` or
 * `<n> seats removed at the next renewal.`. Each open starts from the billed seats. `error` shows
 * a refusal under the hint (seats in use above the request, seats that cannot change).
 *
 * The field commits typing on blur or Enter; `Update seats` sends exactly the seats it displays,
 * and is disabled while it is empty or outside the bounds (as typed, before the field clamps them
 * on commit), whose hint then names the bounds. An emptied field, once committed, shows the last
 * valid seats again.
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
   * The seats the field holds, bound to it both ways; null only for the moment between an emptied
   * field's commit and the restoring of `kept`.
   *
   * @type {WritableSignal<number | null>}
   * @readonly
   */
  protected readonly draft: WritableSignal<number | null> = signal<number | null>(1);

  /**
   * Property typed
   *
   * @description
   * What the field shows while typing has not been committed yet (`cw-number-field` commits on
   * blur or Enter): a number, null for an empty field, or undefined when the field shows `draft`.
   *
   * @type {WritableSignal<number | null | undefined>}
   * @readonly
   */
  private readonly typed: WritableSignal<number | null | undefined> = signal<
    number | null | undefined
  >(undefined);

  /**
   * Property kept
   *
   * @description
   * The last valid seats, which an emptied field shows again once committed.
   *
   * @type {number}
   */
  private kept: number = 1;

  /**
   * Property injector
   *
   * @description
   * Injector of the dialog, to restore an emptied field after the render that emptied it.
   *
   * @type {Injector}
   * @readonly
   */
  private readonly injector: Injector = inject(Injector);

  /**
   * Property locale
   *
   * @description
   * Locale of the bounds.
   *
   * @type {string}
   * @readonly
   */
  private readonly locale: string = inject(LOCALE_ID);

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
   * Property displayed
   *
   * @description
   * The seats the field displays, as typed, or null while it is empty: exactly what
   * `Update seats` sends.
   *
   * @type {Signal<number | null>}
   * @readonly
   */
  protected readonly displayed: Signal<number | null> = computed((): number | null => {
    const typed: number | null | undefined = this.typed();
    return typed === undefined ? this.draft() : typed;
  });

  /**
   * Property outOfBounds
   *
   * @description
   * Whether the seats displayed are below the seats in use (or one) or above 10,000, as typed
   * before the field clamps them on blur or Enter.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly outOfBounds: Signal<boolean> = computed((): boolean => {
    const seats: number | null = this.displayed();
    return seats !== null && (seats < this.minimum() || seats > this.maximum);
  });

  /**
   * Property sendable
   *
   * @description
   * Whether `Update seats` may send the seats displayed: a number within the bounds.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly sendable: Signal<boolean> = computed(
    (): boolean => this.displayed() !== null && !this.outOfBounds(),
  );

  /**
   * Property hint
   *
   * @description
   * What the change displayed does; seats outside the bounds tell the bounds instead, and an
   * empty field tells no change.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly hint: Signal<string> = computed((): string => {
    if (this.outOfBounds()) {
      const format: Intl.NumberFormat = new Intl.NumberFormat(this.locale);
      const least: string = format.format(this.minimum());
      const most: string = format.format(this.maximum);
      return $localize`:@@organization.billing.seats-hint-bounds:Enter from ${least}:least: to ${most}:most: seats.`;
    }
    const difference: number = (this.displayed() ?? this.billed()) - this.billed();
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
        this.kept = this.billed();
        this.typed.set(undefined);
        this.draft.set(this.kept);
      });
    });
  }
  // #endregion

  // #region Methods
  /**
   * Method follow
   *
   * @description
   * Follows what the field shows while typing, before it commits: a whole number, or null when
   * emptied. The field accepts digits only.
   *
   * @param {Event} event - The input event of the field's text box.
   */
  protected follow(event: Event): void {
    const target: EventTarget | null = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    const text: string = target.value.trim();
    this.typed.set(/^\d+$/u.test(text) ? Number(text) : null);
  }

  /**
   * Method pick
   *
   * @description
   * Takes the seats the field committed, kept within the bounds. An emptied field commits null:
   * the field then shows the last valid seats again, after the render that emptied it, so it never
   * displays nothing while another number would be sent.
   *
   * @param {number | null} seats - The field's committed value.
   */
  protected pick(seats: number | null): void {
    this.typed.set(undefined);
    if (seats === null || !Number.isFinite(seats)) {
      this.draft.set(null);
      afterNextRender(
        (): void => {
          this.draft.set(this.kept);
        },
        { injector: this.injector },
      );
      return;
    }
    this.kept = this.bounded(seats);
    this.draft.set(this.kept);
  }

  /**
   * Method save
   *
   * @description
   * Emits the seats the field displays, unless it is empty, outside the bounds or the change
   * waits.
   */
  protected save(): void {
    const seats: number | null = this.displayed();
    if (!this.pending() && seats !== null && this.sendable()) this.submitted.emit(seats);
  }

  /**
   * Method bounded
   *
   * @description
   * Seats within the bounds, as a whole number.
   *
   * @param {number} seats - Seats.
   * @returns {number} The seats between the minimum and the maximum.
   */
  private bounded(seats: number): number {
    return Math.min(this.maximum, Math.max(this.minimum(), Math.round(seats)));
  }
  // #endregion
}
