import { computed, inject, LOCALE_ID, type Signal, type Type } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CwToastService } from '@cadenway/ui/components/toast';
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

import { isUnknownWriteOutcome } from '@core/api';
import { RealtimeConnection } from '@core/realtime';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import { AccountChangedError } from '../../data-access/services/notification-preferences-api/account-changed.error';
import { isVersionMismatch } from '../../data-access/services/notification-preferences-api/notification-preferences-api.service';
import { WriteNotSentError } from '../../data-access/services/notification-preferences-api/write-not-sent.error';
import { StatusMessageApi } from '../../data-access/services/status-message-api/status-message-api.service';
import type {
  StatusMessage,
  StatusMessageInput,
  StatusMessageSnapshot,
  StatusMessageWriteOutcome,
} from '../../models/status-message/status-message.interface';
import { statusMessageSummary } from '../../utils/status-message-summary/status-message-summary.util';
import { STATUS_MESSAGE_SETTLE_DELAYS_MS } from './status-message-settle-delays.token';

/**
 * Constant MAX_TIMER_DELAY
 *
 * @description
 * The longest delay a browser timer holds, in milliseconds; a later expiry is waited for in steps.
 *
 * @type {number}
 */
const MAX_TIMER_DELAY: number = 2_147_483_647;

/**
 * Type StatusMessageWrite
 *
 * @description
 * The write on its way: a save or a clear.
 *
 * @type {'save' | 'clear'}
 */
type StatusMessageWrite = 'save' | 'clear';

/**
 * Type Settlement
 *
 * @description
 * How a failed write settles: an outcome to report, or `confirmed` when a read after a lost
 * answer shows the write, which the caller then reports as done.
 *
 * @type {StatusMessageWriteOutcome | 'confirmed'}
 */
type Settlement = StatusMessageWriteOutcome | 'confirmed';

/**
 * Interface NoticeFollower
 *
 * @description
 * The reads that `user.status-message-changed.v1` notices start for one account binding.
 */
interface NoticeFollower {
  // #region Properties
  /**
   * Property epoch
   *
   * @description
   * The account binding it follows notices for; it stops once another binding replaces it.
   *
   * @type {number}
   * @readonly
   */
  readonly epoch: number;

  /**
   * Property latest
   *
   * @description
   * The greatest version a notice of that binding named, 0 before any.
   *
   * @type {number}
   */
  latest: number;

  /**
   * Property following
   *
   * @description
   * Whether its reads are under way.
   *
   * @type {boolean}
   */
  following: boolean;

  /**
   * Property again
   *
   * @description
   * Whether a notice arrived since its last read started, which reads at once and starts the
   * waits over.
   *
   * @type {boolean}
   */
  again: boolean;

  /**
   * Property stop
   *
   * @description
   * Ends its wait before the next read, null while it does not wait.
   *
   * @type {(() => void) | null}
   */
  stop: (() => void) | null;
  // #endregion
}

/**
 * Function noticeFollower
 *
 * @description
 * A follower of the notices of one account binding, idle.
 *
 * @param {number} epoch - The binding.
 * @returns {NoticeFollower} The follower.
 */
function noticeFollower(epoch: number): NoticeFollower {
  return { epoch, latest: 0, following: false, again: false, stop: null };
}

/**
 * Interface StatusMessageState
 *
 * @description
 * The person's status message as last confirmed by the gateway, with the version to send in
 * `If-Match`.
 */
interface StatusMessageState {
  // #region Properties
  /**
   * Property _userId
   *
   * @description
   * The account the state belongs to, or null before the first binding.
   *
   * @type {string | null}
   */
  _userId: string | null;

  /**
   * Property _message
   *
   * @description
   * The confirmed message, null when there is none or it expired.
   *
   * @type {StatusMessage | null}
   */
  _message: StatusMessage | null;

  /**
   * Property _version
   *
   * @description
   * The version of the latest read or write, sent as `If-Match`; null while none told it.
   *
   * @type {number | null}
   */
  _version: number | null;

  /**
   * Property _loaded
   *
   * @description
   * Whether a read or a write answered for the bound account.
   *
   * @type {boolean}
   */
  _loaded: boolean;

  /**
   * Property _failedAt
   *
   * @description
   * The greatest start sequence of a read that failed, 0 before any. The read failure shows while
   * it is greater than `_established`: whatever order the answers come in, only a read or a write
   * that started after the failed read, and whose answer established the message shown, hides it.
   *
   * @type {number}
   */
  _failedAt: number;

  /**
   * Property _reading
   *
   * @description
   * How many reads are on their way.
   *
   * @type {number}
   */
  _reading: number;

  /**
   * Property _writing
   *
   * @description
   * The write on its way, or null.
   *
   * @type {StatusMessageWrite | null}
   */
  _writing: StatusMessageWrite | null;

  /**
   * Property _writes
   *
   * @description
   * Moves when a write starts and when its own answer is applied: a read started before either
   * may hold the message before that write, so its answer is dropped.
   *
   * @type {number}
   */
  _writes: number;

  /**
   * Property _started
   *
   * @description
   * The start sequence of reads and writes: each takes the next number when it starts.
   *
   * @type {number}
   */
  _started: number;

  /**
   * Property _established
   *
   * @description
   * The greatest start sequence of a read or a write whose answer established the message shown,
   * 0 before any; compared with `_failedAt`.
   *
   * @type {number}
   */
  _established: number;

  /**
   * Property _epoch
   *
   * @description
   * The binding's generation, moved for another account, so a late answer of the previous one is
   * dropped.
   *
   * @type {number}
   */
  _epoch: number;
  // #endregion
}

/**
 * Constant initialState
 *
 * @description
 * No account bound, nothing read.
 *
 * @type {StatusMessageState}
 */
const initialState: StatusMessageState = {
  _userId: null,
  _message: null,
  _version: null,
  _loaded: false,
  _failedAt: 0,
  _reading: 0,
  _writing: null,
  _writes: 0,
  _started: 0,
  _established: 0,
  _epoch: 0,
};

/**
 * Function holds
 *
 * @description
 * Whether a read message is the one a save sent: same pictogram, trimmed text and choice.
 *
 * @param {StatusMessage | null} message - The message read.
 * @param {StatusMessageInput} input - The message sent.
 * @returns {boolean} True when the read shows the save.
 */
function holds(message: StatusMessage | null, input: StatusMessageInput): boolean {
  return (
    message !== null &&
    message.icon === input.icon &&
    message.text === input.text &&
    message.clearAfter === input.clearAfter
  );
}

/**
 * Function newer
 *
 * @description
 * Whether a read happened after a write changed the message: its version is past the one the
 * write was made from. Content alone proves nothing: saving the same message again (a timed one
 * renewed) or clearing would match the message read before the write.
 *
 * @param {StatusMessageSnapshot} snapshot - The read.
 * @param {number} version - The version the write was made from.
 * @returns {boolean} True when the read's version is greater.
 */
function newer(snapshot: StatusMessageSnapshot, version: number): boolean {
  return snapshot.version !== null && snapshot.version > version;
}

/**
 * Interface StatusMessageStoreInstance
 *
 * @description
 * The public face of `StatusMessageStore`.
 */
interface StatusMessageStoreInstance {
  // #region Properties
  /**
   * Property message
   *
   * @description
   * The person's current message, or null: none, expired (hidden at `clearsAt` without a request),
   * not read yet, or held for another account than the workspace's.
   *
   * @type {Signal<StatusMessage | null>}
   * @readonly
   */
  readonly message: Signal<StatusMessage | null>;

  /**
   * Property loaded
   *
   * @description
   * Whether the message of the workspace's account was read or written at least once.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly loaded: Signal<boolean>;

  /**
   * Property version
   *
   * @description
   * The version `message` was read or written at, once a read or a write confirmed one for the
   * workspace's account; null before, and while a clear's answer did not tell it. A draft keeps
   * the version it started from and sends it back with its write.
   *
   * @type {Signal<number | null>}
   * @readonly
   */
  readonly version: Signal<number | null>;

  /**
   * Property readFailed
   *
   * @description
   * Whether the latest read failed; the shown message is then the last confirmed one.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly readFailed: Signal<boolean>;

  /**
   * Property reading
   *
   * @description
   * Whether a read is on its way.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly reading: Signal<boolean>;

  /**
   * Property writing
   *
   * @description
   * The write on its way (`save` or `clear`), or null.
   *
   * @type {Signal<StatusMessageWrite | null>}
   * @readonly
   */
  readonly writing: Signal<StatusMessageWrite | null>;
  // #endregion

  // #region Methods
  /**
   * Method load
   *
   * @description
   * Reads the message again; a failure sets `readFailed`.
   *
   * @returns {Promise<void>} Resolves once the read ended.
   */
  load(): Promise<void>;

  /**
   * Method save
   *
   * @description
   * Saves a message with `If-Match` on the version its draft started from; an empty or blank text
   * clears it instead. Nothing is sent (`skipped`) before a read or a write confirmed a version, or
   * while another write runs.
   *
   * @param {StatusMessageInput} input - The message.
   * @param {number} version - The version the draft started from.
   * @returns {Promise<StatusMessageWriteOutcome>} How it ended.
   */
  save(input: StatusMessageInput, version: number): Promise<StatusMessageWriteOutcome>;

  /**
   * Method clear
   *
   * @description
   * Clears the message with `If-Match` on the version the person saw; nothing is sent
   * (`skipped`) before a read or a write confirmed a version, or while another write runs.
   *
   * @param {number} version - The version of the message shown when the clear was asked.
   * @returns {Promise<StatusMessageWriteOutcome>} How it ended.
   */
  clear(version: number): Promise<StatusMessageWriteOutcome>;

  /**
   * Method settled
   *
   * @description
   * Waits for the write on its way, if any, the reads settling an unknown outcome included.
   *
   * @returns {Promise<void>} Resolves once no write runs.
   */
  settled(): Promise<void>;
  // #endregion
}

/**
 * Function createStatusMessageStore
 *
 * @description
 * Builds `StatusMessageStore`.
 *
 * @returns {Type<StatusMessageStoreInstance>} The store class.
 */
function createStatusMessageStore(): Type<StatusMessageStoreInstance> {
  return signalStore(
    withState(initialState),
    withProps(() => ({
      _api: inject(StatusMessageApi),
      _workspace: inject<WorkspaceContextPort>(WORKSPACE_CONTEXT),
      _toasts: inject(CwToastService),
      _locale: inject(LOCALE_ID),
      _delays: inject(STATUS_MESSAGE_SETTLE_DELAYS_MS),
      _expiry: { handle: undefined as ReturnType<typeof setTimeout> | undefined },
      _realtime: inject(RealtimeConnection, { optional: true }),
      _notices: { current: noticeFollower(0) },
      _life: {
        destroyed: false,
        waits: new Set<() => void>(),
        write: Promise.resolve<unknown>(undefined),
      },
    })),
    withComputed((store) => {
      const bound: Signal<boolean> = computed(
        (): boolean => store._userId() === store._workspace.user().id,
      );
      return {
        message: (): StatusMessage | null => (bound() ? store._message() : null),
        loaded: (): boolean => bound() && store._loaded(),
        version: (): number | null => (bound() && store._loaded() ? store._version() : null),
        readFailed: (): boolean => bound() && store._failedAt() > store._established(),
        reading: (): boolean => store._reading() > 0,
        writing: (): StatusMessageWrite | null => store._writing(),
      };
    }),
    withMethods((store) => {
      const stopExpiry: () => void = (): void => {
        clearTimeout(store._expiry.handle);
        store._expiry.handle = undefined;
      };
      const scheduleExpiry: (message: StatusMessage | null) => void = (
        message: StatusMessage | null,
      ): void => {
        stopExpiry();
        if (message?.clearsAt === null || message === null) return;
        const clearsAt: number = message.clearsAt;
        store._expiry.handle = setTimeout(
          (): void => {
            store._expiry.handle = undefined;
            if (store._message() !== message) return;
            if (Date.now() < clearsAt) {
              scheduleExpiry(message);
              return;
            }
            patchState(store, { _message: null });
          },
          Math.min(Math.max(clearsAt - Date.now(), 0), MAX_TIMER_DELAY),
        );
      };
      const wait: (ms: number) => Promise<void> = (ms: number): Promise<void> =>
        new Promise<void>((resolve: () => void): void => {
          const stop: () => void = (): void => {
            clearTimeout(timer);
            store._life.waits.delete(stop);
            resolve();
          };
          const timer: ReturnType<typeof setTimeout> = setTimeout(stop, ms);
          store._life.waits.add(stop);
        });
      const live: (epoch: number) => boolean = (epoch: number): boolean =>
        !store._life.destroyed && epoch === store._epoch();
      const begin: () => number = (): number => {
        const origin: number = store._started() + 1;
        patchState(store, { _started: origin });
        return origin;
      };
      const apply: (
        snapshot: StatusMessageSnapshot,
        epoch: number,
        origin: number,
        writes?: number,
      ) => boolean = (
        snapshot: StatusMessageSnapshot,
        epoch: number,
        origin: number,
        writes?: number,
      ): boolean => {
        if (epoch !== store._epoch()) return false;
        if (writes !== undefined && writes !== store._writes()) return false;
        const known: number | null = store._version();
        if (snapshot.version !== null && known !== null && snapshot.version < known) return false;
        const message: StatusMessage | null =
          snapshot.message !== null &&
          snapshot.message.clearsAt !== null &&
          snapshot.message.clearsAt <= Date.now()
            ? null
            : snapshot.message;
        patchState(store, {
          _message: message,
          _version: snapshot.version,
          _loaded: true,
          _established: Math.max(store._established(), origin),
        });
        scheduleExpiry(message);
        return true;
      };
      const applyWrite: (
        snapshot: StatusMessageSnapshot,
        epoch: number,
        origin: number,
      ) => boolean = (snapshot: StatusMessageSnapshot, epoch: number, origin: number): boolean => {
        if (!apply(snapshot, epoch, origin)) return false;
        patchState(store, { _writes: store._writes() + 1 });
        return true;
      };
      const reread: (
        epoch: number,
        userId: string,
      ) => Promise<StatusMessageSnapshot | null> = async (
        epoch: number,
        userId: string,
      ): Promise<StatusMessageSnapshot | null> => {
        const writes: number = store._writes();
        const origin: number = begin();
        try {
          const snapshot: StatusMessageSnapshot = await store._api.read(userId);
          return apply(snapshot, epoch, origin, writes) ? snapshot : null;
        } catch {
          return null;
        }
      };
      const load: () => Promise<void> = async (): Promise<void> => {
        const userId: string | null = store._userId();
        if (userId === null) return;
        const epoch: number = store._epoch();
        const writes: number = store._writes();
        const origin: number = begin();
        patchState(store, { _reading: store._reading() + 1 });
        try {
          apply(await store._api.read(userId), epoch, origin, writes);
        } catch (error: unknown) {
          if (epoch === store._epoch() && !(error instanceof AccountChangedError)) {
            patchState(store, { _failedAt: Math.max(store._failedAt(), origin) });
          }
        } finally {
          if (epoch === store._epoch()) patchState(store, { _reading: store._reading() - 1 });
        }
      };
      const toastOutdated: () => void = (): void => {
        store._toasts.warning(
          $localize`:@@account.status-message.outdated:Your status message changed in the meantime`,
          {
            description: $localize`:@@account.status-message.outdated-text:Its current version is shown: change it again if needed.`,
          },
        );
      };
      const toastUnknown: () => void = (): void => {
        store._toasts.warning(
          $localize`:@@account.status-message.unconfirmed:Your status message could not be confirmed`,
          {
            description: $localize`:@@account.status-message.unconfirmed-text:It may still be applied: check it again in a moment.`,
          },
        );
      };
      const toastCleared: () => void = (): void => {
        store._toasts.success($localize`:@@account.status-message.cleared:Status message cleared`, {
          description: $localize`:@@account.status-message.cleared-text:Your colleagues no longer see a message next to your name.`,
        });
      };
      const toastSaved: (input: StatusMessageInput) => void = (input: StatusMessageInput): void => {
        store._toasts.success($localize`:@@account.status-message.set:Status message set`, {
          description: statusMessageSummary(
            store._message() ?? { ...input, clearsAt: null },
            store._locale,
          ),
        });
      };
      const reconcile: (
        epoch: number,
        userId: string,
        confirmed: (snapshot: StatusMessageSnapshot) => boolean,
      ) => Promise<Settlement> = async (
        epoch: number,
        userId: string,
        confirmed: (snapshot: StatusMessageSnapshot) => boolean,
      ): Promise<Settlement> => {
        for (let attempt: number = 0; attempt <= store._delays.length; attempt += 1) {
          if (attempt > 0) await wait(store._delays[attempt - 1] ?? 0);
          if (!live(epoch)) return 'cancelled';
          const current: StatusMessageSnapshot | null = await reread(epoch, userId);
          if (!live(epoch)) return 'cancelled';
          if (current !== null && confirmed(current)) return 'confirmed';
        }
        toastUnknown();
        return 'unknown';
      };
      const settle: (
        error: unknown,
        epoch: number,
        userId: string,
        confirmed: (snapshot: StatusMessageSnapshot) => boolean,
        failed: () => void,
      ) => Promise<Settlement> = async (
        error: unknown,
        epoch: number,
        userId: string,
        confirmed: (snapshot: StatusMessageSnapshot) => boolean,
        failed: () => void,
      ): Promise<Settlement> => {
        if (error instanceof AccountChangedError || !live(epoch)) return 'cancelled';
        if (isVersionMismatch(error)) {
          const current: StatusMessageSnapshot | null = await reread(epoch, userId);
          if (!live(epoch)) return 'cancelled';
          if (current === null) {
            failed();
            return 'failed';
          }
          toastOutdated();
          return 'outdated';
        }
        if (!(error instanceof WriteNotSentError) && isUnknownWriteOutcome(error)) {
          return reconcile(epoch, userId, confirmed);
        }
        failed();
        return 'failed';
      };
      const run: (
        kind: StatusMessageWrite,
        write: (
          epoch: number,
          userId: string,
          origin: number,
        ) => Promise<StatusMessageWriteOutcome>,
      ) => Promise<StatusMessageWriteOutcome> = (
        kind: StatusMessageWrite,
        write: (
          epoch: number,
          userId: string,
          origin: number,
        ) => Promise<StatusMessageWriteOutcome>,
      ): Promise<StatusMessageWriteOutcome> => {
        const userId: string | null = store._userId();
        if (userId === null || !store._loaded() || store._writing() !== null) {
          return Promise.resolve('skipped');
        }
        const epoch: number = store._epoch();
        const origin: number = begin();
        patchState(store, { _writing: kind, _writes: store._writes() + 1 });
        const running: Promise<StatusMessageWriteOutcome> = write(epoch, userId, origin).finally(
          (): void => {
            if (epoch === store._epoch()) patchState(store, { _writing: null });
          },
        );
        store._life.write = running;
        return running;
      };
      const clear: (version: number) => Promise<StatusMessageWriteOutcome> = (
        version: number,
      ): Promise<StatusMessageWriteOutcome> =>
        run(
          'clear',
          async (
            epoch: number,
            userId: string,
            origin: number,
          ): Promise<StatusMessageWriteOutcome> => {
            try {
              const snapshot: StatusMessageSnapshot = await store._api.clear(version, userId);
              if (!applyWrite(snapshot, epoch, origin)) return 'cancelled';
              if (snapshot.version === null) void load();
              toastCleared();
              return 'cleared';
            } catch (error: unknown) {
              const outcome: Settlement = await settle(
                error,
                epoch,
                userId,
                (current: StatusMessageSnapshot): boolean =>
                  current.message === null && newer(current, version),
                (): void => {
                  store._toasts.error(
                    $localize`:@@account.status-message.clear-failed:The status message could not be cleared`,
                    {
                      description: $localize`:@@account.status-message.failed-text:Try again in a moment.`,
                    },
                  );
                },
              );
              if (outcome !== 'confirmed') return outcome;
              toastCleared();
              return 'cleared';
            }
          },
        );
      const below: (version: number) => boolean = (version: number): boolean =>
        (store._version() ?? -1) < version;
      // Whether a notice arrived since the last read of the follower started.
      const noticedAgain: (follower: NoticeFollower) => boolean = (
        follower: NoticeFollower,
      ): boolean => follower.again;
      // Waits before the follower's next read; a newer notice, a new binding or the store's end
      // ends it early.
      const pause: (follower: NoticeFollower, ms: number) => Promise<void> = (
        follower: NoticeFollower,
        ms: number,
      ): Promise<void> =>
        new Promise<void>((resolve: () => void): void => {
          const stop: () => void = (): void => {
            clearTimeout(timer);
            store._life.waits.delete(stop);
            if (follower.stop === stop) follower.stop = null;
            resolve();
          };
          const timer: ReturnType<typeof setTimeout> = setTimeout(stop, ms);
          store._life.waits.add(stop);
          follower.stop = stop;
        });
      // Reads the message until its version reaches the latest notice's. A read that fails, answers
      // below it, or is dropped because a write overlapped it (a write's own answer never goes back
      // a version) is tried again after each wait of `STATUS_MESSAGE_SETTLE_DELAYS_MS`; a notice
      // meanwhile reads at once and starts the waits over. It stops once the version is reached,
      // for another account, with the store, or once the waits are spent: the next notice or
      // reconnect reads again. Each account binding has its own follower, so the end of a previous
      // binding's follow never touches the current one's.
      const follow: (follower: NoticeFollower) => Promise<void> = async (
        follower: NoticeFollower,
      ): Promise<void> => {
        if (follower.following) {
          follower.again = true;
          follower.stop?.();
          return;
        }
        follower.following = true;
        let attempt: number = 0;
        try {
          for (;;) {
            follower.again = false;
            await load();
            if (!live(follower.epoch) || !below(follower.latest)) return;
            if (!noticedAgain(follower)) {
              if (attempt >= store._delays.length) return;
              const delay: number = store._delays[attempt];
              attempt += 1;
              await pause(follower, delay);
              if (!live(follower.epoch) || !below(follower.latest)) return;
            }
            if (noticedAgain(follower)) attempt = 0;
          }
        } finally {
          follower.following = false;
        }
      };
      return {
        _stopExpiry: stopExpiry,
        _notice(version: number): void {
          if (store._userId() === null || !below(version)) return;
          const follower: NoticeFollower = store._notices.current;
          follower.latest = Math.max(follower.latest, version);
          void follow(follower);
        },
        _reconnected(): void {
          void load();
        },
        _bind: signalMethod<string>((userId: string): void => {
          if (userId === store._userId()) return;
          stopExpiry();
          store._notices.current.stop?.();
          patchState(store, {
            ...initialState,
            _userId: userId,
            _epoch: store._epoch() + 1,
          });
          store._notices.current = noticeFollower(store._epoch());
          void load();
        }),
        load,
        clear,
        save(input: StatusMessageInput, version: number): Promise<StatusMessageWriteOutcome> {
          const text: string = input.text.trim();
          if (text === '') return clear(version);
          const sent: StatusMessageInput = { ...input, text };
          return run(
            'save',
            async (
              epoch: number,
              userId: string,
              origin: number,
            ): Promise<StatusMessageWriteOutcome> => {
              try {
                const snapshot: StatusMessageSnapshot = await store._api.save(
                  sent,
                  version,
                  userId,
                );
                if (!applyWrite(snapshot, epoch, origin)) return 'cancelled';
                toastSaved(sent);
                return 'saved';
              } catch (error: unknown) {
                const outcome: Settlement = await settle(
                  error,
                  epoch,
                  userId,
                  (current: StatusMessageSnapshot): boolean =>
                    holds(current.message, sent) && newer(current, version),
                  (): void => {
                    store._toasts.error(
                      $localize`:@@account.status-message.failed:The status message could not be saved`,
                      {
                        description: $localize`:@@account.status-message.failed-text:Try again in a moment.`,
                      },
                    );
                  },
                );
                if (outcome !== 'confirmed') return outcome;
                toastSaved(sent);
                return 'saved';
              }
            },
          );
        },
        async settled(): Promise<void> {
          await store._life.write.catch((): void => undefined);
        },
      };
    }),
    withHooks({
      onInit(store): void {
        store._bind(computed((): string => store._workspace.user().id));
        store._realtime?.ownStatusMessageChanges
          .pipe(takeUntilDestroyed())
          .subscribe((version: number): void => {
            store._notice(version);
          });
        store._realtime?.reconnected.pipe(takeUntilDestroyed()).subscribe((): void => {
          store._reconnected();
        });
      },
      onDestroy(store): void {
        store._life.destroyed = true;
        for (const stop of [...store._life.waits]) stop();
        store._stopExpiry();
      },
    }),
  );
}

/**
 * Constant StatusMessageStore
 *
 * @description
 * The person's status message (`GET`, `PUT`, `DELETE /v1/me/status-message`), provided on the
 * `/:org` route by `provideStatusMessage()`, so the account menu of both shells and the profile
 * share it across organization switches; it dies with that route (sign-out). It binds to
 * `WORKSPACE_CONTEXT`'s user: another account resets it and reads again, late answers of the
 * previous one are dropped, and `message` shows nothing held for another account.
 *
 * - Reads: once bound, then whenever a caller calls `load()` (the menu and the dialog when they
 *   open, the profile when it shows). A read never replaces a newer version (the version never
 *   goes back), and the message is hidden at `clearsAt` by a local timer, without a request.
 * - Writes: one at a time, each with `If-Match` on the version its draft started from (`version`
 *   when the draft was set up), never the latest one read, so a message read meanwhile is never
 *   overwritten or cleared unseen: the write answers `412`. Nothing is written before a read or a
 *   write confirmed a version. An empty text clears. `412 request.version-mismatch` reads again,
 *   shows the current message and toasts that it changed. A write without a known outcome (no
 *   answer, a timeout, `408`, `5xx`) is never sent again: the message is read at once, then after
 *   each wait of `STATUS_MESSAGE_SETTLE_DELAYS_MS`, the write staying on its way meanwhile. A read
 *   can only confirm it, with a version past the one the write was made from and the message sent
 *   (none for a clear): `saved`, `cleared`. Content alone proves nothing, since a renewal saves the
 *   same message; a read showing something else proves nothing either, since the write may still
 *   land after it, and is only shown as the last known message. When no read confirms it, the
 *   outcome stays `unknown` with a warning that it may still apply; the caller keeps its draft,
 *   whose next write, with the draft's version, answers `412` if anything landed. A read started
 *   before a write started, or before its own answer was applied, is dropped, so it cannot bring
 *   back a message the write replaced or cleared. A refusal, or a write never sent (the account
 *   check under the session lock did not answer in time, among others), toasts the failure. A
 *   write for an account the session no longer holds stops silently (`cancelled`).
 *
 * @type {ReturnType<typeof createStatusMessageStore>}
 */
export const StatusMessageStore: ReturnType<typeof createStatusMessageStore> =
  createStatusMessageStore();
