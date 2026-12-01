import type {
  LargestAttachmentPage,
  RedactedLargestAttachment,
  VisibleLargestAttachment,
} from '@cadenway/api-client';

import type {
  LargestFile,
  LargestFilePage,
} from '../../../models/largest-file/largest-file.interface';

/**
 * Function toLargestFile
 *
 * @description
 * Maps one record of `listLargestAttachments`. Only `redacted: false` names a file; anything
 * else is kept as a private file with its size and date alone, so a record the gateway failed to
 * redact never discloses a name, a task key or an author.
 *
 * @param {VisibleLargestAttachment | RedactedLargestAttachment} dto - The record.
 * @returns {LargestFile} The row.
 */
export function toLargestFile(
  dto: VisibleLargestAttachment | RedactedLargestAttachment,
): LargestFile {
  const redacted: unknown = dto.redacted;
  if (redacted === false && !dto.redacted) {
    return {
      redacted: false,
      id: dto.id,
      taskKey: dto.taskKey,
      fileName: dto.fileName,
      contentType: dto.contentType,
      sizeBytes: dto.sizeBytes,
      uploadedAt: dto.uploadedAt,
    };
  }
  return { redacted: true, sizeBytes: dto.sizeBytes, uploadedAt: dto.uploadedAt };
}

/**
 * Function toLargestFilePage
 *
 * @description
 * Maps one page of `listLargestAttachments`, its order kept.
 *
 * @param {LargestAttachmentPage} dto - The page.
 * @returns {LargestFilePage} The rows and the next cursor.
 */
export function toLargestFilePage(dto: LargestAttachmentPage): LargestFilePage {
  return { items: dto.items.map(toLargestFile), nextCursor: dto.nextCursor };
}
