import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { OrganizationApi } from '../../data-access/services/organization-api/organization-api.service';
import type {
  OrganizationChoice,
  OwnedOrganizationDeletion,
} from '../../models/organization/organization.interface';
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
 * Constant ATELIER_NORD
 *
 * @description
 * Atelier Nord on the chooser, back for its members.
 *
 * @type {OrganizationChoice}
 */
const ATELIER_NORD: OrganizationChoice = {
  id: 'org-nord',
  name: 'Atelier Nord',
  slug: 'atelier-nord',
  role: 'owner',
  memberCount: 18,
  plan: 'team',
  deletion: null,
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
  let api: Record<'listOwnedDeletions' | 'cancelDeletion' | 'listMine', Mock>;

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
      listMine: vi.fn(() => Promise.resolve([ATELIER_NORD])),
    };
  });

  it('lists the pending deletions', async () => {
    const store: OwnedDeletionsStoreInstance = await create();

    expect(store.listed()).toEqual([DELETION]);
    expect(store.failed()).toBe(false);
  });

  it('reads once more at once after a 503 upstream.unavailable', async () => {
    api.listOwnedDeletions.mockRejectedValueOnce(problem(503, 'upstream.unavailable'));
    const store: OwnedDeletionsStoreInstance = await create();

    expect(api.listOwnedDeletions).toHaveBeenCalledTimes(2);
    expect(store.failed()).toBe(false);
    expect(store.listed()).toEqual([DELETION]);
  });

  it('tells a 503 answered twice apart, and reads it again', async () => {
    api.listOwnedDeletions
      .mockRejectedValueOnce(problem(503, 'upstream.unavailable'))
      .mockRejectedValueOnce(problem(503, 'upstream.unavailable'));
    const store: OwnedDeletionsStoreInstance = await create();

    expect(store.failed()).toBe(true);
    expect(store.unavailable()).toBe(true);
    expect(store.listed()).toEqual([]);

    store.reload();
    await TestBed.inject(ApplicationRef).whenStable();

    expect(store.failed()).toBe(false);
    expect(store.listed()).toEqual([DELETION]);
  });

  it.each([
    new HttpErrorResponse({ status: 500 }),
    new HttpErrorResponse({ status: 0 }),
    problem(503, 'upstream.timeout'),
  ])(
    'tells another failed read from the deletion not enabled yet',
    async (error: HttpErrorResponse) => {
      api.listOwnedDeletions.mockRejectedValueOnce(error);
      const store: OwnedDeletionsStoreInstance = await create();

      expect(store.failed()).toBe(true);
      expect(store.unavailable()).toBe(false);
    },
  );

  it('cancels a deletion and reads the list again', async () => {
    const store: OwnedDeletionsStoreInstance = await create();
    api.listOwnedDeletions.mockResolvedValueOnce([]);

    expect(await store.cancel('deletion-nord', 'org-nord')).toBe('cancelled');
    await TestBed.inject(ApplicationRef).whenStable();

    expect(api.cancelDeletion).toHaveBeenCalledWith('deletion-nord');
    expect(store.listed()).toEqual([]);
    expect(store.pendingId()).toBeNull();
  });

  it.each([
    [problem(404, 'organization-deletion.not-found'), 'gone'],
    [problem(403, 'auth.csrf-invalid'), 'failed'],
  ])('classifies a refused cancellation', async (error: HttpErrorResponse, outcome: string) => {
    api.cancelDeletion.mockRejectedValueOnce(error);
    const store: OwnedDeletionsStoreInstance = await create();

    expect(await store.cancel('deletion-nord', 'org-nord')).toBe(outcome);
    expect(api.listMine).not.toHaveBeenCalled();
  });

  describe.each([
    ['an answer lost', new HttpErrorResponse({ status: 0 }), 'uncertain'],
    ['a 503', problem(503, 'upstream.unavailable'), 'unavailable'],
  ])('after %s', (_label: string, error: HttpErrorResponse, stillPending: string) => {
    beforeEach(() => {
      api.cancelDeletion.mockRejectedValue(error);
    });

    it('says how a deletion still listed stands', async () => {
      const store: OwnedDeletionsStoreInstance = await create();

      expect(await store.cancel('deletion-nord', 'org-nord')).toBe(stillPending);
      expect(api.listMine).not.toHaveBeenCalled();
    });

    it('calls it cancelled once the organization is back without a deletion', async () => {
      const store: OwnedDeletionsStoreInstance = await create();
      api.listOwnedDeletions.mockResolvedValueOnce([]);

      expect(await store.cancel('deletion-nord', 'org-nord')).toBe('cancelled');
      expect(api.listMine).toHaveBeenCalledTimes(1);
    });

    it('calls it deleted once the organization is no longer listed', async () => {
      const store: OwnedDeletionsStoreInstance = await create();
      api.listOwnedDeletions.mockResolvedValueOnce([]);
      api.listMine.mockResolvedValueOnce([]);

      expect(await store.cancel('deletion-nord', 'org-nord')).toBe('deleted');
    });

    it('settles nothing when a list cannot be read or the lists disagree', async () => {
      const store: OwnedDeletionsStoreInstance = await create();

      api.listOwnedDeletions.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
      expect(await store.cancel('deletion-nord', 'org-nord')).toBe('uncertain');

      api.listOwnedDeletions.mockResolvedValueOnce([]);
      api.listMine.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
      expect(await store.cancel('deletion-nord', 'org-nord')).toBe('uncertain');

      api.listOwnedDeletions.mockResolvedValueOnce([]);
      api.listMine.mockResolvedValueOnce([
        { ...ATELIER_NORD, deletion: { id: 'deletion-nord', deleteAt: DELETION.deleteAt } },
      ]);
      expect(await store.cancel('deletion-nord', 'org-nord')).toBe('uncertain');
    });
  });

  it('runs one cancellation at a time', async () => {
    const store: OwnedDeletionsStoreInstance = await create();
    let finish: () => void = (): void => undefined;
    api.cancelDeletion.mockReturnValueOnce(
      new Promise<void>((resolve: () => void) => {
        finish = resolve;
      }),
    );

    const first: Promise<string> = store.cancel('deletion-nord', 'org-nord');
    expect(store.pendingId()).toBe('deletion-nord');
    expect(await store.cancel('deletion-nord', 'org-nord')).toBe('skipped');
    finish();
    expect(await first).toBe('cancelled');
  });
});
