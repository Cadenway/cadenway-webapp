import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { OrganizationApi } from '../../data-access/services/organization-api/organization-api.service';
import { LateCreation } from '../../services/late-creation/late-creation.service';
import type {
  OrganizationChoice,
  ReceivedInvitation,
} from '../../models/organization/organization.interface';
import {
  CREATED_ORGANIZATION_LIFETIME_MS,
  storedCreatedOrganization,
  storedLostLogo,
} from '../../utils/created-organization/created-organization.util';
import { OrganizationChoiceStore } from './organization-choice.store';

/**
 * Constant CREATED_KEY
 *
 * @description
 * The tab storage key of a created organization the session could not move to.
 *
 * @type {string}
 */
const CREATED_KEY: string = 'cadenway-created-organization';

/**
 * Constant LOGO_KEY
 *
 * @description
 * The tab storage key of a created organization whose chosen logo was lost.
 *
 * @type {string}
 */
const LOGO_KEY: string = 'cadenway-created-logo-lost';

/**
 * Constant NOW
 *
 * @description
 * The fixed current time of these specs.
 *
 * @type {number}
 */
const NOW: number = Date.UTC(2026, 11, 8, 9, 0);

/**
 * Constant atelierNord
 *
 * @description
 * Atelier Nord on the chooser.
 *
 * @type {OrganizationChoice}
 */
const atelierNord: OrganizationChoice = {
  id: 'org-atelier-nord',
  name: 'Atelier Nord',
  slug: 'atelier-nord',
  role: 'owner',
  memberCount: 18,
  plan: 'team',
  deletion: null,
};

/**
 * Constant lumen
 *
 * @description
 * Lumen Cooperative once joined.
 *
 * @type {OrganizationChoice}
 */
const lumen: OrganizationChoice = {
  id: 'org-lumen',
  name: 'Lumen Cooperative',
  slug: 'lumen',
  role: 'member',
  memberCount: 41,
  plan: 'enterprise',
  deletion: null,
};

/**
 * Constant invitation
 *
 * @description
 * Inès Robert's invitation to Lumen Cooperative.
 *
 * @type {ReceivedInvitation}
 */
const invitation: ReceivedInvitation = {
  id: 'invitation-lumen',
  organizationName: 'Lumen Cooperative',
  role: 'member',
  inviterName: 'Inès Robert',
  expiresAt: '2026-11-15T10:00:00Z',
};

/**
 * Function setup
 *
 * @description
 * Provides the store with a faked organization API and lets its reads settle.
 *
 * @param {Partial<Record<keyof OrganizationApi, unknown>>} api - Faked operations.
 * @returns {Promise<OrganizationChoiceStore>} The store.
 */
async function setup(
  api: Partial<Record<keyof OrganizationApi, unknown>>,
): Promise<OrganizationChoiceStore> {
  TestBed.configureTestingModule({
    providers: [
      OrganizationChoiceStore,
      {
        provide: OrganizationApi,
        useValue: {
          listMine: vi.fn(() => Promise.resolve([atelierNord])),
          listReceivedInvitations: vi.fn(() => Promise.resolve([invitation])),
          ...api,
        },
      },
    ],
  });
  const store: OrganizationChoiceStore = TestBed.inject(OrganizationChoiceStore);
  await vi.advanceTimersByTimeAsync(0);
  TestBed.tick();
  await vi.advanceTimersByTimeAsync(0);
  return store;
}

describe('OrganizationChoiceStore', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    sessionStorage.clear();
  });

  afterEach(() => {
    sessionStorage.clear();
    vi.useRealTimers();
  });

  it('flags a failed list without emptying it into an empty state, then retries', async () => {
    const listMine: Mock = vi
      .fn()
      .mockRejectedValueOnce(
        new HttpErrorResponse({ status: 503, error: { code: 'upstream.unavailable' } }),
      )
      .mockResolvedValue([atelierNord]);
    const store: OrganizationChoiceStore = await setup({ listMine });

    expect(store.loadProblem()).toMatchObject({ status: 503 });
    expect(store.choices()).toEqual([]);
    store.reload();
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);

    expect(listMine).toHaveBeenCalledTimes(2);
    expect(store.loadProblem()).toBeNull();
    expect(store.choices()).toEqual([atelierNord]);
  });

  it('flags a failed invitation list and reads it again on retry', async () => {
    const listReceivedInvitations: Mock = vi
      .fn()
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }))
      .mockResolvedValue([invitation]);
    const store: OrganizationChoiceStore = await setup({ listReceivedInvitations });

    expect(store.invitationsProblem()).toMatchObject({ status: 503 });
    expect(store.choices()).toEqual([atelierNord]);
    store.reloadInvitations();
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);

    expect(store.invitationsProblem()).toBeNull();
    expect(store.pendingInvitations()).toEqual([invitation]);
  });

  it('switches the session and gives the workspace path', async () => {
    const choose: Mock = vi.fn(() => Promise.resolve());
    const store: OrganizationChoiceStore = await setup({ choose });

    await expect(store.choose(atelierNord)).resolves.toBe('/atelier-nord');
    expect(choose).toHaveBeenCalledWith('org-atelier-nord', false);
  });

  it('never gives a reserved slug as the workspace path', async () => {
    const store: OrganizationChoiceStore = await setup({ choose: () => Promise.resolve() });

    await expect(store.choose({ ...atelierNord, slug: 'login' })).resolves.toBe('/organizations');
  });

  it('keeps a refused switch as the failure of the choice', async () => {
    const store: OrganizationChoiceStore = await setup({
      choose: vi
        .fn()
        .mockRejectedValue(
          new HttpErrorResponse({ status: 403, error: { code: 'organization.mfa-required' } }),
        ),
    });

    await expect(store.choose(atelierNord)).resolves.toBeNull();
    expect(store.failure()).toMatchObject({
      action: 'choose',
      problem: { code: 'organization.mfa-required' },
    });
    expect(store.pendingId()).toBeNull();
  });

  it('shows an accepted invitation first as new, and switches to it with retries', async () => {
    const choose: Mock = vi.fn(() => Promise.resolve());
    const store: OrganizationChoiceStore = await setup({
      acceptInvitation: () => Promise.resolve(lumen),
      choose,
    });

    await store.accept(invitation);

    expect(store.pendingInvitations()).toEqual([]);
    expect(store.choices().map((item: OrganizationChoice) => item.id)).toEqual([
      'org-lumen',
      'org-atelier-nord',
    ]);
    await store.choose(lumen);
    expect(choose).toHaveBeenCalledWith('org-lumen', true);
  });

  it('offers a created organization kept for the account apart from the list, then forgets it once a read lists it', async () => {
    const scheduledLumen: OrganizationChoice = {
      ...lumen,
      deletion: { id: 'deletion-lumen', deleteAt: '2027-01-09T10:00:00Z' },
    };
    const listMine: Mock = vi
      .fn()
      .mockResolvedValueOnce([atelierNord])
      .mockResolvedValueOnce([scheduledLumen, atelierNord])
      .mockRejectedValue(new HttpErrorResponse({ status: 503 }));
    const choose: Mock = vi.fn(() => Promise.resolve());
    const store: OrganizationChoiceStore = await setup({ listMine, choose });
    const settle: () => Promise<void> = async (): Promise<void> => {
      store.reload();
      await vi.advanceTimersByTimeAsync(0);
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(0);
      TestBed.tick();
    };

    sessionStorage.setItem(
      CREATED_KEY,
      storedCreatedOrganization(lumen, 'user-camille', NOW - 60_000),
    );
    sessionStorage.setItem(LOGO_KEY, storedLostLogo(lumen, 'user-camille', NOW - 60_000));
    store.restoreCreated('user-camille', null);
    TestBed.tick();
    expect(store.recovery()).toEqual(lumen);
    expect(store.lostLogo()).toEqual({ organizationId: 'org-lumen', name: 'Lumen Cooperative' });
    expect(store.choices()).toEqual([atelierNord]);
    expect(store.joined()).toEqual([]);
    await expect(store.choose(lumen)).resolves.toBe('/lumen');
    expect(choose).toHaveBeenCalledWith('org-lumen', true);

    expect(sessionStorage.getItem(CREATED_KEY)).not.toBeNull();

    await settle();
    expect(store.recovery()).toBeNull();
    expect(store.choices()).toEqual([scheduledLumen, atelierNord]);
    expect(sessionStorage.getItem(CREATED_KEY)).toBeNull();
    expect(store.lostLogo()).toEqual({ organizationId: 'org-lumen', name: 'Lumen Cooperative' });
    expect(sessionStorage.getItem(LOGO_KEY)).not.toBeNull();
    store.acknowledgeLostLogo();
    expect(sessionStorage.getItem(LOGO_KEY)).toBeNull();
    expect(store.lostLogo()).toEqual({ organizationId: 'org-lumen', name: 'Lumen Cooperative' });

    await settle();
    expect(store.loadProblem()).toMatchObject({ status: 503 });
    expect(store.recovery()).toBeNull();
  });

  it('prefers the organization and the lost logo handed over by the creation', async () => {
    const store: OrganizationChoiceStore = await setup({});

    sessionStorage.setItem(LOGO_KEY, storedLostLogo(atelierNord, 'user-camille', NOW - 60_000));
    store.restoreCreated('user-camille', { organization: lumen, logoLost: true });

    expect(store.recovery()).toEqual(lumen);
    expect(store.lostLogo()).toEqual({ organizationId: 'org-lumen', name: 'Lumen Cooperative' });
  });

  it('ignores the record of another account and forgets an expired one', async () => {
    const store: OrganizationChoiceStore = await setup({});
    const foreign: string = storedCreatedOrganization(lumen, 'user-noah', NOW - 60_000);
    sessionStorage.setItem(CREATED_KEY, foreign);

    store.restoreCreated('user-camille', null);
    expect(store.recovery()).toBeNull();
    expect(sessionStorage.getItem(CREATED_KEY)).toBe(foreign);

    sessionStorage.setItem(
      CREATED_KEY,
      storedCreatedOrganization(lumen, 'user-camille', NOW - CREATED_ORGANIZATION_LIFETIME_MS),
    );
    sessionStorage.setItem(
      LOGO_KEY,
      storedLostLogo(lumen, 'user-camille', NOW - CREATED_ORGANIZATION_LIFETIME_MS),
    );
    store.restoreCreated('user-camille', null);
    expect(store.recovery()).toBeNull();
    expect(store.lostLogo()).toBeNull();
    expect(sessionStorage.getItem(CREATED_KEY)).toBeNull();
    expect(sessionStorage.getItem(LOGO_KEY)).toBeNull();
  });

  it('says a creation without an answer is pending, then lists it with its lost logo once it settles late', async () => {
    const studio: OrganizationChoice = {
      ...lumen,
      id: 'org-studio',
      name: 'Studio Nord',
      role: 'owner',
    };
    const listMine: Mock = vi
      .fn()
      .mockResolvedValueOnce([atelierNord])
      .mockResolvedValue([studio, atelierNord]);
    const store: OrganizationChoiceStore = await setup({ listMine });
    const relay: LateCreation = TestBed.inject(LateCreation);
    let answer: (created: OrganizationChoice | null) => void = () => undefined;
    store.restoreCreated('user-camille', null);
    relay.follow(
      { accountId: 'user-camille', name: 'Studio Nord', ownedBefore: ['org-atelier-nord'] },
      new Promise<OrganizationChoice | null>((resolve) => {
        answer = resolve;
      }),
    );
    TestBed.tick();

    expect(store.creationPending()).toEqual({
      accountId: 'user-camille',
      name: 'Studio Nord',
      ownedBefore: ['org-atelier-nord'],
    });
    expect(store.lostLogo()).toBeNull();

    // The creation store records the late success for the account, then the relay settles.
    sessionStorage.setItem(CREATED_KEY, storedCreatedOrganization(studio, 'user-camille', NOW));
    sessionStorage.setItem(LOGO_KEY, storedLostLogo(studio, 'user-camille', NOW));
    answer(studio);
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();

    expect(store.creationPending()).toBeNull();
    expect(listMine).toHaveBeenCalledTimes(2);
    expect(store.choices()).toEqual([studio, atelierNord]);
    expect(store.recovery()).toBeNull();
    expect(store.lostLogo()).toEqual({ organizationId: 'org-studio', name: 'Studio Nord' });
    expect(sessionStorage.getItem(LOGO_KEY)).toBeNull();
    expect(sessionStorage.getItem(CREATED_KEY)).toBeNull();
  });

  it('ends a pending creation on a late failure without reading the list again', async () => {
    const listMine: Mock = vi.fn(() => Promise.resolve([atelierNord]));
    const store: OrganizationChoiceStore = await setup({ listMine });
    const relay: LateCreation = TestBed.inject(LateCreation);
    let answer: (created: OrganizationChoice | null) => void = () => undefined;
    store.restoreCreated('user-camille', null);
    relay.follow(
      { accountId: 'user-camille', name: 'Studio Nord', ownedBefore: ['org-atelier-nord'] },
      new Promise<OrganizationChoice | null>((resolve) => {
        answer = resolve;
      }),
    );
    TestBed.tick();
    expect(store.creationPending()).not.toBeNull();

    answer(null);
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();

    expect(store.creationPending()).toBeNull();
    expect(listMine).toHaveBeenCalledOnce();
    expect(store.recovery()).toBeNull();
    expect(store.lostLogo()).toBeNull();
  });

  it('ends a pending creation only once a read lists a new owned organization of that name', async () => {
    const namesake: OrganizationChoice = {
      ...lumen,
      id: 'org-studio-earlier',
      name: 'Studio Nord',
      role: 'owner',
    };
    const studio: OrganizationChoice = { ...namesake, id: 'org-studio' };
    const listMine: Mock = vi
      .fn()
      .mockResolvedValueOnce([namesake, atelierNord])
      .mockResolvedValueOnce([namesake, atelierNord])
      .mockResolvedValue([studio, namesake, atelierNord]);
    const store: OrganizationChoiceStore = await setup({ listMine });
    const relay: LateCreation = TestBed.inject(LateCreation);
    const reread: () => Promise<void> = async (): Promise<void> => {
      store.reload();
      await vi.advanceTimersByTimeAsync(0);
      TestBed.tick();
      await vi.advanceTimersByTimeAsync(0);
      TestBed.tick();
    };
    store.restoreCreated('user-camille', null);

    relay.follow(
      { accountId: 'user-noah', name: 'Studio Nord', ownedBefore: [] },
      new Promise(() => undefined),
    );
    TestBed.tick();
    expect(store.creationPending()).toBeNull();

    relay.follow(
      {
        accountId: 'user-camille',
        name: 'Studio Nord',
        ownedBefore: ['org-studio-earlier', 'org-atelier-nord'],
      },
      new Promise(() => undefined),
    );
    TestBed.tick();
    expect(store.creationPending()).not.toBeNull();

    // The organization that already had the name is not the one being created.
    await reread();
    expect(store.creationPending()).not.toBeNull();
    expect(relay.pending()).not.toBeNull();

    await reread();
    expect(store.creationPending()).toBeNull();
    expect(relay.pending()).toBeNull();
  });

  it('keeps a creation pending until its answer when the organizations owned at submission are unknown', async () => {
    const studio: OrganizationChoice = {
      ...lumen,
      id: 'org-studio',
      name: 'Studio Nord',
      role: 'owner',
    };
    const listMine: Mock = vi
      .fn()
      .mockResolvedValueOnce([atelierNord])
      .mockResolvedValue([studio, atelierNord]);
    const store: OrganizationChoiceStore = await setup({ listMine });
    const relay: LateCreation = TestBed.inject(LateCreation);
    let answer: (created: OrganizationChoice | null) => void = () => undefined;
    store.restoreCreated('user-camille', null);
    relay.follow(
      { accountId: 'user-camille', name: 'Studio Nord', ownedBefore: null },
      new Promise<OrganizationChoice | null>((resolve) => {
        answer = resolve;
      }),
    );
    store.reload();
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();

    expect(store.choices()).toEqual([studio, atelierNord]);
    expect(store.creationPending()).not.toBeNull();
    expect(relay.pending()).not.toBeNull();

    answer(null);
    await vi.advanceTimersByTimeAsync(0);
    TestBed.tick();
    expect(store.creationPending()).toBeNull();
  });

  it('refuses an invitation after 6 seconds unless undone', async () => {
    const refuseInvitation: Mock = vi.fn(() => Promise.resolve());
    const store: OrganizationChoiceStore = await setup({ refuseInvitation });

    store.refuse(invitation);
    expect(store.pendingInvitations()).toEqual([]);
    expect(store.refused()).toEqual(invitation);
    store.undoRefuse();
    expect(store.pendingInvitations()).toEqual([invitation]);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(refuseInvitation).not.toHaveBeenCalled();

    store.refuse(invitation);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(refuseInvitation).toHaveBeenCalledExactlyOnceWith('invitation-lumen');
    expect(store.refused()).toBeNull();
  });

  it('shows the invitation again when the refusal fails, and sends a waiting one on destroy', async () => {
    const refuseInvitation: Mock = vi
      .fn()
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }))
      .mockResolvedValue(undefined);
    const store: OrganizationChoiceStore = await setup({ refuseInvitation });

    store.refuse(invitation);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(store.pendingInvitations()).toEqual([invitation]);
    expect(store.failure()).toMatchObject({ action: 'refuse' });

    store.refuse(invitation);
    TestBed.resetTestingModule();
    await vi.advanceTimersByTimeAsync(0);
    expect(refuseInvitation).toHaveBeenCalledTimes(2);
  });
});
