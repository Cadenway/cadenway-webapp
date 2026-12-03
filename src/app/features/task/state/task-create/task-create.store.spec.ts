import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type Observable, of, Subject, throwError } from 'rxjs';
import { describe, expect, it, type Mock, vi } from 'vitest';

import { CwToastService } from '@cadenway/ui/components/toast';

import { OrganizationPin, OrganizationSwitchPendingError } from '@core/api';
import { WORKSPACE_CONTEXT } from '@features/workspace/ports/workspace-context';

import { TaskCreateApi } from '../../data-access/services/task-create-api/task-create-api.service';
import { TaskSectionsApi } from '../../data-access/services/task-sections-api/task-sections-api.service';
import type {
  CreatedTask,
  ListDestination,
  SpaceSetup,
  TaskDraft,
} from '../../models/task-create/task-create.interface';
import { TaskCreate } from '../../services/task-create/task-create.service';
import { RECONCILE_READ_TIMEOUT_MS, TaskCreateStore } from './task-create.store';

/**
 * Constant destinations
 *
 * @description
 * Backlog of Product and Campaigns of Marketing.
 *
 * @type {readonly ListDestination[]}
 */
const destinations: readonly ListDestination[] = [
  {
    listId: 'backlog',
    listName: 'Backlog',
    spaceId: 'product',
    spaceName: 'Product',
    sprintEnd: null,
  },
  {
    listId: 'campagnes',
    listName: 'Campaigns',
    spaceId: 'marketing',
    spaceName: 'Marketing',
    sprintEnd: null,
  },
];

/**
 * Constant draft
 *
 * @description
 * A minimal draft.
 *
 * @type {TaskDraft}
 */
const draft: TaskDraft = {
  name: 'Prepare the demo',
  description: '',
  status: 'todo',
  cancelReason: null,
  cancelNote: '',
  priority: 'moyenne',
  assigneeIds: [],
  due: null,
  labels: [],
  subtasks: [],
  checklist: [],
};

/**
 * Function setup
 *
 * @description
 * Provides the store with a faked data access.
 *
 * @param {Partial<Record<keyof TaskCreateApi, Mock>>} overrides - Replaced operations.
 * @param {Mock} [upload] - The attachments' upload.
 * @param {Mock} [error] - The failure toast.
 * @param {Mock} [info] - The information toast.
 * @param {{ readonly listAttachments?: Mock; readonly warning?: Mock }} [extra] - The task's
 *   attachments read and the warning toast.
 * @returns {{ store: InstanceType<typeof TaskCreateStore>; space: Mock<(id: string) => Observable<SpaceSetup>> }} The store and the space read.
 */
function setup(
  overrides: Partial<Record<keyof TaskCreateApi, Mock>> = {},
  upload: Mock = vi.fn(),
  error: Mock = vi.fn(),
  info: Mock = vi.fn(),
  extra: { readonly listAttachments?: Mock; readonly warning?: Mock } = {},
): {
  store: InstanceType<typeof TaskCreateStore>;
  space: Mock<(id: string) => Observable<SpaceSetup>>;
} {
  const space: Mock<(id: string) => Observable<SpaceSetup>> = vi.fn((spaceId: string) =>
    of({ spaceId, nextKey: spaceId === 'product' ? 'CAD-495' : 'MKT-12', statuses: [] }),
  );
  TestBed.configureTestingModule({
    providers: [
      TaskCreateStore,
      { provide: TaskSectionsApi, useValue: { upload, listAttachments: extra.listAttachments } },
      { provide: CwToastService, useValue: { error, info, warning: extra.warning } },
      {
        provide: WORKSPACE_CONTEXT,
        useValue: { organization: signal({ id: 'o1', name: 'Atelier Nord' }) },
      },
      {
        provide: TaskCreateApi,
        useValue: {
          destinations: vi.fn(() => of(destinations)),
          space,
          templates: vi.fn(() => of([])),
          people: vi.fn(() => of([])),
          labels: vi.fn(() => of([])),
          create: vi.fn(() =>
            of({ key: 'CAD-495', listId: 'backlog', status: 'todo', subtasks: 0 }),
          ),
          createSubtask: vi.fn(),
          ...overrides,
        },
      },
    ],
  });
  return { store: TestBed.inject(TaskCreateStore), space };
}

describe('TaskCreateStore', () => {
  it('exposes failed secondary reads and retries them independently', async () => {
    const people: Mock = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('offline')))
      .mockReturnValue(of([]));
    const labels: Mock = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('offline')))
      .mockReturnValue(of([]));
    const templates: Mock = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('offline')))
      .mockReturnValue(of([]));
    const space: Mock = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('offline')))
      .mockReturnValue(of({ spaceId: 'product', nextKey: null, statuses: [] }));
    const { store }: ReturnType<typeof setup> = setup({ people, labels, templates, space });
    store.activate(null);
    await vi.waitFor(() => {
      expect(store.peopleFailed()).toBe(true);
      expect(store.labelsFailed()).toBe(true);
      expect(store.templatesFailed()).toBe(true);
      expect(store.spaceFailed()).toBe(true);
    });
    store.retrySecondary('people');
    store.retrySecondary('labels');
    store.retrySecondary('templates');
    store.retrySecondary('space');
    await vi.waitFor(() => {
      expect(store.peopleFailed()).toBe(false);
      expect(store.labelsFailed()).toBe(false);
      expect(store.templatesFailed()).toBe(false);
      expect(store.spaceFailed()).toBe(false);
    });
  });
  it('reads nothing until the dialog opens, then the first list and its space', async () => {
    const { store, space }: ReturnType<typeof setup> = setup();
    TestBed.tick();
    expect(space).not.toHaveBeenCalled();

    store.activate(null);
    await vi.waitFor(() => {
      expect(store.nextKey()).toBe('CAD-495');
    });
    expect(store.destination()?.listId).toBe('backlog');
  });

  it('follows the chosen list to its space', async () => {
    const { store }: ReturnType<typeof setup> = setup();
    store.activate('campagnes');
    await vi.waitFor(() => {
      expect(store.nextKey()).toBe('MKT-12');
    });
    store.chooseList('backlog');
    await vi.waitFor(() => {
      expect(store.nextKey()).toBe('CAD-495');
    });
  });

  it('flags a failed read of the lists and retries it', async () => {
    const destinationsRead: Mock = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('503')))
      .mockReturnValue(of(destinations));
    const { store }: ReturnType<typeof setup> = setup({ destinations: destinationsRead });
    store.activate(null);
    await vi.waitFor(() => {
      expect(store.destinationsFailed()).toBe(true);
    });
    expect(store.destinations()).toEqual([]);

    store.retry();
    await vi.waitFor(() => {
      expect(store.destinations()).toHaveLength(2);
    });
    expect(store.destinationsFailed()).toBe(false);
  });

  it('reuses the Idempotency-Key for the same body and reads the next key after a creation', async () => {
    const create: Mock<(listId: string, value: TaskDraft, key: string) => Observable<CreatedTask>> =
      vi
        .fn<(listId: string, value: TaskDraft, key: string) => Observable<CreatedTask>>()
        .mockReturnValueOnce(throwError(() => new Error('503')))
        .mockReturnValue(of({ key: 'CAD-495', listId: 'backlog', status: 'todo', subtasks: 0 }));
    const { store, space }: ReturnType<typeof setup> = setup({ create });
    store.activate(null);
    await vi.waitFor(() => {
      expect(store.nextKey()).toBe('CAD-495');
    });

    await expect(store.create(draft, null)).rejects.toThrow('503');
    expect(store.creating()).toBe(false);
    await expect(store.create(draft, null)).resolves.toMatchObject({ key: 'CAD-495' });
    expect(create.mock.calls[1][2]).toBe(create.mock.calls[0][2]);
    await vi.waitFor(() => {
      expect(space).toHaveBeenCalledTimes(2);
    });

    create.mockClear();
    await store.create({ ...draft, name: 'Other' }, null);
    await store.create({ ...draft, name: 'Another' }, null);
    expect(create.mock.calls[0][2]).not.toBe(create.mock.calls[1][2]);
  });

  it('replaces an unresolved key when the body or organization changes', async () => {
    const create: Mock<(listId: string, value: TaskDraft, key: string) => Observable<CreatedTask>> =
      vi.fn(() => throwError(() => new Error('offline')));
    const { store }: ReturnType<typeof setup> = setup({ create });
    store.reset('org-one');
    store.activate(null);
    await vi.waitFor(() => {
      expect(store.destination()?.listId).toBe('backlog');
    });
    await expect(store.create(draft, null)).rejects.toThrow('offline');
    await expect(store.create({ ...draft, name: 'Changed' }, null)).rejects.toThrow('offline');
    expect(create.mock.calls[1][2]).not.toBe(create.mock.calls[0][2]);
    store.reset('org-two');
    store.activate(null);
    await vi.waitFor(() => {
      expect(store.destination()?.listId).toBe('backlog');
    });
    await expect(store.create({ ...draft, name: 'Changed' }, null)).rejects.toThrow('offline');
    expect(create.mock.calls[2][2]).not.toBe(create.mock.calls[1][2]);
  });

  it('keeps a newer retry in flight when an earlier submission settles', async () => {
    const first: Subject<CreatedTask> = new Subject<CreatedTask>();
    const second: Subject<CreatedTask> = new Subject<CreatedTask>();
    const create: Mock<(listId: string, value: TaskDraft, key: string) => Observable<CreatedTask>> =
      vi.fn().mockReturnValueOnce(first).mockReturnValueOnce(second);
    const { store }: ReturnType<typeof setup> = setup({ create });
    store.activate(null);
    await vi.waitFor(() => {
      expect(store.destination()?.listId).toBe('backlog');
    });
    const original: Promise<CreatedTask> = store.create(draft, null);
    store.activate(null);
    const retry: Promise<CreatedTask> = store.create(draft, null);
    expect(create.mock.calls[1][2]).toBe(create.mock.calls[0][2]);
    const created: CreatedTask = { key: 'CAD-495', listId: 'backlog', status: 'todo', subtasks: 0 };
    first.next(created);
    await original;
    expect(store.creating()).toBe(true);
    second.next(created);
    await retry;
    expect(store.creating()).toBe(false);
  });

  describe('with files', () => {
    const capture: File = new File(['a'], 'capture.png');
    const log: File = new File(['b'], 'console.log');
    const notes: File = new File(['c'], 'notes.txt');

    /**
     * Function refused
     *
     * @description
     * A definite refusal of an upload (`422`).
     *
     * @returns {HttpErrorResponse} The refusal.
     */
    function refused(): HttpErrorResponse {
      return new HttpErrorResponse({ status: 422, error: { status: 422, code: 'invalid' } });
    }

    /**
     * Function lost
     *
     * @description
     * An upload whose completion answer was lost (`503`): it may have attached its file.
     *
     * @returns {HttpErrorResponse} The failure.
     */
    function lost(): HttpErrorResponse {
      return new HttpErrorResponse({ status: 503 });
    }

    /**
     * Function opened
     *
     * @description
     * The store of Atelier Nord, pinned, with its first list chosen.
     *
     * @param {Partial<Record<keyof TaskCreateApi, Mock>>} overrides - Replaced operations.
     * @param {Mock} upload - The attachments' upload.
     * @param {Mock} error - The failure toast.
     * @param {Mock} [info] - The information toast.
     * @param {{ readonly listAttachments?: Mock; readonly warning?: Mock }} [extra] - The task's
     *   attachments read and the warning toast.
     * @returns {Promise<InstanceType<typeof TaskCreateStore>>} The store.
     */
    async function opened(
      overrides: Partial<Record<keyof TaskCreateApi, Mock>>,
      upload: Mock,
      error: Mock,
      info: Mock = vi.fn(),
      extra: { readonly listAttachments?: Mock; readonly warning?: Mock } = {},
    ): Promise<InstanceType<typeof TaskCreateStore>> {
      const { store }: ReturnType<typeof setup> = setup(overrides, upload, error, info, extra);
      TestBed.inject(OrganizationPin).set('o1');
      store.reset('o1');
      store.activate(null);
      await vi.waitFor(() => {
        expect(store.destination()?.listId).toBe('backlog');
      });
      return store;
    }

    it('attaches the files once created, names a failed one and announces the attached task', async () => {
      const upload: Mock = vi
        .fn()
        .mockResolvedValueOnce({ name: 'capture.png' })
        .mockRejectedValueOnce(refused());
      const error: Mock = vi.fn();
      const store: InstanceType<typeof TaskCreateStore> = await opened({}, upload, error);
      const attached: string[] = [];
      TestBed.inject(TaskCreate).attached.subscribe((key: string) => attached.push(key));

      await store.create(draft, null, [capture, log]);

      await vi.waitFor(() => {
        expect(error).toHaveBeenCalledExactlyOnceWith('Could not attach console.log', {
          description: 'The server did not answer. Try again in a moment.',
        });
      });
      expect(upload).toHaveBeenCalledWith(
        'CAD-495',
        capture,
        expect.any(Function),
        expect.any(Function),
      );
      expect(upload).toHaveBeenCalledWith(
        'CAD-495',
        log,
        expect.any(Function),
        expect.any(Function),
      );
      expect(attached).toEqual(['CAD-495']);
    });

    it('names every file that could not be attached in one toast', async () => {
      const upload: Mock = vi
        .fn()
        .mockRejectedValueOnce(refused())
        .mockResolvedValueOnce({ name: 'console.log' })
        .mockRejectedValueOnce(refused());
      const error: Mock = vi.fn();
      const store: InstanceType<typeof TaskCreateStore> = await opened({}, upload, error);

      await store.create(draft, null, [capture, log, notes]);

      await vi.waitFor(() => {
        expect(error).toHaveBeenCalledExactlyOnceWith('Could not attach 2 files', {
          description: 'capture.png, notes.txt',
        });
      });
    });

    /**
     * Function reservedThen
     *
     * @description
     * An upload that reserves the given attachment id (none when the reservation was lost), then
     * ends with the given outcome.
     *
     * @param {string | null} id - The reserved attachment id, or null.
     * @param {'attached' | 'lost' | 'refused'} outcome - How the upload ends.
     * @returns {(key: string, file: File, proceed: () => boolean, reserved: (id: string) => void) => Promise<unknown>} The fake upload.
     */
    function reservedThen(
      id: string | null,
      outcome: 'attached' | 'lost' | 'refused',
    ): (
      key: string,
      file: File,
      proceed: () => boolean,
      reserved: (id: string) => void,
    ) => Promise<unknown> {
      return (
        _key: string,
        file: File,
        _proceed: () => boolean,
        reserved: (id: string) => void,
      ): Promise<unknown> => {
        if (id !== null) reserved(id);
        if (outcome === 'attached') return Promise.resolve({ id, name: file.name });
        const failing: Mock = vi.fn().mockRejectedValue(outcome === 'lost' ? lost() : refused());
        return failing() as Promise<unknown>;
      };
    }

    it('confirms a lost completion by its reserved id, never by name', async () => {
      const twin: File = new File(['d'], 'capture.png');
      const upload: Mock = vi
        .fn()
        .mockImplementationOnce(reservedThen('att-1', 'attached'))
        .mockImplementationOnce(reservedThen('att-2', 'lost'));
      const listAttachments: Mock = vi.fn(() =>
        Promise.resolve([{ id: 'att-1', name: 'capture.png' }]),
      );
      const error: Mock = vi.fn();
      const warning: Mock = vi.fn();
      const attached: string[] = [];
      const store: InstanceType<typeof TaskCreateStore> = await opened({}, upload, error, vi.fn(), {
        listAttachments,
        warning,
      });
      TestBed.inject(TaskCreate).attached.subscribe((key: string) => attached.push(key));

      await store.create(draft, null, [capture, twin]);

      await vi.waitFor(() => {
        expect(warning).toHaveBeenCalledExactlyOnceWith('capture.png may not have been attached', {
          description: "The answer was lost. Check the task's attachments.",
        });
      });
      expect(listAttachments).toHaveBeenCalledWith('CAD-495', {
        timeout: RECONCILE_READ_TIMEOUT_MS,
        proceed: expect.any(Function) as () => boolean,
      });
      expect(error).not.toHaveBeenCalled();
      expect(attached).toEqual(['CAD-495']);
    });

    it('warns, never fails, for a lost completion whose attachment the read does not show', async () => {
      const upload: Mock = vi.fn().mockImplementationOnce(reservedThen('att-1', 'lost'));
      const listAttachments: Mock = vi.fn(() => Promise.resolve([]));
      const error: Mock = vi.fn();
      const warning: Mock = vi.fn();
      const store: InstanceType<typeof TaskCreateStore> = await opened({}, upload, error, vi.fn(), {
        listAttachments,
        warning,
      });

      await store.create(draft, null, [capture]);

      await vi.waitFor(() => {
        expect(warning).toHaveBeenCalledExactlyOnceWith('capture.png may not have been attached', {
          description: "The answer was lost. Check the task's attachments.",
        });
      });
      expect(error).not.toHaveBeenCalled();
    });

    it('confirms a lost completion present by id, reporting nothing and refreshing the detail', async () => {
      const upload: Mock = vi.fn().mockImplementationOnce(reservedThen('att-1', 'lost'));
      const listAttachments: Mock = vi.fn(() =>
        Promise.resolve([{ id: 'att-1', name: 'renamed.png' }]),
      );
      const error: Mock = vi.fn();
      const warning: Mock = vi.fn();
      const attached: string[] = [];
      const store: InstanceType<typeof TaskCreateStore> = await opened({}, upload, error, vi.fn(), {
        listAttachments,
        warning,
      });
      TestBed.inject(TaskCreate).attached.subscribe((key: string) => attached.push(key));

      await store.create(draft, null, [capture]);

      await vi.waitFor(() => {
        expect(attached).toEqual(['CAD-495']);
      });
      expect(error).not.toHaveBeenCalled();
      expect(warning).not.toHaveBeenCalled();
    });

    it('leaves unconfirmed, without a read, an upload whose reservation answer was lost', async () => {
      const upload: Mock = vi.fn().mockImplementationOnce(reservedThen(null, 'lost'));
      const listAttachments: Mock = vi.fn();
      const error: Mock = vi.fn();
      const warning: Mock = vi.fn();
      const store: InstanceType<typeof TaskCreateStore> = await opened({}, upload, error, vi.fn(), {
        listAttachments,
        warning,
      });

      await store.create(draft, null, [capture]);

      await vi.waitFor(() => {
        expect(warning).toHaveBeenCalledOnce();
      });
      expect(listAttachments).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
    });

    it('warns that files may not be attached when the check itself fails', async () => {
      const upload: Mock = vi
        .fn()
        .mockImplementationOnce(reservedThen('att-1', 'lost'))
        .mockImplementationOnce(reservedThen('att-2', 'lost'))
        .mockImplementationOnce(reservedThen('att-3', 'refused'));
      const listAttachments: Mock = vi.fn().mockRejectedValue(lost());
      const error: Mock = vi.fn();
      const warning: Mock = vi.fn();
      const attached: string[] = [];
      const store: InstanceType<typeof TaskCreateStore> = await opened({}, upload, error, vi.fn(), {
        listAttachments,
        warning,
      });
      TestBed.inject(TaskCreate).attached.subscribe((key: string) => attached.push(key));

      await store.create(draft, null, [capture, log, notes]);

      await vi.waitFor(() => {
        expect(warning).toHaveBeenCalledExactlyOnceWith('2 files may not have been attached', {
          description: "The answer was lost. Check the task's attachments.",
        });
      });
      expect(error).toHaveBeenCalledExactlyOnceWith('Could not attach notes.txt', {
        description: 'The server did not answer. Try again in a moment.',
      });
      expect(attached).toEqual(['CAD-495']);
    });

    it('starts no upload when another organization is committed while the creation runs, and says so', async () => {
      const creation: Subject<CreatedTask> = new Subject<CreatedTask>();
      const upload: Mock = vi.fn();
      const error: Mock = vi.fn();
      const info: Mock = vi.fn();
      const store: InstanceType<typeof TaskCreateStore> = await opened(
        { create: vi.fn(() => creation) },
        upload,
        error,
        info,
      );

      const created: Promise<CreatedTask> = store.create(draft, null, [capture]);
      const pin: OrganizationPin = TestBed.inject(OrganizationPin);
      pin.set('o2');
      pin.set('o1');
      creation.next({ key: 'CAD-495', listId: 'backlog', status: 'todo', subtasks: 0 });
      await created;
      await Promise.resolve();

      expect(upload).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
      expect(info).toHaveBeenCalledExactlyOnceWith(
        '1 file was not attached to CAD-495 in Atelier Nord',
        { description: 'capture.png. Attach it again from the task.' },
      );
    });

    it('stops the next stage on a switch and names the files left once the switch completed', async () => {
      let proceed: () => boolean = (): boolean => true;
      const failures: ((reason: unknown) => void)[] = [];
      const upload: Mock = vi
        .fn()
        .mockResolvedValueOnce({ name: 'capture.png' })
        .mockImplementation(
          (_key: string, _file: File, guard: () => boolean) =>
            new Promise((_resolve: (value: unknown) => void, reject: (reason: unknown) => void) => {
              proceed = guard;
              failures.push(reject);
            }),
        );
      const error: Mock = vi.fn();
      const info: Mock = vi.fn();
      const attached: string[] = [];
      const store: InstanceType<typeof TaskCreateStore> = await opened({}, upload, error, info);
      TestBed.inject(TaskCreate).attached.subscribe((key: string) => attached.push(key));

      await store.create(draft, null, [capture, log, notes]);
      expect(proceed()).toBe(true);
      const pin: OrganizationPin = TestBed.inject(OrganizationPin);
      pin.beginSwitch();
      expect(proceed()).toBe(false);
      for (const fail of failures) fail(new OrganizationSwitchPendingError());
      await vi.waitFor(() => {
        expect(failures).toHaveLength(2);
      });
      await Promise.resolve();
      await Promise.resolve();
      expect(info).not.toHaveBeenCalled();

      pin.set('o2');
      await vi.waitFor(() => {
        expect(info).toHaveBeenCalledExactlyOnceWith(
          '2 files were not attached to CAD-495 in Atelier Nord',
          { description: 'console.log, notes.txt. Attach them again from the task.' },
        );
      });
      expect(proceed()).toBe(false);
      expect(error).not.toHaveBeenCalled();
      expect(attached).toEqual([]);
    });

    it('says a lost completion followed by a switch may not have been attached, never that it failed', async () => {
      let fail: (reason: unknown) => void = (): void => undefined;
      const upload: Mock = vi.fn(
        (_key: string, _file: File, _guard: () => boolean, reserved: (id: string) => void) =>
          new Promise((_resolve: (value: unknown) => void, reject: (reason: unknown) => void) => {
            reserved('att-1');
            fail = reject;
          }),
      );
      const listAttachments: Mock = vi.fn();
      const error: Mock = vi.fn();
      const info: Mock = vi.fn();
      const warning: Mock = vi.fn();
      const store: InstanceType<typeof TaskCreateStore> = await opened({}, upload, error, info, {
        listAttachments,
        warning,
      });

      await store.create(draft, null, [capture]);
      const pin: OrganizationPin = TestBed.inject(OrganizationPin);
      pin.beginSwitch();
      fail(lost());
      await Promise.resolve();
      await Promise.resolve();
      expect(warning).not.toHaveBeenCalled();
      pin.set('o2');

      await vi.waitFor(() => {
        expect(warning).toHaveBeenCalledExactlyOnceWith(
          '1 file may not have been attached to CAD-495 in Atelier Nord',
          {
            description: "capture.png. Check the task's attachments before attaching it again.",
          },
        );
      });
      expect(listAttachments).not.toHaveBeenCalled();
      expect(info).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
    });

    it('stops the check between pages on a switch and leaves the file unconfirmed', async () => {
      const upload: Mock = vi.fn(
        (_key: string, _file: File, _guard: () => boolean, reserved: (id: string) => void) => {
          reserved('att-1');
          const failing: Mock = vi.fn().mockRejectedValue(lost());
          return failing() as Promise<unknown>;
        },
      );
      let pages: number = 0;
      let firstPageAnswered: () => void = (): void => undefined;
      const listAttachments: Mock = vi.fn(
        (_key: string, options: { readonly proceed: () => boolean }) =>
          new Promise<unknown>(
            (resolve: (value: unknown) => void, reject: (reason: unknown) => void) => {
              pages += 1;
              firstPageAnswered = (): void => {
                if (!options.proceed()) {
                  reject(new OrganizationSwitchPendingError());
                  return;
                }
                pages += 1;
                resolve([{ id: 'att-1', name: 'capture.png' }]);
              };
            },
          ),
      );
      const error: Mock = vi.fn();
      const info: Mock = vi.fn();
      const warning: Mock = vi.fn();
      const store: InstanceType<typeof TaskCreateStore> = await opened({}, upload, error, info, {
        listAttachments,
        warning,
      });

      await store.create(draft, null, [capture]);
      await vi.waitFor(() => {
        expect(listAttachments).toHaveBeenCalledOnce();
      });
      TestBed.inject(OrganizationPin).set('o2');
      firstPageAnswered();

      await vi.waitFor(() => {
        expect(warning).toHaveBeenCalledExactlyOnceWith(
          '1 file may not have been attached to CAD-495 in Atelier Nord',
          {
            description: "capture.png. Check the task's attachments before attaching it again.",
          },
        );
      });
      expect(pages).toBe(1);
      expect(error).not.toHaveBeenCalled();
      expect(info).not.toHaveBeenCalled();
    });

    it('bounds the check of a lost completion and warns when it times out', async () => {
      const upload: Mock = vi.fn(
        (_key: string, _file: File, _guard: () => boolean, reserved: (id: string) => void) => {
          reserved('att-1');
          const failing: Mock = vi.fn().mockRejectedValue(lost());
          return failing() as Promise<unknown>;
        },
      );
      const listAttachments: Mock = vi
        .fn()
        .mockRejectedValue(new HttpErrorResponse({ status: 0, statusText: 'Timeout' }));
      const error: Mock = vi.fn();
      const warning: Mock = vi.fn();
      const store: InstanceType<typeof TaskCreateStore> = await opened({}, upload, error, vi.fn(), {
        listAttachments,
        warning,
      });

      await store.create(draft, null, [capture]);

      await vi.waitFor(() => {
        expect(warning).toHaveBeenCalledExactlyOnceWith('capture.png may not have been attached', {
          description: "The answer was lost. Check the task's attachments.",
        });
      });
      expect(listAttachments).toHaveBeenCalledWith('CAD-495', {
        timeout: RECONCILE_READ_TIMEOUT_MS,
        proceed: expect.any(Function) as () => boolean,
      });
      expect(RECONCILE_READ_TIMEOUT_MS).toBe(10_000);
      expect(error).not.toHaveBeenCalled();
    });
  });
});
