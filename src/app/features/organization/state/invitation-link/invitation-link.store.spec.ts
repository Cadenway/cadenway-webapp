import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef, signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import {
  WORKSPACE_CONTEXT,
  type WorkspaceOrganization,
  type WorkspaceRole,
} from '@features/workspace/ports/workspace-context';

import { InvitationLinkApi } from '../../data-access/services/invitation-link-api/invitation-link-api.service';
import type {
  InvitationLinkSettings,
  OrganizationInvitationLink,
} from '../../models/invitation-link/invitation-link.interface';
import { INVITATION_SETTLE_DELAYS_MS } from '../invitations/invitation-settle-delays.token';
import { InvitationLinkStore, type InvitationLinkStoreInstance } from './invitation-link.store';

/**
 * Constant LINK
 *
 * @description
 * Atelier Nord's link of the mockup.
 *
 * @type {OrganizationInvitationLink}
 */
const LINK: OrganizationInvitationLink = {
  id: 'link-1',
  token: 'an-7Kq2fPan-7Kq2fPan-7Kq2fP',
  role: 'member',
  validityDays: 7,
  allowedEmailDomain: 'ateliernord.fr',
  expired: false,
  expiresAt: '2026-11-15T09:00:00Z',
};

/**
 * Constant SETTINGS
 *
 * @description
 * The mockup's settings: @ateliernord.fr addresses, 7 days.
 *
 * @type {InvitationLinkSettings}
 */
const SETTINGS: InvitationLinkSettings = { validityDays: 7, allowedEmailDomain: 'ateliernord.fr' };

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
  return { id, slug: id, name: id, initials: 'AN', role: 'admin', plan: 'team' };
}

describe('InvitationLinkStore', () => {
  let api: Record<'current' | 'create' | 'regenerate' | 'disable', Mock>;
  let shown: WritableSignal<WorkspaceOrganization>;
  let role: WorkspaceRole;

  /**
   * Function create
   *
   * @description
   * Creates the store and waits for its read.
   *
   * @param {readonly number[]} [delays] - Waits before each settling resend.
   * @returns {Promise<InvitationLinkStoreInstance>} The store.
   */
  async function create(
    delays: readonly number[] = [60_000],
  ): Promise<InvitationLinkStoreInstance> {
    TestBed.configureTestingModule({
      providers: [
        InvitationLinkStore,
        { provide: INVITATION_SETTLE_DELAYS_MS, useValue: delays },
        { provide: InvitationLinkApi, useValue: api },
        {
          provide: WORKSPACE_CONTEXT,
          useValue: {
            organization: shown,
            can: (least: WorkspaceRole): boolean =>
              ['guest', 'member', 'admin', 'owner'].indexOf(role) >=
              ['guest', 'member', 'admin', 'owner'].indexOf(least),
          },
        },
      ],
    });
    const store: InvitationLinkStoreInstance = TestBed.inject(InvitationLinkStore);
    await TestBed.inject(ApplicationRef).whenStable();
    return store;
  }

  beforeEach(() => {
    api = {
      current: vi.fn(() => Promise.resolve(LINK)),
      create: vi.fn(() => Promise.resolve(LINK)),
      regenerate: vi.fn(() => Promise.resolve({ ...LINK, id: 'link-2', token: 'second' })),
      disable: vi.fn(() => Promise.resolve()),
    };
    shown = signal(organization('org-nord'));
    role = 'admin';
  });

  it('reads the link of an administrator, and nothing for a member', async () => {
    const store: InvitationLinkStoreInstance = await create();

    expect(store.current()).toEqual(LINK);

    TestBed.resetTestingModule();
    role = 'member';
    api.current.mockClear();
    const member: InvitationLinkStoreInstance = await create();

    expect(member.readable()).toBe(false);
    expect(api.current).not.toHaveBeenCalled();
  });

  it('shows a link turned on and one turned off', async () => {
    api.current.mockResolvedValueOnce(null);
    const store: InvitationLinkStoreInstance = await create();
    expect(store.current()).toBeNull();

    expect(await store.enable(SETTINGS)).toBe('done');
    expect(store.current()).toEqual(LINK);

    expect(await store.disable()).toBe('done');
    expect(store.current()).toBeNull();
  });

  it('sends a fresh key for each action', async () => {
    const store: InvitationLinkStoreInstance = await create();

    await store.regenerate();
    await store.regenerate();

    const keys: unknown[] = api.regenerate.mock.calls.map((call: unknown[]) => call[0]);
    expect(keys[0]).toEqual(expect.any(String));
    expect(keys[1]).not.toBe(keys[0]);
  });

  it('sends the same key again when the same action of unknown outcome is repeated', async () => {
    api.current.mockResolvedValue(null);
    api.create.mockRejectedValueOnce(new HttpErrorResponse({ status: 504 }));
    const store: InvitationLinkStoreInstance = await create();

    expect(await store.enable(SETTINGS)).toBe('uncertain');
    expect(await store.enable(SETTINGS)).toBe('done');

    expect(api.create.mock.calls[1][1]).toBe(api.create.mock.calls[0][1]);

    await store.disable();
    await store.enable(SETTINGS);

    expect(api.create.mock.calls[2][1]).not.toBe(api.create.mock.calls[0][1]);
  });

  it('sends a new key for other settings after an unknown outcome', async () => {
    api.current.mockResolvedValue(null);
    api.create.mockRejectedValueOnce(problem(409, 'idempotency.request-in-progress'));
    const store: InvitationLinkStoreInstance = await create();

    expect(await store.enable(SETTINGS)).toBe('uncertain');
    await store.enable({ validityDays: 30, allowedEmailDomain: null });

    expect(api.create.mock.calls[1][1]).not.toBe(api.create.mock.calls[0][1]);
  });

  it('repeats a regeneration of unknown outcome under its key, even once a reread shows a new link', async () => {
    api.regenerate.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    const store: InvitationLinkStoreInstance = await create();
    api.current.mockResolvedValueOnce({ ...LINK, id: 'link-2', token: 'second' });

    expect(await store.regenerate()).toBe('uncertain');
    await TestBed.inject(ApplicationRef).whenStable();
    expect(store.current()?.id).toBe('link-2');
    expect(await store.regenerate()).toBe('done');

    expect(api.regenerate.mock.calls[1][0]).toBe(api.regenerate.mock.calls[0][0]);
  });

  it('keeps the regeneration key through a refused disabling, and drops it after a success', async () => {
    api.regenerate.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    api.disable.mockRejectedValueOnce(problem(403, 'organization.role-forbidden'));
    const store: InvitationLinkStoreInstance = await create();

    expect(await store.regenerate()).toBe('uncertain');
    await TestBed.inject(ApplicationRef).whenStable();
    expect(await store.disable()).toBe('failed');
    expect(await store.regenerate()).toBe('done');
    await store.regenerate();

    const keys: unknown[] = api.regenerate.mock.calls.map((call: unknown[]) => call[0]);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });
  it('reads the link again when the replay names a replaced link', async () => {
    const store: InvitationLinkStoreInstance = await create();
    api.regenerate.mockRejectedValueOnce(problem(409, 'invitation-link.replay-superseded'));
    api.current.mockResolvedValueOnce({ ...LINK, id: 'link-3', token: 'current' });

    expect(await store.regenerate()).toBe('superseded');
    await TestBed.inject(ApplicationRef).whenStable();

    expect(store.current()?.token).toBe('current');
    expect(api.current).toHaveBeenCalledTimes(2);
  });

  it('keeps the link after a refusal', async () => {
    const store: InvitationLinkStoreInstance = await create();
    api.disable.mockRejectedValueOnce(problem(403, 'organization.role-forbidden'));

    expect(await store.disable()).toBe('failed');
    expect(store.current()).toEqual(LINK);
    expect(store.pending()).toBeNull();
  });

  it('drops a write answered after an organization switch', async () => {
    const store: InvitationLinkStoreInstance = await create();
    api.regenerate.mockImplementationOnce(() => {
      shown.set(organization('org-lumen'));
      return Promise.resolve({ ...LINK, id: 'link-9', token: 'late' });
    });

    expect(await store.regenerate()).toBe('dropped');
    expect(store.current()?.token).not.toBe('late');
  });

  it('runs one write at a time', async () => {
    const store: InvitationLinkStoreInstance = await create();

    const first: Promise<unknown> = store.regenerate();
    expect(await store.disable()).toBe('skipped');
    await first;
  });

  it('keeps a regeneration of unknown outcome unsettled until a resend under its key answers', async () => {
    api.regenerate
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }))
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 504 }));
    const store: InvitationLinkStoreInstance = await create([0, 0, 0]);

    expect(await store.regenerate()).toBe('uncertain');
    expect(store.unsettled()).toBe('regenerate');

    await vi.waitFor(() => {
      expect(store.unsettled()).toBeNull();
    });
    expect(api.regenerate).toHaveBeenCalledTimes(3);
    const keys: unknown[] = api.regenerate.mock.calls.map((call: unknown[]) => call[0]);
    expect(new Set(keys).size).toBe(1);
    expect(store.current()?.token).toBe('second');
  });

  it('settles a disabling of unknown outcome by reading the link, never disabling again', async () => {
    api.disable.mockRejectedValueOnce(new HttpErrorResponse({ status: 502 }));
    const store: InvitationLinkStoreInstance = await create([0, 0, 0]);
    api.current.mockResolvedValue(null);

    expect(await store.disable()).toBe('uncertain');
    expect(store.unsettled()).toBe('disable');

    await vi.waitFor(() => {
      expect(store.unsettled()).toBeNull();
    });
    expect(store.current()).toBeNull();
    expect(api.disable).toHaveBeenCalledTimes(1);
  });

  it('keeps a disabling unsettled while the same link still shows, without disabling again', async () => {
    api.disable.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    const store: InvitationLinkStoreInstance = await create([0, 0, 0]);

    await store.disable();
    await vi.waitFor(() => {
      expect(api.current.mock.calls.length).toBeGreaterThanOrEqual(5);
    });
    await TestBed.inject(ApplicationRef).whenStable();

    expect(store.unsettled()).toBe('disable');
    expect(api.disable).toHaveBeenCalledTimes(1);

    expect(await store.disable()).toBe('done');
    expect(store.unsettled()).toBeNull();
  });

  it('settles a disabling that finds a newer link, shown and never disabled', async () => {
    api.disable.mockRejectedValueOnce(new HttpErrorResponse({ status: 504 }));
    const store: InvitationLinkStoreInstance = await create([0, 0, 0]);
    api.current.mockResolvedValue({ ...LINK, id: 'link-other', token: 'other' });

    await store.disable();
    await vi.waitFor(() => {
      expect(store.newerLink()).toBe(true);
    });

    expect(store.unsettled()).toBeNull();
    expect(store.current()?.id).toBe('link-other');
    expect(api.disable).toHaveBeenCalledTimes(1);
  });
  it('stays unsettled once every resend stayed unknown, and the same action settles it', async () => {
    api.regenerate.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    const store: InvitationLinkStoreInstance = await create([0, 0, 0]);

    await store.regenerate();
    await vi.waitFor(() => {
      expect(api.regenerate).toHaveBeenCalledTimes(4);
    });
    await TestBed.inject(ApplicationRef).whenStable();
    expect(store.unsettled()).toBe('regenerate');

    api.regenerate.mockResolvedValueOnce({ ...LINK, id: 'link-2', token: 'second' });
    expect(await store.regenerate()).toBe('done');
    expect(store.unsettled()).toBeNull();
  });

  it('settles a refused resend and reads the link again', async () => {
    api.regenerate
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }))
      .mockRejectedValueOnce(problem(409, 'invitation-link.replay-superseded'));
    const store: InvitationLinkStoreInstance = await create([0]);

    await store.regenerate();
    await vi.waitFor(() => {
      expect(store.unsettled()).toBeNull();
    });
    expect(api.current.mock.calls.length).toBeGreaterThanOrEqual(2);
  });
});
