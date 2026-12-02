import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { OrganizationApi } from '../../data-access/services/organization-api/organization-api.service';
import type { OwnedOrganizationDeletion } from '../../models/organization/organization.interface';
import { OwnedDeletionsStore, type OwnedDeletionsStoreInstance } from './owned-deletions.store';

/**
 * Constant DELETION
 *
 * @description
 * The deletion of Atelier Nord its owner scheduled.
 *
 * @type {OwnedOrganizationDeletion}
 */
const DELETION: OwnedOrganizationDeletion = {
  id: 'deletion-nord',
  organizationId: 'org-nord',
  organizationName: 'Atelier Nord',
  deleteAt: '2027-01-09T10:00:00Z',
};

/**
 * Function problem
 *
 * @description
 * A problem answer of the gateway.
 *
 * @param {number} status - HTTP status.
 * @param {string} code - Problem code.
 * @returns {HttpErrorResponse} The error.
 */
function problem(status: number, code: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { code } });
}

describe('OwnedDeletionsStore', () => {
  let api: Record<'listOwnedDeletions' | 'cancelDeletion', Mock>;

  /**
   * Function create
   *
   * @description
   * Creates the store and waits for its read.
   *
   * @returns {Promise<OwnedDeletionsStoreInstance>} The store.
   */
  async function create(): Promise<OwnedDeletionsStoreInstance> {
    TestBed.configureTestingModule({
      providers: [OwnedDeletionsStore, { provide: OrganizationApi, useValue: api }],
    });
    const store: OwnedDeletionsStoreInstance = TestBed.inject(OwnedDeletionsStore);
    await TestBed.inject(ApplicationRef).whenStable();
    return store;
  }

  beforeEach(() => {
    api = {
      listOwnedDeletions: vi.fn(() => Promise.resolve([DELETION])),
      cancelDeletion: vi.fn(() => Promise.resolve()),
    };
  });

  it('lists the pending deletions', async () => {
    expect((await create()).listed()).toEqual([DELETION]);
  });

  it('adds nothing while the deletion is not served', async () => {
    api.listOwnedDeletions.mockRejectedValueOnce(problem(503, 'upstream.unavailable'));

    expect((await create()).listed()).toEqual([]);
  });

  it('cancels a deletion and reads the list again', async () => {
    const store: OwnedDeletionsStoreInstance = await create();
    api.listOwnedDeletions.mockResolvedValueOnce([]);

    expect(await store.cancel('deletion-nord')).toBe('cancelled');
    await TestBed.inject(ApplicationRef).whenStable();

    expect(api.cancelDeletion).toHaveBeenCalledWith('deletion-nord');
    expect(store.listed()).toEqual([]);
    expect(store.pendingId()).toBeNull();
  });

  it.each([
    [problem(404, 'organization-deletion.not-found'), 'gone'],
    [problem(503, 'upstream.unavailable'), 'unavailable'],
    [problem(403, 'auth.csrf-invalid'), 'failed'],
  ])('classifies a refused cancellation', async (error: HttpErrorResponse, outcome: string) => {
    api.cancelDeletion.mockRejectedValueOnce(error);
    const store: OwnedDeletionsStoreInstance = await create();

    expect(await store.cancel('deletion-nord')).toBe(outcome);
  });

  it('settles a cancellation of unknown outcome with the list read again', async () => {
    const store: OwnedDeletionsStoreInstance = await create();
    api.cancelDeletion.mockRejectedValue(new HttpErrorResponse({ status: 0 }));

    api.listOwnedDeletions.mockResolvedValueOnce([DELETION]);
    expect(await store.cancel('deletion-nord')).toBe('uncertain');

    api.listOwnedDeletions.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    expect(await store.cancel('deletion-nord')).toBe('uncertain');

    api.listOwnedDeletions.mockResolvedValueOnce([]);
    expect(await store.cancel('deletion-nord')).toBe('cancelled');
  });

  it('runs one cancellation at a time', async () => {
    const store: OwnedDeletionsStoreInstance = await create();
    let finish: () => void = (): void => undefined;
    api.cancelDeletion.mockReturnValueOnce(
      new Promise<void>((resolve: () => void) => {
        finish = resolve;
      }),
    );

    const first: Promise<string> = store.cancel('deletion-nord');
    expect(store.pendingId()).toBe('deletion-nord');
    expect(await store.cancel('deletion-nord')).toBe('skipped');
    finish();
    expect(await first).toBe('cancelled');
  });
});
