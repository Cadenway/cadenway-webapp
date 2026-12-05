import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { beforeEach, describe, expect, it } from 'vitest';

import { SheetDueEditor } from './sheet-due-editor.component';

describe('SheetDueEditor', () => {
  let fixture: ComponentFixture<SheetDueEditor>;
  let chosen: (string | null)[];
  let cancellations: number;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideCadenwayIcons()] });
    fixture = TestBed.createComponent(SheetDueEditor);
    fixture.componentRef.setInput('label', 'Due date of PRO-1');
    fixture.componentRef.setInput('value', '2026-12-15');
    chosen = [];
    cancellations = 0;
    fixture.componentInstance.committed.subscribe((value: string | null) => chosen.push(value));
    fixture.componentInstance.cancelled.subscribe(() => cancellations++);
    await fixture.whenStable();
  });

  it('opens the calendar and chooses the selected local day', async () => {
    const dialog: HTMLElement | null = document.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute('aria-label')).toBe('Due date of PRO-1');
    const day: HTMLButtonElement | null =
      dialog?.querySelector('td[aria-selected="true"] button') ?? null;
    expect(day).not.toBeNull();
    dialog?.querySelector<HTMLButtonElement>('[cdkFocusInitial]')?.focus();
    expect(document.activeElement).toBe(day);
    day?.click();
    await fixture.whenStable();
    expect(chosen).toEqual(['2026-12-15']);
  });

  it('clears the date from the calendar', async () => {
    const buttons: HTMLButtonElement[] = Array.from(
      document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
    );
    buttons.find((button: HTMLButtonElement) => button.textContent.trim() === 'Clear')?.click();
    await fixture.whenStable();
    expect(chosen).toEqual([null]);
  });

  it('cancels the edit on Escape', async () => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    await fixture.whenStable();
    expect(chosen).toEqual([]);
    expect(cancellations).toBe(1);
  });
});
