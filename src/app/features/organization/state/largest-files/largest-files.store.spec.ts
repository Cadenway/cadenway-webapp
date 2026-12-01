import { HttpErrorResponse } from '@angular/common/http';
import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
  type WorkspaceOrganization,
} from '@features/workspace/ports/workspace-context';

import { LargestFilesApi } from '../../data-access/services/largest-files-api/largest-files-api.service';
import type {
  LargestFile,
  LargestFilePage,
  VisibleLargestFile,
} from '../../models/largest-file/largest-file.interface';
import {
  LARGEST_FILES_MAX_PAGES,
  LARGEST_FILES_PAGE_SIZE,
  LargestFilesStore,
} from './largest-files.store';

/**
 * Constant ATELIER_NORD
 *
 * @description
 * The organization the dialog lists.
 *
 * @type {WorkspaceOrganization}
 */
const ATELIER_NORD: WorkspaceOrganization = {
  id: 'o1',
  slug: 'atelier-nord',
  name: 'Atelier Nord',
  initials: 'AN',
  role: 'owner',
  plan: 'team',
};

/**
 * Constant VIDEO
 *
 * @description
 * The site visit video attached to CAD-482.
 *
 * @type {VisibleLargestFile}
 */
const VIDEO: VisibleLargestFile = {
  redacted: false,
  id: 'f1',
  taskKey: 'CAD-482',
  fileName: 'Visite-chantier-Roubaix.mp4',
  contentType: 'video/mp4',
  sizeBytes: 25_165_824,
  uploadedAt: '2026-10-21T14:12:00Z',
};

/**
 * Constant PRIVATE
 *
 * @description
 * A file of a task Camille Martin cannot open.
 *
 * @type {LargestFile}
 */
const PRIVATE: LargestFile = {
  redacted: true,
  sizeBytes: 23_068_672,
  uploadedAt: '2026-09-03T16:20:00Z',
};

/**
 * Function page
 *
 * @description
 * A page of the list.
 *
 * @param {readonly LargestFile[]} items - Its files.
 * @param {string | null} nextCursor - Its next cursor.
 * @returns {LargestFilePage} The page.
 */
function page(items: readonly LargestFile[], nextCursor: string | null): LargestFilePage {
  return { items, nextCursor };
}

/**
 * Function files
 *
 * @description
 * As many visible files as asked, smallest last.
 *
 * @param {number} count - How many.
 * @returns {readonly LargestFile[]} The files.
 */
function files(count: number): readonly LargestFile[] {
  return Array.from({ length: count }, (_: unknown, index: number): LargestFile => ({
    ...VIDEO,
    id: `f${String(index)}`,
    sizeBytes: 1_000_000 - index,
  }));
}

describe('LargestFilesStore', () => {
  let organization: WritableSignal<WorkspaceOrganization>;
  let read: Mock<(cursor: string | null, limit: number) => Promise<LargestFilePage>>;
  let store: InstanceType<typeof LargestFilesStore>;

  beforeEach(() => {
    organization = signal(ATELIER_NORD);
    read = vi.fn(() => Promise.resolve(page([VIDEO, PRIVATE], null)));
    const workspace: WorkspaceContextPort = {
      user: signal({
        id: 'u1',
        name: 'Camille Martin',
        firstName: 'Camille',
        displayName: null,
        email: 'camille.martin@ateliernord.fr',
        initials: 'CM',
      }),
      organization,
      role: signal('owner'),
      can: () => true,
    };
    TestBed.configureTestingModule({
      providers: [
        LargestFilesStore,
        { provide: LargestFilesApi, useValue: { page: read } },
        { provide: WORKSPACE_CONTEXT, useValue: workspace },
      ],
    });
    store = TestBed.inject(LargestFilesStore);
  });

  it('lists visible and private files in their order, with their total size', async () => {
    await store.start();

    expect(read).toHaveBeenCalledExactlyOnceWith(null, LARGEST_FILES_PAGE_SIZE);
    expect(store.items()).toEqual([VIDEO, PRIVATE]);
    expect(store.totalBytes()).toBe(25_165_824 + 23_068_672);
    expect(store.hasMore()).toBe(false);
    expect(store.empty()).toBe(false);
  });

  it('follows the cursor past short and empty pages instead of ending the list', async () => {
    read
      .mockResolvedValueOnce(page([VIDEO], 'c1'))
      .mockResolvedValueOnce(page([], 'c2'))
      .mockResolvedValueOnce(page([PRIVATE], null));

    await store.start();

    expect(read.mock.calls.map(([cursor]: [string | null, number]) => cursor)).toEqual([
      null,
      'c1',
      'c2',
    ]);
    expect(store.items()).toEqual([VIDEO, PRIVATE]);
    expect(store.empty()).toBe(false);
  });

  it('says the list is empty only once a page ends it', async () => {
    read.mockResolvedValueOnce(page([], 'c1')).mockResolvedValueOnce(page([], null));

    await store.start();

    expect(read).toHaveBeenCalledTimes(2);
    expect(store.empty()).toBe(true);
    expect(store.hasMore()).toBe(false);
  });

  it('stops after a page worth of files and reads the next ones on Show more', async () => {
    read
      .mockResolvedValueOnce(page(files(LARGEST_FILES_PAGE_SIZE), 'c1'))
      .mockResolvedValueOnce(page([PRIVATE], null));

    await store.start();

    expect(read).toHaveBeenCalledTimes(1);
    expect(store.hasMore()).toBe(true);

    await store.more();

    expect(read).toHaveBeenLastCalledWith('c1', LARGEST_FILES_PAGE_SIZE);
    expect(store.items()).toHaveLength(LARGEST_FILES_PAGE_SIZE + 1);
    expect(store.hasMore()).toBe(false);
  });

  it('stops a run of empty pages after the page cap, still offering more, never empty', async () => {
    read.mockImplementation((cursor: string | null) =>
      Promise.resolve(page([], `${cursor ?? 'c'}+`)),
    );

    await store.start();

    expect(read).toHaveBeenCalledTimes(LARGEST_FILES_MAX_PAGES);
    expect(store.empty()).toBe(false);
    expect(store.hasMore()).toBe(true);
  });

  it('fails on a 503 with no rows, and Retry reads the list again', async () => {
    read.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 503,
        error: { status: 503, code: 'task.visibility-unavailable' },
      }),
    );

    await store.start();

    expect(store.failed()).toBe(true);
    expect(store.items()).toEqual([]);
    expect(store.empty()).toBe(false);

    await store.start();

    expect(store.failed()).toBe(false);
    expect(store.items()).toEqual([VIDEO, PRIVATE]);
  });

  it('keeps the rows read when a later page fails, and reads that page again on Retry', async () => {
    read
      .mockResolvedValueOnce(page([VIDEO], 'c1'))
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }))
      .mockResolvedValueOnce(page([PRIVATE], null));

    await store.start();

    expect(store.failed()).toBe(true);
    expect(store.items()).toEqual([VIDEO]);

    await store.more();

    expect(read).toHaveBeenLastCalledWith('c1', LARGEST_FILES_PAGE_SIZE);
    expect(store.items()).toEqual([VIDEO, PRIVATE]);
    expect(store.failed()).toBe(false);
  });

  it('fails rather than loop on a cursor answered back unchanged', async () => {
    read.mockResolvedValueOnce(page([], 'c1')).mockResolvedValueOnce(page([], 'c1'));

    await store.start();

    expect(read).toHaveBeenCalledTimes(2);
    expect(store.failed()).toBe(true);
  });

  it('hides the rows at once on an organization change and reads the new list while open', async () => {
    await store.start();
    expect(store.items()).toHaveLength(2);
    read.mockResolvedValueOnce(page([PRIVATE], null));

    organization.set({ ...ATELIER_NORD, id: 'o2', slug: 'studio-sud', name: 'Studio Sud' });

    expect(store.items()).toEqual([]);
    expect(store.totalBytes()).toBe(0);
    TestBed.tick();
    await vi.waitFor(() => {
      expect(store.items()).toEqual([PRIVATE]);
    });
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('forgets the rows on an organization change once the dialog closed, reading nothing', async () => {
    await store.start();
    store.stop();

    organization.set({ ...ATELIER_NORD, id: 'o2', slug: 'studio-sud', name: 'Studio Sud' });
    TestBed.tick();
    organization.set(ATELIER_NORD);
    TestBed.tick();

    expect(store.items()).toEqual([]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('drops a read answered after the organization changed', async () => {
    let answer: (value: LargestFilePage) => void = () => undefined;
    read.mockReturnValueOnce(
      new Promise<LargestFilePage>((resolve: (value: LargestFilePage) => void) => {
        answer = resolve;
      }),
    );

    const reading: Promise<void> = store.start();
    organization.set({ ...ATELIER_NORD, id: 'o2', slug: 'studio-sud', name: 'Studio Sud' });
    answer(page([VIDEO], null));
    await reading;

    expect(store.items()).toEqual([]);
    expect(store.hasMore()).toBe(false);
  });
});
