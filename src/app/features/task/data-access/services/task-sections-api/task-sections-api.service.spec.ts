import {
  type HttpEvent,
  HttpErrorResponse,
  HttpHeaders,
  HttpResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import {
  AttachmentsService,
  MembersService,
  TaskActivityService,
  TasksService,
} from '@cadenway/api-client';
import { type Observable, of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { OrganizationSwitchPendingError } from '@core/api';

import type { TaskAttachment } from '../../../models/task-detail-sections/task-detail-sections.interface';
import { TaskVersionConflict } from '../../../models/task-write-error/task-write-error.model';
import { TaskSectionsApi } from './task-sections-api.service';

/**
 * Constant READY
 *
 * @description
 * `maquette-sso.png`, once its upload completed.
 *
 * @type {object}
 */
const READY: object = {
  id: 'a1',
  taskKey: 'CAD-482',
  fileName: 'maquette-sso.png',
  contentType: 'image/png',
  sizeBytes: 2048,
  authorUserId: 'u1',
  uploadedAt: '2026-11-06T09:00:00Z',
  version: 1,
};

describe('TaskSectionsApi', () => {
  let tasks: Record<string, Mock>;
  let attachments: Record<string, Mock>;
  let api: TaskSectionsApi;
  let http: HttpTestingController;

  beforeEach(() => {
    tasks = { listTaskParticipants: vi.fn(), createTaskComment: vi.fn() };
    attachments = {
      startTaskAttachmentUpload: vi.fn(() =>
        of({
          id: 'a1',
          method: 'POST',
          url: 'https://storage.test/upload',
          fields: { key: 'k', ticket: 't' },
          expiresAt: '2026-11-06T09:05:00Z',
        }),
      ),
      completeTaskAttachmentUpload: vi.fn(() => of(READY)),
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: TasksService, useValue: tasks },
        { provide: AttachmentsService, useValue: attachments },
        { provide: TaskActivityService, useValue: {} },
        { provide: MembersService, useValue: {} },
      ],
    });
    api = TestBed.inject(TaskSectionsApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('reads the participants to the last page and lets a refusal fail the read', async () => {
    tasks['listTaskParticipants']
      .mockReturnValueOnce(of({ items: [{ userId: 'u1', memberId: 'm1' }], nextCursor: 'c2' }))
      .mockReturnValueOnce(of({ items: [{ userId: 'u2', memberId: 'm2' }], nextCursor: null }));

    await expect(api.participants('CAD-482')).resolves.toEqual(['u1', 'u2']);

    tasks['listTaskParticipants'].mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 403 })),
    );
    await expect(api.participants('CAD-482')).rejects.toBeInstanceOf(HttpErrorResponse);
  });

  it('posts a comment with its spans under an idempotency key', async () => {
    tasks['createTaskComment'].mockReturnValue(
      of({
        id: 'c1',
        taskKey: 'CAD-482',
        actor: { type: 'user', id: 'u1' },
        body: 'Hi @[Hugo](u2)',
        createdAt: '2026-11-06T09:00:00Z',
        editedAt: null,
        version: 1,
        mentions: [],
        replyToCommentId: null,
      }),
    );

    await api.comment(
      'CAD-482',
      { body: 'Hi @[Hugo](u2)', mentions: [{ userId: 'u2', start: 3, end: 14 }], replyTo: null },
      'key-1',
    );

    expect(tasks['createTaskComment']).toHaveBeenCalledWith(
      'CAD-482',
      { body: 'Hi @[Hugo](u2)', mentions: [{ userId: 'u2', start: 3, end: 14 }] },
      { headers: { 'Idempotency-Key': 'key-1' } },
    );
  });

  it('reserves, posts the signed form with the file last, then completes', async () => {
    const file: File = new File(['png'], 'maquette-sso.png', { type: 'image/png' });

    const done: Promise<TaskAttachment> = api.upload('CAD-482', file);
    const sent: TestRequest = await vi.waitFor(() => http.expectOne('https://storage.test/upload'));
    const body: FormData = sent.request.body as FormData;
    expect(Array.from(body.keys())).toEqual(['key', 'ticket', 'file']);
    expect(sent.request.reportUploadProgress).toBe(false);
    sent.flush('');

    await expect(done).resolves.toMatchObject({ id: 'a1', name: 'maquette-sso.png', size: 2048 });
    expect(attachments['completeTaskAttachmentUpload']).toHaveBeenCalledWith('CAD-482', 'a1');
  });

  it('still tries the completion after a transfer without an answer', async () => {
    const file: File = new File(['png'], 'maquette-sso.png', { type: 'image/png' });

    const done: Promise<TaskAttachment> = api.upload('CAD-482', file);
    const sent: TestRequest = await vi.waitFor(() => http.expectOne('https://storage.test/upload'));
    sent.error(new ProgressEvent('error'), { status: 0 });

    await expect(done).resolves.toMatchObject({ id: 'a1' });
  });

  it('sends nothing once its guard refuses before the reservation', async () => {
    const file: File = new File(['png'], 'maquette-sso.png', { type: 'image/png' });

    await expect(api.upload('CAD-482', file, () => false)).rejects.toBeInstanceOf(
      OrganizationSwitchPendingError,
    );
    expect(attachments['startTaskAttachmentUpload']).not.toHaveBeenCalled();
  });

  it('bounds each page of an attachments read when asked to', async () => {
    attachments['listTaskAttachments'] = vi.fn(() => of({ items: [], nextCursor: null }));

    await expect(api.listAttachments('CAD-482', { timeout: 10_000 })).resolves.toEqual([]);
    expect(attachments['listTaskAttachments']).toHaveBeenCalledWith(
      'CAD-482',
      { limit: expect.any(Number) as number },
      { cache: 'no-store', timeout: 10_000 },
    );
  });

  it('asks no next page of an attachments read once its guard refuses', async () => {
    let allowed: boolean = true;
    attachments['listTaskAttachments'] = vi.fn(() => {
      allowed = false;
      return of({ items: [], nextCursor: 'c2' });
    });

    await expect(
      api.listAttachments('CAD-482', { timeout: 10_000, proceed: () => allowed }),
    ).rejects.toBeInstanceOf(OrganizationSwitchPendingError);
    expect(attachments['listTaskAttachments']).toHaveBeenCalledOnce();
  });

  it('gives the reserved attachment id before a completion whose answer is lost', async () => {
    const file: File = new File(['png'], 'maquette-sso.png', { type: 'image/png' });
    attachments['completeTaskAttachmentUpload'].mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 503 })),
    );
    const reserved: Mock = vi.fn();

    const done: Promise<TaskAttachment> = api.upload('CAD-482', file, () => true, reserved);
    const sent: TestRequest = await vi.waitFor(() => http.expectOne('https://storage.test/upload'));
    expect(reserved).toHaveBeenCalledExactlyOnceWith('a1');
    sent.flush('');

    await expect(done).rejects.toBeInstanceOf(HttpErrorResponse);
  });

  it('never completes a transfer once its guard refuses after it', async () => {
    const file: File = new File(['png'], 'maquette-sso.png', { type: 'image/png' });
    let allowed: boolean = true;

    const done: Promise<TaskAttachment> = api.upload('CAD-482', file, () => allowed);
    const sent: TestRequest = await vi.waitFor(() => http.expectOne('https://storage.test/upload'));
    allowed = false;
    sent.flush('');

    await expect(done).rejects.toBeInstanceOf(OrganizationSwitchPendingError);
    expect(attachments['completeTaskAttachmentUpload']).not.toHaveBeenCalled();
  });
});

describe('TaskSectionsApi upload refused before sending', () => {
  it('fails without completing a reservation whose transfer never left', async () => {
    const complete: Mock = vi.fn(() => of(READY));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(
          withInterceptors([
            (): Observable<HttpEvent<unknown>> =>
              throwError(() => new HttpErrorResponse({ error: new Error('NG02824') })),
          ]),
        ),
        { provide: TasksService, useValue: {} },
        {
          provide: AttachmentsService,
          useValue: {
            startTaskAttachmentUpload: vi.fn(() =>
              of({
                id: 'a1',
                method: 'POST',
                url: 'https://storage.test/upload',
                fields: { key: 'k' },
                expiresAt: '2026-11-06T09:05:00Z',
              }),
            ),
            completeTaskAttachmentUpload: complete,
          },
        },
        { provide: TaskActivityService, useValue: {} },
        { provide: MembersService, useValue: {} },
      ],
    });
    const file: File = new File(['png'], 'maquette-sso.png', { type: 'image/png' });

    await expect(TestBed.inject(TaskSectionsApi).upload('CAD-482', file)).rejects.toMatchObject({
      status: 0,
    });
    expect(complete).not.toHaveBeenCalled();
  });
});

describe('TaskSectionsApi approval votes', () => {
  let tasks: Record<string, Mock>;
  let api: TaskSectionsApi;

  beforeEach(() => {
    const state: object = {
      taskKey: 'CAD-482',
      taskVersion: 8,
      taskStatus: 'review',
      current: {
        roundId: 'r1',
        requesterUserId: 'u1',
        requestedAt: '2026-11-06T09:00:00Z',
        status: 'pending',
        reviewers: [
          { reviewerUserId: 'u2', decision: 'approved', decidedAt: null, commentId: null },
        ],
      },
    };
    tasks = {
      voteOnTaskApproval: vi.fn(() => of(state)),
      withdrawTaskApprovalVote: vi.fn(() =>
        of(new HttpResponse({ status: 204, headers: new HttpHeaders({ ETag: '"9"' }) })),
      ),
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: TasksService, useValue: tasks },
        { provide: AttachmentsService, useValue: {} },
        { provide: TaskActivityService, useValue: {} },
        { provide: MembersService, useValue: {} },
      ],
    });
    api = TestBed.inject(TaskSectionsApi);
  });

  it('sends each vote and the withdrawal with If-Match set to the task version', async () => {
    await expect(api.approve('CAD-482', 'r1', 7)).resolves.toMatchObject({ taskVersion: 8 });
    await api.requestChanges('CAD-482', 'r1', 'Use a semicolon', 7);
    await expect(api.withdrawVote('CAD-482', 'r1', 8)).resolves.toBe(9);

    expect(tasks['voteOnTaskApproval']).toHaveBeenNthCalledWith(
      1,
      'CAD-482',
      'r1',
      { decision: 'approved' },
      { headers: { 'If-Match': '"7"' } },
    );
    expect(tasks['voteOnTaskApproval']).toHaveBeenNthCalledWith(
      2,
      'CAD-482',
      'r1',
      { decision: 'changes-requested', reason: 'Use a semicolon' },
      { headers: { 'If-Match': '"7"' } },
    );
    expect(tasks['withdrawTaskApprovalVote']).toHaveBeenCalledWith('CAD-482', 'r1', {
      observe: 'response',
      headers: { 'If-Match': '"8"' },
    });
  });

  it('turns a 412 into a version conflict, other refusals staying as they are', async () => {
    tasks['voteOnTaskApproval'].mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 412 })),
    );
    await expect(api.approve('CAD-482', 'r1', 7)).rejects.toBeInstanceOf(TaskVersionConflict);

    tasks['withdrawTaskApprovalVote'].mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 412 })),
    );
    await expect(api.withdrawVote('CAD-482', 'r1', 7)).rejects.toBeInstanceOf(TaskVersionConflict);

    tasks['voteOnTaskApproval'].mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 409 })),
    );
    await expect(api.requestChanges('CAD-482', 'r1', 'Again', 7)).rejects.toBeInstanceOf(
      HttpErrorResponse,
    );
  });
});

describe('TaskSectionsApi checklist removal', () => {
  let tasks: Record<string, Mock>;
  let api: TaskSectionsApi;

  beforeEach(() => {
    tasks = {
      deleteChecklistItem: vi.fn(() =>
        of(new HttpResponse({ status: 204, headers: new HttpHeaders({ ETag: 'W/"5"' }) })),
      ),
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: TasksService, useValue: tasks },
        { provide: AttachmentsService, useValue: {} },
        { provide: TaskActivityService, useValue: {} },
        { provide: MembersService, useValue: {} },
      ],
    });
    api = TestBed.inject(TaskSectionsApi);
  });

  it('removes an item against the task version and reads the new version from the ETag', async () => {
    await expect(api.removeChecklistItem('CAD-482', 'i1', 4)).resolves.toBe(5);

    expect(tasks['deleteChecklistItem']).toHaveBeenCalledWith('CAD-482', 'i1', {
      observe: 'response',
      headers: { 'If-Match': '"4"' },
    });
  });

  it('sends no If-Match without a confirmed version and answers null without an ETag', async () => {
    tasks['deleteChecklistItem'].mockReturnValueOnce(of(new HttpResponse({ status: 204 })));

    await expect(api.removeChecklistItem('CAD-482', 'i1', 0)).resolves.toBeNull();

    expect(tasks['deleteChecklistItem']).toHaveBeenCalledWith('CAD-482', 'i1', {
      observe: 'response',
    });
  });

  it('turns a 412 into a version conflict and keeps a missing item as it is', async () => {
    tasks['deleteChecklistItem'].mockReturnValueOnce(
      throwError(() => new HttpErrorResponse({ status: 412 })),
    );
    await expect(api.removeChecklistItem('CAD-482', 'i1', 4)).rejects.toBeInstanceOf(
      TaskVersionConflict,
    );

    const missing: HttpErrorResponse = new HttpErrorResponse({
      status: 404,
      error: { status: 404, code: 'checklist-item.not-found' },
    });
    tasks['deleteChecklistItem'].mockReturnValueOnce(throwError(() => missing));
    await expect(api.removeChecklistItem('CAD-482', 'i1', 4)).rejects.toBe(missing);
  });
});
