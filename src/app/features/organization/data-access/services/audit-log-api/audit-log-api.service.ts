import type { HttpResponse } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import {
  type AuditEntryPage,
  AuditLogService,
  type ExportAuditLogParams,
  type ListAuditLogParams,
} from '@cadenway/api-client';
import { firstValueFrom, fromEvent, NEVER, type Observable, takeUntil } from 'rxjs';

import { LocaleService } from '@core/locale';

import type {
  AuditEntryPageView,
  AuditExportFile,
  AuditQuery,
} from '../../../models/audit-entry/audit-entry.interface';
import { fileNameOf, toAuditEntryPage } from '../../adapters/audit-entry/audit-entry.adapter';

/**
 * Function filtersOf
 *
 * @description
 * The filter parameters of a query, leaving out the filters that keep everything.
 *
 * @param {AuditQuery} query - The filters.
 * @returns {ExportAuditLogParams} The parameters.
 */
function filtersOf(query: AuditQuery): ExportAuditLogParams {
  return {
    ...(query.category === null ? {} : { category: [query.category] }),
    ...(query.actorId === null ? {} : { actorId: query.actorId }),
    ...(query.occurredFrom === null ? {} : { occurredFrom: query.occurredFrom }),
  };
}

/**
 * Service AuditLogApi
 *
 * @description
 * The organization feature's access to the `Audit log` (`AuditLogService` of
 * `openapi/public/organizations.yaml`): pages of entries, the most recent first, and the CSV
 * export with the same filters. Both answer the owner and administrators only, by session; the
 * organization pin (`If-Organization-Match`) is added by Core's interceptor, so an answer is
 * always that of the organization shown.
 */
@Service()
export class AuditLogApi {
  // #region Properties
  /**
   * Property auditLog
   *
   * @description
   * Generated audit log operations.
   *
   * @type {AuditLogService}
   * @readonly
   */
  private readonly auditLog: AuditLogService = inject(AuditLogService);

  /**
   * Property locale
   *
   * @description
   * The locale of this build (`en`, or `fr` under `/fr/`), sent as the language of the CSV
   * headers and labels.
   *
   * @type {LocaleService}
   * @readonly
   */
  private readonly locale: LocaleService = inject(LocaleService);
  // #endregion

  // #region Methods
  /**
   * Method page
   *
   * @description
   * Reads a page of entries. The first page sends the filters; a later page sends its cursor
   * alone, since a cursor carries the filters it was made with and answers `400 request.invalid`
   * with others. Aborting the signal cancels the request and rejects with the signal's reason.
   *
   * @param {AuditQuery} query - The filters of the first page.
   * @param {string | null} cursor - Cursor of a later page, null for the first.
   * @param {number} limit - Page size, 1 to 100.
   * @param {AbortSignal} [signal] - Cancels the read.
   * @returns {Promise<AuditEntryPageView>} The page.
   */
  public async page(
    query: AuditQuery,
    cursor: string | null,
    limit: number,
    signal?: AbortSignal,
  ): Promise<AuditEntryPageView> {
    signal?.throwIfAborted();
    const params: ListAuditLogParams =
      cursor === null ? { ...filtersOf(query), limit } : { cursor, limit };
    const aborted: Observable<Event> = signal === undefined ? NEVER : fromEvent(signal, 'abort');
    const page: AuditEntryPage | null = await firstValueFrom(
      this.auditLog.listAuditLog(params).pipe(takeUntil(aborted)),
      { defaultValue: null },
    );
    signal?.throwIfAborted();
    if (page === null) throw new Error('The audit log read ended without an answer.');
    return toAuditEntryPage(page);
  }

  /**
   * Method exportCsv
   *
   * @description
   * Downloads every entry matching the filters as CSV, with the gateway's file name and its headers
   * and labels in the language of this build. More than
   * 10,000 entries rejects with `422 audit-log.export-row-limit-reached` (`details.maxRows`)
   * before any byte is sent.
   *
   * @param {AuditQuery} query - The filters.
   * @returns {Promise<AuditExportFile>} The file.
   */
  public async exportCsv(query: AuditQuery): Promise<AuditExportFile> {
    const response: HttpResponse<string> = await firstValueFrom(
      this.auditLog.exportAuditLog(
        { ...filtersOf(query), language: this.locale.current },
        { observe: 'response' },
      ),
    );
    return {
      fileName: fileNameOf(response.headers.get('Content-Disposition')) ?? 'audit-log.csv',
      content: response.body ?? '',
    };
  }
  // #endregion
}
