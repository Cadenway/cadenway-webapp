import { HttpErrorResponse } from '@angular/common/http';
import { signal, type WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
  type WorkspaceOrganization,
} from '@features/workspace/ports/workspace-context';

import { LargestFilesApi } from '../../../data-access/services/largest-files-api/largest-files-api.service';
import type { LargestFilePage } from '../../../models/largest-file/largest-file.interface';
import { LargestFilesDialog } from './largest-files-dialog.component';

/**
 * Constant ATELIER_NORD
 *
 * @description
 * The organization whose owner Camille Martin is signed in.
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
 * Constant organization
 *
 * @description
 * The organization the workspace shows, switched by some specs.
 *
 * @type {WritableSignal<WorkspaceOrganization>}
 */
const organization: WritableSignal<WorkspaceOrganization> = signal(ATELIER_NORD);

/**
 * Constant workspace
 *
 * @description
 * Atelier Nord, whose owner Camille Martin is signed in.
 *
 * @type {WorkspaceContextPort}
 */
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

/**
 * Constant FIRST_PAGE
 *
 * @description
 * The site visit video of CAD-482, then a private file; more files follow.
 *
 * @type {LargestFilePage}
 */
const FIRST_PAGE: LargestFilePage = {
  items: [
    {
      redacted: false,
      id: 'f1',
      taskKey: 'CAD-482',
      fileName: 'Visite-chantier-Roubaix.mp4',
      contentType: 'video/mp4',
      sizeBytes: 25_165_824,
      uploadedAt: '2026-10-21T14:12:00Z',
    },
    { redacted: true, sizeBytes: 23_068_672, uploadedAt: '2026-09-03T16:20:00Z' },
  ],
  nextCursor: null,
};

describe('LargestFilesDialog', () => {
  let page: Mock<(cursor: string | null, limit: number) => Promise<LargestFilePage>>;
  let fixture: ComponentFixture<LargestFilesDialog>;

  /**
   * Function openDialog
   *
   * @description
   * Opens the dialog and waits for its read.
   *
   * @returns {Promise<HTMLElement>} The dialog element.
   */
  async function openDialog(): Promise<HTMLElement> {
    fixture = TestBed.createComponent(LargestFilesDialog);
    fixture.componentRef.setInput('open', true);
    await fixture.whenStable();
    fixture.detectChanges();
    await expect
      .poll(() => {
        fixture.detectChanges();
        return document.querySelector('[data-testid="largest-files-skeleton"]');
      })
      .toBeNull();
    const dialog: HTMLElement | null = document.querySelector('[role="dialog"]');
    if (!dialog) throw new Error('The dialog is not open.');
    return dialog;
  }

  /**
   * Function texts
   *
   * @description
   * The text of each row: name, detail and size run together, as `textContent` reads them.
   *
   * @param {HTMLElement} dialog - The dialog.
   * @returns {string[]} The rows' texts, spaces collapsed.
   */
  function texts(dialog: HTMLElement): string[] {
    return Array.from(dialog.querySelectorAll('[data-testid="largest-file"]')).map((row: Element) =>
      row.textContent.replace(/\s+/gu, ' ').trim(),
    );
  }

  beforeEach(() => {
    organization.set(ATELIER_NORD);
    page = vi.fn(() => Promise.resolve(FIRST_PAGE));
    TestBed.configureTestingModule({
      providers: [
        provideCadenwayIcons(),
        { provide: WORKSPACE_CONTEXT, useValue: workspace },
        { provide: LargestFilesApi, useValue: { page } },
      ],
    });
  });

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((node: Element) => {
      node.remove();
    });
  });

  it('lists the files read, the private one by its size and date only', async () => {
    const dialog: HTMLElement = await openDialog();

    expect(dialog.querySelector('h2')?.textContent).toContain('Largest files');
    expect(dialog.querySelector('[data-testid="largest-files-summary"]')?.textContent).toContain(
      '2 files · 46 MB, from the largest to the smallest.',
    );
    expect(texts(dialog)).toEqual([
      'Visite-chantier-Roubaix.mp4CAD-482 · Attachment · Oct 21, 202624 MB',
      'Private fileSep 3, 202622 MB',
    ]);
    expect(dialog.querySelector('[data-testid="largest-files-more"]')).toBeNull();
  });

  it('keeps reading past an empty page and offers Show more while the list goes on', async () => {
    page
      .mockResolvedValueOnce({ items: [], nextCursor: 'c1' })
      .mockResolvedValueOnce({ ...FIRST_PAGE, nextCursor: 'c2' });
    page.mockResolvedValue({ items: [], nextCursor: null });

    const dialog: HTMLElement = await openDialog();

    expect(texts(dialog)).toHaveLength(2);
    expect(dialog.querySelector('[data-testid="largest-files-empty"]')).toBeNull();
  });

  it('drops the rows of the previous organization at once and lists the new one when the slug changes', async () => {
    let answer: (value: LargestFilePage) => void = () => undefined;
    const dialog: HTMLElement = await openDialog();
    page.mockReturnValueOnce(
      new Promise<LargestFilePage>((resolve: (value: LargestFilePage) => void) => {
        answer = resolve;
      }),
    );

    organization.set({ ...ATELIER_NORD, id: 'o2', slug: 'studio-sud', name: 'Studio Sud' });
    fixture.detectChanges();

    expect(texts(dialog)).toEqual([]);
    expect(dialog.querySelector('[data-testid="largest-files-summary"]')).toBeNull();
    await vi.waitFor(() => {
      expect(page).toHaveBeenCalledTimes(2);
    });

    answer({
      items: [{ redacted: true, sizeBytes: 1_048_576, uploadedAt: '2026-11-02T09:00:00Z' }],
      nextCursor: null,
    });
    await expect
      .poll(() => {
        fixture.detectChanges();
        return texts(dialog);
      })
      .toEqual(['Private fileNov 2, 20261 MB']);
  });

  it('says there is no attachment once the list ends empty', async () => {
    page.mockResolvedValue({ items: [], nextCursor: null });

    const dialog: HTMLElement = await openDialog();

    expect(dialog.querySelector('[data-testid="largest-files-empty"]')?.textContent).toContain(
      'No attachments',
    );
  });

  it('shows the error panel on a 503 and reads again on Retry', async () => {
    page.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 503,
        error: { status: 503, code: 'task.visibility-unavailable' },
      }),
    );

    const dialog: HTMLElement = await openDialog();
    const failed: Element | null = dialog.querySelector('[data-testid="largest-files-failed"]');

    expect(failed?.textContent).toContain('Could not load the files');
    expect(dialog.querySelector('[data-testid="largest-files-empty"]')).toBeNull();
    Array.from(failed?.querySelectorAll('button') ?? [])
      .find((button: HTMLButtonElement) => button.textContent.trim() === 'Retry')
      ?.click();

    await expect
      .poll(() => {
        fixture.detectChanges();
        return texts(dialog).length;
      })
      .toBe(2);
    expect(page).toHaveBeenCalledTimes(2);
  });
});
