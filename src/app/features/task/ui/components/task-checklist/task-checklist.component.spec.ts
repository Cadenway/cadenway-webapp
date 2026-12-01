import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { TaskAddRequest } from '../../../models/task-detail-sections/task-detail-sections.interface';
import type { TaskChecklistItem } from '../../../models/task-detail/task-detail.interface';
import { TaskChecklist } from './task-checklist.component';

describe('TaskChecklist', () => {
  let fixture: ComponentFixture<TaskChecklist>;
  let requests: TaskAddRequest[];
  let field: HTMLInputElement;

  beforeEach(async () => {
    fixture = TestBed.createComponent(TaskChecklist);
    fixture.componentRef.setInput('items', [{ id: 'i1', text: 'Mockup approved', done: true }]);
    requests = [];
    fixture.componentInstance.added.subscribe((request: TaskAddRequest) => {
      requests.push(request);
    });
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    const add: HTMLButtonElement | undefined = Array.from(host.querySelectorAll('button')).find(
      (button: HTMLButtonElement) => button.textContent.trim() === 'Add an item',
    );
    add?.click();
    await fixture.whenStable();
    const found: HTMLInputElement | null =
      host.querySelector<HTMLInputElement>('#task-checklist-new');
    if (!found) throw new Error('The add field is not open.');
    field = found;
    field.value = 'Test on Safari';
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
  });

  it('keeps the typed item when the addition is refused', () => {
    expect(requests.map((request: TaskAddRequest) => request.text)).toEqual(['Test on Safari']);

    requests[0].settle(false);

    expect(field.value).toBe('Test on Safari');
  });

  it('empties the field for the next item once the addition is saved', () => {
    requests[0].settle(true);

    expect(field.value).toBe('');
  });
});

describe('TaskChecklist item menu', () => {
  let fixture: ComponentFixture<TaskChecklist>;
  let removed: TaskChecklistItem[];

  /**
   * Constant ITEMS
   *
   * @description
   * The checklist of CAD-482.
   *
   * @type {readonly TaskChecklistItem[]}
   */
  const ITEMS: readonly TaskChecklistItem[] = [
    { id: 'i1', text: 'Mockup approved', done: true },
    { id: 'i2', text: 'Test on Safari', done: false },
  ];

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideCadenwayIcons()] });
    fixture = TestBed.createComponent(TaskChecklist);
    fixture.componentRef.setInput('items', ITEMS);
    removed = [];
    fixture.componentInstance.removed.subscribe((item: TaskChecklistItem) => {
      removed.push(item);
    });
    await fixture.whenStable();
  });

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((node: Element) => {
      node.remove();
    });
  });

  it('removes an item from its menu', async () => {
    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    const trigger: HTMLButtonElement | null = host.querySelector<HTMLButtonElement>(
      'button[aria-label="Actions: Test on Safari"]',
    );
    expect(trigger).not.toBeNull();

    trigger?.click();
    await fixture.whenStable();
    const remove: HTMLElement | undefined = Array.from(
      document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ).find((item: HTMLElement) => item.textContent.trim() === 'Remove');
    remove?.click();
    await fixture.whenStable();

    expect(removed).toEqual([ITEMS[1]]);
  });

  it('offers no menu without edit rights', async () => {
    fixture.componentRef.setInput('canEdit', false);
    await fixture.whenStable();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('button[aria-label^="Actions:"]'),
    ).toBeNull();
  });
});
