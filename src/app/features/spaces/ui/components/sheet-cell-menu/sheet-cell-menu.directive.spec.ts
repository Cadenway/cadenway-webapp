import { Component } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { CwMenu, CwMenuItem } from '@cadenway/ui/components/menu';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

import type { SheetRow } from '../../../models/sheet-view/sheet-view.interface';
import { SheetCellMenu } from './sheet-cell-menu.directive';

/**
 * Component MenuHost
 *
 * @description
 * Hosts an editable grid cell whose editor is a property menu trigger, as `cw-data-table` renders
 * it: the cell carries `data-cw-cell` and a roving `tabindex`.
 */
@Component({
  imports: [CwMenu, CwMenuItem, SheetCellMenu],
  template: `
    <div role="gridcell" data-cw-cell tabindex="-1" aria-label="Status cell">
      <button
        type="button"
        [cwSheetCellMenu]="menu"
        [row]="row"
        (dismissed)="dismissals = dismissals + 1"
      >
        Edit status
      </button>
    </div>
    <cw-menu #menu ariaLabel="Status">
      <button cwMenuItem type="button">Done</button>
    </cw-menu>
  `,
})
class MenuHost {
  // #region Properties
  /**
   * Property row
   *
   * @description
   * Row passed to the menu.
   *
   * @type {SheetRow}
   * @readonly
   */
  public readonly row: SheetRow = {} as SheetRow;

  /**
   * Property dismissals
   *
   * @description
   * Dismissal notifications from the editor.
   *
   * @type {number}
   */
  public dismissals: number = 0;
  // #endregion
}

describe('SheetCellMenu', () => {
  let fixture: ComponentFixture<MenuHost>;
  let trigger: HTMLButtonElement;
  let cell: HTMLElement;
  let frames: Map<number, FrameRequestCallback>;
  let request: MockInstance<typeof requestAnimationFrame>;
  let cancel: MockInstance<typeof cancelAnimationFrame>;

  /**
   * Function flushFrames
   *
   * @description
   * Runs the animation frames the trigger requested, then lets the menu render.
   *
   * @returns {Promise<void>} Resolves once the fixture is stable.
   */
  async function flushFrames(): Promise<void> {
    const pending: FrameRequestCallback[] = [...frames.values()];
    frames.clear();
    for (const frame of pending) frame(performance.now());
    await fixture.whenStable();
  }

  /**
   * Function statusMenu
   *
   * @description
   * The open Status menu, or null when it is closed.
   *
   * @returns {HTMLElement | null} The menu element.
   */
  function statusMenu(): HTMLElement | null {
    return document.querySelector<HTMLElement>('[role="menu"][aria-label="Status"]');
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(MenuHost);
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    const button: HTMLButtonElement | null = host.querySelector('button');
    const gridcell: HTMLElement | null = host.querySelector('[role="gridcell"]');
    if (!button || !gridcell) throw new Error('The editable cell is missing.');
    trigger = button;
    cell = gridcell;
    frames = new Map<number, FrameRequestCallback>();
    let next: number = 0;
    request = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      next += 1;
      frames.set(next, callback);
      return next;
    });
    cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      frames.delete(id);
    });
  });

  afterEach(() => {
    request.mockRestore();
    cancel.mockRestore();
  });

  it('keeps the menu closed when the focus arrives by Tab from another editor', async () => {
    // The table blurs the previous editor before it focuses this one: no related target.
    (document.activeElement as HTMLElement | null)?.blur();
    trigger.focus();
    await flushFrames();

    expect(document.activeElement).toBe(trigger);
    expect(statusMenu()).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(fixture.componentInstance.dismissals).toBe(0);
  });

  it('opens once the table hands the focus from the activated cell, and not on restored focus', async () => {
    cell.focus();
    trigger.focus();
    await flushFrames();
    expect(statusMenu()).not.toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    await fixture.whenStable();
    expect(statusMenu()).toBeNull();
    expect(fixture.componentInstance.dismissals).toBe(1);

    trigger.blur();
    trigger.focus();
    await flushFrames();
    expect(statusMenu()).toBeNull();
    expect(fixture.componentInstance.dismissals).toBe(1);
  });

  it('opens on F2 pressed on the focused trigger', async () => {
    trigger.focus();
    await flushFrames();
    expect(statusMenu()).toBeNull();

    const f2: KeyboardEvent = new KeyboardEvent('keydown', {
      key: 'F2',
      bubbles: true,
      cancelable: true,
    });
    trigger.dispatchEvent(f2);
    await flushFrames();

    expect(f2.defaultPrevented).toBe(true);
    expect(statusMenu()).not.toBeNull();
  });

  it('opens on a click, the activation Enter and Space give a button, and closes on a second one', async () => {
    trigger.focus();
    trigger.click();
    await flushFrames();
    expect(statusMenu()).not.toBeNull();

    trigger.click();
    await fixture.whenStable();
    expect(statusMenu()).toBeNull();
    expect(fixture.componentInstance.dismissals).toBe(1);
  });

  it('cancels the scheduled open if the virtual row is destroyed first', () => {
    cell.focus();
    trigger.focus();
    expect(frames.size).toBeGreaterThan(0);
    fixture.destroy();

    expect(cancel).toHaveBeenCalled();
    for (const frame of [...frames.values()]) frame(performance.now());
    expect(statusMenu()).toBeNull();
  });
});
