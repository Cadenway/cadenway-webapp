import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { OrganizationApi } from '../../data-access/services/organization-api/organization-api.service';
import type {
  OrganizationChoice,
  ReceivedInvitation,
} from '../../models/organization/organization.interface';
import { AuthStorageService } from '../../services/auth-storage/auth-storage.service';
import {
  CREATED_ORGANIZATION_LIFETIME_MS,
  storedCreatedOrganization,
  storedLostLogo,
  type UnresolvedCreation,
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
const CREATED_KEY: string = 'cadenway-created-organization:user-camille';

/**
 * Constant LOGO_KEY
 *
 * @description
 * The tab storage key of a created organization whose chosen logo was lost.
 *
 * @type {string}
 */
const LOGO_KEY: string = 'cadenway-created-logo-lost:user-camille';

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
    expect(store.lostLogos()).toEqual([{ organizationId: 'org-lumen', name: 'Lumen Cooperative' }]);
    expect(store.choices()).toEqual([atelierNord]);
    expect(store.joined()).toEqual([]);
    await expect(store.choose(lumen)).resolves.toBe('/lumen');
    expect(choose).toHaveBeenCalledWith('org-lumen', true);

    expect(sessionStorage.getItem(CREATED_KEY)).not.toBeNull();

    await settle();
    expect(store.recovery()).toBeNull();
    expect(store.choices()).toEqual([scheduledLumen, atelierNord]);
    expect(sessionStorage.getItem(CREATED_KEY)).toBeNull();
    expect(store.lostLogos()).toEqual([{ organizationId: 'org-lumen', name: 'Lumen Cooperative' }]);
    expect(sessionStorage.getItem(LOGO_KEY)).not.toBeNull();
    store.dismissLostLogo('org-lumen');
    expect(sessionStorage.getItem(LOGO_KEY)).toBeNull();
    expect(store.lostLogos()).toEqual([]);

    await settle();
    expect(store.loadProblem()).toMatchObject({ status: 503 });
    expect(store.recovery()).toBeNull();
  });

  it('prefers the organization handed over by the creation, and adds its lost logo to the other creations', async () => {
    const store: OrganizationChoiceStore = await setup({});

    sessionStorage.setItem(LOGO_KEY, storedLostLogo(atelierNord, 'user-camille', NOW - 60_000));
    store.restoreCreated('user-camille', {
      organization: lumen,
      accountId: 'user-camille',
      logoLost: true,
    });

    expect(store.recovery()).toEqual(lumen);
    expect(store.lostLogos()).toEqual([
      { organizationId: atelierNord.id, name: atelierNord.name },
      { organizationId: 'org-lumen', name: 'Lumen Cooperative' },
    ]);
  });

  it('dismisses one lost logo notice only, the other creations keeping theirs', async () => {
    const store: OrganizationChoiceStore = await setup({});
    const storage: AuthStorageService = TestBed.inject(AuthStorageService);
    storage.keepLostLogo(
      'user-camille',
      atelierNord.id,
      storedLostLogo(atelierNord, 'user-camille', NOW - 120_000),
    );
    storage.keepLostLogo(
      'user-camille',
      lumen.id,
      storedLostLogo(lumen, 'user-camille', NOW - 60_000),
    );
    store.restoreCreated('user-camille', null);

    store.dismissLostLogo(lumen.id);

    expect(store.lostLogos()).toEqual([{ organizationId: atelierNord.id, name: atelierNord.name }]);
    expect(storage.lostLogos('user-camille')).toEqual([
      { organizationId: atelierNord.id, name: atelierNord.name },
    ]);
  });

  it('ignores a handover of another account and leaves its records for it', async () => {
    const store: OrganizationChoiceStore = await setup({});
    const created: string = storedCreatedOrganization(lumen, 'user-camille', NOW - 60_000);
    const logo: string = storedLostLogo(lumen, 'user-camille', NOW - 60_000);
    sessionStorage.setItem(CREATED_KEY, created);
    sessionStorage.setItem(LOGO_KEY, logo);

    store.restoreCreated('user-noah', {
      organization: lumen,
      accountId: 'user-camille',
      logoLost: true,
    });

    expect(store.recovery()).toBeNull();
    expect(store.lostLogos()).toEqual([]);
    expect(sessionStorage.getItem(CREATED_KEY)).toBe(created);
    expect(sessionStorage.getItem(LOGO_KEY)).toBe(logo);
  });

  it('takes the unresolved creations of the confirmed account only, the handed one included, and forgets each once dismissed', async () => {
    const store: OrganizationChoiceStore = await setup({});
    const storage: AuthStorageService = TestBed.inject(AuthStorageService);
    const stored: UnresolvedCreation = {
      key: 'key-stored',
      accountId: 'user-camille',
      name: 'Lumen Cooperative',
      outcome: 'unknown',
    };
    storage.keepCreationOutcome(stored);
    const handed: UnresolvedCreation = {
      key: 'key-handed',
      accountId: 'user-camille',
      name: 'Atelier Nord',
      outcome: 'duplicate',
    };

    store.restoreCreated('user-noah', null, handed);
    expect(store.creationOutcomes()).toEqual([]);

    store.restoreCreated('user-camille', null, handed);
    expect(store.creationOutcomes()).toEqual([stored, handed]);
    store.restoreCreated('user-camille', null, stored);
    expect(store.creationOutcomes()).toEqual([stored]);

    store.dismissCreationOutcome('key-stored');
    expect(store.creationOutcomes()).toEqual([]);
    expect(storage.creationOutcomes('user-camille')).toEqual([]);
  });

  it('offers the organization a duplicate record carries when no recovery record names one', async () => {
    const store: OrganizationChoiceStore = await setup({});
    const storage: AuthStorageService = TestBed.inject(AuthStorageService);
    const duplicate: UnresolvedCreation = {
      key: 'key-duplicate',
      accountId: 'user-camille',
      name: lumen.name,
      outcome: 'duplicate',
      organization: lumen,
    };
    expect(storage.keepCreationOutcome(duplicate)).toBe(true);

    store.restoreCreated('user-camille', null);

    expect(store.recovery()).toEqual(lumen);
    expect(store.creationOutcomes()).toEqual([duplicate]);
  });

  it('keeps offering the organization of a dismissed duplicate across a reload while the list does not show it', async () => {
    const store: OrganizationChoiceStore = await setup({});
    const storage: AuthStorageService = TestBed.inject(AuthStorageService);
    storage.keepCreationOutcome({
      key: 'key-duplicate',
      accountId: 'user-camille',
      name: lumen.name,
      outcome: 'duplicate',
      organization: lumen,
    });
    store.restoreCreated('user-camille', null);

    store.dismissCreationOutcome('key-duplicate');

    expect(store.creationOutcomes()).toEqual([]);
    expect(storage.creationOutcomes('user-camille')).toEqual([]);
    TestBed.resetTestingModule();
    const reloaded: OrganizationChoiceStore = await setup({});
    reloaded.restoreCreated('user-camille', null);
    expect(reloaded.recovery()).toEqual(lumen);
    expect(reloaded.creationOutcomes()).toEqual([]);
  });

  it('hides a dismissed duplicate in memory only when its organization cannot be kept as the recovery', async () => {
    const store: OrganizationChoiceStore = await setup({});
    const storage: AuthStorageService = TestBed.inject(AuthStorageService);
    storage.keepCreationOutcome({
      key: 'key-duplicate',
      accountId: 'user-camille',
      name: lumen.name,
      outcome: 'duplicate',
      organization: lumen,
    });
    store.restoreCreated('user-camille', null);
    const write: (key: string, value: string) => void =
      Storage.prototype.setItem.bind(sessionStorage);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(
      (key: string, value: string): void => {
        if (key === CREATED_KEY) {
          throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        }
        write(key, value);
      },
    );

    try {
      store.dismissCreationOutcome('key-duplicate');
    } finally {
      vi.restoreAllMocks();
    }

    expect(store.creationOutcomes()).toEqual([]);
    expect(storage.creationOutcomes('user-camille')).toMatchObject([{ key: 'key-duplicate' }]);
    expect(sessionStorage.getItem(CREATED_KEY)).toBeNull();
  });

  it('forgets a dismissed duplicate whose organization the list already shows', async () => {
    const store: OrganizationChoiceStore = await setup({});
    const storage: AuthStorageService = TestBed.inject(AuthStorageService);
    storage.keepCreationOutcome({
      key: 'key-duplicate',
      accountId: 'user-camille',
      name: atelierNord.name,
      outcome: 'duplicate',
      organization: atelierNord,
    });
    store.restoreCreated('user-camille', null);

    store.dismissCreationOutcome('key-duplicate');

    expect(storage.creationOutcomes('user-camille')).toEqual([]);
    expect(sessionStorage.getItem(CREATED_KEY)).toBeNull();
  });

  it('ignores a handover while no session is confirmed', async () => {
    const store: OrganizationChoiceStore = await setup({});

    store.restoreCreated(null, { organization: lumen, accountId: 'user-camille', logoLost: true });

    expect(store.recovery()).toBeNull();
    expect(store.lostLogos()).toEqual([]);
  });

  it('ignores the record of another account and forgets an expired recovery, never a lost logo', async () => {
    const store: OrganizationChoiceStore = await setup({});
    const foreign: string = storedCreatedOrganization(lumen, 'user-noah', NOW - 60_000);
    sessionStorage.setItem('cadenway-created-organization:user-noah', foreign);

    store.restoreCreated('user-camille', null);
    expect(store.recovery()).toBeNull();
    expect(sessionStorage.getItem('cadenway-created-organization:user-noah')).toBe(foreign);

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
    expect(store.lostLogos()).toEqual([{ organizationId: 'org-lumen', name: 'Lumen Cooperative' }]);
    expect(sessionStorage.getItem(CREATED_KEY)).toBeNull();
    expect(sessionStorage.getItem(LOGO_KEY)).not.toBeNull();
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
