import type { Import } from '@cadenway/api-client';
import { describe, expect, it } from 'vitest';

import { toImportRun, toImportStart, toImportTransfer } from './onboarding-import.adapter';

/**
 * Constant COMPLETED
 *
 * @description
 * A completed CSV import, as the contract's example answers it.
 *
 * @type {Import}
 */
const COMPLETED: Import = {
  id: '019a7010-5c6d-7e8f-9a0b-1c2d3e4f5a60',
  source: 'csv',
  fileName: 'export-projets.csv',
  sizeBytes: 184_320,
  spaceId: '019a7000-1a2b-7c3d-8e4f-5a6b7c8d9e05',
  status: 'completed',
  analysis: {
    taskCount: 214,
    subtaskCount: 0,
    commentCount: 0,
    checklistItemCount: 0,
    skippedCount: 0,
    attachmentCount: 0,
    lists: [{ sourceRef: 'export-projets', name: 'export-projets', taskCount: 214 }],
    statuses: [],
    statusesOmitted: 0,
    members: [
      {
        value: 'camille.martin@ateliernord.fr',
        displayName: null,
        email: 'camille.martin@ateliernord.fr',
        taskCount: 74,
        commentCount: 0,
      },
    ],
    membersOmitted: 0,
    columns: [],
  },
  mapping: null,
  progress: null,
  result: {
    lists: [{ listId: '019a7001-2b3c-7d4e-8f5a-6b7c8d9e0f31', name: 'export-projets' }],
    tasksCreated: 210,
    subtasksCreated: 4,
    commentsCreated: 0,
    checklistItemsCreated: 0,
    skippedCount: 1,
    adjustedCount: 2,
    issues: [],
    issuesOmitted: 0,
  },
  failure: null,
  createdAt: '2026-11-08T10:20:00Z',
  updatedAt: '2026-11-08T10:21:10Z',
  expiresAt: '2026-12-08T10:21:10Z',
  version: 5,
};

describe('onboarding import adapter', () => {
  it('maps a completed import with its people and the first list created', () => {
    expect(toImportRun(COMPLETED)).toEqual({
      id: COMPLETED.id,
      source: 'csv',
      status: 'completed',
      people: [
        {
          value: 'camille.martin@ateliernord.fr',
          displayName: null,
          email: 'camille.martin@ateliernord.fr',
        },
      ],
      progress: null,
      result: {
        firstListId: '019a7001-2b3c-7d4e-8f5a-6b7c8d9e0f31',
        tasksCreated: 214,
        skippedCount: 1,
        adjustedCount: 2,
      },
      failure: null,
    });
  });

  it('reads a status and a source a later contract adds as unknown', () => {
    const later: Import = { ...COMPLETED, status: 'paused', source: 'asana', result: null };
    expect(toImportRun(later)).toMatchObject({ status: 'other', source: null, result: null });
  });

  it('maps the signed transfer and its expiry', () => {
    expect(
      toImportTransfer({
        uploadId: 'u-1',
        method: 'POST',
        url: 'https://files.example.com/fixtures/import-upload',
        fields: { ticket: 'fixture-ticket' },
        expiresAt: '2026-11-08T10:15:00Z',
      }),
    ).toEqual({
      uploadId: 'u-1',
      url: 'https://files.example.com/fixtures/import-upload',
      fields: { ticket: 'fixture-ticket' },
      expiresAt: Date.parse('2026-11-08T10:15:00Z'),
    });
  });

  it('starts with the member pairs only, so the suggested statuses apply', () => {
    expect(toImportStart([{ value: 'camillemartin', userId: 'u-camille' }])).toEqual({
      memberMapping: [{ value: 'camillemartin', userId: 'u-camille' }],
    });
  });
});
