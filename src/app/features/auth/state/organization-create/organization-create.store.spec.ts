import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, type Mock, vi } from 'vitest';

import { CreationOutcomeUnknownError } from '../../data-access/services/organization-api/creation-outcome-unknown.error';
import { OrganizationApi } from '../../data-access/services/organization-api/organization-api.service';
import type {
  OrganizationChoice,
  OrganizationDraft,
} from '../../models/organization/organization.interface';
import { AuthStorageService } from '../../services/auth-storage/auth-storage.service';
import { LateCreation } from '../../services/late-creation/late-creation.service';
import { readStoredCreatedOrganization } from '../../utils/created-organization/created-organization.util';
import { AuthFlowStore, type StepResult } from '../auth-flow/auth-flow.store';
import { OrganizationCreateStore } from './organization-create.store';

/**
 * Constant studio
 *
 * @description
 * The created organization.
 *
 * @type {OrganizationChoice}
 */
const studio: OrganizationChoice = {
  id: 'org-studio',
  name: 'Studio Nord',
  slug: 'studio-nord',
  role: 'owner',
  memberCount: 1,
  plan: 'free',
  deletion: null,
};

/**
 * Constant draft
 *
 * @description
 * A creation with a logo.
 *
 * @type {OrganizationDraft}
 */
const draft: OrganizationDraft = {
  name: 'Studio Nord',
  teamSize: '6-20',
  primaryUse: 'product-engineering',
  inviteEmails: [],
  logo: new File(['png'], 'logo.png', { type: 'image/png' }),
};

/**
 * Function setup
 *
 * @description
 * Provides the store with a faked organization API.
 *
 * @param {Partial<Record<keyof OrganizationApi, unknown>>} api - Faked operations.
 * @param {() => Promise<StepResult>} [signOut] - The session operation.
 * @returns {OrganizationCreateStore} The store.
 */
function setup(
  api: Partial<Record<keyof OrganizationApi, unknown>>,
  signOut: () => Promise<StepResult> = vi.fn().mockResolvedValue({ ok: true, value: undefined }),
): OrganizationCreateStore {
  TestBed.configureTestingModule({
    providers: [
      OrganizationCreateStore,
      { provide: OrganizationApi, useValue: api },
      {
        provide: AuthFlowStore,
        useValue: { signOut, account: signal({ id: 'account-camille' }) },
      },
    ],
  });
  return TestBed.inject(OrganizationCreateStore);
}

describe('OrganizationCreateStore', () => {
  it('keeps the creation and a second sign-out blocked while closing the session', async () => {
    let finish: ((result: StepResult) => void) | undefined;
    const request: Promise<StepResult> = new Promise<StepResult>((resolve) => {
      finish = resolve;
    });
    const signOut: Mock = vi.fn(() => request);
    const create: Mock = vi.fn();
    const store: OrganizationCreateStore = setup({ create }, signOut);
    const closing: Promise<boolean> = store.signOut();

    expect(store.signingOut()).toBe(true);
    await expect(store.signOut()).resolves.toBe(false);
    await expect(store.create(draft)).resolves.toMatchObject({ ok: false });
    expect(signOut).toHaveBeenCalledOnce();
    expect(create).not.toHaveBeenCalled();

    finish?.({
      ok: false,
      problem: { status: 503, code: 'upstream.unavailable', remainingAttempts: null },
    });
    await expect(closing).resolves.toBe(false);
    expect(store.signingOut()).toBe(false);
    expect(store.signOutFailed()).toBe(true);
  });

  it('creates, then enters the new organization with its logo and opens its workspace with the assistant', async () => {
    const calls: string[] = [];
    const store: OrganizationCreateStore = setup({
      create: vi.fn(() => {
        calls.push('create');
        return Promise.resolve(studio);
      }),
      enterCreated: vi.fn((id: string, logo: File | null) => {
        calls.push(`enter ${id} ${logo?.name ?? 'without logo'}`);
        return Promise.resolve({ logoFailed: false });
      }),
    });

    await expect(store.create(draft)).resolves.toEqual({
      ok: true,
      destination: '/studio-nord?onboarding=start',
      logoFailed: false,
    });
    expect(calls).toEqual(['create', 'enter org-studio logo.png']);
    expect(store.creating()).toBe(false);
  });

  it('opens the chooser without the assistant for a created organization whose slug is reserved', async () => {
    const store: OrganizationCreateStore = setup({
      create: () => Promise.resolve({ ...studio, slug: 'home' }),
      enterCreated: () => Promise.resolve({ logoFailed: false }),
    });

    await expect(store.create({ ...draft, logo: null })).resolves.toMatchObject({
      ok: true,
      destination: '/organizations',
    });
  });

  it('keeps the creation when the logo upload fails', async () => {
    const store: OrganizationCreateStore = setup({
      create: () => Promise.resolve(studio),
      enterCreated: () => Promise.resolve({ logoFailed: true }),
    });

    await expect(store.create(draft)).resolves.toMatchObject({ ok: true, logoFailed: true });
  });

  it('returns the address refusals of the gateway without a created organization', async () => {
    for (const [status, code] of [
      [422, 'organization.slug-invalid'],
      [422, 'organization.slug-reserved'],
      [409, 'organization.slug-taken'],
    ] as const) {
      TestBed.resetTestingModule();
      const store: OrganizationCreateStore = setup({
        create: vi.fn().mockRejectedValue(new HttpErrorResponse({ status, error: { code } })),
      });
      await expect(store.create({ ...draft, logo: null })).resolves.toEqual({
        ok: false,
        problem: { status, code, remainingAttempts: null },
        created: null,
        outcomeUnknown: false,
      });
    }
  });

  it('reports the created organization when the session could not move to it', async () => {
    const store: OrganizationCreateStore = setup({
      create: () => Promise.resolve(studio),
      enterCreated: vi.fn().mockRejectedValue(new HttpErrorResponse({ status: 404 })),
    });

    await expect(store.create(draft)).resolves.toMatchObject({ ok: false, created: studio });
  });

  it('releases the form when the creation outcome is unknown and records a late creation', async () => {
    sessionStorage.clear();
    let answer: (created: OrganizationChoice | null) => void = () => undefined;
    const late: Promise<OrganizationChoice | null> = new Promise<OrganizationChoice | null>(
      (resolve) => {
        answer = resolve;
      },
    );
    const enterCreated: Mock = vi.fn();
    const store: OrganizationCreateStore = setup({
      create: vi.fn().mockRejectedValue(new CreationOutcomeUnknownError(20_000, late)),
      enterCreated,
    });
    const storage: AuthStorageService = TestBed.inject(AuthStorageService);

    await expect(store.create(draft)).resolves.toMatchObject({
      ok: false,
      created: null,
      outcomeUnknown: true,
    });
    expect(store.creating()).toBe(false);
    expect(enterCreated).not.toHaveBeenCalled();
    expect(storage.createdOrganization()).toBeNull();

    answer(studio);
    await late;
    await Promise.resolve();
    expect(
      readStoredCreatedOrganization(
        storage.createdOrganization() ?? '',
        'account-camille',
        Date.now(),
      ),
    ).toEqual(studio);
    expect(storage.lostLogo()).not.toBeNull();
    sessionStorage.clear();
  });

  it('refuses a second creation while the first one may still be applied, and relays its late answer', async () => {
    sessionStorage.clear();
    let answer: (created: OrganizationChoice | null) => void = () => undefined;
    const late: Promise<OrganizationChoice | null> = new Promise<OrganizationChoice | null>(
      (resolve) => {
        answer = resolve;
      },
    );
    const calls: string[] = [];
    const listMine: Mock = vi.fn(() => {
      calls.push('listMine');
      return Promise.resolve([
        { ...studio, id: 'org-atelier-nord', name: 'Atelier Nord' },
        { ...studio, id: 'org-lumen', name: 'Lumen', role: 'member' },
      ]);
    });
    const create: Mock = vi.fn(async () => {
      calls.push('create');
      await new Promise<void>((done: () => void) => setTimeout(done));
      throw new CreationOutcomeUnknownError(20_000, late);
    });
    const store: OrganizationCreateStore = setup({ create, listMine });
    const relay: LateCreation = TestBed.inject(LateCreation);

    await store.create(draft);
    expect(calls).toEqual(['listMine', 'create']);
    expect(relay.pending()).toEqual({
      accountId: 'account-camille',
      name: 'Studio Nord',
      ownedBefore: ['org-atelier-nord'],
    });
    await expect(store.create(draft)).resolves.toMatchObject({ ok: false, outcomeUnknown: true });
    expect(create).toHaveBeenCalledOnce();

    answer(studio);
    await vi.waitFor(() => {
      expect(relay.settled()).toEqual({ accountId: 'account-camille', created: studio });
    });
    expect(relay.pending()).toBeNull();
    expect(TestBed.inject(AuthStorageService).createdOrganization()).not.toBeNull();
    sessionStorage.clear();
  });

  it('keeps no snapshot of the owned organizations when they cannot be read', async () => {
    const store: OrganizationCreateStore = setup({
      listMine: vi.fn().mockRejectedValue(new HttpErrorResponse({ status: 503 })),
      create: vi.fn(async () => {
        await new Promise<void>((done: () => void) => setTimeout(done));
        throw new CreationOutcomeUnknownError(20_000, new Promise(() => undefined));
      }),
    });

    await store.create(draft);
    expect(TestBed.inject(LateCreation).pending()).toEqual({
      accountId: 'account-camille',
      name: 'Studio Nord',
      ownedBefore: null,
    });
  });

  it('ends the pending creation on a late failure and lets the person create again', async () => {
    let answer: (created: OrganizationChoice | null) => void = () => undefined;
    const late: Promise<OrganizationChoice | null> = new Promise<OrganizationChoice | null>(
      (resolve) => {
        answer = resolve;
      },
    );
    const create: Mock = vi
      .fn()
      .mockRejectedValueOnce(new CreationOutcomeUnknownError(20_000, late))
      .mockRejectedValue(new HttpErrorResponse({ status: 503 }));
    const store: OrganizationCreateStore = setup({ create });
    const relay: LateCreation = TestBed.inject(LateCreation);

    await store.create(draft);
    answer(null);
    await vi.waitFor(() => {
      expect(relay.settled()).toEqual({ accountId: 'account-camille', created: null });
    });
    expect(relay.pending()).toBeNull();
    expect(TestBed.inject(AuthStorageService).createdOrganization()).toBeNull();

    await expect(store.create(draft)).resolves.toMatchObject({ ok: false, outcomeUnknown: false });
    expect(create).toHaveBeenCalledTimes(2);
  });
});
