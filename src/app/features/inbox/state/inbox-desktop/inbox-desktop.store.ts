import { computed, DOCUMENT, inject, type Signal, type Type } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  patchState,
  signalMethod,
  signalStore,
  withComputed,
  withHooks,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import { auditTime, EMPTY, filter, type Observable } from 'rxjs';

import { DESKTOP_BRIDGE, type DesktopBridge, DesktopPreferencesStore } from '@core/desktop';
import { RealtimeConnection, type PersonalNotice } from '@core/realtime';

import { PRESENCE, type PresencePort, type PresenceStatus } from '@features/account/ports/presence';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import { InboxApi } from '../../data-access/services/inbox-api/inbox-api.service';
import type {
  InboxNotification,
  InboxNotificationPage,
} from '../../models/inbox-notification/inbox-notification.interface';
import { inboxDesktopNotification } from '../../utils/inbox-desktop/inbox-desktop.util';
import { NOTICE_AUDIT_MS } from '../inbox-digest/inbox-digest.store';

/**
 * Constant SEEN_MAX
 *
 * @description
 * How many notification ids the store remembers as already announced or already there, the
 * newest kept: a few pages, so the ids of a page read again are always known.
 *
 * @type {number}
 */
export const SEEN_MAX: number = 200;

/**
 * Interface InboxDesktopState
 *
 * @description
 * The organization followed and the notifications already known in it.
 */
interface InboxDesktopState {
  // #region Properties
  /**
   * Property _organizationId
   *
   * @description
   * The organization whose notifications are announced, or null before the workspace gives one.
   *
   * @type {string | null}
   * @readonly
   */
  readonly _organizationId: string | null;

  /**
   * Property _seen
   *
   * @description
   * The ids already there or already announced, the newest last (at most `SEEN_MAX`), or null
   * until a first read of the organization's notifications sets them.
   *
   * @type {readonly string[] | null}
   * @readonly
   */
  readonly _seen: readonly string[] | null;
  // #endregion
}

/**
 * Interface InboxDesktopReads
 *
 * @description
 * The reads of the notification page: whether one runs, whether another is asked for, and the
 * organization generation they belong to.
 */
interface InboxDesktopReads {
  // #region Properties
  /**
   * Property running
   *
   * @description
   * Whether a read runs.
   *
   * @type {boolean}
   */
  running: boolean;

  /**
   * Property again
   *
   * @description
   * Whether another read is asked for once the running one settles.
   *
   * @type {boolean}
   */
  again: boolean;

  /**
   * Property generation
   *
   * @description
   * Organization switches, pauses of the announcements and the store's end so far; a read of an
   * older generation changes nothing.
   *
   * @type {number}
   */
  generation: number;

  /**
   * Property started
   *
   * @description
   * The generation of the last read started (-1 before any).
   *
   * @type {number}
   */
  started: number;

  /**
   * Property destroyed
   *
   * @description
   * Whether the store is destroyed (sign-out, leaving the workspace): nothing is read or announced
   * any more.
   *
   * @type {boolean}
   */
  destroyed: boolean;
  // #endregion
}

/**
 * Interface InboxDesktopBadge
 *
 * @description
 * The icon badge: the count wanted, the count the shell last confirmed, and the write under way.
 */
interface InboxDesktopBadge {
  // #region Properties
  /**
   * Property wanted
   *
   * @description
   * The count the icon should show.
   *
   * @type {number}
   */
  wanted: number;

  /**
   * Property shown
   *
   * @description
   * The count the shell last confirmed, or null while unknown: before the first write and after a
   * refused one.
   *
   * @type {number | null}
   */
  shown: number | null;

  /**
   * Property sending
   *
   * @description
   * Whether a write runs; writes never overlap.
   *
   * @type {boolean}
   */
  sending: boolean;

  /**
   * Property failures
   *
   * @description
   * Refused writes of the wanted count in a row; the store stops retrying it at `BADGE_ATTEMPTS`.
   *
   * @type {number}
   */
  failures: number;
  // #endregion
}

/**
 * Constant BADGE_ATTEMPTS
 *
 * @description
 * How many times in a row the store sends a count the shell refuses before it waits for the next
 * count.
 *
 * @type {number}
 */
export const BADGE_ATTEMPTS: number = 3;

/**
 * Interface InboxDesktopStoreInstance
 *
 * @description
 * The inbox's part in the desktop window: system notifications and the icon badge.
 */
export interface InboxDesktopStoreInstance {
  // #region Properties
  /**
   * Property announcing
   *
   * @description
   * Whether new notifications are announced: the shell offers `notify.show`, its notifications
   * setting is on and the person's presence is known and not `Do not disturb` (an unknown presence
   * may still be a saved `Do not disturb`).
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly announcing: Signal<boolean>;

  /**
   * Property badgeShown
   *
   * @description
   * Whether the icon badge follows the count: the shell offers `badge.set` and its badge setting is
   * on.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly badgeShown: Signal<boolean>;
  // #endregion

  // #region Methods
  /**
   * Method followBadge
   *
   * @description
   * Keeps the icon badge on a count (the rail badge's: unread notifications and overdue
   * reminders, 0 while hidden) while the badge setting is on, and at 0 once it goes off. A count
   * is sent until the shell confirms it, one write at a time, at most `BADGE_ATTEMPTS` times in a
   * row. Call it once, in an injection context.
   *
   * @param {Signal<number>} count - The count to show.
   */
  followBadge(count: Signal<number>): void;
  // #endregion
}

/**
 * Constant initialState
 *
 * @description
 * No organization and nothing known yet.
 *
 * @type {InboxDesktopState}
 */
const initialState: InboxDesktopState = { _organizationId: null, _seen: null };

/**
 * Function remembered
 *
 * @description
 * Known ids with a page's ids added, the newest kept.
 *
 * @param {readonly string[]} seen - The ids known so far.
 * @param {readonly InboxNotification[]} items - The page's notifications.
 * @returns {readonly string[]} At most `SEEN_MAX` ids, the newest last.
 */
function remembered(
  seen: readonly string[],
  items: readonly InboxNotification[],
): readonly string[] {
  const known: ReadonlySet<string> = new Set<string>(seen);
  const added: string[] = items
    .map((item: InboxNotification) => item.id)
    .filter((id: string) => !known.has(id))
    .reverse();
  return [...seen, ...added].slice(-SEEN_MAX);
}

/**
 * Function createInboxDesktopStore
 *
 * @description
 * Creates the inbox's desktop store.
 *
 * @returns {Type<InboxDesktopStoreInstance>} Injectable store constructor.
 */
function createInboxDesktopStore(): Type<InboxDesktopStoreInstance> {
  return signalStore(
    withState(initialState),
    withProps(() => {
      const reads: InboxDesktopReads = {
        running: false,
        again: false,
        generation: 0,
        started: -1,
        destroyed: false,
      };
      const badge: InboxDesktopBadge = { wanted: 0, shown: null, sending: false, failures: 0 };
      return {
        _api: inject(InboxApi),
        _bridge: inject<DesktopBridge>(DESKTOP_BRIDGE),
        _settings: inject(DesktopPreferencesStore),
        _workspace: inject<WorkspaceContextPort>(WORKSPACE_CONTEXT),
        _presence: inject<PresencePort | null>(PRESENCE, { optional: true }),
        _realtime: inject(RealtimeConnection, { optional: true }),
        _document: inject(DOCUMENT),
        _reads: reads,
        _badge: badge,
      };
    }),
    withComputed((store) => ({
      announcing: computed((): boolean => {
        if (!store._bridge.supports('notify.show') || !store._settings.notifications())
          return false;
        const status: PresenceStatus | null = store._presence?.ownStatus() ?? null;
        return status !== null && status !== 'do-not-disturb';
      }),
      badgeShown: computed(
        (): boolean => store._bridge.supports('badge.set') && store._settings.badge(),
      ),
    })),
    withMethods((store) => {
      const away: () => boolean = (): boolean =>
        store._document.hidden || !store._document.hasFocus();
      const pushBadge: () => void = (): void => {
        const badge: InboxDesktopBadge = store._badge;
        if (badge.sending || badge.shown === badge.wanted || badge.failures >= BADGE_ATTEMPTS) {
          return;
        }
        badge.sending = true;
        const count: number = badge.wanted;
        void store._bridge
          .setBadge(count)
          .then(
            (): void => {
              badge.shown = count;
              badge.failures = 0;
            },
            (): void => {
              // The icon may show anything now: the count is sent again.
              badge.shown = null;
              badge.failures += 1;
            },
          )
          .finally((): void => {
            badge.sending = false;
            pushBadge();
          });
      };
      const wantBadge: (count: number) => void = (count: number): void => {
        if (!store._bridge.supports('badge.set')) return;
        if (count !== store._badge.wanted) store._badge.failures = 0;
        store._badge.wanted = count;
        pushBadge();
      };
      const stopReads: () => void = (): void => {
        store._reads.generation += 1;
        store._reads.again = false;
      };
      // Read through a function: the store may end while a read awaits its page.
      const ended: () => boolean = (): boolean => store._reads.destroyed;
      const read: () => Promise<void> = async (): Promise<void> => {
        if (ended()) return;
        if (store._reads.running) {
          store._reads.again = true;
          return;
        }
        const organizationId: string | null = store._organizationId();
        if (organizationId === null || !store.announcing()) return;
        store._reads.running = true;
        const generation: number = store._reads.generation;
        store._reads.started = generation;
        try {
          const page: InboxNotificationPage = await store._api.notifications(true);
          // A read of an earlier organization, one that ends after announcements paused, or after
          // the store ended (sign-out), records and announces nothing.
          if (ended() || generation !== store._reads.generation || !store.announcing()) return;
          const seen: readonly string[] | null = store._seen();
          if (seen !== null && away()) {
            const known: ReadonlySet<string> = new Set<string>(seen);
            const slug: string = store._workspace.organization().slug;
            // The oldest first, as they arrived.
            for (const item of [...page.items].reverse()) {
              if (item.read || known.has(item.id)) continue;
              store._bridge
                .notify(inboxDesktopNotification(item, slug))
                .catch((): void => undefined);
            }
          }
          patchState(store, { _seen: remembered(seen ?? [], page.items) });
        } catch {
          // A failed read announces nothing; the next notice reads again.
        } finally {
          store._reads.running = false;
          if (store._reads.again && !ended()) {
            store._reads.again = false;
            void read();
          }
        }
      };
      const followCount: ReturnType<typeof signalMethod<number>> = signalMethod<number>(wantBadge);
      return {
        _read: read,
        _followOrganization: signalMethod<string>((organizationId: string): void => {
          if (organizationId === store._organizationId()) return;
          stopReads();
          patchState(store, { _organizationId: organizationId, _seen: null });
          void read();
        }),
        _announcing: signalMethod<boolean>((announcing: boolean): void => {
          // Announcements that start (the setting turned on, a known presence other than
          // `Do not disturb`) first read what is already there, so it is never announced; what
          // arrived while they were paused is forgotten the same way, and a read under way when
          // they pause records nothing.
          if (!announcing) {
            stopReads();
            if (store._seen() !== null) patchState(store, { _seen: null });
            return;
          }
          const current: boolean =
            store._reads.running && store._reads.started === store._reads.generation;
          if (store._seen() === null && !current) void read();
        }),
        _end(): void {
          store._reads.destroyed = true;
          stopReads();
          // Leaving the workspace (signing out included) leaves no count on the icon, even when
          // a write is under way or an earlier clear was refused.
          store._badge.failures = 0;
          wantBadge(0);
        },
        followBadge(count: Signal<number>): void {
          followCount(computed((): number => (store.badgeShown() ? count() : 0)));
        },
      };
    }),
    withHooks({
      onInit(store): void {
        if (store._settings.readable() && store._settings.preferences() === null) {
          void store._settings.load();
        }
        store._followOrganization(computed((): string => store._workspace.organization().id));
        store._announcing(store.announcing);
        const notices: Observable<PersonalNotice> = store._realtime?.personalNotices ?? EMPTY;
        notices
          .pipe(
            filter((notice: PersonalNotice) => notice.type === 'notification.created.v1'),
            auditTime(NOTICE_AUDIT_MS),
            takeUntilDestroyed(),
          )
          .subscribe((): void => {
            void store._read();
          });
        (store._realtime?.reconnected ?? EMPTY).pipe(takeUntilDestroyed()).subscribe((): void => {
          void store._read();
        });
      },
      onDestroy(store): void {
        store._end();
      },
    }),
  );
}

/**
 * Constant InboxDesktopStore
 *
 * @description
 * Component-scoped on `InboxRailItem`, beside `InboxStore`, so it lives with the workspace's
 * shells. In a desktop window it announces new inbox notifications as system notifications
 * (`notify.show`) and keeps the icon badge (`badge.set`) on the rail badge's count. A first read
 * of the organization's first page (30 notifications) records what is already there, which is
 * never announced; each `notification.created.v1` notice (once at the end of a 300 ms window) and
 * each reconnection reads the page again, and every unread notification not yet known is
 * announced, the oldest first, when the window is hidden or not focused, then remembered (at most
 * `SEEN_MAX` ids), so none is announced twice. Reads never overlap: one asked for while another
 * runs follows it. An organization switch forgets the known ids and reads again; a read of an
 * earlier organization changes nothing. Announcements need the notifications setting on and a
 * known presence other than `Do not disturb`; without them nothing is read, a read under way
 * records nothing, and when they start the page is read again only to record what is there. Once
 * the store is destroyed (sign-out, leaving the workspace), a read under way announces nothing
 * and no read follows. The badge shows the count while the badge setting is on and 0 once it goes
 * off or the store is destroyed; each count is sent until the shell confirms it, one write at a
 * time and at most `BADGE_ATTEMPTS` times in a row. In a browser it reads and sends nothing.
 *
 * @type {ReturnType<typeof createInboxDesktopStore>}
 */
export const InboxDesktopStore: ReturnType<typeof createInboxDesktopStore> =
  createInboxDesktopStore();
