import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { OrganizationApi } from '../../data-access/services/organization-api/organization-api.service';
import type { ReceivedOwnershipTransfer } from '../../models/organization/organization.interface';
import {
  ReceivedTransfersStore,
  type ReceivedTransfersStoreInstance,
} from './received-transfers.store';

/**
 * Constant TRANSFER
 *
 * @description
 * Camille Martin offers the person to become the owner of Atelier Nord.
 *
 * @type {ReceivedOwnershipTransfer}
 */
const TRANSFER: ReceivedOwnershipTransfer = {
  id: 'transfer-1',
  organizationId: 'org-nord',
  organizationName: 'Atelier Nord',
  organizationSlug: 'atelier-nord',
  requesterName: 'Camille Martin',
  expiresAt: '2026-11-15T09:00:00Z',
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

describe('ReceivedTransfersStore', () => {
  let api: Record<'listReceivedTransfers' | 'acceptTransfer' | 'declineTransfer', Mock>;

  /**
   * Function create
   *
   * @description
   * Creates the store and waits for its read.
   *
   * @returns {Promise<ReceivedTransfersStoreInstance>} The store.
   */
  async function create(): Promise<ReceivedTransfersStoreInstance> {
    TestBed.configureTestingModule({
      providers: [ReceivedTransfersStore, { provide: OrganizationApi, useValue: api }],
    });
    const store: ReceivedTransfersStoreInstance = TestBed.inject(ReceivedTransfersStore);
    await TestBed.inject(ApplicationRef).whenStable();
    return store;
  }

  beforeEach(() => {
    api = {
      listReceivedTransfers: vi.fn(() => Promise.resolve([TRANSFER])),
      acceptTransfer: vi.fn(() => Promise.resolve()),
      declineTransfer: vi.fn(() => Promise.resolve()),
    };
  });

  it('reads once more at once after a 503 upstream.unavailable', async () => {
    api.listReceivedTransfers.mockRejectedValueOnce(problem(503, 'upstream.unavailable'));
    const store: ReceivedTransfersStoreInstance = await create();

    expect(api.listReceivedTransfers).toHaveBeenCalledTimes(2);
    expect(store.failed()).toBe(false);
    expect(store.pending()).toEqual([TRANSFER]);
  });

  it('tells a 503 upstream.unavailable answered twice from other failures, and Retry recovers the pending transfer', async () => {
    api.listReceivedTransfers
      .mockRejectedValueOnce(problem(503, 'upstream.unavailable'))
      .mockRejectedValueOnce(problem(503, 'upstream.unavailable'));
    const store: ReceivedTransfersStoreInstance = await create();

    expect(store.failed()).toBe(true);
    expect(store.unavailable()).toBe(true);
    expect(store.pending()).toEqual([]);

    store.reload();
    await TestBed.inject(ApplicationRef).whenStable();

    expect(store.failed()).toBe(false);
    expect(store.pending()).toEqual([TRANSFER]);
  });

  it('reports another 503 as a failure, not as the transfers not enabled', async () => {
    api.listReceivedTransfers.mockRejectedValueOnce(problem(503, 'service.unavailable'));
    const store: ReceivedTransfersStoreInstance = await create();

    expect(store.failed()).toBe(true);
    expect(store.unavailable()).toBe(false);
  });

  it('tells another failed list from an empty one', async () => {
    api.listReceivedTransfers.mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }));
    const store: ReceivedTransfersStoreInstance = await create();

    expect(store.failed()).toBe(true);
    expect(store.unavailable()).toBe(false);
    store.reload();
    await TestBed.inject(ApplicationRef).whenStable();
    expect(store.pending()).toEqual([TRANSFER]);
  });

  it('accepts a transfer, which leaves the list', async () => {
    const store: ReceivedTransfersStoreInstance = await create();

    expect(await store.accept(TRANSFER)).toBe('accepted');
    expect(api.acceptTransfer).toHaveBeenCalledWith('transfer-1');
    expect(store.pending()).toEqual([]);
  });

  it('drops a transfer that is no longer pending', async () => {
    api.declineTransfer.mockRejectedValueOnce(problem(409, 'ownership-transfer.not-pending'));
    const store: ReceivedTransfersStoreInstance = await create();

    expect(await store.decline(TRANSFER)).toBe('gone');
    expect(store.pending()).toEqual([]);
  });

  it('keeps a transfer whose answer was refused', async () => {
    api.acceptTransfer.mockRejectedValueOnce(problem(403, 'auth.csrf-rejected'));
    const store: ReceivedTransfersStoreInstance = await create();

    expect(await store.accept(TRANSFER)).toBe('failed');
    expect(store.pending()).toEqual([TRANSFER]);
    expect(store.pendingId()).toBeNull();
  });

  it('reads the transfers again after an acceptance of unknown outcome, and keeps one still pending', async () => {
    api.acceptTransfer.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    const store: ReceivedTransfersStoreInstance = await create();

    expect(await store.accept(TRANSFER)).toBe('unsettled-pending');
    expect(api.listReceivedTransfers).toHaveBeenCalledTimes(2);
    expect(store.pending()).toEqual([TRANSFER]);
  });

  it('drops a transfer the reread no longer lists after an answer of unknown outcome', async () => {
    api.declineTransfer.mockRejectedValueOnce(new HttpErrorResponse({ status: 504 }));
    api.listReceivedTransfers.mockResolvedValueOnce([TRANSFER]).mockResolvedValueOnce([]);
    const store: ReceivedTransfersStoreInstance = await create();

    expect(await store.decline(TRANSFER)).toBe('unsettled-gone');
    expect(store.pending()).toEqual([]);
  });

  it('settles nothing when the reread fails too, and reads the list again', async () => {
    api.acceptTransfer.mockRejectedValueOnce(problem(409, 'idempotency.request-in-progress'));
    api.listReceivedTransfers
      .mockResolvedValueOnce([TRANSFER])
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    const store: ReceivedTransfersStoreInstance = await create();

    expect(await store.accept(TRANSFER)).toBe('unsettled');
    await TestBed.inject(ApplicationRef).whenStable();
    expect(api.listReceivedTransfers).toHaveBeenCalledTimes(3);
    expect(store.pending()).toEqual([TRANSFER]);
  });
});
