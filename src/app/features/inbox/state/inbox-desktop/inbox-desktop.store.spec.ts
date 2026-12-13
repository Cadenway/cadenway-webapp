import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { DESKTOP_BRIDGE, type DesktopBridge, DesktopPreferencesStore } from '@core/desktop';
import type { DesktopCapability } from '@core/desktop';
import { RealtimeConnection, type PersonalNotice } from '@core/realtime';
import { PRESENCE, type PresenceStatus } from '@features/account/ports/presence';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import { InboxApi } from '../../data-access/services/inbox-api/inbox-api.service';
import type {
  InboxNotification,
  InboxNotificationPage,
} from '../../models/inbox-notification/inbox-notification.interface';
import { InboxDesktopStore } from './inbox-desktop.store';

/**
 * Function notification
 *
 * @description
 * An unread mention, the newest first by id.
 *
 * @param {string} id - Its id.
 * @param {boolean} [read] - Whether it is read.
 * @returns {InboxNotification} The notification.
 */
function notification(id: string, read: boolean = false): InboxNotification {
  return {
    id,
    kind: 'mention',
    actorName: 'Inès Robert',
    actorInitials: 'IR',
    taskKey: 'CAD-482',
    taskName: 'Review of the SSO flow',
    excerpt: null,
    status: null,
    createdAt: '2026-11-09T11:00:00Z',
    read,
  };
}

/**
 * Function page
 *
 * @description
 * A first page holding the given notifications.
 *
 * @param {...InboxNotification[]} items - The notifications, the newest first.
 * @returns {InboxNotificationPage} The page.
 */
function page(...items: InboxNotification[]): InboxNotificationPage {
  return { items, unreadCount: items.filter((item: InboxNotification) => !item.read).length };
}

describe('InboxDesktopStore', () => {
  let capabilities: DesktopCapability[];
  let notify: Mock;
  let setBadge: Mock;
  let notifications: Mock;
  let notices: Subject<PersonalNotice>;
  let reconnected: Subject<void>;
  let notificationsOn: WritableSignal<boolean>;
  let badgeOn: WritableSignal<boolean>;
  let presence: WritableSignal<PresenceStatus>;
  let organization: WritableSignal<{ id: string; slug: string }>;
  let focused: boolean;

  /**
   * Function create
   *
   * @description
   * Creates the store and lets its first reactions run.
   *
   * @returns {Promise<InstanceType<typeof InboxDesktopStore>>} The store.
   */
  async function create(): Promise<InstanceType<typeof InboxDesktopStore>> {
    const bridge: Partial<DesktopBridge> = {
      isDesktop: capabilities.length > 0,
      supports: (capability: DesktopCapability): boolean => capabilities.includes(capability),
      notify,
      setBadge,
    };
    TestBed.configureTestingModule({
      providers: [
        InboxDesktopStore,
        { provide: DESKTOP_BRIDGE, useValue: bridge },
        {
          provide: DesktopPreferencesStore,
          useValue: {
            readable: signal(false),
            preferences: signal(null),
            notifications: notificationsOn,
            badge: badgeOn,
            load: vi.fn(),
          },
        },
        { provide: InboxApi, useValue: { notifications } },
        { provide: RealtimeConnection, useValue: { personalNotices: notices, reconnected } },
        { provide: PRESENCE, useValue: { ownStatus: presence, setPresence: vi.fn() } },
        {
          provide: WORKSPACE_CONTEXT,
          useValue: { organization } as unknown as WorkspaceContextPort,
        },
      ],
    });
    vi.spyOn(document, 'hasFocus').mockImplementation((): boolean => focused);
    const store: InstanceType<typeof InboxDesktopStore> = TestBed.inject(InboxDesktopStore);
    await settle();
    return store;
  }

  /**
   * Function settle
   *
   * @description
   * Runs the pending reactions, timers and promises.
   *
   * @returns {Promise<void>} Resolves once settled.
   */
  async function settle(): Promise<void> {
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(400);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
  }

  /**
   * Function notice
   *
   * @description
   * Delivers a notification notice and lets the read run.
   *
   * @returns {Promise<void>} Resolves once settled.
   */
  async function notice(): Promise<void> {
    notices.next({ type: 'notification.created.v1' });
    await settle();
  }

  beforeEach(() => {
    vi.useFakeTimers();
    capabilities = ['notify.show', 'badge.set'];
    notify = vi.fn(() => Promise.resolve());
    setBadge = vi.fn(() => Promise.resolve());
    notifications = vi.fn(() => Promise.resolve(page(notification('n1'))));
    notices = new Subject<PersonalNotice>();
    reconnected = new Subject<void>();
    notificationsOn = signal(true);
    badgeOn = signal(true);
    presence = signal<PresenceStatus>('online');
    organization = signal({ id: 'o1', slug: 'atelier-nord' });
    focused = false;
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('reads, announces and badges nothing in a browser', async () => {
    capabilities = [];
    const store: InstanceType<typeof InboxDesktopStore> = await create();
    TestBed.runInInjectionContext(() => {
      store.followBadge(signal(4));
    });

    await notice();
    TestBed.resetTestingModule();

    expect(notifications).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
    expect(setBadge).not.toHaveBeenCalled();
  });

  it('never announces what was there, then announces each new notification once', async () => {
    await create();
    expect(notifications).toHaveBeenCalledOnce();

    notifications.mockResolvedValue(
      page(notification('n3'), notification('n2'), notification('n0', true), notification('n1')),
    );
    await notice();
    await notice();
    reconnected.next();
    await settle();

    expect(notify).toHaveBeenCalledTimes(2);
    expect(notify).toHaveBeenNthCalledWith(1, {
      title: 'Inès Robert mentioned you',
      body: 'CAD-482 Review of the SSO flow',
      path: '/atelier-nord?task=CAD-482',
    });
    expect(notifications).toHaveBeenCalledTimes(4);
    expect(notifications).toHaveBeenCalledWith(true);
  });

  it('announces nothing while the window is focused, nor later', async () => {
    focused = true;
    await create();
    notifications.mockResolvedValue(page(notification('n2'), notification('n1')));

    await notice();
    focused = false;
    await notice();

    expect(notify).not.toHaveBeenCalled();
  });

  it('announces when the window is hidden even if it has focus', async () => {
    focused = true;
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    await create();
    notifications.mockResolvedValue(page(notification('n2'), notification('n1')));

    await notice();

    expect(notify).toHaveBeenCalledOnce();
  });

  it('reads nothing while the setting is off or in Do not disturb, and never catches up', async () => {
    notificationsOn.set(false);
    const store: InstanceType<typeof InboxDesktopStore> = await create();
    await notice();
    expect(notifications).not.toHaveBeenCalled();
    expect(store.announcing()).toBe(false);

    notifications.mockResolvedValue(page(notification('n2'), notification('n1')));
    notificationsOn.set(true);
    await settle();
    expect(notifications).toHaveBeenCalledOnce();
    expect(notify).not.toHaveBeenCalled();

    presence.set('do-not-disturb');
    await settle();
    notifications.mockResolvedValue(page(notification('n3'), notification('n2')));
    await notice();
    expect(notify).not.toHaveBeenCalled();

    presence.set('online');
    await settle();
    await notice();
    expect(notify).not.toHaveBeenCalled();
  });

  it('forgets the known notifications when the organization changes', async () => {
    await create();
    notifications.mockResolvedValue(page(notification('m1')));

    organization.set({ id: 'o2', slug: 'atelier-sud' });
    await settle();
    expect(notify).not.toHaveBeenCalled();

    notifications.mockResolvedValue(page(notification('m2'), notification('m1')));
    await notice();
    expect(notify).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ path: '/atelier-sud?task=CAD-482' }),
    );
  });

  it('keeps the badge on the count while the setting is on, and clears it on leaving', async () => {
    const store: InstanceType<typeof InboxDesktopStore> = await create();
    const count: WritableSignal<number> = signal(3);
    TestBed.runInInjectionContext(() => {
      store.followBadge(count);
    });
    await settle();
    expect(setBadge).toHaveBeenLastCalledWith(3);

    count.set(3);
    count.set(5);
    await settle();
    badgeOn.set(false);
    await settle();
    expect(setBadge).toHaveBeenLastCalledWith(0);

    count.set(6);
    await settle();
    badgeOn.set(true);
    await settle();
    expect(setBadge).toHaveBeenLastCalledWith(6);

    TestBed.resetTestingModule();
    expect(setBadge.mock.calls.map((call: unknown[]) => call[0])).toEqual([3, 5, 0, 6, 0]);
  });
});
