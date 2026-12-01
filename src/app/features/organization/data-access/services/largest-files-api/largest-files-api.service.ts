import { inject, Service } from '@angular/core';
import { AttachmentsService, type LargestAttachmentPage } from '@cadenway/api-client';
import { firstValueFrom } from 'rxjs';

import type { LargestFilePage } from '../../../models/largest-file/largest-file.interface';
import { toLargestFilePage } from '../../adapters/largest-file/largest-file.adapter';

/**
 * Service LargestFilesApi
 *
 * @description
 * The organization's largest attachments (`GET /v1/attachments/largest`, owner or admin, session
 * only) through the generated `AttachmentsService`, pinned to the organization shown by the
 * `If-Organization-Match` interceptor. Failures reject with the gateway's `HttpErrorResponse`,
 * `503 task.visibility-unavailable` included.
 */
@Service()
export class LargestFilesApi {
  // #region Properties
  /**
   * Property attachments
   *
   * @description
   * Generated attachment operations.
   *
   * @type {AttachmentsService}
   * @readonly
   */
  private readonly attachments: AttachmentsService = inject(AttachmentsService);
  // #endregion

  // #region Methods
  /**
   * Method page
   *
   * @description
   * Reads one page, without the HTTP cache: its answer is organization-scoped and must not be
   * stored.
   *
   * @param {string | null} cursor - Cursor of the page, or null for the first.
   * @param {number} limit - Page size, 1 to 100.
   * @returns {Promise<LargestFilePage>} The page.
   */
  public async page(cursor: string | null, limit: number): Promise<LargestFilePage> {
    const page: LargestAttachmentPage = await firstValueFrom(
      this.attachments.listLargestAttachments(cursor === null ? { limit } : { cursor, limit }, {
        cache: 'no-store',
      }),
    );
    return toLargestFilePage(page);
  }
  // #endregion
}
