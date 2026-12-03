import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  createEnvironmentInjector,
  EnvironmentInjector,
  signal,
  type WritableSignal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CwToastService } from '@cadenway/ui/components/toast';
import { of, Subject, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { OrganizationPin } from '@core/api';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceOrganization,
  type WorkspaceUser,
} from '@features/workspace/ports/workspace-context';

import { OnboardingImportApi } from '../../data-access/services/onboarding-import-api/onboarding-import-api.service';
import type {
  OnboardingDirectoryMember,
  OnboardingImportFinish,
  OnboardingImportRecord,
  OnboardingImportRun,
  OnboardingImportTarget,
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
 * Constant CAMILLE_USER
 *
 * @description
 * The signed-in person, Camille Martin of the mockup.
 *
 * @type {WorkspaceUser}
 */
const CAMILLE_USER: WorkspaceUser = {
  id: 'u-camille',
  name: 'Camille Martin',
  firstName: 'Camille',
  displayName: null,
  email: 'camille.martin@ateliernord.fr',
  initials: 'CM',
};

/**
 * Constant TARGET
 *
 * @description
 * The space the assistant provisioned, `Product`, and its first list.
 *
 * @type {OnboardingImportTarget}
 */
const TARGET: OnboardingImportTarget = { spaceId: 'sp-product', firstListId: 'l-backlog' };

/**
 * Constant RECORD_KEY
 *
 * @description
 * Storage key of Camille's import record in Atelier Nord.
 *
 * @type {string}
 */
const RECORD_KEY: string = 'cadenway-onboarding-import:u-camille:o-atelier';

/**
 * Function kept
 *
 * @description
 * The import record kept in this browser for Camille in Atelier Nord, or null.
 *
 * @returns {OnboardingImportRecord | null} The record.
 */
function kept(): OnboardingImportRecord | null {
  const raw: string | null = localStorage.getItem(RECORD_KEY);
  return raw === null ? null : (JSON.parse(raw) as OnboardingImportRecord);
}

/**
 * Function keep
 *
 * @description
 * Keeps an import record as a previous page left it.
 *
 * @param {Partial<OnboardingImportRecord>} changes - Members to change.
 */
function keep(changes: Partial<OnboardingImportRecord>): void {
  const record: OnboardingImportRecord = {
    source: 'trello',
    fileName: 'produit.json',
    fileSize: 18,
    uploadId: 'u-1',
    finish: null,
    ...TARGET,
    timeZone: null,
    createKey: null,
    importId: 'i-1',
    step: 'analyzing',
    ...changes,
  };
  localStorage.setItem(RECORD_KEY, JSON.stringify(record));
}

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
      { provide: WORKSPACE_CONTEXT, useValue: { organization, user: signal(CAMILLE_USER) } },
      { provide: CwToastService, useValue: { error } },
    ],
  });
  const store: OnboardingImportStore = TestBed.inject(OnboardingImportStore);
  TestBed.tick();
  return { store, api, organization, error };
}

/**
 * Function reload
 *
 * @description
 * A new page in the same browser: a new store over new fakes, the storage kept.
 *
 * @returns {Setup} The new store and its fakes.
 */
function reload(): Setup {
  TestBed.resetTestingModule();
  return setup();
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
    localStorage.clear();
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

    const ended: Promise<OnboardingImportEnd> = store.prepare(TARGET);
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
    await store.prepare(TARGET);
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

    const ended: Promise<OnboardingImportEnd> = store.prepare(TARGET);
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

    await expect(store.prepare(TARGET)).resolves.toBe('paused');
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

    await expect(store.prepare(TARGET)).resolves.toBe('stopped');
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

    await expect(store.prepare(TARGET)).resolves.toBe('started');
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

    await expect(store.prepare(TARGET)).resolves.toBe('paused');
    await expect(store.retry()).resolves.toBe('started');

    expect(api['directory']).toHaveBeenCalledTimes(1);
    expect(api['start'].mock.calls[1]?.[1]).toEqual(api['start'].mock.calls[0]?.[1]);
  });

  it('pauses after three failed reads in a row, and Retry reads again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const { store, api }: Setup = setup();
    await uploaded(store);
    api['read'].mockRejectedValue(new HttpErrorResponse({ status: 503 }));

    const ended: Promise<OnboardingImportEnd> = store.prepare(TARGET);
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

    const ended: Promise<OnboardingImportEnd> = store.prepare(TARGET);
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
    await store.prepare(TARGET);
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

    const ended: Promise<OnboardingImportEnd> = store.prepare(TARGET);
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

  it('keeps the uploaded file taken by Create the space, and gives it back on release', async () => {
    const { store }: Setup = setup();
    await uploaded(store);

    expect(store.hold()).toBe(true);
    store.removeFile();
    store.pickSource('csv');
    store.addFile(file('other.json'));

    expect(store.held()).toBe(true);
    expect(store.source()).toBe('trello');
    expect(store.fileName()).toBe('produit.json');
    expect(store.pending()).toBe(true);

    store.release(false);
    store.removeFile();
    expect(store.fileName()).toBeNull();
    expect(store.hold()).toBe(false);
  });

  describe('the record of a Create the space not confirmed yet', () => {
    const FINISH: OnboardingImportFinish = {
      space: { name: 'Product', prefix: 'PRO', preset: 'dev', color: 'violet', language: 'en' },
      key: 'k-finish',
      rank: 0,
    };

    it('is kept before the finish goes out, with the upload and the finish body and key', async () => {
      const { store }: Setup = setup();
      await uploaded(store);

      store.rememberFinish(FINISH);
      expect(kept()).toBeNull();
      store.hold();
      store.rememberFinish(FINISH);

      expect(kept()).toEqual({
        source: 'trello',
        fileName: 'produit.json',
        fileSize: 18,
        uploadId: 'u-1',
        finish: FINISH,
        spaceId: null,
        firstListId: null,
        timeZone: expect.any(String) as unknown,
        createKey: '00000000-0000-4000-8000-000000000002',
        importId: null,
        step: 'finishing',
      });
    });

    it('stays after a finish of unknown outcome, and goes after a refusal or a change', async () => {
      const { store }: Setup = setup();
      await uploaded(store);
      store.hold();
      store.rememberFinish(FINISH);

      store.release(true);
      expect(kept()?.step).toBe('finishing');
      store.removeFile();
      expect(kept()).toBeNull();

      await uploaded(store);
      store.hold();
      store.rememberFinish(FINISH);
      store.release(false);
      expect(kept()).toBeNull();
    });

    it('shows the uploaded file again after a reload while the finish was pending, then imports it', async () => {
      const before: Setup = setup();
      await uploaded(before.store);
      before.store.hold();
      before.store.rememberFinish(FINISH);

      const { store, api }: Setup = reload();
      expect(store.restore()).toEqual({ kind: 'finish', finish: FINISH });
      expect(store.stage()).toBe('idle');
      expect(store.tool()).toBe('trello');
      expect(store.fileName()).toBe('produit.json');
      expect(store.upload()).toBe('uploaded');
      expect(store.pending()).toBe(true);
      expect(store.held()).toBe(true);
      expect(api['create']).not.toHaveBeenCalled();
      api['create'].mockResolvedValueOnce(run('ready'));

      await expect(store.prepare(TARGET)).resolves.toBe('started');
      expect(api['create']).toHaveBeenCalledWith(
        'u-1',
        'sp-product',
        expect.any(String),
        '00000000-0000-4000-8000-000000000002',
      );
      expect(api['reserve']).toHaveBeenCalledTimes(0);
    });

    it('lets two tabs resuming the same record send one creation key, and keeps the winner’s record', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });
      const before: Setup = setup();
      await uploaded(before.store);
      before.store.hold();
      before.store.rememberFinish(FINISH);
      const shared: OnboardingImportRecord | null = kept();

      const { api }: Setup = reload();
      const environment: EnvironmentInjector = TestBed.inject(EnvironmentInjector);
      const first: OnboardingImportStore = createEnvironmentInjector(
        [OnboardingImportStore],
        environment,
      ).get(OnboardingImportStore);
      const second: OnboardingImportStore = createEnvironmentInjector(
        [OnboardingImportStore],
        environment,
      ).get(OnboardingImportStore);
      TestBed.tick();
      expect(first.restore()).toEqual({ kind: 'finish', finish: FINISH });
      expect(second.restore()).toEqual({ kind: 'finish', finish: FINISH });
      api['read'].mockReturnValue(new Promise<OnboardingImportRun>(() => undefined));
      api['create']
        .mockResolvedValueOnce(run('analyzing'))
        .mockRejectedValueOnce(problem(409, 'import.upload-used'));

      void first.prepare(TARGET);
      await vi.waitFor(() => {
        expect(kept()?.importId).toBe('i-1');
      });
      await expect(second.prepare(TARGET)).resolves.toBe('stopped');

      expect(api['create'].mock.calls.map((call: unknown[]) => call[3])).toEqual([
        shared?.createKey,
        shared?.createKey,
      ]);
      expect(api['create'].mock.calls[1]).toEqual(api['create'].mock.calls[0]);
      expect(second.problem()).toBe('unconfirmed');
      expect(first.stage()).toBe('analyzing');
      expect(kept()).toEqual(expect.objectContaining({ importId: 'i-1', step: 'analyzing' }));
    });

    it('drops the restored file, and its record, when abandoned', () => {
      keep({
        ...TARGET,
        spaceId: null,
        firstListId: null,
        importId: null,
        finish: FINISH,
        step: 'finishing',
      });
      const { store }: Setup = setup();
      store.restore();

      store.abandon();

      expect(store.fileName()).toBeNull();
      expect(store.pending()).toBe(false);
      expect(kept()).toBeNull();
    });
  });

  describe('the record kept for a reload', () => {
    it('is written before the creation and the start, and forgotten once completed', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });
      const { store, api }: Setup = setup();
      await uploaded(store);
      const seen: (OnboardingImportRecord | null)[] = [];
      api['create'].mockImplementationOnce(() => {
        seen.push(kept());
        return Promise.resolve(run('ready'));
      });
      api['start'].mockImplementationOnce(() => {
        seen.push(kept());
        return Promise.resolve(run('queued'));
      });

      await expect(store.prepare(TARGET)).resolves.toBe('started');

      expect(seen).toEqual([
        {
          source: 'trello',
          fileName: 'produit.json',
          fileSize: 18,
          uploadId: 'u-1',
          finish: null,
          ...TARGET,
          timeZone: expect.any(String) as unknown,
          createKey: '00000000-0000-4000-8000-000000000002',
          importId: null,
          step: 'creating',
        },
        expect.objectContaining({ importId: 'i-1', createKey: null, step: 'starting' }),
      ]);
      expect(kept()).toEqual(expect.objectContaining({ importId: 'i-1', step: 'running' }));

      api['read'].mockResolvedValueOnce(
        run('completed', {
          result: { firstListId: 'l-1', tasksCreated: 3, skippedCount: 0, adjustedCount: 0 },
        }),
      );
      const ended: Promise<OnboardingImportEnd> = store.follow();
      await vi.advanceTimersByTimeAsync(IMPORT_POLL_INTERVAL);
      await expect(ended).resolves.toBe('completed');
      expect(kept()).toBeNull();
    });

    it('sends the creation again with the same key and upload after a reload during it', async () => {
      const before: Setup = setup();
      await uploaded(before.store);
      before.api['create'].mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
      await expect(before.store.prepare(TARGET)).resolves.toBe('paused');

      const { store, api }: Setup = reload();
      expect(store.restore()).toEqual({ kind: 'import', target: TARGET });
      expect(store.stage()).toBe('creating');
      expect(store.tool()).toBe('trello');
      expect(store.fileName()).toBe('produit.json');
      api['create'].mockResolvedValueOnce(run('ready'));

      await expect(store.recover()).resolves.toBe('started');
      // The exact first body under the first key: upload, space and time zone.
      expect(api['create'].mock.calls).toEqual([before.api['create'].mock.calls[0]]);
      expect(api['create'].mock.calls[0]?.[3]).toBe('00000000-0000-4000-8000-000000000002');
    });

    it('never adopts another import of the same file into the space: it replays the creation', async () => {
      keep({
        importId: null,
        createKey: 'k-create',
        timeZone: 'Europe/Paris',
        step: 'creating',
      });
      const { store, api }: Setup = setup();
      // An earlier, stopped import of the same file into the same space exists on the gateway.
      api['read'].mockResolvedValue(run('failed', { id: 'i-earlier' }));
      api['create'].mockResolvedValueOnce(run('running', { id: 'i-2' }));
      store.restore();

      await expect(store.recover()).resolves.toBe('started');

      expect(api['read']).not.toHaveBeenCalled();
      expect(api['create']).toHaveBeenCalledWith('u-1', 'sp-product', 'Europe/Paris', 'k-create');
      expect(store.run()?.id).toBe('i-2');
      expect(kept()).toEqual(
        expect.objectContaining({ importId: 'i-2', createKey: null, step: 'running' }),
      );
    });

    it.each([
      ['another body under the key', problem(422, 'idempotency.key-reused')],
      ['the upload used once the key expired', problem(409, 'import.upload-used')],
    ])(
      'says a replayed creation could not be confirmed after %s',
      async (_name: string, refusal: HttpErrorResponse) => {
        keep({ importId: null, createKey: 'k-create', timeZone: 'Europe/Paris', step: 'creating' });
        const { store, api }: Setup = setup();
        api['create'].mockRejectedValueOnce(refusal);
        store.restore();

        await expect(store.recover()).resolves.toBe('stopped');

        expect(store.problem()).toBe('unconfirmed');
        expect(kept()).toBeNull();
      },
    );

    it('follows the analysis after a reload during it, and starts the import once ready', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });
      keep({ step: 'analyzing' });
      const { store, api }: Setup = setup();
      store.restore();
      expect(store.stage()).toBe('analyzing');
      api['read'].mockResolvedValueOnce(run('analyzing')).mockResolvedValueOnce(run('ready'));

      const ended: Promise<OnboardingImportEnd> = store.recover();
      await vi.advanceTimersByTimeAsync(IMPORT_POLL_INTERVAL);

      await expect(ended).resolves.toBe('started');
      expect(api['read']).toHaveBeenCalledWith('i-1');
      expect(api['start']).toHaveBeenCalledWith('i-1', []);
    });

    it('waits for the person at ready after a reload, then starts it', async () => {
      keep({ step: 'starting' });
      const { store, api }: Setup = setup();
      store.restore();

      await expect(store.recover()).resolves.toBe('ready');
      expect(store.stage()).toBe('ready');
      expect(api['start']).not.toHaveBeenCalled();

      await expect(store.startReady()).resolves.toBe('started');
      expect(api['start']).toHaveBeenCalledWith('i-1', []);
      expect(kept()).toEqual(expect.objectContaining({ step: 'running' }));
    });

    it('cancels a ready import discarded after a reload, and forgets it', async () => {
      keep({ step: 'analyzing' });
      const { store, api }: Setup = setup();
      store.restore();
      await store.recover();

      await expect(store.discard()).resolves.toBe(true);

      expect(api['cancel']).toHaveBeenCalledWith('i-1');
      expect(api['start']).not.toHaveBeenCalled();
      expect(store.stage()).toBe('stopped');
      expect(kept()).toBeNull();
    });

    it('keeps a ready import whose discard failed, saying so', async () => {
      keep({ step: 'analyzing' });
      const { store, api, error }: Setup = setup();
      store.restore();
      await store.recover();
      api['cancel'].mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));

      await expect(store.discard()).resolves.toBe(false);

      expect(error).toHaveBeenCalledWith('The import could not be cancelled', {
        description: 'Try again in a moment.',
      });
      expect(store.stage()).toBe('ready');
      expect(kept()).not.toBeNull();
    });

    it('follows a started import after a reload during its run, and forgets it once done', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });
      keep({ step: 'running' });
      const { store, api }: Setup = setup();
      store.restore();
      api['read'].mockResolvedValueOnce(run('running')).mockResolvedValueOnce(
        run('completed', {
          result: { firstListId: 'l-1', tasksCreated: 9, skippedCount: 0, adjustedCount: 0 },
        }),
      );

      await expect(store.recover()).resolves.toBe('started');
      const ended: Promise<OnboardingImportEnd> = store.follow();
      await vi.advanceTimersByTimeAsync(IMPORT_POLL_INTERVAL);

      await expect(ended).resolves.toBe('completed');
      expect(kept()).toBeNull();
    });

    it('pauses when the kept import cannot be read, and Retry reads it again', async () => {
      keep({ step: 'running' });
      const { store, api }: Setup = setup();
      store.restore();
      api['read']
        .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }))
        .mockResolvedValueOnce(run('running'));

      await expect(store.recover()).resolves.toBe('paused');
      expect(store.problem()).toBe('unknown');
      expect(kept()).not.toBeNull();
      await expect(store.retry()).resolves.toBe('started');
    });

    it('stops and forgets an import that is gone', async () => {
      keep({ step: 'running' });
      const { store, api }: Setup = setup();
      store.restore();
      api['read'].mockRejectedValueOnce(problem(404, 'import.not-found'));

      await expect(store.recover()).resolves.toBe('stopped');

      expect(store.problem()).toBe('lost');
      expect(kept()).toBeNull();
    });

    it('restores nothing without a record, from a corrupt one or for another person', () => {
      const { store }: Setup = setup();
      expect(store.restore()).toBeNull();

      localStorage.setItem(RECORD_KEY, '{"spaceId":1}');
      expect(store.restore()).toBeNull();

      localStorage.clear();
      keep({});
      localStorage.setItem(
        'cadenway-onboarding-import:u-other:o-atelier',
        localStorage.getItem(RECORD_KEY) ?? '',
      );
      localStorage.removeItem(RECORD_KEY);
      expect(store.restore()).toBeNull();
      expect(store.stage()).toBe('idle');
    });
  });
});
