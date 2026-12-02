import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { TASK_SECTIONS_BRICK_LABELS } from '../../../constants/task-detail-sections/task-detail-sections.constants';
import type { Person } from '../../../models/person/person.interface';
import type { TaskAttachment } from '../../../models/task-detail-sections/task-detail-sections.interface';
import { TaskAttachmentsPreview } from './task-attachments-preview.component';

/**
 * Constant BRIEF
 *
 * @description
 * The brief Camille Martin attached to CAD-482.
 *
 * @type {TaskAttachment}
 */
const BRIEF: TaskAttachment = {
  id: 'a1',
  name: 'brief.pdf',
  contentType: 'application/pdf',
  size: 2048,
  authorId: 'u1',
  uploadedAt: '2026-11-06T09:00:00Z',
  version: 1,
};

/**
 * Constant MOCKUP
 *
 * @description
 * The sign-in mockup Camille Martin attached to CAD-482.
 *
 * @type {TaskAttachment}
 */
const MOCKUP: TaskAttachment = {
  id: 'a2',
  name: 'sign-in.png',
  contentType: 'image/png',
  size: 4096,
  authorId: 'u1',
  uploadedAt: '2026-11-06T10:00:00Z',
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

/**
 * Function viewer
 *
 * @description
 * The open viewer.
 *
 * @returns {HTMLElement | null} Its dialog.
 */
function viewer(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="dialog"]');
}

/**
 * Function buttonNamed
 *
 * @description
 * A button of the viewer by its accessible name or text.
 *
 * @param {string} name - The name.
 * @returns {HTMLButtonElement | undefined} The button.
 */
function buttonNamed(name: string): HTMLButtonElement | undefined {
  return [...(viewer()?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find(
    (button: HTMLButtonElement): boolean =>
      button.getAttribute('aria-label') === name || button.textContent.trim() === name,
  );
}

describe('TaskAttachmentsPreview', () => {
  let fixture: ComponentFixture<TaskAttachmentsPreview>;
  let downloaded: Mock<(attachment: TaskAttachment) => void>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideCadenwayIcons(), ...TASK_SECTIONS_BRICK_LABELS],
    });
    fixture = TestBed.createComponent(TaskAttachmentsPreview);
    downloaded = vi.fn<(attachment: TaskAttachment) => void>();
    fixture.componentInstance.downloaded.subscribe(downloaded);
    fixture.componentRef.setInput('items', [BRIEF, MOCKUP]);
    fixture.componentRef.setInput('people', PEOPLE);
    fixture.componentRef.setInput('index', 0);
    await fixture.whenStable();
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('names the viewer Preview: <name> and shows the uploader, the position and the English texts', () => {
    const label: HTMLElement | null = document.getElementById(
      viewer()?.getAttribute('aria-labelledby') ?? '',
    );

    expect(label?.textContent.replace(/\s+/gu, ' ').trim()).toBe('Preview: brief.pdf');
    expect(viewer()?.textContent).toContain('Camille');
    expect(viewer()?.textContent).toContain('1 / 2');
    expect(viewer()?.textContent).toContain('Preview unavailable for this type of file.');
    expect(buttonNamed('Close the preview')).toBeDefined();
    expect(buttonNamed('Previous file')?.disabled).toBe(true);
  });

  it('moves to the next file, draws its signed image, downloads it and closes', async () => {
    buttonNamed('Next file')?.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.index()).toBe(1);

    fixture.componentRef.setInput('imageUrl', 'https://files.example.test/sign-in.png');
    await fixture.whenStable();
    expect(viewer()?.querySelector('img')?.getAttribute('alt')).toBe('sign-in.png');

    buttonNamed('Download')?.click();
    expect(downloaded).toHaveBeenCalledWith(MOCKUP);

    buttonNamed('Close the preview')?.click();
    await fixture.whenStable();
    expect(fixture.componentInstance.index()).toBeNull();
  });
});
