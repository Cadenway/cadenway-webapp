import { Component } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { beforeEach, describe, expect, it } from 'vitest';

import { SheetDueEditor } from './sheet-due-editor.component';

/**
 * Component DueCellHost
 *
 * @description
 * Hosts the due date editor in an editable grid cell, as `cw-data-table` renders it: the cell
 * carries `data-cw-cell` and a roving `tabindex`.
 */
@Component({
  imports: [SheetDueEditor],
  template: `
    <div role="gridcell" data-cw-cell tabindex="-1" aria-label="Due date cell">
      <cw-sheet-due-editor
        value="2026-12-15"
        label="Due date of PRO-1"
        (committed)="chosen.push($event)"
        (cancelled)="cancellations = cancellations + 1"
      />
    </div>
  `,
})
class DueCellHost {
  // #region Properties
  /**
   * Property chosen
   *
   * @description
   * Days the editor committed, null for a cleared date.
   *
   * @type {(string | null)[]}
   * @readonly
   */
  public readonly chosen: (string | null)[] = [];

  /**
   * Property cancellations
   *
   * @description
   * Cancelled edits.
   *
   * @type {number}
   */
  public cancellations: number = 0;
  // #endregion
}

describe('SheetDueEditor', () => {
  let fixture: ComponentFixture<DueCellHost>;
  let cell: HTMLElement;
  let trigger: HTMLButtonElement;

  /**
   * Function calendar
   *
   * @description
   * The open calendar panel, or null when it is closed.
   *
   * @returns {HTMLElement | null} The dialog named after the edited cell.
   */
  function calendar(): HTMLElement | null {
    return document.querySelector<HTMLElement>('[role="dialog"][aria-label="Due date of PRO-1"]');
  }

  /**
   * Function buttonNamed
   *
   * @description
   * A button of the open calendar by its accessible name or text.
   *
   * @param {string} name - The button's name.
   * @returns {HTMLButtonElement | undefined} The matching button.
   */
  function buttonNamed(name: string): HTMLButtonElement | undefined {
    return Array.from(calendar()?.querySelectorAll<HTMLButtonElement>('button') ?? []).find(
      (button: HTMLButtonElement) =>
        (button.getAttribute('aria-label') ?? button.textContent.trim()) === name,
    );
  }

  /**
   * Function openFromCell
   *
   * @description
   * Activates the cell the way the table does after a click, Enter or F2: the focus moves from the
   * cell to the editor's trigger.
   *
   * @returns {Promise<void>} Resolves once the calendar is rendered.
   */
  async function openFromCell(): Promise<void> {
    cell.focus();
    trigger.focus();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideCadenwayIcons()] });
    fixture = TestBed.createComponent(DueCellHost);
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    const gridcell: HTMLElement | null = host.querySelector('[role="gridcell"]');
    const button: HTMLButtonElement | null = host.querySelector('button[aria-haspopup="dialog"]');
    if (!gridcell || !button) throw new Error('The due date cell is missing.');
    cell = gridcell;
    trigger = button;
  });

  it('keeps the calendar closed when the focus arrives by Tab from another editor', async () => {
    (document.activeElement as HTMLElement | null)?.blur();
    trigger.focus();
    await fixture.whenStable();

    expect(document.activeElement).toBe(trigger);
    expect(calendar()).toBeNull();
    expect(fixture.componentInstance.cancellations).toBe(0);
  });

  it('opens the calendar when the table hands the focus from the activated cell', async () => {
    await openFromCell();

    expect(calendar()).not.toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
  });

  it('opens the calendar on F2 and on a click of the focused trigger', async () => {
    trigger.focus();
    const f2: KeyboardEvent = new KeyboardEvent('keydown', {
      key: 'F2',
      bubbles: true,
      cancelable: true,
    });
    trigger.dispatchEvent(f2);
    await fixture.whenStable();
    expect(f2.defaultPrevented).toBe(true);
    expect(calendar()).not.toBeNull();

    trigger.click();
    await fixture.whenStable();
    expect(calendar()).toBeNull();
    expect(fixture.componentInstance.cancellations).toBe(1);

    trigger.click();
    await fixture.whenStable();
    expect(calendar()).not.toBeNull();
  });

  it('lets every control of the panel keep the focus, so Tab and Shift + Tab move freely', async () => {
    await openFromCell();
    const panel: HTMLElement | null = calendar();
    expect(panel?.querySelector('[cdkFocusInitial]')).toBeNull();
    const controls: HTMLElement[] = Array.from(
      panel?.querySelectorAll<HTMLElement>('button:not([tabindex="-1"]), [tabindex="0"]') ?? [],
    );
    expect(controls.map((control: HTMLElement) => control.getAttribute('aria-label'))).toEqual(
      expect.arrayContaining(['Previous month', 'Next month']),
    );
    const day: HTMLButtonElement | null =
      panel?.querySelector('td[aria-selected="true"] button') ?? null;
    expect(controls).toContain(day);

    for (const control of [...controls].reverse()) {
      control.focus();
      expect(document.activeElement).toBe(control);
    }
  });

  it('keeps Tab and Shift + Tab inside the panel, away from the table around the editor', async () => {
    const reached: string[] = [];
    const listener: (event: KeyboardEvent) => void = (event: KeyboardEvent): void => {
      reached.push(event.shiftKey ? 'Shift+' + event.key : event.key);
    };
    document.addEventListener('keydown', listener);
    await openFromCell();
    const day: HTMLButtonElement | null =
      calendar()?.querySelector('td[aria-selected="true"] button') ?? null;
    day?.focus();
    for (const key of ['Tab', 'Escape']) {
      for (const shiftKey of [false, true]) {
        buttonNamed('Today')?.dispatchEvent(
          new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true }),
        );
      }
    }
    document.removeEventListener('keydown', listener);

    expect(reached).not.toContain('Tab');
    expect(reached).not.toContain('Shift+Tab');
    expect(reached).toContain('Escape');
  });
  it('chooses the selected local day', async () => {
    await openFromCell();
    calendar()?.querySelector<HTMLButtonElement>('td[aria-selected="true"] button')?.click();
    await fixture.whenStable();

    expect(fixture.componentInstance.chosen).toEqual(['2026-12-15']);
  });

  it('clears the date from the calendar', async () => {
    await openFromCell();
    buttonNamed('Clear')?.click();
    await fixture.whenStable();

    expect(fixture.componentInstance.chosen).toEqual([null]);
  });

  it('cancels the edit on Escape and returns the focus to the cell editor', async () => {
    await openFromCell();
    buttonNamed('Next month')?.focus();
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    await fixture.whenStable();

    expect(calendar()).toBeNull();
    expect(fixture.componentInstance.chosen).toEqual([]);
    expect(fixture.componentInstance.cancellations).toBe(1);
    expect(cell.contains(document.activeElement)).toBe(true);
  });
});
