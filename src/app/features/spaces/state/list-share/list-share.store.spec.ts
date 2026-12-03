import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type Member, MembersService } from '@cadenway/api-client';
import { CwToastService } from '@cadenway/ui/components/toast';
import { type Observable, of, Subject } from 'rxjs';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { type MemberStatusMessageChange, RealtimeConnection } from '@core/realtime';
import {
  ColleagueStatusStore,
  type MemberStatusRead,
} from '@features/organization/colleague-status';
import { WORKSPACE_CONTEXT } from '@features/workspace/ports/workspace-context';

import { ListAccessApi } from '../../data-access/services/list-access-api/list-access-api.service';
import type {
  ListAccess,
  ShareDirectoryEntry,
  SharePerson,
  ShareWrite,
} from '../../models/list-share/list-share.interface';
import type { TaskList } from '../../models/task-list/task-list.interface';
import { ListPageStore } from '../list-page/list-page.store';
import { ListShareStore, type ListShareStoreInstance, type ShareTarget } from './list-share.store';

/**
 * Constant sprint14
 *
 * @description
 * The mockup's `Sprint 14`, as the list page holds it.
 *
 * @type {TaskList}
 */
const sprint14: TaskList = {
  id: 'l-sprint14',
  spaceId: 'sp-product',
  name: 'Sprint 14',
  icon: 'lightning',
  color: 'violet',
  sprint: null,
  archived: false,
  canEdit: true,
  version: 4,
};

/**
 * Constant target
 *
 * @description
 * The dialog open on `Sprint 14`.
 *
 * @type {ShareTarget}
 */
const target: ShareTarget = { listId: 'l-sprint14', spaceId: 'sp-product' };

/**
 * Constant sprint14Access
 *
 * @description
 * Who has access to `Sprint 14`: Camille Martin owns the space, Léa Petit and the guest Nadia
 * Benali comment.
 *
 * @type {ListAccess}
 */
const sprint14Access: ListAccess = {
  listId: 'l-sprint14',
  canEdit: true,
  organizationAccess: true,
  privateSpace: false,
  ownerId: 'u-camille',
  grants: [
    { userId: 'u-lea', role: 'comment' },
    { userId: 'u-nadia', role: 'comment' },
  ],
};

/**
 * Function entryOf
 *
 * @description
 * A person of the member directory, without a status message unless one is given.
 *
 * @param {string} memberId - Membership id.
 * @param {Pick<ShareDirectoryEntry, 'userId' | 'name' | 'email' | 'guest'>} person - The person.
 * @param {MemberStatusRead['status']} [status] - The status message read with the directory.
 * @returns {ShareDirectoryEntry} The entry.
 */
function entryOf(
  memberId: string,
  person: Pick<ShareDirectoryEntry, 'userId' | 'name' | 'email' | 'guest'>,
  status: MemberStatusRead['status'] = { message: null, version: 0 },
): ShareDirectoryEntry {
  return { ...person, memberId, status: { memberId, status } };
}

/**
 * Constant directory
 *
 * @description
 * The members of Atelier Nord; Hugo Dubois is a member without a grant, Léa Petit is in a meeting.
 *
 * @type {readonly ShareDirectoryEntry[]}
 */
const directory: readonly ShareDirectoryEntry[] = [
  entryOf('cm', {
    userId: 'u-camille',
    name: 'Camille Martin',
    email: 'camille@ateliernord.fr',
    guest: false,
  }),
  entryOf(
    'lp',
    { userId: 'u-lea', name: 'Léa Petit', email: 'lea@ateliernord.fr', guest: false },
    { message: { icon: 'users', text: 'In a meeting', clearsAt: null }, version: 3 },
  ),
  entryOf('hd', {
    userId: 'u-hugo',
    name: 'Hugo Dubois',
    email: 'hugo.dubois@ateliernord.fr',
    guest: false,
  }),
  entryOf('nb', {
    userId: 'u-nadia',
    name: 'Nadia Benali',
    email: 'nadia@studio-pixel.fr',
    guest: true,
  }),
];

/**
 * Interface Deferred
 *
 * @description
 * A write answer the test settles.
 */
interface Deferred {
  // #region Properties
  /**
   * Property promise
   *
   * @description
   * The answer.
   *
   * @type {Promise<ShareWrite>}
   * @readonly
   */
  readonly promise: Promise<ShareWrite>;

  /**
   * Property resolve
   *
   * @description
   * Records the write.
   *
   * @type {(value: ShareWrite) => void}
   * @readonly
   */
  readonly resolve: (value: ShareWrite) => void;

  /**
   * Property reject
   *
   * @description
   * Refuses the write.
   *
   * @type {(error: unknown) => void}
   * @readonly
   */
  readonly reject: (error: unknown) => void;
  // #endregion
}

/**
 * Function deferred
 *
 * @description
 * A promise settled by the test.
 *
 * @returns {Deferred} The promise and its settlers.
 */
function deferred(): Deferred {
  let resolve: (value: ShareWrite) => void = (): void => undefined;
  let reject: (error: unknown) => void = (): void => undefined;
  const promise: Promise<ShareWrite> = new Promise<ShareWrite>((ok, ko) => {
    resolve = ok;
    reject = ko;
  });
  return { promise, resolve, reject };
}

/**
 * Function rolesOf
 *
 * @description
 * The rows as `userId:role`, for short assertions.
 *
 * @param {ListShareStoreInstance} store - The store.
 * @returns {string[]} The rows.
 */
function rolesOf(store: ListShareStoreInstance): string[] {
  return store.people().map((person: SharePerson): string => `${person.userId}:${person.role}`);
}

describe('ListShareStore', () => {
  let api: Record<string, Mock>;
  let toasts: { show: Mock; error: Mock };
  let edits: TaskList[];
  let listPage: {
    list: { hasValue: () => boolean; value: () => TaskList };
    followListEdits: Mock;
    members: { reload: Mock };
  };
  let store: ListShareStoreInstance;
  let members: { getMember: Mock };
  let notices: Subject<MemberStatusMessageChange>;
  let reconnects: Subject<void>;

  /**
   * Function open
   *
   * @description
   * Opens the store on `Sprint 14` and waits for the reads.
   *
   * @returns {Promise<void>} Resolves once read.
   */
  async function open(): Promise<void> {
    store.follow(target);
    await expect.poll(() => store.access.hasValue() && store.directory.hasValue()).toBe(true);
  }

  beforeEach(() => {
    api = {
      read: vi.fn(() => Promise.resolve(sprint14Access)),
      directory: vi.fn(() => Promise.resolve(directory)),
      setRole: vi.fn(() => Promise.resolve({ version: 5 })),
      removeRole: vi.fn(() => Promise.resolve({ version: 6 })),
      setOrganizationAccess: vi.fn(() => Promise.resolve({ version: 7 })),
    };
    toasts = { show: vi.fn(), error: vi.fn() };
    members = { getMember: vi.fn() };
    notices = new Subject<MemberStatusMessageChange>();
    reconnects = new Subject<void>();
    edits = [];
    listPage = {
      list: { hasValue: () => true, value: () => sprint14 },
      followListEdits: vi.fn((source: Observable<TaskList>): void => {
        source.subscribe((list: TaskList): void => {
          edits.push(list);
        });
      }),
      members: { reload: vi.fn() },
    };
    TestBed.configureTestingModule({
      providers: [
        ColleagueStatusStore,
        ListShareStore,
        { provide: ListAccessApi, useValue: api },
        { provide: MembersService, useValue: members },
        {
          provide: RealtimeConnection,
          useValue: { memberStatusMessageChanges: notices, reconnected: reconnects },
        },
        {
          provide: WORKSPACE_CONTEXT,
          useValue: {
            organization: signal({ id: 'o1', name: 'Atelier Nord', slug: 'atelier-nord' }),
          },
        },
        { provide: CwToastService, useValue: toasts },
        { provide: ListPageStore, useValue: listPage },
      ],
    });
    store = TestBed.inject(ListShareStore);
  });

  it('lists the owner first, then the grants, and counts the guests', async () => {
    await open();

    expect(api['read']).toHaveBeenCalledWith('l-sprint14', 'sp-product', expect.any(AbortSignal));
    expect(rolesOf(store)).toEqual(['u-camille:owner', 'u-lea:comment', 'u-nadia:comment']);
    expect(store.people()[2]).toMatchObject({ name: 'Nadia Benali', guest: true });
    expect(store.guestCount()).toBe(1);
    expect(store.canInvite()).toBe(true);
    expect(store.organizationAccess()).toBe(true);
  });

  it('keeps a failed read apart from an empty one and reads again on retry', async () => {
    api['read'].mockRejectedValueOnce(new Error('offline'));
    store.follow(target);
    await expect.poll(() => store.access.error()).toBeTruthy();
    expect(store.people()).toEqual([]);

    store.access.reload();
    await expect.poll(() => store.access.hasValue()).toBe(true);
    expect(api['read']).toHaveBeenCalledTimes(2);
  });

  it('keeps the people when the directory fails, without invitation, until Retry', async () => {
    api['directory'].mockRejectedValueOnce(new Error('offline'));
    store.follow(target);
    await expect.poll(() => store.directory.error()).toBeTruthy();

    expect(rolesOf(store)).toEqual(['u-camille:owner', 'u-lea:comment', 'u-nadia:comment']);
    expect(store.people()[1]?.name).toBeNull();
    expect(store.canInvite()).toBe(false);

    store.directory.reload();
    await expect.poll(() => store.canInvite()).toBe(true);
  });

  it('hides the invitation without names when the directory is refused', async () => {
    api['directory'].mockResolvedValueOnce(null);
    await open();

    expect(store.directory.error()).toBeUndefined();
    expect(store.canInvite()).toBe(false);
    expect(store.people()[1]?.name).toBeNull();
  });

  it('changes a role at once and hands the new list version to the list page', async () => {
    await open();

    const sent: Promise<boolean> = store.changeRole('u-lea', 'view');
    expect(rolesOf(store)).toContain('u-lea:view');
    await expect(sent).resolves.toBe(true);

    expect(api['setRole']).toHaveBeenCalledWith('l-sprint14', 'u-lea', 'view');
    expect(edits).toEqual([{ ...sprint14, version: 5 }]);
    expect(listPage.members.reload).toHaveBeenCalled();
  });

  it('reads the access again once the last change ends, and shows that read', async () => {
    await open();
    api['read'].mockResolvedValueOnce({
      ...sprint14Access,
      grants: [
        { userId: 'u-lea', role: 'view' },
        { userId: 'u-nadia', role: 'edit' },
      ],
    });

    await store.changeRole('u-lea', 'view');

    await expect.poll(() => api['read'].mock.calls.length).toBe(2);
    await expect.poll(() => rolesOf(store)).toContain('u-nadia:edit');
    expect(rolesOf(store)).toContain('u-lea:view');
  });

  it('puts back the confirmed role and shows the failure toast when the gateway refuses', async () => {
    await open();
    api['setRole'].mockRejectedValueOnce(new Error('refused'));

    await expect(store.changeRole('u-lea', 'edit')).resolves.toBe(false);

    expect(rolesOf(store)).toContain('u-lea:comment');
    expect(toasts.error).toHaveBeenCalledWith('The access could not be changed');
    expect(edits).toEqual([]);
  });

  it('sends the changes of one person in order and keeps the newer one when an older fails', async () => {
    await open();
    const first: Deferred = deferred();
    api['setRole'].mockReturnValueOnce(first.promise);

    const older: Promise<boolean> = store.changeRole('u-lea', 'edit');
    const newer: Promise<boolean> = store.changeRole('u-lea', 'view');
    await expect.poll(() => api['setRole'].mock.calls.length).toBe(1);
    expect(rolesOf(store)).toContain('u-lea:view');
    first.reject(new Error('refused'));

    await expect(older).resolves.toBe(false);
    expect(rolesOf(store)).toContain('u-lea:view');
    await expect(newer).resolves.toBe(true);
    expect(api['setRole']).toHaveBeenLastCalledWith('l-sprint14', 'u-lea', 'view');
  });

  it('keeps the order of the writes when the dialog closes and reopens meanwhile', async () => {
    await open();
    const first: Deferred = deferred();
    const order: string[] = [];
    api['setRole'].mockImplementation((_listId: string, userId: string, role: string) => {
      order.push(`${userId}:${role}`);
      return order.length === 1 ? first.promise : Promise.resolve({ version: 6 });
    });

    const older: Promise<boolean> = store.changeRole('u-lea', 'edit');
    await expect.poll(() => order.length).toBe(1);
    store.follow(null);
    await open();

    expect(rolesOf(store)).toContain('u-lea:edit');
    const newer: Promise<boolean> = store.changeRole('u-lea', 'view');
    await Promise.resolve();
    expect(order).toEqual(['u-lea:edit']);

    first.resolve({ version: 5 });
    await expect(older).resolves.toBe(true);
    await expect(newer).resolves.toBe(true);
    expect(order).toEqual(['u-lea:edit', 'u-lea:view']);
    expect(edits.map((list: TaskList): number => list.version)).toEqual([5, 6]);
  });

  it('reports a write that ends after the dialog closed', async () => {
    await open();
    const recorded: Deferred = deferred();
    const refused: Deferred = deferred();
    api['setRole'].mockReturnValueOnce(recorded.promise);
    api['removeRole'].mockReturnValueOnce(refused.promise);
    const sent: Promise<boolean> = store.changeRole('u-lea', 'view');
    const removed: Promise<boolean> = store.remove('u-nadia');

    store.follow(null);
    recorded.resolve({ version: 9 });
    refused.reject(new Error('refused'));

    await expect(sent).resolves.toBe(true);
    await expect(removed).resolves.toBe(false);
    expect(edits).toEqual([{ ...sprint14, version: 9 }]);
    expect(toasts.error).toHaveBeenCalledWith('The access could not be removed');
  });

  it('removes a person at once and shows them again when refused', async () => {
    await open();

    await expect(store.remove('u-nadia')).resolves.toBe(true);
    expect(rolesOf(store)).toEqual(['u-camille:owner', 'u-lea:comment']);

    api['removeRole'].mockRejectedValueOnce(new Error('refused'));
    await expect(store.remove('u-lea')).resolves.toBe(false);
    expect(rolesOf(store)).toEqual(['u-camille:owner', 'u-lea:comment']);
    expect(toasts.error).toHaveBeenCalledWith('The access could not be removed');
  });

  it('never changes the owner', async () => {
    await open();

    await expect(store.changeRole('u-camille', 'view')).resolves.toBe(false);
    expect(api['setRole']).not.toHaveBeenCalled();
  });

  it('invites a member by address, then confirms with Invitation sent', async () => {
    await open();

    expect(store.invite('  Hugo.Dubois@ateliernord.fr ', 'edit')).toBe('sent');
    expect(rolesOf(store)).toEqual([
      'u-camille:owner',
      'u-lea:comment',
      'u-nadia:comment',
      'u-hugo:edit',
    ]);
    await expect.poll(() => toasts.show.mock.calls.length).toBe(1);
    expect(toasts.show).toHaveBeenCalledWith('Invitation sent', {
      icon: 'phosphorEnvelopeSimpleBold',
      description: 'hugo.dubois@ateliernord.fr can now edit the list.',
    });
  });

  it('removes an invited person again when the invitation is refused', async () => {
    await open();
    api['setRole'].mockRejectedValueOnce(new Error('refused'));

    expect(store.invite('hugo.dubois@ateliernord.fr', 'view')).toBe('sent');
    await expect.poll(() => toasts.error.mock.calls.length).toBe(1);

    expect(rolesOf(store)).not.toContain('u-hugo:view');
    expect(toasts.error).toHaveBeenCalledWith('The person could not be invited');
    expect(toasts.show).not.toHaveBeenCalled();
  });

  it('tells apart an incomplete address, an unknown one and the owner', async () => {
    await open();

    expect(store.invite('', 'edit')).toBe('ignored');
    expect(store.invite('hugo@ateliernord', 'edit')).toBe('invalid');
    expect(store.invite('someone@elsewhere.com', 'edit')).toBe('unknown');
    expect(store.invite('camille@ateliernord.fr', 'edit')).toBe('owner');
    expect(api['setRole']).not.toHaveBeenCalled();
  });

  it('turns the organization access at once and back when refused', async () => {
    await open();
    api['read'].mockResolvedValue({ ...sprint14Access, organizationAccess: false });

    await expect(store.setOrganizationAccess(false)).resolves.toBe(true);
    expect(store.organizationAccess()).toBe(false);
    expect(edits).toEqual([{ ...sprint14, version: 7 }]);

    api['setOrganizationAccess'].mockRejectedValueOnce(new Error('refused'));
    await expect(store.setOrganizationAccess(true)).resolves.toBe(false);
    expect(store.organizationAccess()).toBe(false);
    expect(toasts.error).toHaveBeenCalledWith('The organization access could not be changed');
  });

  it('changes nothing for a caller without edit', async () => {
    api['read'].mockResolvedValueOnce({ ...sprint14Access, canEdit: false });
    await open();

    expect(store.canInvite()).toBe(false);
    expect(store.invite('hugo.dubois@ateliernord.fr', 'edit')).toBe('ignored');
    await expect(store.setOrganizationAccess(false)).resolves.toBe(false);
    expect(api['setOrganizationAccess']).not.toHaveBeenCalled();
  });

  it('gives each person with access the status message the directory read', async () => {
    await open();

    expect(
      store.people().map((person: SharePerson) => [person.userId, person.statusMessage?.text]),
    ).toEqual([
      ['u-camille', undefined],
      ['u-lea', 'In a meeting'],
      ['u-nadia', undefined],
    ]);
  });

  it('reads a person shown again for a newer notice, and nobody it does not show', async () => {
    const lea: Member = {
      id: 'lp',
      userId: 'u-lea',
      name: 'Léa Petit',
      email: 'lea@ateliernord.fr',
      role: 'member',
      joinedAt: '2026-03-01T09:00:00Z',
      version: 1,
      statusMessage: { icon: 'headphones', text: 'Focusing', clearAfter: 'never', clearsAt: null },
      statusMessageVersion: 4,
    };
    members.getMember.mockReturnValue(of(lea));
    await open();

    notices.next({ memberId: 'hd', version: 2 });
    notices.next({ memberId: 'lp', version: 3 });
    notices.next({ memberId: 'lp', version: 4 });
    await expect.poll(() => store.people()[1]?.statusMessage?.text).toBe('Focusing');

    expect(members.getMember).toHaveBeenCalledOnce();
    expect(members.getMember).toHaveBeenCalledWith('lp', expect.anything());
  });

  it('reads the directory again after a realtime reconnect', async () => {
    await open();

    reconnects.next();

    await expect.poll(() => api['directory'].mock.calls.length).toBe(2);
  });
});
