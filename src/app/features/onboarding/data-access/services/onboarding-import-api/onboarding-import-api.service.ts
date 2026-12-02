import {
  HttpClient,
  type HttpEvent,
  HttpEventType,
  type HttpProgressEvent,
  HttpXhrBackend,
} from '@angular/common/http';
import { inject, Service } from '@angular/core';
import {
  type Import,
  ImportsService,
  type ListImportsClientResult,
  type ListMembersClientResult,
  type Member,
  MembersService,
} from '@cadenway/api-client';
import { filter, firstValueFrom, map, type Observable } from 'rxjs';

import type {
  OnboardingDirectoryMember,
  OnboardingImportPair,
  OnboardingImportRun,
  OnboardingImportTransfer,
} from '../../../models/onboarding-import/onboarding-import.interface';
import type { OnboardingImportTool } from '../../../models/onboarding-import/onboarding-import.type';
import { importContentType } from '../../../utils/import-file/import-file.util';
import {
  toDirectoryMember,
  toImportRun,
  toImportStart,
  toImportTransfer,
} from '../../adapters/onboarding-import/onboarding-import.adapter';

/**
 * Constant MEMBER_PAGE
 *
 * @description
 * Page size of the member directory read (the contract's maximum).
 *
 * @type {number}
 */
const MEMBER_PAGE: number = 100;

/**
 * Constant IMPORT_PAGE
 *
 * @description
 * Page size of the import list read after a reload: the person's newest imports, more than enough
 * to hold the one just made into a new space.
 *
 * @type {number}
 */
const IMPORT_PAGE: number = 20;

/**
 * Service OnboardingImportApi
 *
 * @description
 * The `Import` step's access to the imports (`ImportsService`: `startImportUpload`,
 * `createImport`, `getImport`, `startImport`, `cancelImport`, `getImportReport`) and to the member
 * directory (`MembersService.listMembers`), mapped to display models. Core's `OrganizationPin` adds
 * `If-Organization-Match` to every import operation. A failure rejects with the client's error,
 * which `readProblem` reads.
 *
 * The file itself goes to Storage's signed transfer, not to the API: a multipart POST through an
 * `HttpClient` over `HttpXhrBackend`, without the application's interceptors (no credentials, no
 * organization pin), since the application's fetch backend cannot report upload progress.
 */
@Service()
export class OnboardingImportApi {
  // #region Properties
  /**
   * Property imports
   *
   * @description
   * Generated import operations.
   *
   * @type {ImportsService}
   * @readonly
   */
  private readonly imports: ImportsService = inject(ImportsService);

  /**
   * Property members
   *
   * @description
   * Generated member operations.
   *
   * @type {MembersService}
   * @readonly
   */
  private readonly members: MembersService = inject(MembersService);

  /**
   * Property transfers
   *
   * @description
   * A client over the XHR backend, for the signed transfer to Storage only.
   *
   * @type {HttpClient}
   * @readonly
   */
  private readonly transfers: HttpClient = new HttpClient(inject(HttpXhrBackend));
  // #endregion

  // #region Methods
  /**
   * Method reserve
   *
   * @description
   * Reserves the upload of a file (`startImportUpload`) under an `Idempotency-Key`: the same key and
   * body replay the original reservation and its expiry for 24 hours, so send the key again after
   * an unknown outcome. Refusals: `422 import.file-too-large`, `422 import.file-type-unsupported`,
   * `409 import.upload-limit-reached` (5 unused reservations).
   *
   * @param {OnboardingImportTool} tool - The tool the file comes from.
   * @param {File} file - The file.
   * @param {string} idempotencyKey - Key of this declaration.
   * @returns {Promise<OnboardingImportTransfer>} The reservation and its signed transfer.
   */
  public async reserve(
    tool: OnboardingImportTool,
    file: File,
    idempotencyKey: string,
  ): Promise<OnboardingImportTransfer> {
    return toImportTransfer(
      await firstValueFrom(
        this.imports.startImportUpload(
          {
            source: tool,
            fileName: file.name.trim(),
            contentType: importContentType(tool),
            sizeBytes: file.size,
          },
          { headers: { 'Idempotency-Key': idempotencyKey } },
        ),
      ),
    );
  }

  /**
   * Method transfer
   *
   * @description
   * Sends the file to the signed transfer: every signed field unchanged, then the file, typed as
   * declared, as the last part `file`. Emits the percentage sent (0 to 100) as the upload goes,
   * then completes once Storage answered; errors with the transport's failure. Unsubscribing
   * aborts the transfer.
   *
   * @param {OnboardingImportTransfer} transfer - The signed transfer.
   * @param {OnboardingImportTool} tool - The tool, which gives the declared media type.
   * @param {File} file - The file.
   * @returns {Observable<number>} The percentages sent.
   */
  public transfer(
    transfer: OnboardingImportTransfer,
    tool: OnboardingImportTool,
    file: File,
  ): Observable<number> {
    const body: FormData = new FormData();
    for (const [name, value] of Object.entries(transfer.fields)) body.append(name, value);
    body.append('file', file.slice(0, file.size, importContentType(tool)), file.name.trim());
    return this.transfers
      .post(transfer.url, body, {
        observe: 'events',
        reportUploadProgress: true,
        responseType: 'text',
      })
      .pipe(
        filter(
          (event: HttpEvent<string>): event is HttpProgressEvent =>
            event.type === HttpEventType.UploadProgress,
        ),
        map((event: HttpProgressEvent): number =>
          Math.min(100, Math.round((event.loaded / (event.total ?? file.size)) * 100)),
        ),
      );
  }

  /**
   * Method create
   *
   * @description
   * Creates an import of an uploaded file into a space (`createImport`), in `analyzing`, under an
   * `Idempotency-Key` that replays the original answer for 24 hours. Refusals:
   * `409 import.already-active` (`details.importId`), `409 import.upload-used`,
   * `404 import.upload-not-found`, `404 space.not-found`, `403 access.role-insufficient`.
   *
   * @param {string} uploadId - The uploaded reservation.
   * @param {string} spaceId - The space that receives the lists and tasks.
   * @param {string} timeZone - The person's IANA time zone.
   * @param {string} idempotencyKey - Key of this creation.
   * @returns {Promise<OnboardingImportRun>} The import.
   */
  public async create(
    uploadId: string,
    spaceId: string,
    timeZone: string,
    idempotencyKey: string,
  ): Promise<OnboardingImportRun> {
    return toImportRun(
      await firstValueFrom(
        this.imports.createImport(
          { uploadId, spaceId, timeZone },
          { headers: { 'Idempotency-Key': idempotencyKey } },
        ),
      ),
    );
  }

  /**
   * Method read
   *
   * @description
   * Reads an import of the person (`getImport`), never from a cache.
   *
   * @param {string} importId - The import.
   * @returns {Promise<OnboardingImportRun>} The import.
   */
  public async read(importId: string): Promise<OnboardingImportRun> {
    return toImportRun(
      await firstValueFrom(this.imports.getImport(importId, { cache: 'no-store' })),
    );
  }

  /**
   * Method find
   *
   * @description
   * Finds the person's import of a file into a space (`listImports`, first page, newest first),
   * which the web application reads after a reload to resume an import whose creation answer was
   * lost. The space is the one the assistant provisioned, so the newest import of that file into it
   * is the assistant's.
   *
   * @param {string} spaceId - The space that receives the import.
   * @param {string} fileName - The file's name as declared (trimmed).
   * @returns {Promise<OnboardingImportRun | null>} The import, or null when the page has none.
   */
  public async find(spaceId: string, fileName: string): Promise<OnboardingImportRun | null> {
    const page: ListImportsClientResult = await firstValueFrom(
      this.imports.listImports({ limit: IMPORT_PAGE }, { cache: 'no-store' }),
    );
    const found: Import | undefined = page.items.find(
      (item: Import): boolean => item.spaceId === spaceId && item.fileName === fileName,
    );
    return found ? toImportRun(found) : null;
  }

  /**
   * Method start
   *
   * @description
   * Starts a `ready` import with its member pairs (`startImport`); the same body again answers the
   * current import, so it is safe to send again after an unknown outcome. Refusals:
   * `422 import.member-invalid` (`details.userIds`), `409 import.not-ready`,
   * `409 import.already-started`, `409 import.ended`.
   *
   * @param {string} importId - The import.
   * @param {readonly OnboardingImportPair[]} pairs - The member pairs.
   * @returns {Promise<OnboardingImportRun>} The import, `queued`.
   */
  public async start(
    importId: string,
    pairs: readonly OnboardingImportPair[],
  ): Promise<OnboardingImportRun> {
    return toImportRun(
      await firstValueFrom(this.imports.startImport(importId, toImportStart(pairs))),
    );
  }

  /**
   * Method cancel
   *
   * @description
   * Cancels an import before its write begins (`cancelImport`); `409 import.not-cancellable` once
   * the write began or the import ended.
   *
   * @param {string} importId - The import.
   * @returns {Promise<OnboardingImportRun>} The import, `cancelled`.
   */
  public async cancel(importId: string): Promise<OnboardingImportRun> {
    return toImportRun(await firstValueFrom(this.imports.cancelImport(importId, {})));
  }

  /**
   * Method report
   *
   * @description
   * Reads the report of a completed import (`getImportReport`): a `;` separated UTF-8 CSV with a
   * byte order mark, whose `sourceRef` cells the gateway already made spreadsheet-safe.
   *
   * @param {string} importId - The import.
   * @returns {Promise<string>} The CSV text.
   */
  public report(importId: string): Promise<string> {
    return firstValueFrom(this.imports.getImportReport(importId, { cache: 'no-store' }));
  }

  /**
   * Method directory
   *
   * @description
   * Reads every member of the organization other than the guests (`listMembers`, page after page),
   * whom an imported task may be assigned to.
   *
   * @returns {Promise<OnboardingDirectoryMember[]>} The members.
   */
  public async directory(): Promise<OnboardingDirectoryMember[]> {
    const found: OnboardingDirectoryMember[] = [];
    let cursor: string | undefined;
    do {
      const page: ListMembersClientResult = await firstValueFrom(
        this.members.listMembers({ limit: MEMBER_PAGE, ...(cursor ? { cursor } : {}) }),
      );
      found.push(
        ...page.items
          .filter((member: Member): boolean => member.role !== 'guest')
          .map(toDirectoryMember),
      );
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    return found;
  }
  // #endregion
}
