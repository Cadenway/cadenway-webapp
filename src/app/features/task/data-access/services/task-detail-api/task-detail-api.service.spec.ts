import { TestBed } from '@angular/core/testing';
import {
  ArchivesService,
  RemindersService,
  SearchService,
  SpacesService,
  TaskQueriesService,
  TasksService,
  TrashService,
  type UpdateTaskClientResult,
} from '@cadenway/api-client';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import type { TaskDetailTask } from '../../../models/task-detail/task-detail.interface';
import { TaskDetailApi } from './task-detail-api.service';

/**
 * Constant COPY
 *
 * @description
 * The gateway's copy of CAD-482 in Sprint 14, suffixed in English.
 *
 * @type {UpdateTaskClientResult}
 */
const COPY: UpdateTaskClientResult = {
  key: 'CAD-483',
  name: 'Redesign the SSO sign-in screen (copy)',
  description: null,
  status: 'todo',
  cancelReason: null,
  cancelNote: null,
  priority: 'haute',
  assignees: [],
  dueDate: null,
  startDate: null,
  estimateMinutes: null,
  labels: [],
  parentKey: null,
  listId: 'sprint-14',
  spaceId: 'product',
  subtaskCounts: { closed: 0, total: 0 },
  checklist: [],
  checklistCounts: { done: 0, total: 0 },
  completedAt: null,
  createdAt: '2026-11-08T09:00:00Z',
  createdBy: { type: 'user', id: 'u1' },
  updatedAt: '2026-11-08T09:00:00Z',
  version: 1,
};

describe('TaskDetailApi', () => {
  afterEach(() => {
    $localize.locale = 'en';
  });

  it.each(['en', 'fr'] as const)(
    'duplicates a task with the language of the %s build for the suffix of its name',
    async (locale: 'en' | 'fr') => {
      $localize.locale = locale;
      const tasks: { duplicateTask: Mock } = { duplicateTask: vi.fn(() => of(COPY)) };
      TestBed.configureTestingModule({
        providers: [
          { provide: TasksService, useValue: tasks },
          { provide: TaskQueriesService, useValue: {} },
          { provide: ArchivesService, useValue: {} },
          { provide: TrashService, useValue: {} },
          { provide: RemindersService, useValue: {} },
          { provide: SpacesService, useValue: {} },
          { provide: SearchService, useValue: {} },
        ],
      });

      const copy: TaskDetailTask = await TestBed.inject(TaskDetailApi).duplicate(
        'CAD-482',
        4,
        'copy-key',
      );

      expect(copy.key).toBe('CAD-483');
      expect(tasks.duplicateTask).toHaveBeenCalledExactlyOnceWith(
        'CAD-482',
        { language: locale },
        { headers: { 'If-Match': '"4"', 'Idempotency-Key': 'copy-key' } },
      );
    },
  );
});
