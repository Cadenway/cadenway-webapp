import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TASK_SECTIONS_BRICK_LABELS } from '../../../constants/task-detail-sections/task-detail-sections.constants';
import type { Person } from '../../../models/person/person.interface';
import type { TaskAttachment } from '../../../models/task-detail-sections/task-detail-sections.interface';
import { TaskAttachments } from './task-attachments.component';

/**
 * Constant BRIEF
 *
 * @description
 * The brief Camille Martin attached to CAD-482 five minutes ago.
 *
 * @type {TaskAttachment}
 */
const BRIEF: TaskAttachment = {
  id: 'a1',
  name: 'brief.pdf',
  contentType: 'application/pdf',
  size: 2048,
  authorId: 'u1',
  uploadedAt: '2026-11-08T09:55:00Z',
  version: 1,
};

/**
 * Constant PEOPLE
 *
 * @description
 * The member directory of Atelier Nord.
 *
 * @type {ReadonlyMap<string, Person>}
 */
const PEOPLE: ReadonlyMap<string, Person> = new Map([
  ['u1', { id: 'u1', name: 'Camille Martin', initials: 'CM', avatar: null }],
]);

describe('TaskAttachments', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads the size, the uploader and the upload time on a tile', async () => {
    vi.useFakeTimers({ now: new Date('2026-11-08T10:00:00Z'), toFake: ['Date'] });
    TestBed.configureTestingModule({
      providers: [provideCadenwayIcons(), ...TASK_SECTIONS_BRICK_LABELS],
    });
    const fixture: ComponentFixture<TaskAttachments> = TestBed.createComponent(TaskAttachments);
    fixture.componentRef.setInput('items', [BRIEF]);
    fixture.componentRef.setInput('people', PEOPLE);
    await fixture.whenStable();
    const tile: string = (
      (fixture.nativeElement as HTMLElement).querySelector('cw-attachment')?.textContent ?? ''
    ).replace(/\s+/gu, ' ');

    expect(tile).toContain('brief.pdf');
    expect(tile).toContain('Camille');
    expect(tile).toContain('5 min');
    expect(tile).not.toContain('PDF');
  });
});
