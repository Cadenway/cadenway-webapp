import {
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  type InputSignal,
  output,
  type OutputEmitterRef,
  type OutputRefSubscription,
} from '@angular/core';
import { CwMenu } from '@cadenway/ui/components/menu';

import type { SheetRow } from '../../../models/sheet-view/sheet-view.interface';
import { activatedFromCell } from '../../../utils/sheet-view/sheet-view.util';

/**
 * Directive SheetCellMenu
 *
 * @description
 * The in-cell trigger of a property's menu in the Sheet's grid editor (`App.dc.html`, `tblStart`).
 * The menu opens on an explicit request only:
 * - the cell's own activation: a click, Enter or F2 on the cell makes the table hand its focus
 *   from that cell to this trigger, which opens the menu at once;
 * - a click, Enter or Space (the native button activation) or F2 on the trigger itself.
 *
 * Arriving by Tab from another editor opens nothing: the table blurs the previous editor before it
 * focuses this one, so the focus does not come from this cell, and a keyboard user can cross the
 * row without menus popping open. Escape on the closed trigger ends the edit through the table,
 * which returns the focus to the cell. Dismissing the menu ends that editing session.
 */
@Directive({
  selector: 'button[cwSheetCellMenu]',
  host: {
    'aria-haspopup': 'menu',
    '[attr.aria-expanded]': 'menu().openedBy() === trigger',
    '(focus)': 'handedOver($event)',
    '(click)': 'toggle()',
    '(keydown.f2)': 'requested($event)',
  },
})
export class SheetCellMenu {
  // #region Properties
  /**
   * Property menu
   *
   * @description
   * Menu for the edited property.
   *
   * @type {InputSignal<CwMenu>}
   * @readonly
   */
  public readonly menu: InputSignal<CwMenu> = input.required<CwMenu>({ alias: 'cwSheetCellMenu' });

  /**
   * Property row
   *
   * @description
   * Row passed to the menu.
   *
   * @type {InputSignal<SheetRow>}
   * @readonly
   */
  public readonly row: InputSignal<SheetRow> = input.required<SheetRow>();

  /**
   * Property dismissed
   *
   * @description
   * The menu closed.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly dismissed: OutputEmitterRef<void> = output();

  /**
   * Property trigger
   *
   * @description
   * The in-cell button that anchors the menu and receives its restored focus.
   *
   * @type {HTMLButtonElement}
   * @readonly
   */
  protected readonly trigger: HTMLButtonElement =
    inject<ElementRef<HTMLButtonElement>>(ElementRef).nativeElement;

  /**
   * Property destroyRef
   *
   * @description
   * Lifetime of the cell's editor, including when its row leaves the virtual window.
   *
   * @type {DestroyRef}
   * @readonly
   */
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  /**
   * Property frame
   *
   * @description
   * The animation frame of a requested opening, or null when none is pending.
   *
   * @type {number | null}
   */
  private frame: number | null = null;

  /**
   * Property closed
   *
   * @description
   * Subscription relaying the menu's dismissal, made at the first opening.
   *
   * @type {OutputRefSubscription | null}
   */
  private closed: OutputRefSubscription | null = null;
  // #endregion

  // #region Constructor
  /**
   * Constructor
   * @constructor
   *
   * @description
   * Cancels a pending opening and closes this trigger's menu when the editor goes away.
   */
  public constructor() {
    this.destroyRef.onDestroy((): void => {
      if (this.frame !== null) cancelAnimationFrame(this.frame);
      this.closed?.unsubscribe();
      const menu: CwMenu = this.menu();
      if (menu.openedBy() === this.trigger) menu.close();
    });
  }
  // #endregion

  // #region Methods
  /**
   * Method handedOver
   *
   * @description
   * Opens the menu when the focus comes from this trigger's own cell: the table moves it there
   * only after a click, Enter or F2 on the cell. Any other arrival (Tab from another editor, the
   * focus restored by the closing menu) only focuses the trigger.
   *
   * @param {FocusEvent} event - Focus received by the trigger.
   */
  protected handedOver(event: FocusEvent): void {
    if (activatedFromCell(event, this.trigger)) this.open();
  }

  /**
   * Method requested
   *
   * @description
   * Opens the menu on F2, the grid's edit key, pressed on the focused trigger.
   *
   * @param {Event} event - The F2 key press.
   */
  protected requested(event: Event): void {
    event.preventDefault();
    this.open();
  }

  /**
   * Method toggle
   *
   * @description
   * Opens the menu on a click, Enter or Space, or closes it when this trigger opened it.
   */
  protected toggle(): void {
    if (this.menu().openedBy() === this.trigger) this.menu().close();
    else this.open();
  }

  /**
   * Method open
   *
   * @description
   * Opens the menu at the trigger once the virtual grid has finished its focus and scroll updates.
   */
  private open(): void {
    if (this.frame !== null || this.destroyRef.destroyed) return;
    this.frame = requestAnimationFrame((): void => {
      this.frame = null;
      const menu: CwMenu = this.menu();
      if (menu.openedBy() === this.trigger) return;
      this.closed ??= menu.closed.subscribe((): void => {
        this.dismissed.emit();
      });
      menu.open({ origin: this.trigger, trigger: this.trigger, data: this.row() });
    });
  }
  // #endregion
}
