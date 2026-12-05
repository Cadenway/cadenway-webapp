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

/**
 * Directive SheetCellMenu
 *
 * @description
 * Opens a property's menu at the trigger focused by the Sheet's grid editor.
 * Dismissing the menu ends that editing session.
 */
@Directive({
  selector: 'button[cwSheetCellMenu]',
  host: {
    'aria-haspopup': 'menu',
    '[attr.aria-expanded]': 'menu().openedBy() === trigger',
    '(focus)': 'open()',
    '(click)': 'menu().close()',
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
   * Property opened
   *
   * @description
   * Prevents returning focus after dismissal from reopening this editing session.
   *
   * @type {boolean}
   */
  private opened: boolean = false;
  // #endregion

  // #region Methods
  /**
   * Method open
   *
   * @description
   * Opens the menu once when the table focuses this editor.
   */
  protected open(): void {
    if (this.opened) return;
    this.opened = true;
    // Let the virtual grid finish its focus and scroll updates before opening the overlay.
    const frame: number = requestAnimationFrame((): void => {
      const menu: CwMenu = this.menu();
      menu.open({ origin: this.trigger, trigger: this.trigger, data: this.row() });
      const closed: OutputRefSubscription = menu.closed.subscribe((): void => {
        this.dismissed.emit();
      });
      this.destroyRef.onDestroy(() => {
        closed.unsubscribe();
        if (menu.openedBy() === this.trigger) menu.close();
      });
    });
    this.destroyRef.onDestroy((): void => {
      cancelAnimationFrame(frame);
    });
  }
  // #endregion
}
