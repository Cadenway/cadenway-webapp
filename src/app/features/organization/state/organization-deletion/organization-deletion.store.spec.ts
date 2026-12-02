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

import { OrganizationDeletionApi } from '../../data-access/services/organization-deletion-api/organization-deletion-api.service';
import type {
  OrganizationDeletionImpact,
  ScheduledOrganizationDeletion,
} from '../../models/organization-deletion/organization-deletion.interface';
import {
  OrganizationDeletionStore,
  type OrganizationDeletionStoreInstance,
} from './organization-deletion.store';

/**
 * Constant IMPACT
 *
 * @description
 * What deleting Atelier Nord removes, as the mockup counts it.
 *
 * @type {OrganizationDeletionImpact}
 */
const IMPACT: OrganizationDeletionImpact = {
  members: 16,
  guests: 2,
  spaces: 6,
  tasks: 1284,
  storageBytes: 1_240_000_000,
};

/**
 * Constant SCHEDULED
 *
 * @description
 * The pending deletion of Atelier Nord, as the owner's list shows it.
 *
 * @type {ScheduledOrganizationDeletion}
 */
const SCHEDULED: ScheduledOrganizationDeletion = {
  id: 'deletion-nord',
  organizationId: 'org-nord',
  deleteAt: '2027-01-01T10:00:00Z',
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

describe('OrganizationDeletionStore', () => {
  let api: Record<'impact' | 'schedule' | 'pending', Mock>;
  let run: Mock;
  let shown: WritableSignal<WorkspaceOrganization>;
  let role: WorkspaceRole;

  /**
   * Function create
   *
   * @description
   * Creates the store and waits for its read.
   *
   * @returns {Promise<OrganizationDeletionStoreInstance>} The store.
   */
  async function create(): Promise<OrganizationDeletionStoreInstance> {
    TestBed.configureTestingModule({
      providers: [
        OrganizationDeletionStore,
        { provide: OrganizationDeletionApi, useValue: api },
        { provide: ReauthenticationService, useValue: { run } },
        { provide: WORKSPACE_CONTEXT, useValue: { organization: shown, role: () => role } },
      ],
    });
    const store: OrganizationDeletionStoreInstance = TestBed.inject(OrganizationDeletionStore);
    await TestBed.inject(ApplicationRef).whenStable();
    return store;
  }

  beforeEach(() => {
    api = {
      impact: vi.fn(() => Promise.resolve(IMPACT)),
      schedule: vi.fn(() => Promise.resolve('2027-01-01T10:00:00Z')),
      pending: vi.fn(() => Promise.resolve([])),
    };
    run = vi.fn((operation: () => Promise<unknown>) => operation());
    shown = signal(organization('org-nord'));
    role = 'owner';
  });

  it('reads the impact of the owner only', async () => {
    role = 'admin';
    const store: OrganizationDeletionStoreInstance = await create();

    expect(store.owner()).toBe(false);
    expect(api.impact).not.toHaveBeenCalled();
    expect(await store.schedule('org-nord', 3)).toBe('skipped');
    expect(api.schedule).not.toHaveBeenCalled();
  });

  it('shows the impact read', async () => {
    const store: OrganizationDeletionStoreInstance = await create();

    expect(store.current()).toEqual(IMPACT);
    expect(store.unavailable()).toBe(false);
  });

  it('shows the deletion unavailable while organization-service does not serve it', async () => {
    api.impact.mockRejectedValueOnce(problem(503, 'upstream.unavailable'));
    const store: OrganizationDeletionStoreInstance = await create();

    expect(store.unavailable()).toBe(true);
    expect(store.failed()).toBe(false);
    expect(store.current()).toBeNull();
  });

  it('tells another failed read from unavailable, and reads it again', async () => {
    api.impact.mockRejectedValueOnce(new HttpErrorResponse({ status: 500 }));
    const store: OrganizationDeletionStoreInstance = await create();

    expect(store.failed()).toBe(true);
    expect(store.unavailable()).toBe(false);

    store.retry();
    await TestBed.inject(ApplicationRef).whenStable();

    expect(store.failed()).toBe(false);
    expect(store.current()).toEqual(IMPACT);
  });

  it('schedules through the reauthentication with the version shown', async () => {
    const store: OrganizationDeletionStoreInstance = await create();

    const outcome: Promise<string> = store.schedule('Atelier Nord', 3);
    expect(store.pending()).toBe(true);
    expect(await outcome).toBe('scheduled');

    expect(run).toHaveBeenCalledTimes(1);
    expect(api.schedule).toHaveBeenCalledWith('Atelier Nord', 3, expect.any(String));
    expect(store.pending()).toBe(false);
  });

  it('retries after the reauthentication with the same key and version', async () => {
    api.schedule.mockRejectedValueOnce(problem(403, 'auth.reauthentication-required'));
    run.mockImplementationOnce(async (operation: () => Promise<unknown>) => {
      try {
        return await operation();
      } catch {
        return operation();
      }
    });
    const store: OrganizationDeletionStoreInstance = await create();

    expect(await store.schedule('Atelier Nord', 3)).toBe('scheduled');

    expect(api.schedule).toHaveBeenCalledTimes(2);
    expect(api.schedule.mock.calls[1]).toEqual(api.schedule.mock.calls[0]);
  });

  it('says nothing when the reauthentication is closed', async () => {
    run.mockRejectedValueOnce(new ReauthenticationCancelledError());
    const store: OrganizationDeletionStoreInstance = await create();

    expect(await store.schedule('Atelier Nord', 3)).toBe('cancelled');
    expect(store.pending()).toBe(false);
  });

  it('treats a deletion already pending as scheduled', async () => {
    api.schedule.mockRejectedValueOnce(problem(409, 'organization.deletion-scheduled'));
    const store: OrganizationDeletionStoreInstance = await create();

    expect(await store.schedule('Atelier Nord', 3)).toBe('scheduled');
  });

  it('checks the pending deletions after a lost answer', async () => {
    api.schedule.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    api.pending.mockResolvedValueOnce([SCHEDULED]);
    const store: OrganizationDeletionStoreInstance = await create();

    expect(await store.schedule('Atelier Nord', 3)).toBe('scheduled');
    expect(api.pending).toHaveBeenCalledTimes(1);
  });

  it('sends the kept key again after an unknown outcome, a new one for another name', async () => {
    api.schedule.mockRejectedValueOnce(new HttpErrorResponse({ status: 504 }));
    const store: OrganizationDeletionStoreInstance = await create();

    expect(await store.schedule('Atelier Nord', 3)).toBe('uncertain');
    api.schedule.mockRejectedValueOnce(new HttpErrorResponse({ status: 504 }));
    expect(await store.schedule('Atelier Nord', 3)).toBe('uncertain');
    expect(await store.schedule('Atelier Sud', 3)).toBe('scheduled');

    const keys: unknown[] = api.schedule.mock.calls.map((call: unknown[]) => call[2]);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('calls uncertain an unknown outcome whose check fails too', async () => {
    api.schedule.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    api.pending.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    const store: OrganizationDeletionStoreInstance = await create();

    expect(await store.schedule('Atelier Nord', 3)).toBe('uncertain');
  });

  it('reads a retry stopped by the gateway as scheduled once the list shows it', async () => {
    api.schedule.mockRejectedValueOnce(problem(403, 'organization.not-selected'));
    api.pending.mockResolvedValueOnce([SCHEDULED]);
    const store: OrganizationDeletionStoreInstance = await create();

    expect(await store.schedule('Atelier Nord', 3)).toBe('scheduled');

    api.schedule.mockRejectedValueOnce(problem(404, 'organization.not-found'));
    expect(await store.schedule('Atelier Nord', 3)).toBe('failed');
  });

  it.each([
    [problem(422, 'organization.deletion-confirmation-mismatch'), 'mismatch'],
    [problem(412, 'request.version-mismatch'), 'outdated'],
    [problem(409, 'organization.deletion-replay-superseded'), 'superseded'],
    [problem(403, 'organization.role-forbidden'), 'failed'],
  ])('classifies a refused scheduling', async (error: HttpErrorResponse, outcome: string) => {
    api.schedule.mockRejectedValueOnce(error);
    const store: OrganizationDeletionStoreInstance = await create();

    expect(await store.schedule('Atelier Nord', 3)).toBe(outcome);
    expect(api.pending).not.toHaveBeenCalled();
  });

  it('shows the deletion unavailable once a 503 left the pending deletions without it', async () => {
    api.schedule.mockRejectedValueOnce(problem(503, 'upstream.unavailable'));
    const store: OrganizationDeletionStoreInstance = await create();

    expect(await store.schedule('Atelier Nord', 3)).toBe('unavailable');

    expect(api.pending).toHaveBeenCalledTimes(1);
    expect(store.unavailable()).toBe(true);
  });

  it('treats a 503 as scheduled once the pending deletions list the organization', async () => {
    api.schedule.mockRejectedValueOnce(problem(503, 'upstream.unavailable'));
    api.pending.mockResolvedValueOnce([SCHEDULED]);
    const store: OrganizationDeletionStoreInstance = await create();

    expect(await store.schedule('Atelier Nord', 3)).toBe('scheduled');
    expect(store.unavailable()).toBe(false);
  });

  it('never calls a 503 not done while the pending deletions cannot be read, and keeps the key', async () => {
    api.schedule.mockRejectedValueOnce(problem(503, 'upstream.unavailable'));
    api.pending.mockRejectedValueOnce(problem(503, 'upstream.unavailable'));
    const store: OrganizationDeletionStoreInstance = await create();

    expect(await store.schedule('Atelier Nord', 3)).toBe('uncertain');
    expect(store.unavailable()).toBe(false);
    expect(await store.schedule('Atelier Nord', 3)).toBe('scheduled');

    const keys: unknown[] = api.schedule.mock.calls.map((call: unknown[]) => call[2]);
    expect(keys[1]).toBe(keys[0]);
  });

  it('calls a retry stopped by the gateway uncertain while the pending deletions cannot be read', async () => {
    api.schedule.mockRejectedValueOnce(problem(403, 'organization.not-selected'));
    api.pending.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    const store: OrganizationDeletionStoreInstance = await create();

    expect(await store.schedule('Atelier Nord', 3)).toBe('uncertain');
  });

  it('drops a scheduling answered after an organization switch', async () => {
    const store: OrganizationDeletionStoreInstance = await create();
    api.schedule.mockImplementationOnce(() => {
      shown.set(organization('org-lumen'));
      return Promise.resolve('2027-01-01T10:00:00Z');
    });

    expect(await store.schedule('Atelier Nord', 3)).toBe('dropped');
  });

  it('sends nothing more after the reauthentication once the organization changed', async () => {
    run.mockImplementationOnce((operation: () => Promise<unknown>) => {
      shown.set(organization('org-lumen'));
      return operation();
    });
    const store: OrganizationDeletionStoreInstance = await create();

    expect(await store.schedule('Atelier Nord', 3)).toBe('dropped');
    expect(api.schedule).not.toHaveBeenCalled();
  });

  it('runs one scheduling at a time', async () => {
    let finish: (deleteAt: string) => void = (): void => undefined;
    api.schedule.mockReturnValueOnce(
      new Promise<string>((resolve: (deleteAt: string) => void) => {
        finish = resolve;
      }),
    );
    const store: OrganizationDeletionStoreInstance = await create();

    const first: Promise<string> = store.schedule('Atelier Nord', 3);
    expect(await store.schedule('Atelier Nord', 3)).toBe('skipped');
    finish('2027-01-01T10:00:00Z');
    expect(await first).toBe('scheduled');
  });
});
