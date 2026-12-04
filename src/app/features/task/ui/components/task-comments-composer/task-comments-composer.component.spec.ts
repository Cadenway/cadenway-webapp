import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { beforeEach, describe, expect, it } from 'vitest';

import { TASK_SECTIONS_BRICK_LABELS } from '../../../constants/task-detail-sections/task-detail-sections.constants';
import { TaskCommentsComposer } from './task-comments-composer.component';

describe('TaskCommentsComposer', () => {
  let fixture: ComponentFixture<TaskCommentsComposer>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideCadenwayIcons(), ...TASK_SECTIONS_BRICK_LABELS],
    });
    fixture = TestBed.createComponent(TaskCommentsComposer);
    await fixture.whenStable();
  });

  it('keeps the send label separate from the shortcut inside the button', () => {
    const composer: HTMLElement = fixture.nativeElement as HTMLElement;
    const sendButton: HTMLButtonElement | null = composer.querySelector('button:has(kbd)');

    expect(sendButton?.querySelector('span:not([aria-hidden])')?.textContent.trim()).toBe(
      'Send the comment',
    );
    expect(sendButton?.querySelector('kbd')?.closest('[aria-hidden="true"]')).toBeTruthy();
  });
});
