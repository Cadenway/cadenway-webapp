import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import type { TaskSummary } from '../../../models/task-summary/task-summary.interface';
import type { TaskAddRequest } from '../../../models/task-detail-sections/task-detail-sections.interface';
import { TaskSubtasks, type TaskSubtaskRow } from './task-subtasks.component';

/**
 * Function type
 *
 * @description
 * Types a name in the add field and presses Enter.
 *
 * @param {HTMLInputElement} field - The add field.
 * @param {string} text - The typed name.
 */
function type(field: HTMLInputElement, text: string): void {
  field.value = text;
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
}

/**
 * Function subtask
 *
 * @description
 * A subtask row of CAD-1 in Sprint 14, in testing and able to move to done.
 *
 * @returns {TaskSubtaskRow} The row.
 */
function subtask(): TaskSubtaskRow {
  return {
    task: {
      id: 'CAD-7',
      key: 'CAD-7',
      name: 'Ship',
      status: 'testing',
      cancelReason: null,
      priority: 'moyenne',
      assigneeIds: [],
      due: null,
      start: null,
      labels: [],
      subtasks: { closed: 0, total: 0 },
      checklist: { closed: 0, total: 0 },
      comments: 0,
      parentKey: 'CAD-1',
      milestone: false,
      recurrence: 'none',
      listId: 'sprint-14',
      spaceId: 'product',
      version: 1,
    },
    status: 'testing',
    people: [],
    canAdvance: true,
    advanceLabel: 'Move to done',
  };
}

describe('TaskSubtasks', () => {
  let fixture: ComponentFixture<TaskSubtasks>;
  let requests: TaskAddRequest[];
  let field: HTMLInputElement;

  /**
   * Function buttonNamed
   *
   * @description
   * A button of the list by its accessible name.
   *
   * @param {string} name - The button's `aria-label`.
   * @returns {HTMLButtonElement | undefined} The button.
   */
  function buttonNamed(name: string): HTMLButtonElement | undefined {
    return Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button'),
    ).find((button: HTMLButtonElement) => button.getAttribute('aria-label') === name);
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(TaskSubtasks);
    fixture.componentRef.setInput('rows', []);
    requests = [];
    fixture.componentInstance.created.subscribe((request: TaskAddRequest) => {
      requests.push(request);
    });
    await fixture.whenStable();
    const found: HTMLInputElement | null = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLInputElement>('input[placeholder="Add a subtask (Enter)"]');
    if (!found) throw new Error('The add field is missing.');
    field = found;
  });

  it('keeps the typed name when the creation is refused', () => {
    type(field, ' Write the tests ');

    expect(requests.map((request: TaskAddRequest) => request.text)).toEqual(['Write the tests']);
    expect(field.value).toBe(' Write the tests ');
    requests[0].settle(false);
    expect(field.value).toBe(' Write the tests ');
  });

  it('empties the field once the creation is saved', () => {
    type(field, 'Write the tests');

    requests[0].settle(true);

    expect(field.value).toBe('');
  });

  it('keeps the painted icon when a subtask reaches its last status or moves back', async () => {
    const row: TaskSubtaskRow = subtask();
    fixture.componentRef.setInput('rows', [row]);
    await fixture.whenStable();
    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    const icon: Element | null = host.querySelector('cw-status-icon');
    expect(icon?.getAttribute('data-status')).toBe('testing');
    const opener: HTMLButtonElement | null = host.querySelector(
      'button[aria-label="Open CAD-7 · Ship"]',
    );
    const advance: HTMLButtonElement | null = host.querySelector(
      'button[aria-label="Move to done"]',
    );
    advance?.focus();
    expect(document.activeElement).toBe(advance);
    fixture.componentRef.setInput('rows', [
      { ...row, status: 'done', canAdvance: false, advanceLabel: 'Done' },
    ]);
    await fixture.whenStable();
    expect(host.querySelector('[role="img"][aria-label="Done"] cw-status-icon')).toBe(icon);
    expect(icon?.getAttribute('data-status')).toBe('done');
    expect(document.activeElement).toBe(opener);
    fixture.componentRef.setInput('rows', [row]);
    await fixture.whenStable();
    expect(host.querySelector('cw-status-icon')).toBe(icon);
    expect(host.querySelector('button[aria-label="Move to done"]')).not.toBeNull();
    field.focus();
    fixture.componentRef.setInput('rows', [
      { ...row, status: 'done', canAdvance: false, advanceLabel: 'Done' },
    ]);
    await fixture.whenStable();
    expect(document.activeElement).toBe(field);
  });

  it('emits opened with the subtask from its named open button only', async () => {
    const row: TaskSubtaskRow = subtask();
    const opened: TaskSummary[] = [];
    const advanced: TaskSummary[] = [];
    fixture.componentInstance.opened.subscribe((task: TaskSummary) => opened.push(task));
    fixture.componentInstance.advanced.subscribe((task: TaskSummary) => advanced.push(task));
    fixture.componentRef.setInput('rows', [row]);
    await fixture.whenStable();

    buttonNamed('Open CAD-7 · Ship')?.click();

    expect(opened).toEqual([row.task]);
    expect(advanced).toEqual([]);
  });

  it('emits advanced with the subtask from its status button without opening it', async () => {
    const row: TaskSubtaskRow = subtask();
    const opened: TaskSummary[] = [];
    const advanced: TaskSummary[] = [];
    fixture.componentInstance.opened.subscribe((task: TaskSummary) => opened.push(task));
    fixture.componentInstance.advanced.subscribe((task: TaskSummary) => advanced.push(task));
    fixture.componentRef.setInput('rows', [row]);
    await fixture.whenStable();

    buttonNamed('Move to done')?.click();

    expect(advanced).toEqual([row.task]);
    expect(opened).toEqual([]);
  });

  it('offers no status button without edit rights or a next status, but still opens', async () => {
    const row: TaskSubtaskRow = subtask();
    const opened: TaskSummary[] = [];
    fixture.componentInstance.opened.subscribe((task: TaskSummary) => opened.push(task));
    fixture.componentRef.setInput('rows', [row]);
    fixture.componentRef.setInput('canEdit', false);
    await fixture.whenStable();
    expect(buttonNamed('Move to done')).toBeUndefined();

    fixture.componentRef.setInput('canEdit', true);
    fixture.componentRef.setInput('rows', [
      { ...row, status: 'done', canAdvance: false, advanceLabel: 'Done' },
    ]);
    await fixture.whenStable();
    expect(buttonNamed('Done')).toBeUndefined();

    buttonNamed('Open CAD-7 · Ship')?.click();
    expect(opened).toEqual([row.task]);
  });

  it('keeps a name typed while the creation was being saved', () => {
    type(field, 'Write the tests');
    field.value = 'Review the copy';

    requests[0].settle(true);

    expect(field.value).toBe('Review the copy');
  });
});
