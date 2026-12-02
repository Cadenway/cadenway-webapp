import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CwToastService } from '@cadenway/ui/components/toast';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { OrganizationPin } from '@core/api';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceOrganization,
} from '@features/workspace/ports/workspace-context';

import { OnboardingImportApi } from '../../data-access/services/onboarding-import-api/onboarding-import-api.service';
import type {
  OnboardingDirectoryMember,
  OnboardingImportRun,
  OnboardingImportTransfer,
} from '../../models/onboarding-import/onboarding-import.interface';
import type {
  OnboardingImportEnd,
  OnboardingImportStatus,
} from '../../models/onboarding-import/onboarding-import.type';
import { IMPORT_POLL_INTERVAL, OnboardingImportStore } from './onboarding-import.store';

/**
 * Constant ATELIER_NORD
 *
 * @description
 * The organization of the mockup.
 *
 * @type {WorkspaceOrganization}
 */
const ATELIER_NORD: WorkspaceOrganization = {
  id: 'o-atelier',
  slug: 'atelier-nord',
  name: 'Atelier Nord',
  initials: 'AN',
  role: 'owner',
  plan: 'team',
};

/**
 * Constant CAMILLE
 *
 * @description
 * A member of Atelier Nord, from the mockup.
 *
 * @type {OnboardingDirectoryMember}
 */
const CAMILLE: OnboardingDirectoryMember = {
  userId: 'u-camille',
  name: 'Camille Martin',
  email: 'camille.martin@ateliernord.fr',
};

/**
 * Function transfer
 *
 * @description
 * A signed transfer valid for five minutes.
 *
 * @param {string} [uploadId] - The reservation.
 * @returns {OnboardingImportTransfer} The transfer.
 */
function transfer(uploadId: string = 'u-1'): OnboardingImportTransfer {
  return {
    uploadId,
    url: 'https://files.example.com/import-upload',
    fields: { ticket: 'fixture-ticket' },
    expiresAt: Date.now() + 300_000,
  };
}

/**
 * Function run
 *
 * @description
 * An import of a Trello export.
 *
 * @param {OnboardingImportStatus} status - Its status.
 * @param {Partial<OnboardingImportRun>} [changes] - Members to change.
 * @returns {OnboardingImportRun} The import.
 */
function run(
  status: OnboardingImportStatus,
  changes: Partial<OnboardingImportRun> = {},
): OnboardingImportRun {
  return {
    id: 'i-1',
    source: 'trello',
    status,
    people: [],
    progress: null,
    result: null,
    failure: null,
    ...changes,
  };
}

/**
 * Function problem
 *
 * @description
 * A gateway refusal.
 *
 * @param {number} status - HTTP status.
 * @param {string} code - Problem code.
 * @param {Record<string, unknown>} [details] - Problem details.
 * @returns {HttpErrorResponse} The error.
 */
function problem(
  status: number,
  code: string,
  details?: Record<string, unknown>,
): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { code, ...(details ? { details } : {}) } });
}

/**
 * Function file
 *
 * @description
 * A Trello board export.
 *
 * @param {string} [name] - Its name.
 * @returns {File} The file.
 */
function file(name: string = 'produit.json'): File {
  return new File(['{"name":"Produit"}'], name, { type: 'application/json' });
}

/**
 * Interface Setup
 *
 * @description
 * The store under test and its fakes.
 */
interface Setup {
  // #region Properties
  /**
   * Property store
   *
   * @description
   * The `Import` step's store.
   *
   * @type {OnboardingImportStore}
   * @readonly
   */
  readonly store: OnboardingImportStore;

  /**
   * Property api
   *
   * @description
   * The import operations, each a fake.
   *
   * @type {Record<string, Mock>}
   * @readonly
   */
  readonly api: Record<string, Mock>;

  /**
   * Property organization
   *
   * @description
   * The workspace's organization.
   *
   * @type {WritableSignal<WorkspaceOrganization>}
   * @readonly
   */
  readonly organization: WritableSignal<WorkspaceOrganization>;

  /**
   * Property error
   *
   * @description
   * The failure toast.
   *
   * @type {Mock}
   * @readonly
   */
  readonly error: Mock;
  // #endregion
}

/**
 * Function setup
 *
 * @description
 * Provides the store over faked collaborators.
 *
 * @returns {Setup} The store and its fakes.
 */
function setup(): Setup {
  const organization: WritableSignal<WorkspaceOrganization> = signal(ATELIER_NORD);
  const pin: WritableSignal<string | null> = signal<string | null>(ATELIER_NORD.id);
  const api: Record<string, Mock> = {
    reserve: vi.fn(() => Promise.resolve(transfer())),
    transfer: vi.fn(() => of(50, 100)),
    create: vi.fn(() => Promise.resolve(run('analyzing'))),
    read: vi.fn(() => Promise.resolve(run('ready'))),
    start: vi.fn(() => Promise.resolve(run('queued'))),
    cancel: vi.fn(() => Promise.resolve(run('cancelled'))),
    report: vi.fn(() => Promise.resolve('sourceRef;line;outcome;code;taskKey\n')),
    directory: vi.fn(() => Promise.resolve([CAMILLE])),
  };
  const error: Mock = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      OnboardingImportStore,
      { provide: OnboardingImportApi, useValue: api },
      { provide: OrganizationPin, useValue: { current: pin } },
      { provide: WORKSPACE_CONTEXT, useValue: { organization } },
      { provide: CwToastService, useValue: { error } },
    ],
  });
  const store: OnboardingImportStore = TestBed.inject(OnboardingImportStore);
  TestBed.tick();
  return { store, api, organization, error };
}

/**
 * Function uploaded
 *
 * @description
 * Chooses Trello and uploads its export.
 *
 * @param {OnboardingImportStore} store - The store.
 * @returns {Promise<void>} Resolves once uploaded.
 */
async function uploaded(store: OnboardingImportStore): Promise<void> {
  store.pickSource('trello');
  store.addFile(file());
  await vi.waitFor(() => {
    expect(store.upload()).toBe('uploaded');
  });
}

describe('OnboardingImportStore', () => {
  let keys: number;

  beforeEach(() => {
    keys = 0;
    vi.spyOn(crypto, 'randomUUID').mockImplementation(() => {
      keys += 1;
      return `00000000-0000-4000-8000-${String(keys).padStart(12, '0')}`;
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('starts with Later checked and nothing pending', () => {
    const { store }: Setup = setup();

    expect(store.source()).toBe('later');
    expect(store.tool()).toBeNull();
    expect(store.pending()).toBe(false);
    expect(store.stage()).toBe('idle');
  });

  it('reserves and sends the chosen file, reporting the percentage sent', async () => {
    const { store, api }: Setup = setup();
    const sent: Subject<number> = new Subject<number>();
    api['transfer'].mockReturnValue(sent);

    store.pickSource('trello');
    const chosen: File = file();
    store.addFile(chosen);
    await vi.waitFor(() => {
      expect(api['transfer']).toHaveBeenCalled();
    });

    expect(api['reserve']).toHaveBeenCalledWith(
      'trello',
      chosen,
      '00000000-0000-4000-8000-000000000001',
    );
    expect(store.fileName()).toBe('produit.json');
    expect(store.upload()).toBe('uploading');
    sent.next(64);
    expect(store.uploadPercent()).toBe(64);
    sent.complete();
    await vi.waitFor(() => {
      expect(store.upload()).toBe('uploaded');
    });
    expect(store.pending()).toBe(true);
  });

  it('refuses a file of another type, an empty one or one too large without sending it', () => {
    const { store, api }: Setup = setup();
    store.pickSource('jira');

    store.addFile(file('produit.json'));
    expect(store.uploadError()).toBe('type');

    store.addFile(new File([], 'export.csv'));
    expect(store.uploadError()).toBe('empty');

    const large: File = new File(['x'], 'export.csv');
    Object.defineProperty(large, 'size', { value: 20_971_521 });
    store.addFile(large);
    expect(store.uploadError()).toBe('size');

    expect(store.upload()).toBe('failed');
    expect(api['reserve']).not.toHaveBeenCalled();
  });

  it('says why the gateway refused the file, without a retry', async () => {
    const { store, api }: Setup = setup();
    api['reserve'].mockRejectedValueOnce(problem(409, 'import.upload-limit-reached'));

    store.pickSource('trello');
    store.addFile(file());

    await vi.waitFor(() => {
      expect(store.uploadError()).toBe('limit');
    });
    store.retryUpload();
    expect(api['reserve']).toHaveBeenCalledTimes(1);
  });

  it('sends the same reservation key again after an unknown outcome', async () => {
    const { store, api }: Setup = setup();
    api['reserve'].mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));

    store.pickSource('trello');
    store.addFile(file());
    await vi.waitFor(() => {
      expect(store.uploadError()).toBe('unknown');
    });
    store.retryUpload();
    await vi.waitFor(() => {
      expect(store.upload()).toBe('uploaded');
    });

    expect(api['reserve'].mock.calls.map((call: unknown[]) => call[2])).toEqual([
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000001',
    ]);
  });

  it('sends the file again to the same transfer after a failed transfer', async () => {
    const { store, api }: Setup = setup();
    api['transfer'].mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));

    store.pickSource('trello');
    store.addFile(file());
    await vi.waitFor(() => {
      expect(store.uploadError()).toBe('unknown');
    });
    store.retryUpload();
    await vi.waitFor(() => {
      expect(store.upload()).toBe('uploaded');
    });

    expect(api['reserve']).toHaveBeenCalledTimes(1);
    expect(api['transfer']).toHaveBeenCalledTimes(2);
  });

  it('drops the file when another tool is checked', async () => {
    const { store }: Setup = setup();
    await uploaded(store);

    store.pickSource('csv');

    expect(store.fileName()).toBeNull();
    expect(store.upload()).toBe('idle');
    expect(store.pending()).toBe(false);
  });

  it('creates the import, waits for the analysis, pairs the members and starts it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const { store, api }: Setup = setup();
    await uploaded(store);
    api['read'].mockResolvedValueOnce(run('analyzing')).mockResolvedValueOnce(
      run('ready', {
        people: [
          { value: 'camillemartin', displayName: 'Camille Martin', email: null },
          { value: 'ghost', displayName: 'Someone Else', email: null },
        ],
      }),
    );

    const ended: Promise<OnboardingImportEnd> = store.prepare('sp-product');
    await vi.advanceTimersByTimeAsync(IMPORT_POLL_INTERVAL);
    expect(store.stage()).toBe('analyzing');
    await vi.advanceTimersByTimeAsync(IMPORT_POLL_INTERVAL);

    await expect(ended).resolves.toBe('started');
    expect(api['create']).toHaveBeenCalledWith(
      'u-1',
      'sp-product',
      expect.any(String),
      '00000000-0000-4000-8000-000000000002',
    );
    expect(api['start']).toHaveBeenCalledWith('i-1', [
      { value: 'camillemartin', userId: 'u-camille' },
    ]);
    expect(store.stage()).toBe('running');
  });

  it('follows the started import until it completes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const { store, api }: Setup = setup();
    await uploaded(store);
    api['create'].mockResolvedValue(run('ready'));
    await store.prepare('sp-product');
    api['read']
      .mockResolvedValueOnce(run('running', { progress: { done: 40, total: 214 } }))
      .mockResolvedValueOnce(
        run('completed', {
          result: { firstListId: 'l-1', tasksCreated: 214, skippedCount: 0, adjustedCount: 0 },
        }),
      );

    const ended: Promise<OnboardingImportEnd> = store.follow();
    await vi.advanceTimersByTimeAsync(IMPORT_POLL_INTERVAL);
    expect(store.run()?.progress).toEqual({ done: 40, total: 214 });
    await vi.advanceTimersByTimeAsync(IMPORT_POLL_INTERVAL);

    await expect(ended).resolves.toBe('completed');
    expect(store.stage()).toBe('completed');
  });

  it('stops with the failure once the analysis fails', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const { store, api }: Setup = setup();
    await uploaded(store);
    api['read'].mockResolvedValueOnce(run('failed', { failure: 'format-unrecognized' }));

    const ended: Promise<OnboardingImportEnd> = store.prepare('sp-product');
    await vi.advanceTimersByTimeAsync(IMPORT_POLL_INTERVAL);

    await expect(ended).resolves.toBe('stopped');
    expect(store.problem()).toBe('failed');
    expect(store.run()?.failure).toBe('format-unrecognized');
    expect(api['start']).not.toHaveBeenCalled();
  });

  it('pauses on an unknown creation outcome and retries with the same key', async () => {
    const { store, api }: Setup = setup();
    await uploaded(store);
    api['create'].mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    api['create'].mockResolvedValueOnce(run('ready'));

    await expect(store.prepare('sp-product')).resolves.toBe('paused');
    expect(store.problem()).toBe('unknown');
    await expect(store.retry()).resolves.toBe('started');

    expect(api['create'].mock.calls.map((call: unknown[]) => call[3])).toEqual([
      '00000000-0000-4000-8000-000000000002',
      '00000000-0000-4000-8000-000000000002',
    ]);
  });

  it('stops when another import of the person is under way', async () => {
    const { store, api }: Setup = setup();
    await uploaded(store);
    api['create'].mockRejectedValueOnce(problem(409, 'import.already-active', { importId: 'i-0' }));

    await expect(store.prepare('sp-product')).resolves.toBe('stopped');
    expect(store.problem()).toBe('active');
  });

  it('leaves out a member the gateway refuses and starts again once', async () => {
    const { store, api }: Setup = setup();
    await uploaded(store);
    api['create'].mockResolvedValue(
      run('ready', {
        people: [{ value: 'camille.martin@ateliernord.fr', displayName: null, email: null }],
      }),
    );
    api['start'].mockRejectedValueOnce(
      problem(422, 'import.member-invalid', { userIds: ['u-camille'] }),
    );

    await expect(store.prepare('sp-product')).resolves.toBe('started');
    expect(api['start'].mock.calls.map((call: unknown[]) => call[1])).toEqual([
      [{ value: 'camille.martin@ateliernord.fr', userId: 'u-camille' }],
      [],
    ]);
  });

  it('sends the same start body again after an unknown outcome', async () => {
    const { store, api }: Setup = setup();
    await uploaded(store);
    api['create'].mockResolvedValue(
      run('ready', {
        people: [{ value: 'camillemartin', displayName: 'Camille Martin', email: null }],
      }),
    );
    api['start'].mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));

    await expect(store.prepare('sp-product')).resolves.toBe('paused');
    await expect(store.retry()).resolves.toBe('started');

    expect(api['directory']).toHaveBeenCalledTimes(1);
    expect(api['start'].mock.calls[1]?.[1]).toEqual(api['start'].mock.calls[0]?.[1]);
  });

  it('pauses after three failed reads in a row, and Retry reads again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const { store, api }: Setup = setup();
    await uploaded(store);
    api['read'].mockRejectedValue(new HttpErrorResponse({ status: 503 }));

    const ended: Promise<OnboardingImportEnd> = store.prepare('sp-product');
    await vi.advanceTimersByTimeAsync(IMPORT_POLL_INTERVAL * 3);

    await expect(ended).resolves.toBe('paused');
    expect(store.problem()).toBe('unknown');
    api['read'].mockResolvedValue(run('ready'));
    const resumed: Promise<OnboardingImportEnd> = store.retry();
    await vi.advanceTimersByTimeAsync(IMPORT_POLL_INTERVAL);
    await expect(resumed).resolves.toBe('started');
  });

  it('cancels the import, which stops the stretch that follows it', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const { store, api }: Setup = setup();
    await uploaded(store);
    api['read'].mockResolvedValue(run('analyzing'));

    const ended: Promise<OnboardingImportEnd> = store.prepare('sp-product');
    await vi.advanceTimersByTimeAsync(0);
    expect(store.cancellable()).toBe(true);
    await store.cancel();
    await vi.advanceTimersByTimeAsync(IMPORT_POLL_INTERVAL);

    await expect(ended).resolves.toBe('stopped');
    expect(api['cancel']).toHaveBeenCalledWith('i-1');
    expect(store.problem()).toBe('cancelled');

    store.chooseAnother();
    expect(store.stage()).toBe('idle');
    expect(store.source()).toBe('trello');
    expect(store.fileName()).toBeNull();
  });

  it('says so when the import can no longer be cancelled', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const { store, api, error }: Setup = setup();
    await uploaded(store);
    api['create'].mockResolvedValue(run('ready'));
    api['start'].mockResolvedValue(run('running'));
    await store.prepare('sp-product');
    api['cancel'].mockRejectedValueOnce(
      problem(409, 'import.not-cancellable', { status: 'running' }),
    );

    await store.cancel();

    expect(error).toHaveBeenCalledWith('The import can no longer be cancelled', {
      description: 'Its tasks are being written into the space.',
    });
    expect(store.stage()).toBe('running');
  });

  it('applies nothing once the organization changed', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const { store, api, organization }: Setup = setup();
    await uploaded(store);

    const ended: Promise<OnboardingImportEnd> = store.prepare('sp-product');
    await vi.advanceTimersByTimeAsync(0);
    organization.set({ ...ATELIER_NORD, id: 'o-studio', slug: 'studio-pixel' });
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(IMPORT_POLL_INTERVAL);

    await expect(ended).resolves.toBe('dropped');
    expect(api['read']).not.toHaveBeenCalled();
    expect(store.stage()).toBe('idle');
    expect(store.source()).toBe('later');
  });

  it('saves the report of a completed import', async () => {
    const { store, api }: Setup = setup();
    const document: Document = TestBed.inject(DOCUMENT);
    const created: Mock = vi.fn(() => 'blob:report');
    vi.spyOn(URL, 'createObjectURL').mockImplementation(created);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const clicked: Mock = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(clicked);

    await store.downloadReport('i-1');

    expect(api['report']).toHaveBeenCalledWith('i-1');
    expect(clicked).toHaveBeenCalledTimes(1);
    expect(document.querySelector('a[download]')).toBeNull();
  });
});
