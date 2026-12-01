import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef, signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import {
  ReauthenticationCancelledError,
  ReauthenticationService,
} from '@features/account/reauthentication';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceOrganization,
  type WorkspaceRole,
} from '@features/workspace/ports/workspace-context';

import { MembersApi } from '../../data-access/services/members-api/members-api.service';
import { OwnershipTransferApi } from '../../data-access/services/ownership-transfer-api/ownership-transfer-api.service';
import type { OrganizationMember } from '../../models/member/member.interface';
import type { PendingOwnershipTransfer } from '../../models/ownership-transfer/ownership-transfer.interface';
import {
  OwnershipTransferStore,
  type OwnershipTransferStoreInstance,
} from './ownership-transfer.store';

/**
 * Constant PENDING
 *
 * @description
 * Camille Martin's request to Ines Robert.
 *
 * @type {PendingOwnershipTransfer}
 */
const PENDING: PendingOwnershipTransfer = {
  id: 'transfer-1',
  expired: false,
  recipientMemberId: 'member-ines',
  recipientName: 'Inès Robert',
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

/**
 * Function organization
 *
 * @description
 * A workspace organization of the fixtures.
 *
 * @param {string} id - Organization id.
 * @returns {WorkspaceOrganization} The organization.
 */
function organization(id: string): WorkspaceOrganization {
  return { id, slug: id, name: id, initials: 'AN', role: 'owner', plan: 'team' };
}

describe('OwnershipTransferStore', () => {
  let api: Record<'current' | 'request' | 'cancel', Mock>;
  let members: { all: Mock };
  let run: Mock;
  let shown: WritableSignal<WorkspaceOrganization>;
  let role: WorkspaceRole;

  /**
   * Function create
   *
   * @description
   * Creates the store and waits for its read.
   *
   * @returns {Promise<OwnershipTransferStoreInstance>} The store.
   */
  async function create(): Promise<OwnershipTransferStoreInstance> {
    TestBed.configureTestingModule({
      providers: [
        OwnershipTransferStore,
        { provide: OwnershipTransferApi, useValue: api },
        { provide: MembersApi, useValue: members },
        { provide: ReauthenticationService, useValue: { run } },
        { provide: WORKSPACE_CONTEXT, useValue: { organization: shown, role: () => role } },
      ],
    });
    const store: OwnershipTransferStoreInstance = TestBed.inject(OwnershipTransferStore);
    await TestBed.inject(ApplicationRef).whenStable();
    return store;
  }

  beforeEach(() => {
    api = {
      current: vi.fn(() => Promise.resolve(null)),
      request: vi.fn(() => Promise.resolve(PENDING)),
      cancel: vi.fn(() => Promise.resolve()),
    };
    run = vi.fn((operation: () => Promise<unknown>) => operation());
    members = { all: vi.fn() };
    shown = signal(organization('org-nord'));
    role = 'owner';
  });

  it('reads the transfer of the owner only', async () => {
    role = 'admin';
    const store: OwnershipTransferStoreInstance = await create();

    expect(store.owner()).toBe(false);
    expect(api.current).not.toHaveBeenCalled();
  });

  it('shows the transfers unavailable while organization-service does not serve them', async () => {
    api.current.mockRejectedValueOnce(problem(503, 'upstream.unavailable'));
    const store: OwnershipTransferStoreInstance = await create();

    expect(store.unavailable()).toBe(true);
    expect(store.failed()).toBe(false);
    expect(store.current()).toBeNull();
  });

  it('tells another failed read from none', async () => {
    api.current.mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }));
    const store: OwnershipTransferStoreInstance = await create();

    expect(store.failed()).toBe(true);

    store.retry();
    await TestBed.inject(ApplicationRef).whenStable();

    expect(store.failed()).toBe(false);
    expect(store.current()).toBeNull();
  });

  it('requests through the reauthentication with the version shown and shows the transfer', async () => {
    const store: OwnershipTransferStoreInstance = await create();

    expect(await store.request('member-ines', 3)).toBe('done');

    expect(run).toHaveBeenCalledTimes(1);
    expect(api.request).toHaveBeenCalledWith('member-ines', 3, expect.any(String));
    expect(store.current()).toEqual(PENDING);
  });

  it('retries after the reauthentication with the same key and version', async () => {
    api.request.mockRejectedValueOnce(problem(403, 'auth.reauthentication-required'));
    run.mockImplementationOnce(async (operation: () => Promise<unknown>) => {
      try {
        return await operation();
      } catch {
        return operation();
      }
    });
    const store: OwnershipTransferStoreInstance = await create();

    expect(await store.request('member-ines', 3)).toBe('done');

    expect(api.request.mock.calls[1]).toEqual(api.request.mock.calls[0]);
  });

  it('says nothing when the reauthentication is closed', async () => {
    run.mockRejectedValueOnce(new ReauthenticationCancelledError());
    const store: OwnershipTransferStoreInstance = await create();

    expect(await store.request('member-ines', 3)).toBe('cancelled');
    expect(store.pending()).toBeNull();
  });

  it('sends the kept key again to the same member after an unknown outcome, a new one otherwise', async () => {
    api.request.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    const store: OwnershipTransferStoreInstance = await create();

    expect(await store.request('member-ines', 3)).toBe('uncertain');
    expect(await store.request('member-ines', 3)).toBe('done');
    await store.request('member-theo', 3);

    const keys: unknown[] = api.request.mock.calls.map((call: unknown[]) => call[2]);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('reads the transfer again when the replay names a transfer no longer pending', async () => {
    const store: OwnershipTransferStoreInstance = await create();
    api.request.mockRejectedValueOnce(problem(409, 'ownership-transfer.replay-superseded'));
    api.current.mockResolvedValueOnce({ ...PENDING, id: 'transfer-2' });

    expect(await store.request('member-ines', 3)).toBe('superseded');
    await TestBed.inject(ApplicationRef).whenStable();

    expect(store.current()?.id).toBe('transfer-2');
  });

  it.each([
    [problem(412, 'request.version-mismatch'), 'outdated'],
    [problem(422, 'ownership-transfer.recipient-ineligible'), 'ineligible'],
    [problem(404, 'member.not-found'), 'member-gone'],
    [problem(503, 'upstream.unavailable'), 'unavailable'],
    [problem(403, 'organization.role-forbidden'), 'failed'],
  ])('classifies a refused request', async (error: HttpErrorResponse, outcome: string) => {
    api.request.mockRejectedValueOnce(error);
    const store: OwnershipTransferStoreInstance = await create();

    expect(await store.request('member-ines', 3)).toBe(outcome);
  });

  it('drops a request answered after an organization switch', async () => {
    const store: OwnershipTransferStoreInstance = await create();
    api.request.mockImplementationOnce(() => {
      shown.set(organization('org-lumen'));
      return Promise.resolve(PENDING);
    });

    expect(await store.request('member-ines', 3)).toBe('dropped');
  });

  it('sends nothing more after the reauthentication once the organization changed', async () => {
    run.mockImplementationOnce((operation: () => Promise<unknown>) => {
      shown.set(organization('org-lumen'));
      return operation();
    });
    const store: OwnershipTransferStoreInstance = await create();

    expect(await store.request('member-ines', 3)).toBe('dropped');
    expect(api.request).not.toHaveBeenCalled();
  });

  it('cancels the pending transfer', async () => {
    api.current.mockResolvedValueOnce(PENDING);
    const store: OwnershipTransferStoreInstance = await create();

    expect(await store.cancel()).toBe('done');
    expect(store.current()).toBeNull();
  });

  it('offers every administrator and member, beyond the first pages, and no guest', async () => {
    const many: OrganizationMember[] = Array.from(
      { length: 2_500 },
      (_: unknown, index: number) => ({
        id: `member-${String(index)}`,
        userId: `user-${String(index)}`,
        name: `Member ${String(index)}`,
        email: `member${String(index)}@ateliernord.fr`,
        role: index % 10 === 0 ? 'admin' : 'member',
        twoStepVerification: null,
        version: 1,
      }),
    );
    members.all.mockResolvedValueOnce({
      items: [...many, { ...many[0], id: 'member-guest', role: 'guest' }],
      statuses: [],
      total: 2_501,
      counts: { owner: 1, admin: 250, member: 2_250, guest: 1 },
      nextCursor: null,
      truncated: false,
    });
    const store: OwnershipTransferStoreInstance = await create();

    store.loadCandidates();
    await TestBed.inject(ApplicationRef).whenStable();

    expect(members.all).toHaveBeenCalledWith(
      { search: '', roles: ['admin', 'member'] },
      Number.MAX_SAFE_INTEGER,
      expect.any(AbortSignal),
    );
    expect(store.candidates.value()).toHaveLength(2_500);
    expect(store.candidates.value()?.at(-1)?.memberId).toBe('member-2499');
  });
});
