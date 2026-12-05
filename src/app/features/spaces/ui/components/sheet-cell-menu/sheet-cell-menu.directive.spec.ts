import { Component } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { CwMenu, CwMenuItem } from '@cadenway/ui/components/menu';
import { describe, expect, it, type MockInstance, vi } from 'vitest';

import type { SheetRow } from '../../../models/sheet-view/sheet-view.interface';
import { SheetCellMenu } from './sheet-cell-menu.directive';

/**
 * Component MenuHost
 *
 * @description
 * Hosts an editable cell with its property menu.
 */
@Component({
  imports: [CwMenu, CwMenuItem, SheetCellMenu],
  template: `
    <button
      type="button"
      [cwSheetCellMenu]="menu"
      [row]="row"
      (dismissed)="dismissals = dismissals + 1"
    >
      Edit status
    </button>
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
  it('opens on focus, cancels once on dismissal and does not reopen on restored focus', async () => {
    const fixture: ComponentFixture<MenuHost> = TestBed.createComponent(MenuHost);
    await fixture.whenStable();
    const trigger: HTMLButtonElement | null = (fixture.nativeElement as HTMLElement).querySelector(
      'button',
    );
    if (!trigger) throw new Error('The cell editor trigger is missing.');
    const frames: FrameRequestCallback[] = [];
    const request: MockInstance<typeof requestAnimationFrame> = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        frames.push(callback);
        return frames.length;
      });
    trigger.focus();
    request.mockRestore();
    expect(frames.length).toBeGreaterThan(0);
    for (const frame of frames) frame(performance.now());
    await fixture.whenStable();
    expect(document.querySelector('[role="menu"][aria-label="Status"]')).not.toBeNull();

    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    await fixture.whenStable();
    expect(fixture.componentInstance.dismissals).toBe(1);
    trigger.blur();
    const restoredFrames: FrameRequestCallback[] = [];
    const reopen: MockInstance<typeof requestAnimationFrame> = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        restoredFrames.push(callback);
        return restoredFrames.length;
      });
    trigger.focus();
    reopen.mockRestore();
    for (const restoredFrame of restoredFrames) restoredFrame(performance.now());
    await fixture.whenStable();
    expect(document.querySelector('[role="menu"][aria-label="Status"]')).toBeNull();
    expect(fixture.componentInstance.dismissals).toBe(1);
  });

  it('cancels the scheduled open if the virtual row is destroyed first', async () => {
    const fixture: ComponentFixture<MenuHost> = TestBed.createComponent(MenuHost);
    await fixture.whenStable();
    const trigger: HTMLButtonElement | null = (fixture.nativeElement as HTMLElement).querySelector(
      'button',
    );
    if (!trigger) throw new Error('The cell editor trigger is missing.');
    const frames: Map<number, FrameRequestCallback> = new Map<number, FrameRequestCallback>();
    let nextFrame: number = 0;
    const request: MockInstance<typeof requestAnimationFrame> = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        nextFrame += 1;
        frames.set(nextFrame, callback);
        return nextFrame;
      });
    const cancel: MockInstance<typeof cancelAnimationFrame> = vi
      .spyOn(window, 'cancelAnimationFrame')
      .mockImplementation((id) => {
        frames.delete(id);
      });
    trigger.focus();
    expect(frames.size).toBeGreaterThan(0);
    fixture.destroy();
    expect(cancel).toHaveBeenCalled();
    request.mockRestore();
    cancel.mockRestore();
    for (const frame of frames.values()) frame(performance.now());
    expect(document.querySelector('[role="menu"][aria-label="Status"]')).toBeNull();
  });
});
