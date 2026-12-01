import type { LargestAttachmentPage, RedactedLargestAttachment } from '@cadenway/api-client';
import { describe, expect, it } from 'vitest';

import { toLargestFilePage } from './largest-file.adapter';

/**
 * Constant PAGE
 *
 * @description
 * The contract's example page for Atelier Nord: a visible video of CAD-482, a redacted file and
 * a visible archive of CAD-490.
 *
 * @type {LargestAttachmentPage}
 */
const PAGE: LargestAttachmentPage = {
  items: [
    {
      redacted: false,
      id: '019a7004-3b2c-7d4e-8f5a-6b7c8d9e0f21',
      taskKey: 'CAD-482',
      fileName: 'Visite-chantier-Roubaix.mp4',
      contentType: 'video/mp4',
      sizeBytes: 25_165_824,
      authorUserId: '019a5f3c-9e1f-7b2a-8c3d-4e5f6a7b8c31',
      uploadedAt: '2026-10-21T14:12:00Z',
      version: 1,
    },
    { redacted: true, sizeBytes: 23_068_672, uploadedAt: '2026-09-03T16:20:00Z' },
  ],
  nextCursor: 'gw1.next',
};

describe('toLargestFilePage', () => {
  it('keeps the order, names a visible file and keeps a redacted one private', () => {
    expect(toLargestFilePage(PAGE)).toEqual({
      items: [
        {
          redacted: false,
          id: '019a7004-3b2c-7d4e-8f5a-6b7c8d9e0f21',
          taskKey: 'CAD-482',
          fileName: 'Visite-chantier-Roubaix.mp4',
          contentType: 'video/mp4',
          sizeBytes: 25_165_824,
          uploadedAt: '2026-10-21T14:12:00Z',
        },
        { redacted: true, sizeBytes: 23_068_672, uploadedAt: '2026-09-03T16:20:00Z' },
      ],
      nextCursor: 'gw1.next',
    });
  });

  it('never discloses what a redacted record should not carry', () => {
    const leaky: RedactedLargestAttachment = {
      redacted: true,
      sizeBytes: 10,
      uploadedAt: '2026-09-03T16:20:00Z',
      ...{ fileName: 'Secret.pdf', taskKey: 'CAD-1' },
    };

    expect(toLargestFilePage({ items: [leaky], nextCursor: null }).items).toEqual([
      { redacted: true, sizeBytes: 10, uploadedAt: '2026-09-03T16:20:00Z' },
    ]);
  });
});
