import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  type InputSignal,
  LOCALE_ID,
  output,
  type OutputEmitterRef,
  type Signal,
  viewChild,
} from '@angular/core';
import { CwButton } from '@cadenway/ui/components/button';
import { CwCalendar } from '@cadenway/ui/components/calendar';
import { CwPopover, CwPopoverTrigger } from '@cadenway/ui/components/popover';

import {
  type CalendarFirstDay,
  injectCalendarFirstDay,
} from '@features/account/ports/account-preferences';

import { todayIso, toLocalDate } from '../../../utils/calendar-date/calendar-date.util';
import { activatedFromCell } from '../../../utils/sheet-view/sheet-view.util';

/**
 * Component SheetDueEditor
 *
 * @description
 * The sheet's due date editor (`App.dc.html`, `tblPopDue`). It opens the calendar at the cell,
 * selects a local calendar day, and offers Today and Clear. Dismissal cancels the table edit.
 *
 * The calendar opens on an explicit request only: the cell's activation (a click, Enter or F2 on
 * the cell, which hands the focus from the cell to the trigger), or a click, Enter, Space or F2 on
 * the trigger itself. Reaching the cell by Tab from another editor only focuses the trigger.
 * Inside the panel the focus follows the document order, Shift + Tab included: the panel renders
 * inside the cell, so its Tab keys stop there instead of reaching the table, which would move the
 * edit to another cell. Escape closes the panel and the table returns the focus to the cell.
 */
@Component({
  selector: 'cw-sheet-due-editor',
  imports: [CwButton, CwCalendar, CwPopover, CwPopoverTrigger],
  host: { class: 'flex h-full w-full min-w-0 items-center' },
  template: `
    <button
      #trigger
      type="button"
      class="h-full w-full text-left text-sm"
      [attr.aria-label]="label()"
      [cwPopoverTrigger]="popover"
      (focus)="handedOver($event)"
      (keydown.f2)="requested($event)"
    >
      {{ value() || '—' }}
    </button>
    <cw-popover
      #popover
      side="bottom"
      align="start"
      size="sm"
      width="content"
      padding="none"
      [ariaLabel]="label()"
      (openChange)="openChanged($event)"
    >
      <div class="p-2" role="presentation" (keydown)="keepTab($event)">
        <cw-calendar
          [selected]="selected()"
          [locale]="locale"
          [weekStartsOn]="firstDay()"
          previousMonthLabel="Previous month"
          i18n-previousMonthLabel="@@task.properties.due-previous-month"
          nextMonthLabel="Next month"
          i18n-nextMonthLabel="@@task.properties.due-next-month"
          (selectedChange)="pick($event)"
        />
        <div class="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2">
          <button cwButton type="button" variant="ghost" size="sm" (click)="finish(todayIso())">
            <ng-container i18n="@@task.create.due-today">Today</ng-container>
          </button>
          <button cwButton type="button" variant="ghost" size="sm" (click)="finish(null)">
            <ng-container i18n="@@spaces.list-dialog.date-clear">Clear</ng-container>
          </button>
        </div>
      </div>
    </cw-popover>
  `,
})
export class SheetDueEditor {
  // #region Properties
  /**
   * Property value
   *
   * @description
   * Current due date, represented as a civil day.
   *
   * @type {InputSignal<string | null>}
   * @readonly
   */
  public readonly value: InputSignal<string | null> = input<string | null>(null);

  /**
   * Property label
   *
   * @description
   * Accessible name of the cell and calendar.
   *
   * @type {InputSignal<string>}
   * @readonly
   */
  public readonly label: InputSignal<string> = input.required<string>();

  /**
   * Property committed
   *
   * @description
   * Chosen day, or null when cleared.
   *
   * @type {OutputEmitterRef<string | null>}
   * @readonly
   */
  public readonly committed: OutputEmitterRef<string | null> = output<string | null>();

  /**
   * Property cancelled
   *
   * @description
   * The calendar was dismissed without choosing a day.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly cancelled: OutputEmitterRef<void> = output();

  /**
   * Property locale
   *
   * @description
   * Locale used by the calendar.
   *
   * @type {string}
   * @readonly
   */
  protected readonly locale: string = inject(LOCALE_ID);

  /**
   * Property firstDay
   *
   * @description
   * First day of the week from the user's preferences.
   *
   * @type {Signal<CalendarFirstDay>}
   * @readonly
   */
  protected readonly firstDay: Signal<CalendarFirstDay> = injectCalendarFirstDay();

  /**
   * Property todayIso
   *
   * @description
   * Current day in the browser's time zone.
   *
   * @type {typeof todayIso}
   * @readonly
   */
  protected readonly todayIso: typeof todayIso = todayIso;

  /**
   * Property selected
   *
   * @description
   * The local date shown as selected by the calendar.
   *
   * @type {Signal<Date | null>}
   * @readonly
   */
  protected readonly selected: Signal<Date | null> = computed((): Date | null => {
    const value: string | null = this.value();
    return value ? toLocalDate(value) : null;
  });

  /**
   * Property trigger
   *
   * @description
   * Button which anchors the calendar to the cell.
   *
   * @type {Signal<ElementRef<HTMLButtonElement>>}
   * @readonly
   */
  private readonly trigger: Signal<ElementRef<HTMLButtonElement>> = viewChild.required('trigger');

  /**
   * Property popover
   *
   * @description
   * The calendar panel.
   *
   * @type {Signal<CwPopover>}
   * @readonly
   */
  private readonly popover: Signal<CwPopover> = viewChild.required('popover');

  /**
   * Property destroyRef
   *
   * @description
   * Prevents dismissal events from escaping a destroyed editor.
   *
   * @type {DestroyRef}
   * @readonly
   */
  private readonly destroyRef: DestroyRef = inject(DestroyRef);

  /**
   * Property finished
   *
   * @description
   * Whether the chosen value has already completed the edit.
   *
   * @type {boolean}
   */
  private finished: boolean = false;
  // #endregion

  // #region Methods
  /**
   * Method handedOver
   *
   * @description
   * Opens the calendar when the table hands the focus from this editor's cell to its trigger,
   * which it does only after a click, Enter or F2 on the cell.
   *
   * @param {FocusEvent} event - Focus received by the trigger.
   */
  protected handedOver(event: FocusEvent): void {
    if (activatedFromCell(event, this.trigger().nativeElement)) this.show();
  }

  /**
   * Method requested
   *
   * @description
   * Opens the calendar on F2, the grid's edit key, pressed on the focused trigger.
   *
   * @param {Event} event - The F2 key press.
   */
  protected requested(event: Event): void {
    event.preventDefault();
    this.show();
  }

  /**
   * Method pick
   *
   * @description
   * Emits a picked day in the browser's local time zone.
   *
   * @param {Date | { start: Date; end: Date | null } | null} value - Calendar selection.
   */
  protected pick(value: Date | { start: Date; end: Date | null } | null): void {
    if (value instanceof Date) this.finish(todayIso(value));
  }

  /**
   * Method finish
   *
   * @description
   * Completes the edit with the chosen local day.
   *
   * @param {string | null} value - Chosen day, or null when cleared.
   */
  protected finish(value: string | null): void {
    this.finished = true;
    this.committed.emit(value);
  }

  /**
   * Method openChanged
   *
   * @description
   * Ends the edit on Escape, an outside click, or a focus exit.
   *
   * @param {boolean} open - Whether the panel is open.
   */
  protected openChanged(open: boolean): void {
    if (!open && !this.finished && !this.destroyRef.destroyed) this.cancelled.emit();
  }

  /**
   * Method keepTab
   *
   * @description
   * Keeps Tab and Shift + Tab inside the calendar panel: `cw-popover` renders it next to its
   * trigger, within the table cell, where the table's editor would otherwise take them to move the
   * edit to the next or previous cell. The browser then moves the focus in document order.
   *
   * @param {KeyboardEvent} event - A key pressed in the panel.
   */
  protected keepTab(event: KeyboardEvent): void {
    if (event.key === 'Tab') event.stopPropagation();
  }

  /**
   * Method show
   *
   * @description
   * Opens the calendar at the trigger unless it is already open there.
   */
  private show(): void {
    const trigger: HTMLButtonElement = this.trigger().nativeElement;
    const popover: CwPopover = this.popover();
    if (!popover.isOpenFrom(trigger)) popover.toggle(trigger);
  }
  // #endregion
}
