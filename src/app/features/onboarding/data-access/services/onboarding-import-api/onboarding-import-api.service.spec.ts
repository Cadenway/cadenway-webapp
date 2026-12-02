import {
  HttpBackend,
  HttpEventType,
  HttpXhrBackend,
  provideHttpClient,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ImportsService, MembersService } from '@cadenway/api-client';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import type { OnboardingImportTransfer } from '../../../models/onboarding-import/onboarding-import.interface';
import { OnboardingImportApi } from './onboarding-import-api.service';

/**
 * Constant TRANSFER
 *
 * @description
 * A signed transfer, as the contract's example gives it.
 *
 * @type {OnboardingImportTransfer}
 */
const TRANSFER: OnboardingImportTransfer = {
  uploadId: '019a7010-4b5c-7d6e-8f7a-9b0c1d2e3f50',
  url: 'https://files.example.com/fixtures/import-upload',
  fields: { ticket: 'fixture-ticket' },
  expiresAt: Date.parse('2026-11-08T10:15:00Z'),
};

describe('OnboardingImportApi', () => {
  let imports: Record<string, Mock>;
  let listMembers: Mock;
  let api: OnboardingImportApi;
  let http: HttpTestingController;

  beforeEach(() => {
    imports = {
      startImportUpload: vi.fn(() =>
        of({
          uploadId: TRANSFER.uploadId,
          method: 'POST',
          url: TRANSFER.url,
          fields: TRANSFER.fields,
          expiresAt: '2026-11-08T10:15:00Z',
        }),
      ),
      cancelImport: vi.fn(() => of({})),
    };
    listMembers = vi
      .fn()
      .mockReturnValueOnce(
        of({
          items: [
            {
              id: 'm1',
              userId: 'u-camille',
              name: 'Camille Martin',
              email: 'camille.martin@ateliernord.fr',
              role: 'owner',
            },
            {
              id: 'm2',
              userId: 'u-guest',
              name: 'Studio Pixel',
              email: 'contact@studiopixel.fr',
              role: 'guest',
            },
          ],
          nextCursor: 'c2',
        }),
      )
      .mockReturnValueOnce(
        of({
          items: [
            {
              id: 'm3',
              userId: 'u-ines',
              name: 'Inès Robert',
              email: 'ines.robert@ateliernord.fr',
              role: 'member',
            },
          ],
          nextCursor: null,
        }),
      );
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: HttpXhrBackend, useExisting: HttpBackend },
        OnboardingImportApi,
        { provide: ImportsService, useValue: imports },
        { provide: MembersService, useValue: { listMembers } },
      ],
    });
    api = TestBed.inject(OnboardingImportApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('declares the file with the tool media type under the idempotency key', async () => {
    const file: File = new File(['Name\n'], ' export-projets.csv ', {
      type: 'application/vnd.ms-excel',
    });

    await expect(api.reserve('csv', file, 'k-1')).resolves.toEqual(TRANSFER);
    expect(imports['startImportUpload']).toHaveBeenCalledWith(
      {
        source: 'csv',
        fileName: 'export-projets.csv',
        contentType: 'text/csv',
        sizeBytes: file.size,
      },
      { headers: { 'Idempotency-Key': 'k-1' } },
    );
  });

  it('posts the signed fields then the file, reporting the upload progress', () => {
    const file: File = new File(['{"name":"Produit"}'], 'produit.json');
    const sent: number[] = [];
    let completed: boolean = false;

    api.transfer(TRANSFER, 'trello', file).subscribe({
      next: (percent: number): void => {
        sent.push(percent);
      },
      complete: (): void => {
        completed = true;
      },
    });
    const request: TestRequest = http.expectOne(TRANSFER.url);
    const body: FormData = request.request.body as FormData;

    expect(request.request.method).toBe('POST');
    expect(request.request.withCredentials).toBe(false);
    expect([...body.keys()]).toEqual(['ticket', 'file']);
    expect(body.get('ticket')).toBe('fixture-ticket');
    expect((body.get('file') as File).type).toBe('application/json');
    request.event({ type: HttpEventType.UploadProgress, loaded: 9, total: 18 });
    request.flush('');

    expect(sent).toEqual([50]);
    expect(completed).toBe(true);
  });

  it('reads every member other than the guests, page after page', async () => {
    await expect(api.directory()).resolves.toEqual([
      { userId: 'u-camille', name: 'Camille Martin', email: 'camille.martin@ateliernord.fr' },
      { userId: 'u-ines', name: 'Inès Robert', email: 'ines.robert@ateliernord.fr' },
    ]);
    expect(listMembers.mock.calls).toEqual([[{ limit: 100 }], [{ limit: 100, cursor: 'c2' }]]);
  });

  it('cancels with the empty body', async () => {
    imports['cancelImport'].mockReturnValue(
      of({
        id: 'i-1',
        source: 'trello',
        fileName: 'produit.json',
        sizeBytes: 18,
        spaceId: 'sp-product',
        status: 'cancelled',
        analysis: null,
        mapping: null,
        progress: null,
        result: null,
        failure: null,
        createdAt: '2026-11-08T10:12:00Z',
        updatedAt: '2026-11-08T10:13:00Z',
        expiresAt: '2026-12-08T10:13:00Z',
        version: 2,
      }),
    );

    await expect(api.cancel('i-1')).resolves.toMatchObject({ status: 'cancelled' });
    expect(imports['cancelImport']).toHaveBeenCalledWith('i-1', {});
  });

  it('finds the newest import of the file into the space among the person’s imports', async () => {
    const listed: (id: string, spaceId: string, fileName: string) => Record<string, unknown> = (
      id: string,
      spaceId: string,
      fileName: string,
    ): Record<string, unknown> => ({
      id,
      source: 'trello',
      fileName,
      sizeBytes: 18,
      spaceId,
      status: 'analyzing',
      analysis: null,
      mapping: null,
      progress: null,
      result: null,
      failure: null,
      createdAt: '2026-11-08T10:12:00Z',
      updatedAt: '2026-11-08T10:12:00Z',
      expiresAt: '2026-11-08T10:22:00Z',
      version: 1,
    });
    imports['listImports'] = vi.fn(() =>
      of({
        items: [
          listed('i-3', 'sp-other', 'produit.json'),
          listed('i-2', 'sp-product', 'produit.json'),
          listed('i-1', 'sp-product', 'produit.json'),
        ],
        nextCursor: null,
      }),
    );

    await expect(api.find('sp-product', 'produit.json')).resolves.toMatchObject({
      id: 'i-2',
      status: 'analyzing',
    });
    await expect(api.find('sp-product', 'other.json')).resolves.toBeNull();
    expect(imports['listImports']).toHaveBeenCalledWith({ limit: 20 }, { cache: 'no-store' });
  });
});
