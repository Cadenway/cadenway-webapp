import { ApplicationRef, signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import { type MemberStatusMessageChange, RealtimeConnection } from '@core/realtime';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
  type WorkspaceOrganization,
} from '@features/workspace/ports/workspace-context';

import { MembersApi } from '../../data-access/services/members-api/members-api.service';
import type {
  ColleagueStatusFence,
  MemberStatusRead,
} from '../../models/colleague-status/colleague-status.interface';
import {
  ColleagueStatusStore,
  type ColleagueStatusStoreInstance,
  mergeStatus,
} from './colleague-status.store';
import { COLLEAGUE_STATUS_RETRY_DELAYS_MS } from './colleague-status-retry-delays.token';

/**
 * Constant RETRY_DELAYS
 *
 * @description
 * Short waits between the reads of a member behind its notice, in milliseconds.
 *
 * @type {readonly [number, number, number]}
 */
const RETRY_DELAYS: readonly [number, number, number] = [10, 20, 30];

/**
 * Constant ATELIER_NORD
 *
 * @description
 * The organization of the workspace.
 *
 * @type {WorkspaceOrganization}
 */
const ATELIER_NORD: WorkspaceOrganization = {
  id: 'o1',
  slug: 'atelier-nord',
  name: 'Atelier Nord',
  initials: 'AN',
  role: 'member',
  plan: 'team',
};

/**
 * Constant STUDIO
 *
 * @description
 * Another organization of the same person.
 *
 * @type {WorkspaceOrganization}
 */
const STUDIO: WorkspaceOrganization = { ...ATELIER_NORD, id: 'o2', slug: 'studio', name: 'Studio' };

/**
 * Function said
 *
 * @description
 * A member read carrying a status message.
 *
 * @param {string} text - The text.
 * @param {number} version - Its version.
 * @param {string} [memberId] - The membership, Inès Robert's by default.
 * @param {number | null} [clearsAt] - The expiry instant.
 * @returns {MemberStatusRead} The read.
 */
function said(
  text: string,
  version: number,
  memberId: string = 'ir',
  clearsAt: number | null = null,
): MemberStatusRead {
  return { memberId, status: { message: { icon: 'users', text, clearsAt }, version } };
}

/**
 * Interface Deferred
 *
 * @description
 * A promise settled by the test.
 */
interface Deferred {
  // #region Properties
  /**
   * Property promise
   *
   * @description
   * The pending promise.
   *
   * @type {Promise<MemberStatusRead | null>}
   * @readonly
   */
  readonly promise: Promise<MemberStatusRead | null>;

  /**
   * Property resolve
   *
   * @description
   * Settles it with a read, or null for `404 member.not-found`.
   *
   * @type {(value: MemberStatusRead | null) => void}
   * @readonly
   */
  readonly resolve: (value: MemberStatusRead | null) => void;
  // #endregion
}

/**
 * Function deferred
 *
 * @description
 * Creates a member read the test answers.
 *
 * @returns {Deferred} The pending read.
 */
function deferred(): Deferred {
  let resolve: (value: MemberStatusRead | null) => void = (): void => undefined;
  const promise: Promise<MemberStatusRead | null> = new Promise<MemberStatusRead | null>(
    (done: (value: MemberStatusRead | null) => void): void => {
      resolve = done;
    },
  );
  return { promise, resolve };
}

/**
 * Interface Harness
 *
 * @description
 * The store under test and its fakes.
 */
interface Harness {
  // #region Properties
  /**
   * Property store
   *
   * @description
   * The store.
   *
   * @type {ColleagueStatusStoreInstance}
   * @readonly
   */
  readonly store: ColleagueStatusStoreInstance;

  /**
   * Property status
   *
   * @description
   * Fake of `MembersApi.status`.
   *
   * @type {Mock}
   * @readonly
   */
  readonly status: Mock;

  /**
   * Property notices
   *
   * @description
   * The fake `member.status-message-changed.v1` stream.
   *
   * @type {Subject<MemberStatusMessageChange>}
   * @readonly
   */
  readonly notices: Subject<MemberStatusMessageChange>;

  /**
   * Property organization
   *
   * @description
   * The workspace organization, switchable.
   *
   * @type {WritableSignal<WorkspaceOrganization>}
   * @readonly
   */
  readonly organization: WritableSignal<WorkspaceOrganization>;
  // #endregion
}

/**
 * Function setup
 *
 * @description
 * Creates the store showing Inès Robert and Théo Bernard.
 *
 * @param {Mock} [status] - Fake of the member read.
 * @returns {Promise<Harness>} The store and its fakes.
 */
async function setup(
  status: Mock = vi.fn(() => new Promise<never>(() => undefined)),
): Promise<Harness> {
  const notices: Subject<MemberStatusMessageChange> = new Subject<MemberStatusMessageChange>();
  const organization: WritableSignal<WorkspaceOrganization> = signal(ATELIER_NORD);
  const workspace: Pick<WorkspaceContextPort, 'organization'> = { organization };
  TestBed.configureTestingModule({
    providers: [
      ColleagueStatusStore,
      { provide: COLLEAGUE_STATUS_RETRY_DELAYS_MS, useValue: RETRY_DELAYS },
      { provide: MembersApi, useValue: { status } },
      { provide: RealtimeConnection, useValue: { memberStatusMessageChanges: notices } },
      { provide: WORKSPACE_CONTEXT, useValue: workspace },
    ],
  });
  const store: ColleagueStatusStoreInstance = TestBed.inject(ColleagueStatusStore);
  store.show(['ir', 'tb']);
  await settle();
  return { store, status, notices, organization };
}

/**
 * Function settle
 *
 * @description
 * Runs the effects and lets the reads settle.
 *
 * @returns {Promise<void>} Resolves once stable.
 */
async function settle(): Promise<void> {
  TestBed.tick();
  await TestBed.inject(ApplicationRef).whenStable();
  await Promise.resolve();
  TestBed.tick();
}

/**
 * Function textOf
 *
 * @description
 * The text shown for a member, or null.
 *
 * @param {ColleagueStatusStoreInstance} store - The store.
 * @param {string} [memberId] - The membership, Inès Robert's by default.
 * @returns {string | null} The text.
 */
function textOf(store: ColleagueStatusStoreInstance, memberId: string = 'ir'): string | null {
  return store.messages().get(memberId)?.text ?? null;
}

describe('mergeStatus', () => {
  it('replaces the held status with an equal or greater version only', () => {
    const held: MemberStatusRead = said('In a meeting', 3);

    expect(mergeStatus(held.status ?? undefined, said('Commuting', 4).status)).toEqual(
      said('Commuting', 4).status,
    );
    expect(mergeStatus(held.status ?? undefined, said('Commuting', 3).status)).toEqual(
      said('Commuting', 3).status,
    );
    expect(mergeStatus(held.status ?? undefined, said('Commuting', 2).status)).toBe(held.status);
  });

  it('never lets an answer without the fields overwrite the status held', () => {
    const held: MemberStatusRead = said('In a meeting', 3);

    expect(mergeStatus(held.status ?? undefined, null)).toBe(held.status);
    expect(mergeStatus(undefined, null)).toBeUndefined();
  });
});

describe('ColleagueStatusStore', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('never lets a lower version replace a higher one, whatever the order', async () => {
    const { store }: Harness = await setup();
    const fence: ColleagueStatusFence = store.fence();

    store.merge(fence, [said('Commuting', 4)]);
    store.merge(fence, [said('In a meeting', 3)]);
    expect(textOf(store)).toBe('Commuting');
    store.merge(fence, [said('Focusing', 4)]);

    expect(textOf(store)).toBe('Focusing');
  });

  it('keeps the message held when a member answer carries no status fields', async () => {
    const { store }: Harness = await setup();
    const fence: ColleagueStatusFence = store.fence();
    store.merge(fence, [said('In a meeting', 3)]);

    store.merge(fence, [{ memberId: 'ir', status: null }]);
    expect(textOf(store)).toBe('In a meeting');
    store.merge(fence, [said('Commuting', 2)]);
    expect(textOf(store)).toBe('In a meeting');
    store.merge(fence, [{ memberId: 'tb', status: null }]);

    expect(textOf(store, 'tb')).toBeNull();
  });

  it('still reads a member behind its notice after an answer without the fields', async () => {
    const status: Mock = vi.fn(() => Promise.resolve(said('Commuting', 4)));
    const { store, notices }: Harness = await setup(status);
    const fence: ColleagueStatusFence = store.fence();
    const pending: Deferred = deferred();
    status.mockReturnValueOnce(pending.promise);

    notices.next({ memberId: 'ir', version: 4 });
    store.merge(fence, [{ memberId: 'ir', status: null }]);
    pending.resolve(said('Commuting', 4));
    await settle();

    expect(textOf(store)).toBe('Commuting');
  });

  it('reads a shown member for a newer notice, once for a repeated one', async () => {
    const status: Mock = vi.fn(() => Promise.resolve(said('Commuting', 4)));
    const { store, notices }: Harness = await setup(status);
    store.merge(store.fence(), [said('In a meeting', 3)]);

    notices.next({ memberId: 'ir', version: 3 });
    notices.next({ memberId: 'ir', version: 4 });
    await settle();
    notices.next({ memberId: 'ir', version: 4 });
    await settle();

    expect(status).toHaveBeenCalledOnce();
    expect(textOf(store)).toBe('Commuting');
  });

  it('remembers a notice for a member not shown and reads them once a page shows them behind', async () => {
    const status: Mock = vi.fn(() => Promise.resolve(said('On holiday', 4, 'lp')));
    const { store, notices }: Harness = await setup(status);
    const fence: ColleagueStatusFence = store.fence();

    notices.next({ memberId: 'lp', version: 4 });
    await settle();
    expect(status).not.toHaveBeenCalled();
    store.show(['ir', 'tb', 'lp']);
    store.merge(fence, [said('Lunch', 3, 'lp')]);
    await settle();

    expect(status).toHaveBeenCalledExactlyOnceWith('lp');
    expect(textOf(store, 'lp')).toBe('On holiday');
  });

  it('reads once more for a notice that arrives during a read answered behind it', async () => {
    const first: Deferred = deferred();
    const second: Deferred = deferred();
    const status: Mock = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const { store, notices }: Harness = await setup(status);

    notices.next({ memberId: 'ir', version: 4 });
    notices.next({ memberId: 'ir', version: 5 });
    first.resolve(said('Commuting', 4));
    await settle();
    second.resolve(said('Focusing', 5));
    await settle();

    expect(status).toHaveBeenCalledTimes(2);
    expect(textOf(store)).toBe('Focusing');
  });

  it('tries a read behind its notice again after each wait, then stops at the bound', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const status: Mock = vi.fn(() => Promise.resolve(said('In a meeting', 3)));
    const { store, notices }: Harness = await setup(status);

    notices.next({ memberId: 'ir', version: 4 });
    await vi.advanceTimersByTimeAsync(0);
    expect(status).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS[0]);
    expect(status).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS[1]);
    expect(status).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS[2]);
    expect(status).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(status).toHaveBeenCalledTimes(4);
    expect(textOf(store)).toBe('In a meeting');
  });

  it('tries a failed read again and shows what the retry answers', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const status: Mock = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(said('Commuting', 4));
    const { store, notices }: Harness = await setup(status);
    store.merge(store.fence(), [said('In a meeting', 3)]);

    notices.next({ memberId: 'ir', version: 4 });
    await vi.advanceTimersByTimeAsync(0);
    expect(textOf(store)).toBe('In a meeting');
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS[0]);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(status).toHaveBeenCalledTimes(2);
    expect(textOf(store)).toBe('Commuting');
  });

  it('reads again after an answer below the notice until the noticed version comes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const status: Mock = vi
      .fn()
      .mockResolvedValueOnce(said('In a meeting', 3))
      .mockResolvedValueOnce(said('In a meeting', 3))
      .mockResolvedValue(said('Commuting', 4));
    const { store, notices }: Harness = await setup(status);

    notices.next({ memberId: 'ir', version: 4 });
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS[0] + RETRY_DELAYS[1]);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(status).toHaveBeenCalledTimes(3);
    expect(textOf(store)).toBe('Commuting');
  });

  it('stops trying again once the member leaves the view', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const status: Mock = vi.fn(() => Promise.reject(new Error('offline')));
    const { store, notices }: Harness = await setup(status);

    notices.next({ memberId: 'ir', version: 4 });
    await vi.advanceTimersByTimeAsync(0);
    store.show(['tb']);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(status).toHaveBeenCalledOnce();
  });

  it('stops trying again once the organization changes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const status: Mock = vi.fn(() => Promise.reject(new Error('offline')));
    const { notices, organization }: Harness = await setup(status);

    notices.next({ memberId: 'ir', version: 4 });
    await vi.advanceTimersByTimeAsync(0);
    organization.set(STUDIO);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(status).toHaveBeenCalledOnce();
  });

  it('follows a notice of the next organization while a read of the previous one is pending', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const pending: Deferred = deferred();
    const status: Mock = vi
      .fn()
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValue(said('Studio day', 2));
    const { store, notices, organization }: Harness = await setup(status);

    notices.next({ memberId: 'ir', version: 4 });
    await vi.advanceTimersByTimeAsync(0);
    organization.set(STUDIO);
    TestBed.tick();
    notices.next({ memberId: 'ir', version: 2 });
    await vi.advanceTimersByTimeAsync(0);
    pending.resolve(said('Commuting', 4));
    await vi.advanceTimersByTimeAsync(60_000);

    expect(status).toHaveBeenCalledTimes(2);
    expect(textOf(store)).toBe('Studio day');
  });

  it('follows a notice of the next organization while the previous one waits to read again', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const status: Mock = vi
      .fn()
      .mockResolvedValueOnce(said('In a meeting', 3))
      .mockResolvedValue(said('Studio day', 2));
    const { store, notices, organization }: Harness = await setup(status);

    notices.next({ memberId: 'ir', version: 4 });
    await vi.advanceTimersByTimeAsync(0);
    organization.set(STUDIO);
    TestBed.tick();
    notices.next({ memberId: 'ir', version: 2 });
    await vi.advanceTimersByTimeAsync(60_000);

    expect(status).toHaveBeenCalledTimes(2);
    expect(textOf(store)).toBe('Studio day');
  });

  it('reads at once for a newer notice during the waits and starts them over', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const status: Mock = vi
      .fn()
      .mockResolvedValueOnce(said('In a meeting', 3))
      .mockResolvedValue(said('Focusing', 5));
    const { store, notices }: Harness = await setup(status);

    notices.next({ memberId: 'ir', version: 4 });
    await vi.advanceTimersByTimeAsync(0);
    notices.next({ memberId: 'ir', version: 5 });
    await vi.advanceTimersByTimeAsync(0);

    expect(status).toHaveBeenCalledTimes(2);
    expect(textOf(store)).toBe('Focusing');
  });

  it('leaves a tombstone on 404 so a late, older answer cannot bring the member back', async () => {
    const status: Mock = vi.fn(() => Promise.resolve(null));
    const { store, notices }: Harness = await setup(status);
    const fence: ColleagueStatusFence = store.fence();
    store.merge(fence, [said('In a meeting', 3)]);

    notices.next({ memberId: 'ir', version: 4 });
    await settle();
    store.merge(fence, [said('In a meeting', 3)]);
    notices.next({ memberId: 'ir', version: 5 });
    await settle();

    expect(textOf(store)).toBeNull();
    expect(store.removed().has('ir')).toBe(true);
    expect(status).toHaveBeenCalledOnce();
  });

  it('drops a read answered after an organization switch', async () => {
    const pending: Deferred = deferred();
    const status: Mock = vi.fn(() => pending.promise);
    const { store, notices, organization }: Harness = await setup(status);
    const before: ColleagueStatusFence = store.fence();

    notices.next({ memberId: 'ir', version: 4 });
    organization.set(STUDIO);
    await settle();
    pending.resolve(said('Commuting', 4));
    await settle();
    store.merge(before, [said('Commuting', 4, 'tb')]);

    expect(textOf(store)).toBeNull();
    expect(textOf(store, 'tb')).toBeNull();
    store.merge(store.fence(), [said('Studio day', 1, 'tb')]);
    expect(textOf(store, 'tb')).toBe('Studio day');
  });

  it('hides a message at its clearsAt without a request', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(new Date('2026-11-24T09:00:00Z'));
    const status: Mock = vi.fn();
    const { store }: Harness = await setup(status);
    store.merge(store.fence(), [
      said('In a meeting', 3, 'ir', Date.parse('2026-11-24T10:00:00Z')),
      said('Expired', 2, 'tb', Date.parse('2026-11-24T08:00:00Z')),
    ]);
    expect(textOf(store)).toBe('In a meeting');
    expect(textOf(store, 'tb')).toBeNull();

    await vi.advanceTimersByTimeAsync(60 * 60 * 1000);

    expect(textOf(store)).toBeNull();
    expect(status).not.toHaveBeenCalled();
  });
});
