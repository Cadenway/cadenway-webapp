import { TestBed } from '@angular/core/testing';
import { AttachmentsService } from '@cadenway/api-client';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import type { LargestFilePage } from '../../../models/largest-file/largest-file.interface';
import { LargestFilesApi } from './largest-files-api.service';

describe('LargestFilesApi', () => {
  let attachments: { listLargestAttachments: Mock };
  let api: LargestFilesApi;

  beforeEach(() => {
    attachments = {
      listLargestAttachments: vi.fn(() =>
        of({
          items: [{ redacted: true, sizeBytes: 23_068_672, uploadedAt: '2026-09-03T16:20:00Z' }],
          nextCursor: null,
        }),
      ),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: AttachmentsService, useValue: attachments }],
    });
    api = TestBed.inject(LargestFilesApi);
  });

  it('reads the first page without a cursor and outside the HTTP cache', async () => {
    const page: LargestFilePage = await api.page(null, 20);

    expect(page).toEqual({
      items: [{ redacted: true, sizeBytes: 23_068_672, uploadedAt: '2026-09-03T16:20:00Z' }],
      nextCursor: null,
    });
    expect(attachments.listLargestAttachments).toHaveBeenCalledWith(
      { limit: 20 },
      { cache: 'no-store' },
    );
  });

  it('reads a later page with its cursor', async () => {
    await api.page('gw1.next', 20);

    expect(attachments.listLargestAttachments).toHaveBeenCalledWith(
      { cursor: 'gw1.next', limit: 20 },
      { cache: 'no-store' },
    );
  });
});
