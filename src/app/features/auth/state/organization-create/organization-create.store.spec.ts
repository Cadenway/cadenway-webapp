import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { OrganizationApi } from '../../data-access/services/organization-api/organization-api.service';
import type {
  CheckedCreation,
  CreationAdmission,
  CreationAnswer,
  CreationContext,
  CreationProof,
  PendingCreation,
} from '../../models/organization-creation/organization-creation.interface';
import type {
  OrganizationChoice,
  OrganizationDraft,
} from '../../models/organization/organization.interface';
import { AuthStorageService } from '../../services/auth-storage/auth-storage.service';
import type { UnresolvedCreation } from '../../utils/created-organization/created-organization.util';
import { AuthFlowStore, type StepResult } from '../auth-flow/auth-flow.store';
import {
  type CreationResult,
  OrganizationCreateStore,
  type ShownRecovery,
} from './organization-create.store';

/**
 * Constant NOW
 *
 * @description
 * The instant of the first submission in these specs.
 *
 * @type {number}
 */
const NOW: number = Date.UTC(2026, 11, 8, 9, 0, 0);

/**
 * Constant KEY_PATTERN
 *
 * @description
 * The UUIDv7 pattern the contract requires of the key.
 *
 * @type {RegExp}
 */
const KEY_PATTERN: RegExp =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

/**
 * Constant atelierNord
 *
 * @description
 * The created organization.
 *
 * @type {OrganizationChoice}
 */
const atelierNord: OrganizationChoice = {
  id: 'org-atelier-nord',
  name: 'Atelier Nord',
  slug: 'atelier-nord',
  role: 'owner',
  memberCount: 1,
  plan: 'free',
  deletion: null,
};

/**
 * Constant draft
 *
 * @description
 * A submission with two invitations and a logo.
 *
 * @type {OrganizationDraft}
 */
const draft: OrganizationDraft = {
  name: 'Atelier Nord',
  teamSize: '6-20',
  primaryUse: 'product-engineering',
  inviteEmails: ['ines.robert@ateliernord.fr', 'hugo.dubois@ateliernord.fr'],
  logo: new File(['png'], 'logo.png', { type: 'image/png' }),
};

/**
 * Constant body
 *
 * @description
 * The body that submission sends.
 *
 * @type {PendingCreation['body']}
 */
const body: PendingCreation['body'] = {
  name: 'Atelier Nord',
  teamSize: '6-20',
  primaryUse: 'product-engineering',
  inviteEmails: ['ines.robert@ateliernord.fr', 'hugo.dubois@ateliernord.fr'],
};

/**
 * Function context
 *
 * @description
 * A `GET /v1/me` answer.
 *
 * @param {boolean} [supported] - Whether it lists `organization-creation`.
 * @param {string} [accountId] - The signed-in account.
 * @returns {CreationContext} The context.
 */
function context(supported: boolean = true, accountId: string = 'user-camille'): CreationContext {
  return { accountId, keyedCreationSupported: supported };
}

/**
 * Function created
 *
 * @description
 * A `201` answer.
 *
 * @param {string | null} keyStatus - Its `Idempotency-Key-Status`.
 * @returns {CreationAnswer} The answer.
 */
function created(keyStatus: string | null): CreationAnswer {
  return { kind: 'created', organization: atelierNord, keyStatus };
}

/**
 * Function refusal
 *
 * @description
 * A refused answer.
 *
 * @param {number} status - HTTP status.
 * @param {string | null} code - Problem code.
 * @param {string | null} keyStatus - Its `Idempotency-Key-Status`.
 * @param {number | null} [retryAfterSeconds] - Its `Retry-After`.
 * @returns {CreationAnswer} The answer.
 */
function refusal(
  status: number,
  code: string | null,
  keyStatus: string | null,
  retryAfterSeconds: number | null = null,
): CreationAnswer {
  return {
    kind: 'refused',
    problem: { status, code, remainingAttempts: null },
    keyStatus,
    retryAfterSeconds,
  };
}

/**
 * Constant NO_ANSWER
 *
 * @description
 * A sending that got no answer.
 *
 * @type {CreationAnswer}
 */
const NO_ANSWER: CreationAnswer = { kind: 'no-answer' };

/**
 * Interface Fakes
 *
 * @description
 * The faked operations a spec arranges and inspects.
 */
interface Fakes {
  // #region Properties
  /**
   * Property creationContext
   *
   * @description
   * The `GET /v1/me` read `OrganizationApi.sendCreationChecked` runs under the session lock.
   *
   * @type {Mock}
   * @readonly
   */
  readonly creationContext: Mock;

  /**
   * Property sendCreation
   *
   * @description
   * The creation `OrganizationApi.sendCreationChecked` sends under the session lock once admitted,
   * called with its key and body.
   *
   * @type {Mock}
   * @readonly
   */
  readonly sendCreation: Mock;

  /**
   * Property enterCreated
   *
   * @description
   * `OrganizationApi.enterCreated`.
   *
   * @type {Mock}
   * @readonly
   */
  readonly enterCreated: Mock;

  /**
   * Property signOut
   *
   * @description
   * `AuthFlowStore.signOut`.
   *
   * @type {Mock}
   * @readonly
   */
  readonly signOut: Mock;
  // #endregion
}

/**
 * Function fakes
 *
 * @description
 * Operations answering a supported `GET /v1/me`, a recorded `201` and a session switch.
 *
 * @returns {Fakes} The fakes.
 */
function fakes(): Fakes {
  return {
    creationContext: vi.fn().mockResolvedValue(context()),
    sendCreation: vi.fn().mockResolvedValue(created('recorded')),
    enterCreated: vi.fn().mockResolvedValue({ kind: 'entered', logoFailed: false }),
    signOut: vi.fn().mockResolvedValue({ ok: true, value: undefined }),
  };
}

/**
 * Function setup
 *
 * @description
 * Provides the store with faked operations and the real tab storage. The checked sending reads
 * the session, asks the store to admit it, then sends, as `OrganizationApi.sendCreationChecked`
 * does under the exclusive session lock.
 *
 * @param {Fakes} api - The fakes.
 * @returns {OrganizationCreateStore} The store.
 */
function setup(api: Fakes): OrganizationCreateStore {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      OrganizationCreateStore,
      {
        provide: OrganizationApi,
        useValue: {
          sendCreationChecked: async (
            admit: (read: CreationContext) => CreationAdmission<unknown>,
          ): Promise<CheckedCreation<unknown>> => {
            let read: CreationContext;
            try {
              read = (await api.creationContext()) as CreationContext;
            } catch (error: unknown) {
              return { kind: 'unread', error };
            }
            const admission: CreationAdmission<unknown> = admit(read);
            if (admission.kind === 'hold') return { kind: 'held', note: admission.note };
            const answer: CreationAnswer = (await api.sendCreation(
              admission.key,
              admission.body,
            )) as CreationAnswer;
            return { kind: 'sent', note: admission.note, answer };
          },
          enterCreated: api.enterCreated,
        },
      },
      { provide: AuthFlowStore, useValue: { signOut: api.signOut } },
    ],
  });
  return TestBed.inject(OrganizationCreateStore);
}

/**
 * Function storage
 *
 * @description
 * The tab storage of the current test bed.
 *
 * @returns {AuthStorageService} The storage.
 */
function storage(): AuthStorageService {
  return TestBed.inject(AuthStorageService);
}

/**
 * Function sentKeys
 *
 * @description
 * The keys of every sending so far.
 *
 * @param {Fakes} api - The fakes.
 * @returns {string[]} The keys, in order.
 */
function sentKeys(api: Fakes): string[] {
  return api.sendCreation.mock.calls.map((call: unknown[]) => String(call[0]));
}

/**
 * Function pendingEntry
 *
 * @description
 * A pending creation as a previous page of the tab left it.
 *
 * @param {Partial<PendingCreation>} [overrides] - Fields to change.
 * @returns {PendingCreation} The entry.
 */
function pendingEntry(overrides: Partial<PendingCreation> = {}): PendingCreation {
  return {
    key: '019afb2c-4d1e-7a3b-8c5d-6e7f8a9b0c1d',
    body,
    submittedAt: NOW - 60_000,
    accountId: 'user-camille',
    sendings: 1,
    protectedByReplay: true,
    notBefore: 0,
    fallbackPauseMs: null,
    withLogo: false,
    renewed: false,
    ...overrides,
  };
}

describe('OrganizationCreateStore', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    sessionStorage.clear();
    vi.useRealTimers();
  });

  describe('a first submission', () => {
    it('reads the session, sends a new UUIDv7 key with the body, then enters the organization with its logo', async () => {
      const api: Fakes = fakes();
      const store: OrganizationCreateStore = setup(api);

      await expect(store.create(draft)).resolves.toEqual({
        kind: 'opened',
        destination: '/atelier-nord?onboarding=start',
        logoFailed: false,
        accountId: 'user-camille',
        unresolved: null,
        pendingKey: null,
      });
      const call: [string, PendingCreation['body']] = api.sendCreation.mock.calls[0] as [
        string,
        PendingCreation['body'],
      ];
      const key: string = call[0];
      const sent: PendingCreation['body'] = call[1];
      expect(KEY_PATTERN.test(key)).toBe(true);
      expect(Number.parseInt(key.replaceAll('-', '').slice(0, 12), 16)).toBe(NOW);
      expect(sent).toEqual(body);
      expect(api.creationContext).toHaveBeenCalledOnce();
      expect(api.enterCreated).toHaveBeenCalledWith(
        'org-atelier-nord',
        'user-camille',
        draft.logo,
        expect.any(AbortSignal),
      );
      expect(storage().pendingCreations()).toEqual([]);
      expect(store.creating()).toBe(false);
    });

    it('omits inviteEmails when nobody is invited, and opens the chooser for a reserved slug', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValue({
        kind: 'created',
        organization: { ...atelierNord, slug: 'home' },
        keyStatus: 'recorded',
      });
      const store: OrganizationCreateStore = setup(api);

      await expect(store.create({ ...draft, inviteEmails: [], logo: null })).resolves.toEqual({
        kind: 'opened',
        destination: '/organizations',
        logoFailed: false,
        accountId: 'user-camille',
        unresolved: null,
        pendingKey: null,
      });
      expect(api.sendCreation.mock.calls[0]?.[1]).toEqual({
        name: 'Atelier Nord',
        teamSize: '6-20',
        primaryUse: 'product-engineering',
      });
    });

    it('keeps the pending entry while its request is on the way', async () => {
      const api: Fakes = fakes();
      let answer: ((value: CreationAnswer) => void) | undefined;
      api.sendCreation.mockReturnValue(
        new Promise<CreationAnswer>((resolve) => {
          answer = resolve;
        }),
      );
      const store: OrganizationCreateStore = setup(api);
      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(0);

      expect(store.sending()).toBe(true);
      expect(storage().pendingCreations()).toEqual([
        expect.objectContaining({
          body,
          submittedAt: NOW,
          accountId: 'user-camille',
          sendings: 1,
          withLogo: true,
        }),
      ]);
      answer?.(created('recorded'));
      await expect(result).resolves.toMatchObject({ kind: 'opened' });
    });

    it('reports the created organization when the session could not move to it', async () => {
      const api: Fakes = fakes();
      api.enterCreated.mockRejectedValue(new HttpErrorResponse({ status: 404 }));
      const store: OrganizationCreateStore = setup(api);

      await expect(store.create(draft)).resolves.toEqual({
        kind: 'created-not-opened',
        created: atelierNord,
        accountId: 'user-camille',
        logoLost: true,
      });
    });

    it('keeps the created organization for its own account when another account signed in before the switch', async () => {
      const api: Fakes = fakes();
      api.enterCreated.mockResolvedValue({ kind: 'other-account' });
      const store: OrganizationCreateStore = setup(api);

      await expect(store.create(draft)).resolves.toEqual({
        kind: 'other-account',
        created: atelierNord,
        accountId: 'user-camille',
        logoLost: true,
      });
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('records the created organization for its account before the entry goes, while the session moves and the logo uploads', async () => {
      const api: Fakes = fakes();
      let entered: (value: unknown) => void = (): void => undefined;
      api.enterCreated.mockReturnValue(
        new Promise<unknown>((resolve: (value: unknown) => void) => {
          entered = resolve;
        }),
      );
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(0);

      expect(store.sending()).toBe(true);
      expect(storage().pendingCreations()).toEqual([]);
      expect(JSON.parse(storage().createdOrganization('user-camille') ?? 'null')).toMatchObject({
        accountId: 'user-camille',
        organization: { id: 'org-atelier-nord' },
      });
      expect(storage().lostLogos('user-camille')).toEqual([
        { organizationId: 'org-atelier-nord', name: 'Atelier Nord' },
      ]);

      entered({ kind: 'entered', logoFailed: false });
      await expect(result).resolves.toMatchObject({ kind: 'opened', logoFailed: false });
    });

    it('keeps the pending entry, once the session moved, when the created organization cannot be recorded, and a reload replays its key', async () => {
      const api: Fakes = fakes();
      let entered: (value: unknown) => void = (): void => undefined;
      api.enterCreated.mockReturnValue(
        new Promise<unknown>((resolve: (value: unknown) => void) => {
          entered = resolve;
        }),
      );
      const store: OrganizationCreateStore = setup(api);
      const write: (key: string, value: string) => void =
        Storage.prototype.setItem.bind(sessionStorage);
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(
        (key: string, value: string): void => {
          if (key === 'cadenway-created-organization:user-camille') {
            throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
          }
          write(key, value);
        },
      );

      try {
        const result: Promise<CreationResult> = store.create(draft);
        await vi.advanceTimersByTimeAsync(0);
        expect(storage().pendingCreations()).toHaveLength(1);
        entered({ kind: 'entered', logoFailed: false });
        await expect(result).resolves.toMatchObject({
          kind: 'opened',
          pendingKey: sentKeys(api)[0],
        });
      } finally {
        vi.restoreAllMocks();
      }
      expect(
        storage()
          .pendingCreations()
          .map((entry: PendingCreation) => entry.key),
      ).toEqual([sentKeys(api)[0]]);

      api.sendCreation.mockResolvedValue(created('replayed'));
      api.enterCreated.mockResolvedValue({ kind: 'entered', logoFailed: false });
      await expect(setup(api).resume()).resolves.toMatchObject({
        kind: 'opened',
        pendingKey: null,
      });
      expect(sentKeys(api)).toEqual([sentKeys(api)[0], sentKeys(api)[0]]);
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('names to the page the entry it could not delete once the organization was recorded', async () => {
      const api: Fakes = fakes();
      const store: OrganizationCreateStore = setup(api);
      const remove: (key: string) => void = Storage.prototype.removeItem.bind(sessionStorage);
      vi.spyOn(Storage.prototype, 'removeItem').mockImplementation((key: string): void => {
        if (key.startsWith('cadenway-pending-creation:')) {
          throw new DOMException('The storage is unavailable.', 'SecurityError');
        }
        remove(key);
      });

      try {
        const result: CreationResult = await store.create(draft);
        expect(result).toMatchObject({ kind: 'opened', pendingKey: sentKeys(api)[0] });
      } finally {
        vi.restoreAllMocks();
      }
      expect(storage().createdOrganization('user-camille')).not.toBeNull();
      expect(
        storage()
          .pendingCreations()
          .map((entry: PendingCreation) => entry.key),
      ).toEqual([sentKeys(api)[0]]);
    });

    it('keeps the pending entry when the created organization cannot be recorded and the session did not move, so the next visit replays its key', async () => {
      for (const outcome of ['created-not-opened', 'other-account'] as const) {
        sessionStorage.clear();
        const api: Fakes = fakes();
        if (outcome === 'created-not-opened') {
          api.enterCreated.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
        } else {
          api.enterCreated.mockResolvedValueOnce({ kind: 'other-account' });
        }
        const store: OrganizationCreateStore = setup(api);
        const write: (key: string, value: string) => void =
          Storage.prototype.setItem.bind(sessionStorage);
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(
          (key: string, value: string): void => {
            if (key === 'cadenway-created-organization:user-camille') {
              throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
            }
            write(key, value);
          },
        );

        let result: CreationResult;
        try {
          result = await store.create(draft);
        } finally {
          vi.restoreAllMocks();
        }
        expect(result.kind, outcome).toBe(outcome);
        const kept: PendingCreation[] = storage().pendingCreations();
        expect(
          kept.map((entry: PendingCreation) => entry.key),
          outcome,
        ).toEqual([sentKeys(api)[0]]);
        expect(storage().createdOrganization('user-camille')).toBeNull();

        api.sendCreation.mockResolvedValue(created('replayed'));
        await expect(setup(api).resume(), outcome).resolves.toMatchObject({ kind: 'opened' });
        expect(sentKeys(api), outcome).toEqual([kept[0]?.key, kept[0]?.key]);
        expect(storage().pendingCreations()).toEqual([]);
      }
    });

    it('forgets the logo still to upload once it uploaded, and keeps it when the upload failed', async () => {
      const api: Fakes = fakes();

      await expect(setup(api).create(draft)).resolves.toMatchObject({
        kind: 'opened',
        logoFailed: false,
      });
      expect(storage().lostLogos('user-camille')).toEqual([]);
      expect(storage().createdOrganization('user-camille')).not.toBeNull();

      sessionStorage.clear();
      api.enterCreated.mockResolvedValue({ kind: 'entered', logoFailed: true });
      await expect(setup(api).create(draft)).resolves.toMatchObject({
        kind: 'opened',
        logoFailed: true,
      });
      expect(storage().lostLogos('user-camille')).toHaveLength(1);
    });

    it('never touches the lost logo notice of another creation, writing or clearing its own', async () => {
      const api: Fakes = fakes();
      sessionStorage.setItem(
        'cadenway-created-logo-lost:user-camille',
        JSON.stringify([
          {
            accountId: 'user-camille',
            createdAt: NOW - 60_000,
            organizationId: 'org-studio',
            name: 'Studio',
          },
        ]),
      );

      await expect(
        setup(api).create(draft, { accountId: 'user-camille', outcomeKeys: [] }),
      ).resolves.toMatchObject({ kind: 'opened', logoFailed: false });
      expect(storage().lostLogos('user-camille')).toEqual([
        { organizationId: 'org-studio', name: 'Studio' },
      ]);

      storage().keepCreatedOrganization('user-camille', null);
      api.enterCreated.mockResolvedValue({ kind: 'entered', logoFailed: true });
      await expect(setup(api).create(draft)).resolves.toMatchObject({ logoFailed: true });
      expect(storage().lostLogos('user-camille')).toEqual([
        { organizationId: 'org-studio', name: 'Studio' },
        { organizationId: 'org-atelier-nord', name: 'Atelier Nord' },
      ]);
    });

    it('keeps the chosen logo across a resend on the same page and uploads it on success', async () => {
      const api: Fakes = fakes();
      api.sendCreation
        .mockResolvedValueOnce(refusal(503, 'upstream.unavailable', null, 3))
        .mockResolvedValueOnce(created('replayed'));
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(3_000);

      await expect(result).resolves.toEqual({
        kind: 'opened',
        destination: '/atelier-nord?onboarding=start',
        logoFailed: false,
        accountId: 'user-camille',
        unresolved: null,
        pendingKey: null,
      });
      expect(api.sendCreation).toHaveBeenCalledTimes(2);
      expect(api.enterCreated).toHaveBeenCalledWith(
        'org-atelier-nord',
        'user-camille',
        draft.logo,
        expect.any(AbortSignal),
      );
    });

    it('sends nothing when the tab storage cannot keep the pending creation', async () => {
      const api: Fakes = fakes();
      const store: OrganizationCreateStore = setup(api);
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation((): never => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      });

      try {
        await expect(store.create(draft)).resolves.toEqual({ kind: 'unsaved' });
      } finally {
        vi.restoreAllMocks();
      }
      expect(api.sendCreation).not.toHaveBeenCalled();
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('stops resending with an unknown outcome once the tab storage can no longer keep the entry', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValue(NO_ANSWER);
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(0);
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation((): never => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      });
      try {
        await vi.advanceTimersByTimeAsync(2_000);
        await expect(result).resolves.toMatchObject({
          kind: 'uncertain',
          unresolved: { outcome: 'unknown' },
        });
      } finally {
        vi.restoreAllMocks();
      }
      expect(api.sendCreation).toHaveBeenCalledOnce();
    });

    it('refuses a submission when the session cannot be read, sending nothing', async () => {
      const api: Fakes = fakes();
      api.creationContext.mockRejectedValue(new HttpErrorResponse({ status: 401 }));
      const store: OrganizationCreateStore = setup(api);

      await expect(store.create(draft)).resolves.toMatchObject({
        kind: 'refused',
        problem: { status: 401 },
      });
      expect(api.sendCreation).not.toHaveBeenCalled();
    });
  });

  describe('the proof of replay protection', () => {
    it('resends after no answer when GET /v1/me listed organization-creation', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValueOnce(NO_ANSWER).mockResolvedValueOnce(created('replayed'));
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(0);
      expect(store.pause()).toBe('retrying');
      await vi.advanceTimersByTimeAsync(2_000);

      await expect(result).resolves.toMatchObject({ kind: 'opened' });
      const keys: string[] = sentKeys(api);
      expect(keys).toHaveLength(2);
      expect(keys[1]).toBe(keys[0]);
      expect(api.sendCreation.mock.calls[1]?.[1]).toEqual(body);
    });

    it('stops with an unknown outcome after no answer when protection is not proven', async () => {
      const api: Fakes = fakes();
      api.creationContext.mockResolvedValue(context(false));
      api.sendCreation.mockResolvedValue(NO_ANSWER);
      const store: OrganizationCreateStore = setup(api);

      await expect(store.create(draft)).resolves.toMatchObject({
        kind: 'uncertain',
        unresolved: { outcome: 'unknown' },
      });
      await vi.advanceTimersByTimeAsync(60_000);
      expect(api.sendCreation).toHaveBeenCalledOnce();
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('takes an earlier keyed answer of the session as the proof when GET /v1/me lacks the signal', async () => {
      const api: Fakes = fakes();
      api.creationContext.mockResolvedValue(context(false));
      api.sendCreation
        .mockResolvedValueOnce(refusal(409, 'organization.slug-taken', 'refused'))
        .mockResolvedValueOnce(NO_ANSWER)
        .mockResolvedValueOnce(created('replayed'));
      const store: OrganizationCreateStore = setup(api);

      await expect(store.create(draft)).resolves.toMatchObject({ kind: 'refused' });
      const second: Promise<CreationResult> = store.create({ ...draft, name: 'Atelier Nord Est' });
      await vi.advanceTimersByTimeAsync(2_000);

      await expect(second).resolves.toMatchObject({ kind: 'opened' });
      expect(api.sendCreation).toHaveBeenCalledTimes(3);
    });

    it('lets a later GET /v1/me without the signal withdraw the proof for the next submission', async () => {
      const api: Fakes = fakes();
      api.creationContext.mockResolvedValue(context(false));
      api.sendCreation.mockResolvedValue(NO_ANSWER);
      const store: OrganizationCreateStore = setup(api);
      storage().keepCreationProof({
        accountId: 'user-camille',
        supported: true,
        keyStatusSeen: false,
      });

      await expect(store.create(draft)).resolves.toMatchObject({
        kind: 'uncertain',
        unresolved: { outcome: 'unknown' },
      });
      expect(api.sendCreation).toHaveBeenCalledOnce();
    });

    it('does not take the proof of another account', async () => {
      const api: Fakes = fakes();
      api.creationContext.mockResolvedValue(context(false));
      api.sendCreation.mockResolvedValue(NO_ANSWER);
      const store: OrganizationCreateStore = setup(api);
      storage().keepCreationProof({ accountId: 'user-hugo', supported: true, keyStatusSeen: true });

      await expect(store.create(draft)).resolves.toMatchObject({
        kind: 'uncertain',
        unresolved: { outcome: 'unknown' },
      });
    });

    it('loses the proof on a 201 without Idempotency-Key-Status, and still opens that organization', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValue(created(null));
      const store: OrganizationCreateStore = setup(api);
      storage().keepCreationProof({
        accountId: 'user-camille',
        supported: true,
        keyStatusSeen: true,
      });

      await expect(store.create(draft)).resolves.toMatchObject({ kind: 'opened' });
      expect(storage().creationProof()).toEqual<CreationProof>({
        accountId: 'user-camille',
        supported: false,
        keyStatusSeen: false,
      });
    });
  });

  describe('the answers that resolve a pending creation', () => {
    it('ends on 422 idempotency.key-reused: an organization may already exist', async () => {
      const api: Fakes = fakes();
      api.sendCreation
        .mockResolvedValueOnce(NO_ANSWER)
        .mockResolvedValueOnce(refusal(422, 'idempotency.key-reused', 'refused'));
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(2_000);

      await expect(result).resolves.toMatchObject({
        kind: 'uncertain',
        unresolved: { outcome: 'key-reused' },
      });
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('shows 422 idempotency.key-expired on a first sending, and ends unknown on a resend', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValue(refusal(422, 'idempotency.key-expired', 'refused'));
      const store: OrganizationCreateStore = setup(api);

      await expect(store.create(draft)).resolves.toMatchObject({
        kind: 'refused',
        problem: { code: 'idempotency.key-expired' },
      });

      api.sendCreation
        .mockResolvedValueOnce(NO_ANSWER)
        .mockResolvedValueOnce(refusal(422, 'idempotency.key-expired', 'refused'));
      const resent: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(2_000);
      await expect(resent).resolves.toMatchObject({
        kind: 'uncertain',
        unresolved: { outcome: 'unknown' },
      });
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('waits 5 seconds after 409 idempotency.request-in-progress, then sends the same key', async () => {
      const api: Fakes = fakes();
      api.sendCreation
        .mockResolvedValueOnce(refusal(409, 'idempotency.request-in-progress', 'refused'))
        .mockResolvedValueOnce(created('replayed'));
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(4_999);
      expect(api.sendCreation).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(1);

      await expect(result).resolves.toMatchObject({ kind: 'opened' });
      expect(new Set(sentKeys(api)).size).toBe(1);
    });

    it('treats the keyed creation limit as final on a first sending and temporary on a resend', async () => {
      const limit: CreationAnswer = refusal(
        429,
        'organization.keyed-creation-limit-reached',
        'refused',
        90,
      );
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValueOnce(limit);
      const store: OrganizationCreateStore = setup(api);

      await expect(store.create(draft)).resolves.toMatchObject({
        kind: 'refused',
        problem: { code: 'organization.keyed-creation-limit-reached' },
      });
      expect(storage().pendingCreations()).toEqual([]);

      api.sendCreation
        .mockResolvedValueOnce(NO_ANSWER)
        .mockResolvedValueOnce(limit)
        .mockResolvedValueOnce(created('replayed'));
      const resent: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(api.sendCreation).toHaveBeenCalledTimes(3);
      expect(storage().pendingCreations()).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(90_000);

      await expect(resent).resolves.toMatchObject({ kind: 'opened' });
      expect(sentKeys(api)[3]).toBe(sentKeys(api)[1]);
    });

    it('handles a refusal recorded under the key as a first answer, replayed or not', async () => {
      const api: Fakes = fakes();
      api.sendCreation
        .mockResolvedValueOnce(NO_ANSWER)
        .mockResolvedValueOnce(refusal(409, 'organization.slug-taken', 'replayed'));
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(2_000);

      await expect(result).resolves.toEqual({
        kind: 'refused',
        problem: { status: 409, code: 'organization.slug-taken', remainingAttempts: null },
      });
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('submits again after a second with a new key after 404 user.not-synchronized, once', async () => {
      const api: Fakes = fakes();
      api.sendCreation
        .mockResolvedValueOnce(refusal(404, 'user.not-synchronized', 'refused'))
        .mockResolvedValueOnce(created('recorded'));
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(999);
      expect(api.sendCreation).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(1);

      await expect(result).resolves.toMatchObject({ kind: 'opened' });
      const keys: string[] = sentKeys(api);
      expect(keys).toHaveLength(2);
      expect(keys[1]).not.toBe(keys[0]);
      expect(keys[1]).toMatch(KEY_PATTERN);
      expect(api.sendCreation.mock.calls[1]?.[1]).toEqual(body);

      api.sendCreation.mockResolvedValue(refusal(404, 'user.not-synchronized', 'refused'));
      storage().keepCreatedOrganization('user-camille', null);
      const refused: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(1_000);
      await expect(refused).resolves.toMatchObject({
        kind: 'refused',
        problem: { code: 'user.not-synchronized' },
      });
      expect(api.sendCreation).toHaveBeenCalledTimes(4);
    });
  });

  describe('the recovery state of the confirmed account', () => {
    /**
     * Function unknownOutcome
     *
     * @description
     * Records, for an account, an earlier creation whose outcome stays unknown.
     *
     * @param {string} accountId - The account.
     * @param {string} key - The earlier creation's key.
     */
    function unknownOutcome(accountId: string, key: string): void {
      storage().keepCreationOutcome({ key, accountId, name: 'Studio Nord', outcome: 'unknown' });
    }

    it('opens the chooser, sending nothing, when the account the session read confirmed keeps an organization not opened', async () => {
      const api: Fakes = fakes();
      const store: OrganizationCreateStore = setup(api);
      storage().keepCreatedOrganization(
        'user-camille',
        JSON.stringify({
          accountId: 'user-camille',
          createdAt: NOW - 60_000,
          organization: { ...atelierNord, id: 'org-earlier' },
        }),
      );

      await expect(store.create(draft)).resolves.toEqual({
        kind: 'recovery',
        accountId: 'user-camille',
        created: true,
        outcomes: [],
      });
      expect(api.sendCreation).not.toHaveBeenCalled();
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('warns about an unresolved creation not shown yet, sending nothing, then sends once it was shown for that account', async () => {
      const api: Fakes = fakes();
      const store: OrganizationCreateStore = setup(api);
      unknownOutcome('user-camille', 'key-earlier');

      await expect(store.create(draft)).resolves.toEqual({
        kind: 'recovery',
        accountId: 'user-camille',
        created: false,
        outcomes: [
          {
            key: 'key-earlier',
            accountId: 'user-camille',
            name: 'Studio Nord',
            outcome: 'unknown',
          },
        ],
      });
      await expect(
        store.create(draft, { accountId: 'user-noah', outcomeKeys: ['key-earlier'] }),
      ).resolves.toMatchObject({ kind: 'recovery', accountId: 'user-camille' });
      expect(api.sendCreation).not.toHaveBeenCalled();

      await expect(
        store.create(draft, { accountId: 'user-camille', outcomeKeys: ['key-earlier'] }),
      ).resolves.toMatchObject({ kind: 'opened' });
      expect(api.sendCreation).toHaveBeenCalledOnce();
    });

    it('checks the account another tab signed in after the page opened the same way', async () => {
      const api: Fakes = fakes();
      api.creationContext.mockResolvedValue(context(true, 'user-hugo'));
      const store: OrganizationCreateStore = setup(api);
      unknownOutcome('user-camille', 'key-camille');
      unknownOutcome('user-hugo', 'key-hugo');
      const shown: ShownRecovery = { accountId: 'user-camille', outcomeKeys: ['key-camille'] };

      await expect(store.create(draft, shown)).resolves.toMatchObject({
        kind: 'recovery',
        accountId: 'user-hugo',
        created: false,
        outcomes: [{ key: 'key-hugo' }],
      });
      storage().forgetCreationOutcome('key-hugo');
      storage().keepCreatedOrganization(
        'user-hugo',
        JSON.stringify({
          accountId: 'user-hugo',
          createdAt: NOW - 60_000,
          organization: atelierNord,
        }),
      );
      await expect(store.create(draft, shown)).resolves.toMatchObject({
        kind: 'recovery',
        accountId: 'user-hugo',
        created: true,
      });
      expect(api.sendCreation).not.toHaveBeenCalled();
    });

    it('drops, unsent, the new key of a renewal when an unresolved creation appeared meanwhile', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValueOnce(refusal(404, 'user.not-synchronized', 'refused'));
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft, {
        accountId: 'user-camille',
        outcomeKeys: [],
      });
      await vi.advanceTimersByTimeAsync(0);
      unknownOutcome('user-camille', 'key-other-tab');
      await vi.advanceTimersByTimeAsync(1_000);

      await expect(result).resolves.toMatchObject({
        kind: 'recovery',
        outcomes: [{ key: 'key-other-tab' }],
      });
      expect(api.sendCreation).toHaveBeenCalledOnce();
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('resumes an entry already sent whatever the recovery state, never one not sent yet', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValue(created('replayed'));
      unknownOutcome('user-camille', 'key-earlier');
      storage().keepPendingCreation(pendingEntry({ sendings: 0 }));

      await expect(setup(api).resume()).resolves.toMatchObject({ kind: 'recovery' });
      expect(api.sendCreation).not.toHaveBeenCalled();
      expect(storage().pendingCreations()).toEqual([]);

      storage().keepPendingCreation(pendingEntry());
      await expect(setup(api).resume()).resolves.toMatchObject({ kind: 'opened' });
      expect(sentKeys(api)).toEqual([pendingEntry().key]);
    });
  });

  describe('the answers without Idempotency-Key-Status', () => {
    it('waits for Retry-After after a 503, never sooner', async () => {
      const api: Fakes = fakes();
      api.sendCreation
        .mockResolvedValueOnce(refusal(503, 'upstream.unavailable', null, 7))
        .mockResolvedValueOnce(created('recorded'));
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(6_999);
      expect(api.sendCreation).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(1);

      await expect(result).resolves.toMatchObject({ kind: 'opened' });
    });

    it('waits 30 seconds, then 60, after a 429 or a 503 without Retry-After', async () => {
      const api: Fakes = fakes();
      api.sendCreation
        .mockResolvedValueOnce(refusal(503, 'upstream.unavailable', null))
        .mockResolvedValueOnce(refusal(429, 'rate-limit.exceeded', null))
        .mockResolvedValueOnce(created('recorded'));
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(29_999);
      expect(api.sendCreation).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(api.sendCreation).toHaveBeenCalledTimes(2);
      expect(storage().pendingCreations()[0]?.fallbackPauseMs).toBe(120_000);
      await vi.advanceTimersByTimeAsync(59_999);
      expect(api.sendCreation).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);

      await expect(result).resolves.toMatchObject({ kind: 'opened' });
    });

    it('stops with an unknown outcome on a 400 or a 403 answering a resend', async () => {
      const api: Fakes = fakes();
      api.sendCreation
        .mockResolvedValueOnce(NO_ANSWER)
        .mockResolvedValueOnce(refusal(403, 'auth.csrf-failed', null));
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(2_000);

      await expect(result).resolves.toMatchObject({
        kind: 'uncertain',
        unresolved: { outcome: 'unknown' },
      });
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('ends a first sending answered 400, 403 or 5xx without the header with an unknown outcome, never as a refusal', async () => {
      for (const [status, code] of [
        [500, null],
        [502, null],
        [504, null],
        [400, 'request.invalid'],
        [403, 'auth.csrf-failed'],
      ] as const) {
        sessionStorage.clear();
        const api: Fakes = fakes();
        api.sendCreation.mockResolvedValue(refusal(status, code, null));
        const store: OrganizationCreateStore = setup(api);

        await expect(store.create(draft), String(status)).resolves.toMatchObject({
          kind: 'uncertain',
          unresolved: { outcome: 'unknown' },
        });
        expect(api.sendCreation).toHaveBeenCalledOnce();
        expect(storage().pendingCreations()).toEqual([]);
      }
    });
  });

  describe('the account of the entry', () => {
    it('waits after a 401 until the same account signs in again, then sends the same key', async () => {
      const api: Fakes = fakes();
      api.sendCreation
        .mockResolvedValueOnce(refusal(401, 'auth.unauthenticated', null))
        .mockResolvedValueOnce(created('replayed'));
      api.creationContext
        .mockResolvedValueOnce(context())
        .mockRejectedValueOnce(new HttpErrorResponse({ status: 401 }))
        .mockResolvedValueOnce(context());
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(0);
      expect(store.pause()).toBe('sign-in');
      await vi.advanceTimersByTimeAsync(30_000);
      expect(store.pause()).toBe('sign-in');
      expect(api.sendCreation).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(30_000);

      await expect(result).resolves.toMatchObject({ kind: 'opened' });
      expect(new Set(sentKeys(api)).size).toBe(1);
    });

    it('holds the entry, sending nothing, while another account is signed in, and resumes for its own account', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValueOnce(NO_ANSWER);
      api.creationContext
        .mockResolvedValueOnce(context())
        .mockResolvedValueOnce(context(true, 'user-hugo'));
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(2_000);
      await expect(result).resolves.toEqual({ kind: 'held' });
      expect(store.held()).toBe(true);
      expect(api.sendCreation).toHaveBeenCalledOnce();
      expect(storage().pendingCreations()).toHaveLength(1);

      api.creationContext.mockResolvedValue(context());
      api.sendCreation.mockResolvedValue(created('replayed'));
      const resumed: CreationResult | null = await setup(api).resume();
      expect(resumed).toMatchObject({ kind: 'opened', logoFailed: true });
      expect(new Set(sentKeys(api)).size).toBe(1);
    });

    it('reads the session again after a Retry-After wait, and sends nothing once another account signed in', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValueOnce(refusal(503, 'upstream.unavailable', null, 10));
      api.creationContext
        .mockResolvedValueOnce(context())
        .mockResolvedValue(context(true, 'user-hugo'));
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(9_999);
      expect(api.creationContext).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(1);

      await expect(result).resolves.toEqual({ kind: 'held' });
      expect(api.creationContext).toHaveBeenCalledTimes(2);
      expect(api.sendCreation).toHaveBeenCalledOnce();
      expect(
        storage()
          .pendingCreations()
          .map((entry: PendingCreation) => entry.sendings),
      ).toEqual([1]);
    });

    it('carries the chosen logo of a resumed entry over to its new key after 404 user.not-synchronized', async () => {
      const api: Fakes = fakes();
      api.sendCreation
        .mockResolvedValueOnce(refusal(404, 'user.not-synchronized', 'refused'))
        .mockResolvedValue(created('recorded'));
      const store: OrganizationCreateStore = setup(api);
      storage().keepPendingCreation(pendingEntry({ withLogo: true }));

      const result: Promise<CreationResult | null> = store.resume();
      await vi.advanceTimersByTimeAsync(1_000);

      await expect(result).resolves.toEqual({
        kind: 'opened',
        destination: '/atelier-nord?onboarding=start',
        logoFailed: true,
        accountId: 'user-camille',
        unresolved: null,
        pendingKey: null,
      });
      expect(api.sendCreation).toHaveBeenCalledTimes(2);
      expect(api.enterCreated).toHaveBeenCalledWith(
        'org-atelier-nord',
        'user-camille',
        null,
        expect.any(AbortSignal),
      );
      expect(storage().lostLogos('user-camille')).toEqual([
        { organizationId: 'org-atelier-nord', name: 'Atelier Nord' },
      ]);
    });

    it('binds the new key after 404 user.not-synchronized to the same account, and holds it for another one', async () => {
      const api: Fakes = fakes();
      api.sendCreation
        .mockResolvedValueOnce(refusal(404, 'user.not-synchronized', 'refused'))
        .mockResolvedValue(created('recorded'));
      api.creationContext
        .mockResolvedValueOnce(context())
        .mockResolvedValueOnce(context(true, 'user-hugo'));
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(1_000);

      await expect(result).resolves.toEqual({ kind: 'held' });
      expect(api.sendCreation).toHaveBeenCalledOnce();
      const kept: PendingCreation[] = storage().pendingCreations();
      expect(kept).toEqual([
        expect.objectContaining({
          accountId: 'user-camille',
          body,
          sendings: 0,
          renewed: true,
        }),
      ]);
      expect(kept[0]?.key).not.toBe(sentKeys(api)[0]);

      api.creationContext.mockResolvedValue(context());
      await expect(setup(api).resume()).resolves.toMatchObject({ kind: 'opened' });
      expect(sentKeys(api)[1]).toBe(kept[0]?.key);
    });

    it('writes no entry and sends nothing when the header sign-out starts during the first session read', async () => {
      const api: Fakes = fakes();
      let read: (value: CreationContext) => void = (): void => undefined;
      api.creationContext.mockReturnValueOnce(
        new Promise<CreationContext>((resolve: (value: CreationContext) => void) => {
          read = resolve;
        }),
      );
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(0);
      const closing: Promise<boolean> = store.signOut();
      read(context());

      await expect(closing).resolves.toBe(true);
      await expect(result).resolves.toEqual({ kind: 'stopped' });
      expect(api.sendCreation).not.toHaveBeenCalled();
      expect(storage().pendingCreations()).toEqual([]);
      expect(storage().creationProof()).toBeNull();
    });

    it('reads the session again, the creation still pending, when the first read of a resume fails, and waits for a sign-in after a 401', async () => {
      const api: Fakes = fakes();
      api.creationContext
        .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }))
        .mockRejectedValueOnce(new HttpErrorResponse({ status: 401 }))
        .mockResolvedValue(context());
      api.sendCreation.mockResolvedValue(created('replayed'));
      const store: OrganizationCreateStore = setup(api);
      storage().keepPendingCreation(pendingEntry());

      const result: Promise<CreationResult | null> = store.resume();
      await vi.advanceTimersByTimeAsync(0);
      expect(store.pause()).toBe('retrying');
      expect(store.creating()).toBe(true);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(api.creationContext).toHaveBeenCalledTimes(2);
      expect(store.pause()).toBe('sign-in');
      expect(store.creating()).toBe(true);
      await vi.advanceTimersByTimeAsync(29_999);
      expect(api.creationContext).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);

      await expect(result).resolves.toMatchObject({ kind: 'opened' });
      expect(sentKeys(api)).toEqual([pendingEntry().key]);
    });

    it('stops reading the session again once the page of a resume whose read fails is left', async () => {
      const api: Fakes = fakes();
      api.creationContext.mockRejectedValue(new HttpErrorResponse({ status: 503 }));
      const store: OrganizationCreateStore = setup(api);
      storage().keepPendingCreation(pendingEntry());

      const result: Promise<CreationResult | null> = store.resume();
      await vi.advanceTimersByTimeAsync(2_000);
      TestBed.resetTestingModule();

      await expect(result).resolves.toEqual({ kind: 'stopped' });
      await vi.advanceTimersByTimeAsync(60_000);
      expect(api.creationContext).toHaveBeenCalledTimes(2);
      expect(api.sendCreation).not.toHaveBeenCalled();
    });

    it('lets another account resume nothing and create its own organization meanwhile', async () => {
      const api: Fakes = fakes();
      api.creationContext.mockResolvedValue(context(true, 'user-hugo'));
      const store: OrganizationCreateStore = setup(api);
      storage().keepPendingCreation(pendingEntry());

      await expect(store.resume()).resolves.toBeNull();
      expect(store.pendingBody('user-hugo')).toBeNull();
      await expect(store.create(draft)).resolves.toMatchObject({ kind: 'opened' });
      expect(sentKeys(api)[0]).not.toBe(pendingEntry().key);
      expect(storage().pendingCreations()).toEqual([pendingEntry()]);
    });

    it('sends nothing while the header sign-out runs, and stops once it closed the session', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValue(NO_ANSWER);
      let close: ((result: StepResult) => void) | undefined;
      api.signOut.mockReturnValue(
        new Promise<StepResult>((resolve) => {
          close = resolve;
        }),
      );
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(0);
      const closing: Promise<boolean> = store.signOut();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(api.sendCreation).toHaveBeenCalledOnce();
      close?.({ ok: true, value: undefined });

      await expect(closing).resolves.toBe(true);
      await expect(result).resolves.toEqual({ kind: 'stopped' });
      expect(api.sendCreation).toHaveBeenCalledOnce();
    });

    it('refuses the header sign-out while a request is on its way', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockReturnValue(new Promise<CreationAnswer>(() => undefined));
      const store: OrganizationCreateStore = setup(api);

      void store.create(draft);
      await vi.advanceTimersByTimeAsync(0);

      await expect(store.signOut()).resolves.toBe(false);
      expect(api.signOut).not.toHaveBeenCalled();
    });

    it('resumes after a failed sign-out', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValueOnce(NO_ANSWER).mockResolvedValueOnce(created('replayed'));
      api.signOut.mockResolvedValue({
        ok: false,
        problem: { status: 503, code: 'upstream.unavailable', remainingAttempts: null },
      });
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(0);
      await expect(store.signOut()).resolves.toBe(false);
      expect(store.signOutFailed()).toBe(true);
      await vi.advanceTimersByTimeAsync(2_000);

      await expect(result).resolves.toMatchObject({ kind: 'opened' });
    });
  });

  describe('a creation kept by the tab', () => {
    it('resumes after a reload with the stored key and body, and reports the logo it no longer has', async () => {
      const api: Fakes = fakes();
      const store: OrganizationCreateStore = setup(api);
      storage().keepPendingCreation(pendingEntry({ withLogo: true }));

      expect(store.pendingBody('user-camille')).toEqual(body);
      await expect(store.resume()).resolves.toEqual({
        kind: 'opened',
        destination: '/atelier-nord?onboarding=start',
        logoFailed: true,
        accountId: 'user-camille',
        unresolved: null,
        pendingKey: null,
      });
      expect(api.sendCreation).toHaveBeenCalledWith(pendingEntry().key, body);
      expect(api.enterCreated).toHaveBeenCalledWith(
        'org-atelier-nord',
        'user-camille',
        null,
        expect.any(AbortSignal),
      );
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('hands back the pending entry of the account a submission reads, sending neither it nor the draft, then resumes it', async () => {
      const api: Fakes = fakes();
      const store: OrganizationCreateStore = setup(api);
      storage().keepPendingCreation(pendingEntry());

      await expect(store.create({ ...draft, name: 'Studio Pivot' })).resolves.toEqual({
        kind: 'pending',
        body,
      });
      expect(api.creationContext).toHaveBeenCalledOnce();
      expect(api.sendCreation).not.toHaveBeenCalled();
      expect(storage().pendingCreations()).toEqual([pendingEntry()]);

      await expect(store.resume()).resolves.toMatchObject({ kind: 'opened' });
      expect(sentKeys(api)).toEqual([pendingEntry().key]);
      expect(api.sendCreation).toHaveBeenCalledWith(pendingEntry().key, body);
    });

    it('waits for the stored Retry-After after a reload', async () => {
      const api: Fakes = fakes();
      const store: OrganizationCreateStore = setup(api);
      storage().keepPendingCreation(pendingEntry({ notBefore: NOW + 10_000 }));

      const result: Promise<CreationResult | null> = store.resume();
      await vi.advanceTimersByTimeAsync(9_999);
      expect(api.sendCreation).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);

      await expect(result).resolves.toMatchObject({ kind: 'opened' });
    });

    it('stops with an unknown outcome once the automatic retry deadline has passed, sending nothing', async () => {
      const api: Fakes = fakes();
      const store: OrganizationCreateStore = setup(api);
      storage().keepPendingCreation(pendingEntry({ submittedAt: NOW - 60 * 60 * 1000 }));

      await expect(store.resume()).resolves.toMatchObject({
        kind: 'uncertain',
        unresolved: { outcome: 'unknown' },
      });
      expect(api.sendCreation).not.toHaveBeenCalled();
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('stops at the deadline rather than wait past it', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValue(refusal(503, 'upstream.unavailable', null, 600));
      const store: OrganizationCreateStore = setup(api);
      storage().keepPendingCreation(pendingEntry({ submittedAt: NOW - 55 * 60 * 1000 }));

      await expect(store.resume()).resolves.toMatchObject({
        kind: 'uncertain',
        unresolved: { outcome: 'unknown' },
      });
      expect(api.sendCreation).toHaveBeenCalledOnce();
    });

    it('leaves an entry whose deadline passed to its account, without a word, when another account signed in meanwhile', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValue(refusal(503, 'upstream.unavailable', null, 600));
      api.creationContext
        .mockResolvedValueOnce(context())
        .mockResolvedValue(context(true, 'user-hugo'));
      const store: OrganizationCreateStore = setup(api);
      storage().keepPendingCreation(pendingEntry({ submittedAt: NOW - 55 * 60 * 1000 }));

      await expect(store.resume()).resolves.toEqual({ kind: 'held' });
      expect(api.creationContext).toHaveBeenCalledTimes(2);
      expect(api.sendCreation).toHaveBeenCalledOnce();
      expect(
        storage()
          .pendingCreations()
          .map((entry: PendingCreation) => [entry.accountId, entry.sendings]),
      ).toEqual([['user-camille', 2]]);

      api.creationContext.mockResolvedValue(context());
      await expect(setup(api).resume()).resolves.toMatchObject({
        kind: 'uncertain',
        unresolved: { outcome: 'unknown' },
      });
      expect(api.sendCreation).toHaveBeenCalledOnce();
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('reads the session again, rather than end an entry whose deadline passed, while it cannot be read', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValue(refusal(503, 'upstream.unavailable', null, 600));
      api.creationContext
        .mockResolvedValueOnce(context())
        .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }))
        .mockResolvedValue(context());
      const store: OrganizationCreateStore = setup(api);
      storage().keepPendingCreation(pendingEntry({ submittedAt: NOW - 55 * 60 * 1000 }));

      const result: Promise<CreationResult | null> = store.resume();
      await vi.advanceTimersByTimeAsync(0);
      expect(store.pause()).toBe('retrying');
      expect(storage().pendingCreations()).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1_999);
      expect(api.creationContext).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);

      await expect(result).resolves.toMatchObject({
        kind: 'uncertain',
        unresolved: { outcome: 'unknown' },
      });
      expect(api.creationContext).toHaveBeenCalledTimes(3);
      expect(api.sendCreation).toHaveBeenCalledOnce();
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('sends nothing when its timer fires late, past the deadline', async () => {
      const api: Fakes = fakes();
      const store: OrganizationCreateStore = setup(api);
      storage().keepPendingCreation(
        pendingEntry({ submittedAt: NOW - 60 * 60 * 1000 + 5_000, notBefore: NOW + 4_000 }),
      );

      const result: Promise<CreationResult | null> = store.resume();
      await vi.advanceTimersByTimeAsync(0);
      vi.setSystemTime(NOW + 10_000);
      await vi.advanceTimersByTimeAsync(4_000);

      await expect(result).resolves.toMatchObject({
        kind: 'uncertain',
        unresolved: { outcome: 'unknown' },
      });
      expect(api.sendCreation).not.toHaveBeenCalled();
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('checks the deadline again after the session read, right before sending', async () => {
      const api: Fakes = fakes();
      api.creationContext.mockImplementation(
        () =>
          new Promise<CreationContext>((resolve: (value: CreationContext) => void) => {
            setTimeout(() => {
              resolve(context());
            }, 6_000);
          }),
      );
      const store: OrganizationCreateStore = setup(api);
      storage().keepPendingCreation(pendingEntry({ submittedAt: NOW - 60 * 60 * 1000 + 5_000 }));

      const result: Promise<CreationResult | null> = store.resume();
      await vi.advanceTimersByTimeAsync(6_000);

      await expect(result).resolves.toMatchObject({
        kind: 'uncertain',
        unresolved: { outcome: 'unknown' },
      });
      expect(api.sendCreation).not.toHaveBeenCalled();
    });

    it('keeps the expired entry of another account until that account opens the page', async () => {
      const api: Fakes = fakes();
      api.creationContext.mockResolvedValue(context(true, 'user-hugo'));
      const store: OrganizationCreateStore = setup(api);
      const expired: PendingCreation = pendingEntry({ submittedAt: NOW - 2 * 60 * 60 * 1000 });
      storage().keepPendingCreation(expired);

      await expect(store.resume()).resolves.toBeNull();
      await expect(store.create(draft)).resolves.toMatchObject({ kind: 'opened' });
      expect(storage().pendingCreations()).toEqual([expired]);

      api.creationContext.mockResolvedValue(context());
      await expect(setup(api).resume()).resolves.toMatchObject({
        kind: 'uncertain',
        unresolved: { outcome: 'unknown' },
      });
      expect(api.sendCreation).toHaveBeenCalledOnce();
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('stops with an unknown outcome when a resent entry has no proven protection', async () => {
      const api: Fakes = fakes();
      const store: OrganizationCreateStore = setup(api);
      storage().keepPendingCreation(pendingEntry({ protectedByReplay: false }));

      await expect(store.resume()).resolves.toMatchObject({
        kind: 'uncertain',
        unresolved: { outcome: 'unknown' },
      });
      expect(api.sendCreation).not.toHaveBeenCalled();
    });

    it('resumes nothing when the tab keeps no creation', async () => {
      const api: Fakes = fakes();

      await expect(setup(api).resume()).resolves.toBeNull();
      expect(api.creationContext).not.toHaveBeenCalled();
    });

    it('writes no entry when the page closes during the first session read', async () => {
      const api: Fakes = fakes();
      let read: (value: CreationContext) => void = (): void => undefined;
      api.creationContext.mockReturnValueOnce(
        new Promise<CreationContext>((resolve: (value: CreationContext) => void) => {
          read = resolve;
        }),
      );
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(0);
      TestBed.resetTestingModule();
      read(context());

      await expect(result).resolves.toEqual({ kind: 'stopped' });
      expect(api.sendCreation).not.toHaveBeenCalled();
      expect(
        Object.keys(sessionStorage).filter((key: string) =>
          key.startsWith('cadenway-pending-creation:'),
        ),
      ).toEqual([]);
      expect(sessionStorage.getItem('cadenway-organization-creation-proof')).toBeNull();
    });

    it('leaves the entry for the next page when the page closes during a pause', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValue(NO_ANSWER);
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(0);
      TestBed.resetTestingModule();

      await expect(result).resolves.toEqual({ kind: 'stopped' });
      expect(api.sendCreation).toHaveBeenCalledOnce();
      expect(
        storage()
          .pendingCreations()
          .map((entry: PendingCreation) => entry.sendings),
      ).toEqual([1]);
    });
  });
  describe('a creation whose outcome stays unresolved', () => {
    it('records the unknown outcome for its account before the pending key goes', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValue(refusal(500, null, null));
      const store: OrganizationCreateStore = setup(api);

      const result: CreationResult = await store.create(draft);
      expect(result).toEqual({
        kind: 'uncertain',
        unresolved: {
          key: sentKeys(api)[0],
          accountId: 'user-camille',
          name: 'Atelier Nord',
          outcome: 'unknown',
        },
      });
      expect(storage().pendingCreations()).toEqual([]);
      expect(storage().creationOutcomes('user-camille')).toEqual([
        {
          key: sentKeys(api)[0],
          accountId: 'user-camille',
          createdAt: NOW,
          name: 'Atelier Nord',
          outcome: 'unknown',
        },
      ]);
      expect(storage().creationOutcomes('user-hugo')).toEqual([]);
    });

    it('keeps the pending key when the unknown outcome cannot be recorded, so the next visit replays it and says it again', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValue(refusal(500, null, null));
      const store: OrganizationCreateStore = setup(api);
      const write: (key: string, value: string) => void =
        Storage.prototype.setItem.bind(sessionStorage);
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(
        (key: string, value: string): void => {
          if (key === 'cadenway-creation-outcomes') {
            throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
          }
          write(key, value);
        },
      );

      try {
        await expect(store.create(draft)).resolves.toMatchObject({ kind: 'uncertain' });
      } finally {
        vi.restoreAllMocks();
      }
      const kept: PendingCreation[] = storage().pendingCreations();
      expect(kept).toHaveLength(1);
      expect(kept[0]?.notBefore).toBe(NOW + 300_000);

      const resumed: Promise<CreationResult | null> = setup(api).resume();
      await vi.advanceTimersByTimeAsync(299_999);
      expect(api.sendCreation).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(1);
      await expect(resumed).resolves.toMatchObject({
        kind: 'uncertain',
        unresolved: { outcome: 'unknown' },
      });
      const keys: string[] = sentKeys(api);
      expect(keys).toHaveLength(2);
      expect(keys[1]).toBe(keys[0]);
      expect(storage().pendingCreations()).toEqual([]);
      expect(storage().creationOutcomes('user-camille')).toHaveLength(1);
    });

    it('keeps the success of a resend answered without Idempotency-Key-Status and records the possible duplicate', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValueOnce(NO_ANSWER).mockResolvedValueOnce(created(null));
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(2_000);

      const duplicate: UnresolvedCreation = {
        key: sentKeys(api)[0] ?? '',
        accountId: 'user-camille',
        name: 'Atelier Nord',
        outcome: 'duplicate',
        organization: atelierNord,
      };
      await expect(result).resolves.toEqual({
        kind: 'opened',
        destination: '/organizations',
        logoFailed: false,
        accountId: 'user-camille',
        unresolved: duplicate,
        pendingKey: null,
      });
      expect(api.enterCreated).toHaveBeenCalledOnce();
      expect(storage().creationOutcomes('user-camille')).toMatchObject([duplicate]);
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('withdraws the switch to the created organization when the page is left first, and keeps its recovery record', async () => {
      const api: Fakes = fakes();
      api.enterCreated.mockImplementation(
        (_id: string, _account: string, _logo: File | null, signal: AbortSignal) =>
          new Promise<never>((_resolve: unknown, reject: (reason: Error) => void) => {
            signal.addEventListener('abort', () => {
              reject(new Error('The handover was withdrawn.'));
            });
          }),
      );
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(0);
      expect(api.enterCreated).toHaveBeenCalledWith(
        atelierNord.id,
        'user-camille',
        draft.logo,
        expect.any(AbortSignal),
      );
      TestBed.resetTestingModule();

      await expect(result).resolves.toEqual({ kind: 'stopped' });
      expect(sessionStorage.getItem('cadenway-created-organization:user-camille')).not.toBeNull();
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('keeps the entry, never proven honoured, of a possible duplicate whose warning cannot be recorded, so the next visit ends it unknown', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValueOnce(NO_ANSWER).mockResolvedValueOnce(created(null));
      const store: OrganizationCreateStore = setup(api);
      const write: (key: string, value: string) => void =
        Storage.prototype.setItem.bind(sessionStorage);
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(
        (key: string, value: string): void => {
          if (key === 'cadenway-creation-outcomes') {
            throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
          }
          write(key, value);
        },
      );

      try {
        const result: Promise<CreationResult> = store.create(draft);
        await vi.advanceTimersByTimeAsync(2_000);
        await expect(result).resolves.toMatchObject({
          kind: 'opened',
          destination: '/organizations',
          unresolved: { outcome: 'duplicate' },
        });
      } finally {
        vi.restoreAllMocks();
      }
      expect(api.enterCreated).toHaveBeenCalledOnce();
      expect(
        storage()
          .pendingCreations()
          .map((entry: PendingCreation) => [entry.key, entry.protectedByReplay]),
      ).toEqual([[sentKeys(api)[0], false]]);

      await expect(setup(api).resume()).resolves.toMatchObject({
        kind: 'uncertain',
        unresolved: { key: sentKeys(api)[0], outcome: 'unknown' },
      });
      expect(api.sendCreation).toHaveBeenCalledTimes(2);
      expect(storage().pendingCreations()).toEqual([]);
      expect(storage().creationOutcomes('user-camille')).toMatchObject([
        { key: sentKeys(api)[0], outcome: 'unknown' },
      ]);
    });

    it('never resends a key the gateway did not honour when its organization cannot be recorded: its duplicate record settles it', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValueOnce(NO_ANSWER).mockResolvedValueOnce(created(null));
      api.enterCreated.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
      const store: OrganizationCreateStore = setup(api);
      const write: (key: string, value: string) => void =
        Storage.prototype.setItem.bind(sessionStorage);
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(
        (key: string, value: string): void => {
          if (key === 'cadenway-created-organization:user-camille') {
            throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
          }
          write(key, value);
        },
      );

      try {
        const result: Promise<CreationResult> = store.create(draft);
        await vi.advanceTimersByTimeAsync(2_000);
        await expect(result).resolves.toMatchObject({ kind: 'created-not-opened' });
      } finally {
        vi.restoreAllMocks();
      }
      expect(storage().creationOutcomes('user-camille')).toMatchObject([
        { key: sentKeys(api)[0], outcome: 'duplicate' },
      ]);
      expect(storage().pendingCreations()).toEqual([]);

      await expect(setup(api).resume()).resolves.toBeNull();
      expect(api.sendCreation).toHaveBeenCalledTimes(2);
    });

    it('keeps the key of an account whose creation is pending while another account signs out, and resumes it', async () => {
      const api: Fakes = fakes();
      setup(api);
      storage().keepPendingCreation(pendingEntry());
      storage().keepPendingCreation(
        pendingEntry({ key: '019afb2c-4d1e-7a3b-8c5d-6e7f8a9b0c2e', accountId: 'user-hugo' }),
      );

      storage().settleSignedOutCreations('user-hugo');

      expect(storage().pendingCreations()).toEqual([pendingEntry()]);
      await expect(setup(api).resume()).resolves.toMatchObject({ kind: 'opened' });
      expect(sentKeys(api)).toEqual([pendingEntry().key]);
    });

    it('follows its pause in memory when the tab cannot store it, and a page opened later waits five minutes from the sending', async () => {
      for (const reload of [false, true]) {
        sessionStorage.clear();
        const start: number = Date.now();
        const api: Fakes = fakes();
        api.sendCreation.mockResolvedValueOnce(NO_ANSWER).mockResolvedValue(created('replayed'));
        const store: OrganizationCreateStore = setup(api);
        const write: (key: string, value: string) => void =
          Storage.prototype.setItem.bind(sessionStorage);
        let writes: number = 0;
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(
          (key: string, value: string): void => {
            if (key.startsWith('cadenway-pending-creation:')) {
              writes += 1;
              if (writes === 2 || writes === 3) {
                throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
              }
            }
            write(key, value);
          },
        );

        try {
          const result: Promise<CreationResult> = store.create(draft);
          await vi.advanceTimersByTimeAsync(0);
          expect(storage().pendingCreations()[0]?.notBefore, String(reload)).toBe(start + 300_000);
          if (reload) {
            TestBed.resetTestingModule();
            await expect(result).resolves.toEqual({ kind: 'stopped' });
            const resumed: Promise<CreationResult | null> = setup(api).resume();
            await vi.advanceTimersByTimeAsync(299_999);
            expect(api.sendCreation).toHaveBeenCalledOnce();
            await vi.advanceTimersByTimeAsync(1);
            await expect(resumed).resolves.toMatchObject({ kind: 'opened' });
          } else {
            await vi.advanceTimersByTimeAsync(1_999);
            expect(api.sendCreation).toHaveBeenCalledOnce();
            await vi.advanceTimersByTimeAsync(1);
            await expect(result).resolves.toMatchObject({ kind: 'opened' });
          }
        } finally {
          vi.restoreAllMocks();
        }
        expect(sentKeys(api), String(reload)).toEqual([sentKeys(api)[0], sentKeys(api)[0]]);
      }
    });

    it('ends a creation unknown, never sent again, when the tab cannot store a pause longer than the stored fallback', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValue(refusal(503, 'upstream.unavailable', null, 600));
      const store: OrganizationCreateStore = setup(api);
      const write: (key: string, value: string) => void =
        Storage.prototype.setItem.bind(sessionStorage);
      let writes: number = 0;
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(
        (key: string, value: string): void => {
          if (key.startsWith('cadenway-pending-creation:')) {
            writes += 1;
            if (writes > 1) {
              throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
            }
          }
          write(key, value);
        },
      );

      try {
        await expect(store.create(draft)).resolves.toMatchObject({
          kind: 'uncertain',
          unresolved: { outcome: 'unknown' },
        });
      } finally {
        vi.restoreAllMocks();
      }
      expect(writes).toBe(3);
      expect(api.sendCreation).toHaveBeenCalledOnce();
      expect(storage().pendingCreations()).toEqual([]);
      expect(storage().creationOutcomes('user-camille')).toMatchObject([{ outcome: 'unknown' }]);
      await vi.advanceTimersByTimeAsync(600_000);
      expect(api.sendCreation).toHaveBeenCalledOnce();
    });

    it('keeps the entry when neither its longer pause nor its unknown outcome can be stored, and a reload resends the same key no earlier than five minutes after the sending', async () => {
      const api: Fakes = fakes();
      api.sendCreation
        .mockResolvedValueOnce(refusal(503, 'upstream.unavailable', null, 600))
        .mockResolvedValue(created('replayed'));
      const store: OrganizationCreateStore = setup(api);
      const write: (key: string, value: string) => void =
        Storage.prototype.setItem.bind(sessionStorage);
      let writes: number = 0;
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(
        (key: string, value: string): void => {
          if (key.startsWith('cadenway-pending-creation:')) writes += 1;
          if (
            (key.startsWith('cadenway-pending-creation:') && writes > 1) ||
            key === 'cadenway-creation-outcomes'
          ) {
            throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
          }
          write(key, value);
        },
      );

      try {
        const result: Promise<CreationResult> = store.create(draft);
        await vi.advanceTimersByTimeAsync(0);
        TestBed.resetTestingModule();
        await expect(result).resolves.toEqual({ kind: 'stopped' });
      } finally {
        vi.restoreAllMocks();
      }
      expect(storage().creationOutcomes('user-camille')).toEqual([]);
      expect(storage().pendingCreations()).toMatchObject([
        { key: sentKeys(api)[0], notBefore: NOW + 300_000 },
      ]);

      const resumed: Promise<CreationResult | null> = setup(api).resume();
      await vi.advanceTimersByTimeAsync(299_999);
      expect(api.sendCreation).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(1);
      await expect(resumed).resolves.toMatchObject({ kind: 'opened' });
      expect(sentKeys(api)).toEqual([sentKeys(api)[0], sentKeys(api)[0]]);
    });

    it('follows in memory a longer pause it cannot store with its outcome, keeping the entry, then resends the same key', async () => {
      const api: Fakes = fakes();
      api.sendCreation
        .mockResolvedValueOnce(refusal(503, 'upstream.unavailable', null, 600))
        .mockResolvedValue(created('replayed'));
      const store: OrganizationCreateStore = setup(api);
      const write: (key: string, value: string) => void =
        Storage.prototype.setItem.bind(sessionStorage);
      let writes: number = 0;
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(
        (key: string, value: string): void => {
          if (key.startsWith('cadenway-pending-creation:')) writes += 1;
          if (
            (key.startsWith('cadenway-pending-creation:') && writes > 1) ||
            key === 'cadenway-creation-outcomes'
          ) {
            throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
          }
          write(key, value);
        },
      );

      const result: Promise<CreationResult> = store.create(draft);
      try {
        await vi.advanceTimersByTimeAsync(0);
        expect(storage().creationOutcomes('user-camille')).toEqual([]);
        expect(storage().pendingCreations()).toHaveLength(1);
      } finally {
        vi.restoreAllMocks();
      }
      await vi.advanceTimersByTimeAsync(599_999);
      expect(api.sendCreation).toHaveBeenCalledOnce();
      await vi.advanceTimersByTimeAsync(1);
      await expect(result).resolves.toMatchObject({ kind: 'opened' });
      expect(sentKeys(api)).toEqual([sentKeys(api)[0], sentKeys(api)[0]]);
    });

    it('settles, never sent again after a reload, an entry it could not remove once its unknown outcome got stored, and leaves another account entry as it was', async () => {
      const hugo: PendingCreation = pendingEntry({
        key: '019afb2c-4d1e-7a3b-8c5d-6e7f8a9b0c2e',
        accountId: 'user-hugo',
      });
      storage().keepPendingCreation(hugo);
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValue(refusal(503, 'upstream.unavailable', null, 600));
      const store: OrganizationCreateStore = setup(api);
      const write: (key: string, value: string) => void =
        Storage.prototype.setItem.bind(sessionStorage);
      const remove: (key: string) => void = Storage.prototype.removeItem.bind(sessionStorage);
      let writes: number = 0;
      let outcomeWrites: number = 0;
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(
        (key: string, value: string): void => {
          if (key.startsWith('cadenway-pending-creation:')) writes += 1;
          if (key === 'cadenway-creation-outcomes') outcomeWrites += 1;
          if (
            (key.startsWith('cadenway-pending-creation:') && writes > 1) ||
            (key === 'cadenway-creation-outcomes' && outcomeWrites === 1)
          ) {
            throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
          }
          write(key, value);
        },
      );
      vi.spyOn(Storage.prototype, 'removeItem').mockImplementation((key: string): void => {
        if (key.startsWith('cadenway-pending-creation:')) {
          throw new DOMException('The storage is unavailable.', 'SecurityError');
        }
        remove(key);
      });

      try {
        await expect(store.create(draft)).resolves.toMatchObject({
          kind: 'uncertain',
          unresolved: { outcome: 'unknown', accountId: 'user-camille' },
        });
        expect(
          sessionStorage.getItem(`cadenway-pending-creation:${sentKeys(api)[0]}`),
        ).not.toBeNull();
      } finally {
        vi.restoreAllMocks();
      }
      expect(outcomeWrites).toBe(2);
      expect(storage().creationOutcomes('user-camille')).toMatchObject([
        { key: sentKeys(api)[0], outcome: 'unknown' },
      ]);

      await vi.advanceTimersByTimeAsync(60_000);
      await expect(setup(api).resume()).resolves.toBeNull();
      expect(api.sendCreation).toHaveBeenCalledOnce();
      expect(sessionStorage.getItem(`cadenway-pending-creation:${sentKeys(api)[0]}`)).toBeNull();
      expect(storage().pendingCreations()).toEqual([hugo]);
    });

    it('never sends an entry its admission finds settled by an outcome record', async () => {
      const api: Fakes = fakes();
      const store: OrganizationCreateStore = setup(api);
      const entry: PendingCreation = pendingEntry();
      storage().keepPendingCreation(entry);
      storage().keepCreationOutcome({
        key: entry.key,
        accountId: 'user-camille',
        name: 'Atelier Nord',
        outcome: 'unknown',
      });

      await expect(store.resume()).resolves.toBeNull();
      expect(api.sendCreation).not.toHaveBeenCalled();
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('ends, without sending it again, an entry whose outcome got recorded during its wait', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValue(NO_ANSWER);
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(0);
      storage().keepCreationOutcome({
        key: sentKeys(api)[0] ?? '',
        accountId: 'user-camille',
        name: 'Atelier Nord',
        outcome: 'unknown',
      });
      await vi.advanceTimersByTimeAsync(2_000);

      await expect(result).resolves.toMatchObject({
        kind: 'uncertain',
        unresolved: { key: sentKeys(api)[0], outcome: 'unknown' },
      });
      expect(api.sendCreation).toHaveBeenCalledOnce();
      expect(storage().pendingCreations()).toEqual([]);
    });

    it('records the unknown outcome on its second attempt, then removes the entry', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValue(refusal(503, 'upstream.unavailable', null, 600));
      const store: OrganizationCreateStore = setup(api);
      const write: (key: string, value: string) => void =
        Storage.prototype.setItem.bind(sessionStorage);
      let writes: number = 0;
      let outcomeWrites: number = 0;
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(
        (key: string, value: string): void => {
          if (key.startsWith('cadenway-pending-creation:')) writes += 1;
          if (key === 'cadenway-creation-outcomes') outcomeWrites += 1;
          if (
            (key.startsWith('cadenway-pending-creation:') && writes > 1) ||
            (key === 'cadenway-creation-outcomes' && outcomeWrites === 1)
          ) {
            throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
          }
          write(key, value);
        },
      );

      try {
        await expect(store.create(draft)).resolves.toMatchObject({ kind: 'uncertain' });
      } finally {
        vi.restoreAllMocks();
      }
      expect(outcomeWrites).toBe(2);
      expect(storage().pendingCreations()).toEqual([]);
      expect(storage().creationOutcomes('user-camille')).toMatchObject([{ outcome: 'unknown' }]);
    });

    it('stores a pause longer than the fallback on the second attempt and waits it', async () => {
      const api: Fakes = fakes();
      api.sendCreation
        .mockResolvedValueOnce(refusal(503, 'upstream.unavailable', null, 600))
        .mockResolvedValue(created('replayed'));
      const store: OrganizationCreateStore = setup(api);
      const write: (key: string, value: string) => void =
        Storage.prototype.setItem.bind(sessionStorage);
      let writes: number = 0;
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(
        (key: string, value: string): void => {
          if (key.startsWith('cadenway-pending-creation:')) {
            writes += 1;
            if (writes === 2) {
              throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
            }
          }
          write(key, value);
        },
      );

      try {
        const result: Promise<CreationResult> = store.create(draft);
        await vi.advanceTimersByTimeAsync(0);
        expect(storage().pendingCreations()[0]?.notBefore).toBe(NOW + 600_000);
        await vi.advanceTimersByTimeAsync(600_000);
        await expect(result).resolves.toMatchObject({ kind: 'opened' });
      } finally {
        vi.restoreAllMocks();
      }
      expect(api.sendCreation).toHaveBeenCalledTimes(2);
    });

    it('keeps the new key after 404 user.not-synchronized in the tab during its wait', async () => {
      const api: Fakes = fakes();
      api.sendCreation
        .mockResolvedValueOnce(refusal(404, 'user.not-synchronized', 'refused'))
        .mockResolvedValueOnce(created('recorded'));
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(0);
      const kept: PendingCreation[] = storage().pendingCreations();
      expect(kept.map((entry: PendingCreation) => [entry.sendings, entry.renewed])).toEqual([
        [0, true],
      ]);
      expect(kept[0]?.key).not.toBe(sentKeys(api)[0]);
      await vi.advanceTimersByTimeAsync(1_000);

      await expect(result).resolves.toMatchObject({ kind: 'opened' });
      expect(sentKeys(api)[1]).toBe(kept[0]?.key);
    });

    it('sends the renewed key only once the refused entry is gone', async () => {
      const api: Fakes = fakes();
      const left: (string | null)[] = [];
      api.sendCreation
        .mockResolvedValueOnce(refusal(404, 'user.not-synchronized', 'refused'))
        .mockImplementationOnce((): Promise<CreationAnswer> => {
          left.push(sessionStorage.getItem(`cadenway-pending-creation:${sentKeys(api)[0]}`));
          return Promise.resolve(created('recorded'));
        });
      const store: OrganizationCreateStore = setup(api);

      const result: Promise<CreationResult> = store.create(draft);
      await vi.advanceTimersByTimeAsync(1_000);

      await expect(result).resolves.toMatchObject({ kind: 'opened' });
      expect(left).toEqual([null]);
    });

    it('never sends the renewed key while the refused entry cannot be removed: the creation ends unsaved', async () => {
      const api: Fakes = fakes();
      api.sendCreation.mockResolvedValue(refusal(404, 'user.not-synchronized', 'refused'));
      const store: OrganizationCreateStore = setup(api);
      const remove: (key: string) => void = Storage.prototype.removeItem.bind(sessionStorage);
      vi.spyOn(Storage.prototype, 'removeItem').mockImplementation((key: string): void => {
        if (key.startsWith('cadenway-pending-creation:')) {
          throw new DOMException('The storage is unavailable.', 'SecurityError');
        }
        remove(key);
      });

      try {
        const result: Promise<CreationResult> = store.create(draft);
        await vi.advanceTimersByTimeAsync(1_000);
        await expect(result).resolves.toEqual({ kind: 'unsaved' });
      } finally {
        vi.restoreAllMocks();
      }
      expect(api.sendCreation).toHaveBeenCalledOnce();
    });
  });
});
