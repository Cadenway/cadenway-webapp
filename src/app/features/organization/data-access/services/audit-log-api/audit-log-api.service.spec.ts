import { HttpHeaders, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { AuditLogService } from '@cadenway/api-client';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import type { AuditExportFile } from '../../../models/audit-entry/audit-entry.interface';
import { AuditLogApi } from './audit-log-api.service';

describe('AuditLogApi', () => {
  let client: { listAuditLog: Mock; exportAuditLog: Mock };

  beforeEach(() => {
    client = {
      listAuditLog: vi.fn(() => of({ items: [], nextCursor: 'c2', retentionDays: 90 })),
      exportAuditLog: vi.fn(() =>
        of(
          new HttpResponse<string>({
            body: '"Date";"Auteur"\n',
            headers: new HttpHeaders({
              'Content-Disposition': 'attachment; filename="atelier-nord-audit-log-2026-11-08.csv"',
            }),
          }),
        ),
      ),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: AuditLogService, useValue: client }],
    });
  });

  afterEach(() => {
    $localize.locale = 'en';
  });

  it('sends the filters with the first page only, and the cursor alone after', async () => {
    const api: AuditLogApi = TestBed.inject(AuditLogApi);

    await api.page(
      { category: 'members', actorId: 'user-camille', occurredFrom: '2026-11-01T00:00:00.000Z' },
      null,
      50,
    );
    await api.page({ category: 'members', actorId: null, occurredFrom: null }, 'c2', 50);

    expect(client.listAuditLog).toHaveBeenNthCalledWith(1, {
      category: ['members'],
      actorId: 'user-camille',
      occurredFrom: '2026-11-01T00:00:00.000Z',
      limit: 50,
    });
    expect(client.listAuditLog).toHaveBeenNthCalledWith(2, { cursor: 'c2', limit: 50 });
  });

  it('exports under the gateway file name in the build language, without the filters that keep everything', async () => {
    const api: AuditLogApi = TestBed.inject(AuditLogApi);

    const file: AuditExportFile = await api.exportCsv({
      category: null,
      actorId: null,
      occurredFrom: null,
    });

    expect(client.exportAuditLog).toHaveBeenCalledWith({ language: 'en' }, { observe: 'response' });
    expect(file).toEqual({
      fileName: 'atelier-nord-audit-log-2026-11-08.csv',
      content: '"Date";"Auteur"\n',
    });
  });

  it('asks for the export in French in the French build, never for a page', async () => {
    $localize.locale = 'fr';
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: AuditLogService, useValue: client }],
    });
    const api: AuditLogApi = TestBed.inject(AuditLogApi);

    await api.exportCsv({ category: 'members', actorId: null, occurredFrom: null });
    await api.page({ category: 'members', actorId: null, occurredFrom: null }, null, 50);

    expect(client.exportAuditLog).toHaveBeenCalledWith(
      { category: ['members'], language: 'fr' },
      { observe: 'response' },
    );
    expect(client.listAuditLog).toHaveBeenCalledWith({ category: ['members'], limit: 50 });
  });
});
