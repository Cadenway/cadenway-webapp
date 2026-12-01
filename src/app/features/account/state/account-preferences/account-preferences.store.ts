import { computed, inject, type Signal, type Type } from '@angular/core';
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
import { ShortcutsService } from '@core/shortcuts';
import { MotionService } from '@core/theme';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import {
  type AccountPreferenceOption,
  DATE_FORMAT_OPTIONS,
  WEEK_START_OPTIONS,
} from '../../constants/account-preferences/account-preferences.constants';
import { AccountPreferencesApi } from '../../data-access/services/account-preferences-api/account-preferences-api.service';
import { AccountChangedError } from '../../data-access/services/notification-preferences-api/account-changed.error';
import { isVersionMismatch } from '../../data-access/services/notification-preferences-api/notification-preferences-api.service';
import { WriteNotSentError } from '../../data-access/services/notification-preferences-api/write-not-sent.error';
import {
  type AccountPreferenceChange,
  type AccountPreferenceKey,
  type AccountPreferences,
  type AccountPreferencesSettings,
  type AccountPreferencesWrite,
  DEFAULT_ACCOUNT_PREFERENCES,
} from '../../models/account-preferences/account-preferences.interface';
import { ACCOUNT_PREFERENCES_SETTLE_DELAYS_MS } from './account-preferences-settle-delays.token';

/**
 * Type PreferenceOutcome
 *
 * @description
 * How a preference change ended: saved, refused (or answered without it), unknown after the
 * reads that could not confirm it, or cancelled once the account or the store changed.
 *
 * @type {'saved' | 'refused' | 'unknown' | 'cancelled'}
 */
type PreferenceOutcome = 'saved' | 'refused' | 'unknown' | 'cancelled';

/**
 * Interface AccountPreferencesState
 *
 * @description
 * The private state of `AccountPreferencesStore`.
 */
interface AccountPreferencesState {
  // #region Properties
  /**
   * Property _userId
   *
   * @description
   * The account the store is bound to.
   *
   * @type {string | null}
   */
  _userId: string | null;

  /**
   * Property _settings
   *
   * @description
   * The newest preferences read or answered for that account, with their version; a read or an
   * answer of an older version never replaces them.
   *
   * @type {AccountPreferencesSettings | null}
   */
  _settings: AccountPreferencesSettings | null;

  /**
   * Property _pending
   *
   * @description
   * The picks not settled yet, shown over the confirmed preferences.
   *
   * @type {Partial<AccountPreferences>}
   */
  _pending: Partial<AccountPreferences>;

  /**
   * Property _readFailed
   *
   * @description
   * Whether the latest read failed before any preferences were known.
   *
   * @type {boolean}
   */
  _readFailed: boolean;

  /**
   * Property _epoch
   *
   * @description
   * Binding generation: a new account starts a new one, and answers of an older one are dropped.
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
 * Unbound, nothing read.
 *
 * @type {AccountPreferencesState}
 */
const initialState: AccountPreferencesState = {
  _userId: null,
  _settings: null,
  _pending: {},
  _readFailed: false,
  _epoch: 0,
};

/**
 * Function without
 *
 * @description
 * The pending picks without one preference.
 *
 * @param {Partial<AccountPreferences>} pending - The pending picks.
 * @param {AccountPreferenceKey} key - The preference settled.
 * @returns {Partial<AccountPreferences>} The other pending picks.
 */
function without(
  pending: Partial<AccountPreferences>,
  key: AccountPreferenceKey,
): Partial<AccountPreferences> {
  return Object.fromEntries(
    Object.entries(pending).filter(([name]: [string, unknown]): boolean => name !== key),
  );
}

/**
 * Function committedUserId
 *
 * @description
 * The signed-in person's id, or null while the workspace resolver has not committed the
 * context yet. The store is created by an environment initializer of the `/:org` route, whose
 * injector exists before that resolver runs, and the context throws when read that early; the
 * read is still tracked, so the id follows as soon as the context is committed.
 *
 * @param {WorkspaceContextPort} workspace - The workspace context.
 * @returns {string | null} The id, or null before the context is committed.
 */
function committedUserId(workspace: WorkspaceContextPort): string | null {
  try {
    return workspace.user().id;
  } catch {
    return null;
  }
}

/**
 * Function labelOf
 *
 * @description
 * The label of a picked option, for the confirmation toast.
 *
 * @param {readonly AccountPreferenceOption<string>[]} options - The control's options.
 * @param {string} value - The value saved.
 * @returns {string} Its label, or the value itself.
 */
function labelOf(options: readonly AccountPreferenceOption<string>[], value: string): string {
  return (
    options.find((option: AccountPreferenceOption<string>): boolean => option.value === value)
      ?.label ?? value
  );
}

/**
 * Interface AccountPreferencesStoreInstance
 *
 * @description
 * The public face of `AccountPreferencesStore`.
 */
interface AccountPreferencesStoreInstance {
  // #region Properties
  /**
   * Property supported
   *
   * @description
   * Whether the account read carries the five preferences, so the section offers them.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly supported: Signal<boolean>;

  /**
   * Property loaded
   *
   * @description
   * Whether the account has been read for the bound person.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly loaded: Signal<boolean>;

  /**
   * Property readFailed
   *
   * @description
   * Whether the read failed while nothing is known.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly readFailed: Signal<boolean>;

  /**
   * Property shown
   *
   * @description
   * What the controls show: the pending picks over the confirmed preferences, or null when the
   * preferences are not offered.
   *
   * @type {Signal<AccountPreferences | null>}
   * @readonly
   */
  readonly shown: Signal<AccountPreferences | null>;

  /**
   * Property preferences
   *
   * @description
   * The preferences the application applies: the shown ones, or the contract's defaults while
   * they are unknown or not served (`ACCOUNT_PREFERENCES`).
   *
   * @type {Signal<AccountPreferences>}
   * @readonly
   */
  readonly preferences: Signal<AccountPreferences>;
  // #endregion

  // #region Methods
  /**
   * Method load
   *
   * @description
   * Reads the account's preferences again.
   *
   * @returns {Promise<void>} Resolves once the read settled.
   */
  load(): Promise<void>;

  /**
   * Method choose
   *
   * @description
   * Shows a pick at once and saves it alone.
   *
   * @param {AccountPreferenceChange} change - The preference and its picked value.
   */
  choose(change: AccountPreferenceChange): void;
  // #endregion
}

/**
 * Function createAccountPreferencesStore
 *
 * @description
 * Builds `AccountPreferencesStore`, typed by its public face.
 *
 * @returns {Type<AccountPreferencesStoreInstance>} The store class.
 */
function createAccountPreferencesStore(): Type<AccountPreferencesStoreInstance> {
  return signalStore(
    withState(initialState),
    withProps(() => ({
      _api: inject(AccountPreferencesApi),
      _workspace: inject<WorkspaceContextPort>(WORKSPACE_CONTEXT),
      _toasts: inject(CwToastService),
      _shortcuts: inject(ShortcutsService),
      _motion: inject(MotionService),
      _delays: inject(ACCOUNT_PREFERENCES_SETTLE_DELAYS_MS),
      _life: {
        destroyed: false,
        waits: new Set<() => void>(),
        queue: Promise.resolve(),
        failureToast: null as string | null,
      },
    })),
    withComputed((store) => {
      const currentUserId: Signal<string | null> = computed((): string | null =>
        committedUserId(store._workspace),
      );
      const bound: Signal<boolean> = computed(
        (): boolean => store._userId() !== null && store._userId() === currentUserId(),
      );
      const shown: Signal<AccountPreferences | null> = computed((): AccountPreferences | null => {
        const preferences: AccountPreferences | null | undefined = store._settings()?.preferences;
        if (!bound() || !preferences) return null;
        return { ...preferences, ...store._pending() };
      });
      return {
        _currentUserId: currentUserId,
        supported: (): boolean => shown() !== null,
        loaded: (): boolean => bound() && store._settings() !== null,
        readFailed: (): boolean => bound() && store._readFailed(),
        shown,
        preferences: (): AccountPreferences => shown() ?? DEFAULT_ACCOUNT_PREFERENCES,
      };
    }),
    withMethods((store) => {
      const live: (epoch: number) => boolean = (epoch: number): boolean =>
        !store._life.destroyed && epoch === store._epoch();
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
      const apply: (settings: AccountPreferencesSettings, epoch: number) => boolean = (
        settings: AccountPreferencesSettings,
        epoch: number,
      ): boolean => {
        if (!live(epoch)) return false;
        const known: AccountPreferencesSettings | null = store._settings();
        if (known !== null && settings.version < known.version) return false;
        patchState(store, { _settings: settings, _readFailed: false });
        return true;
      };
      // A reread answers the newest settings the store accepted, never its own answer: a load
      // that applied a newer version meanwhile wins over an older reread, so a 412 or a lost
      // answer is settled against what the store shows, not against a stale read.
      const reread: (
        epoch: number,
        userId: string,
      ) => Promise<AccountPreferencesSettings | null> = async (
        epoch: number,
        userId: string,
      ): Promise<AccountPreferencesSettings | null> => {
        try {
          apply(await store._api.read(userId), epoch);
        } catch {
          return null;
        }
        return live(epoch) ? store._settings() : null;
      };
      const load: () => Promise<void> = async (): Promise<void> => {
        const userId: string | null = store._userId();
        if (userId === null) return;
        const epoch: number = store._epoch();
        try {
          apply(await store._api.read(userId), epoch);
        } catch (error: unknown) {
          if (
            live(epoch) &&
            !(error instanceof AccountChangedError) &&
            store._settings() === null
          ) {
            patchState(store, { _readFailed: true });
          }
        }
      };
      const settleUnknown: (
        change: AccountPreferenceChange,
        version: number,
        epoch: number,
        userId: string,
      ) => Promise<PreferenceOutcome> = async (
        change: AccountPreferenceChange,
        version: number,
        epoch: number,
        userId: string,
      ): Promise<PreferenceOutcome> => {
        for (let attempt: number = 0; attempt <= store._delays.length; attempt += 1) {
          if (attempt > 0) await wait(store._delays[attempt - 1] ?? 0);
          if (!live(epoch)) return 'cancelled';
          const settings: AccountPreferencesSettings | null = await reread(epoch, userId);
          if (!live(epoch)) return 'cancelled';
          if (
            settings !== null &&
            settings.version > version &&
            settings.preferences?.[change.key] === change.value
          ) {
            return 'saved';
          }
        }
        return 'unknown';
      };
      const write: (
        change: AccountPreferenceChange,
        version: number,
        epoch: number,
        userId: string,
        resent: boolean,
      ) => Promise<PreferenceOutcome> = async (
        change: AccountPreferenceChange,
        version: number,
        epoch: number,
        userId: string,
        resent: boolean,
      ): Promise<PreferenceOutcome> => {
        let answer: AccountPreferencesWrite;
        try {
          answer = await store._api.write(change, version, userId);
        } catch (error: unknown) {
          if (error instanceof AccountChangedError || !live(epoch)) return 'cancelled';
          if (error instanceof WriteNotSentError) return 'refused';
          if (isVersionMismatch(error)) {
            const settings: AccountPreferencesSettings | null = await reread(epoch, userId);
            if (!live(epoch)) return 'cancelled';
            if (settings?.preferences == null) return 'refused';
            if (settings.preferences[change.key] === change.value) return 'saved';
            if (resent) return 'refused';
            return write(change, settings.version, epoch, userId, true);
          }
          if (isUnknownWriteOutcome(error)) return settleUnknown(change, version, epoch, userId);
          return 'refused';
        }
        if (!live(epoch)) return 'cancelled';
        apply(answer.settings, epoch);
        return answer.saved ? 'saved' : 'refused';
      };
      const toastSaved: (change: AccountPreferenceChange) => void = (
        change: AccountPreferenceChange,
      ): void => {
        let description: string;
        if (change.key === 'dateFormat') {
          const value: string = labelOf(DATE_FORMAT_OPTIONS, change.value);
          description = $localize`:@@account.preferences.saved-date-text:Date format: ${value}:value:. Applied on all your devices.`;
        } else if (change.key === 'weekStart') {
          const value: string = labelOf(WEEK_START_OPTIONS, change.value);
          description = $localize`:@@account.preferences.saved-week-text:Week start: ${value}:value:. Applied on all your devices.`;
        } else {
          return;
        }
        store._toasts.success($localize`:@@account.preferences.saved:Preference saved`, {
          description,
        });
      };
      const toastFailed: () => void = (): void => {
        if (store._life.failureToast !== null) store._toasts.dismiss(store._life.failureToast);
        store._life.failureToast = store._toasts.error(
          $localize`:@@account.preferences.save-failed:Could not save`,
          {
            description: $localize`:@@account.preferences.preference-failed-text:The previous setting is back. Try again in a moment.`,
          },
        );
      };
      const toastUnknown: () => void = (): void => {
        store._toasts.warning(
          $localize`:@@account.preferences.preference-unconfirmed:Could not confirm the preference`,
          {
            description: $localize`:@@account.preferences.preference-unconfirmed-text:The server did not answer. Your choice may still be saved: check it again in a moment.`,
          },
        );
      };
      const send: (
        key: AccountPreferenceKey,
        epoch: number,
        userId: string,
      ) => Promise<void> = async (
        key: AccountPreferenceKey,
        epoch: number,
        userId: string,
      ): Promise<void> => {
        if (!live(epoch)) return;
        const pick: AccountPreferences[AccountPreferenceKey] | undefined = store._pending()[key];
        if (pick === undefined) return;
        const settings: AccountPreferencesSettings | null = store._settings();
        if (settings?.preferences == null || settings.preferences[key] === pick) {
          patchState(store, { _pending: without(store._pending(), key) });
          return;
        }
        const change: AccountPreferenceChange = { key, value: pick } as AccountPreferenceChange;
        const outcome: PreferenceOutcome = await write(
          change,
          settings.version,
          epoch,
          userId,
          false,
        );
        if (!live(epoch) || store._pending()[key] !== pick) return;
        patchState(store, { _pending: without(store._pending(), key) });
        if (outcome === 'cancelled') return;
        if (outcome === 'saved') toastSaved(change);
        else if (outcome === 'refused') toastFailed();
        else toastUnknown();
      };
      return {
        _bind: signalMethod<string | null>((userId: string | null): void => {
          if (userId === null || store._userId() === userId) return;
          patchState(store, {
            _userId: userId,
            _settings: null,
            _pending: {},
            _readFailed: false,
            _epoch: store._epoch() + 1,
          });
          store._life.queue = Promise.resolve();
          void load();
        }),
        _applyShortcuts: signalMethod<boolean>((enabled: boolean): void => {
          store._shortcuts.setSingleKeyShortcutsEnabled(enabled);
        }),
        _applyMotion: signalMethod<boolean>((reduced: boolean): void => {
          store._motion.setReducedMotion(reduced);
        }),
        load,
        choose(change: AccountPreferenceChange): void {
          const shown: AccountPreferences | null = store.shown();
          const userId: string | null = store._userId();
          if (shown === null || userId === null || shown[change.key] === change.value) return;
          const epoch: number = store._epoch();
          patchState(store, { _pending: { ...store._pending(), [change.key]: change.value } });
          store._life.queue = store._life.queue.then((): Promise<void> =>
            send(change.key, epoch, userId),
          );
        },
      };
    }),
    withHooks({
      onInit(store): void {
        store._bind(store._currentUserId);
        store._applyShortcuts(computed((): boolean => store.preferences().singleKeyShortcuts));
        store._applyMotion(computed((): boolean => store.preferences().reducedMotion));
      },
      onDestroy(store): void {
        store._life.destroyed = true;
        for (const stop of [...store._life.waits]) stop();
        store._shortcuts.setSingleKeyShortcutsEnabled(
          DEFAULT_ACCOUNT_PREFERENCES.singleKeyShortcuts,
        );
        store._motion.setReducedMotion(DEFAULT_ACCOUNT_PREFERENCES.reducedMotion);
      },
    }),
  );
}

/**
 * Constant AccountPreferencesStore
 *
 * @description
 * The account's preferences of Account › Preferences (date format, week start, list density,
 * reduced motion, single-key shortcuts), provided on `/:org` by `provideAccountPreferences()` so
 * every organization of the session shares one copy, and destroyed with that route on sign-out.
 *
 * - It binds to `WORKSPACE_CONTEXT`'s user: another account resets it and reads again, and late
 *   answers of the previous one are dropped. The API checks the session's account under the
 *   session lock before every call.
 * - Fail-closed: the preferences are offered (`supported`) only while the newest read or answer
 *   carries all five; an older server neither returns nor saves them.
 * - Each pick shows at once and saves alone (`PATCH /v1/me` with `If-Match` on the newest
 *   version known), one write at a time in the order of the picks; a later pick of the same
 *   preference is sent by its own turn, and a pick back to the confirmed value sends nothing.
 *   A read or an answer of an older version never replaces a newer one.
 * - A `200` saves only when the answer carries the value sent; otherwise, like a refusal or a
 *   write never sent, the pick goes back to the confirmed value with `Could not save`.
 *   `412 request.version-mismatch` reads again: a read holding the value counts as saved,
 *   otherwise the pick is sent once more against the version read. A write without a known
 *   outcome (no answer, `408`, `5xx`) is never sent again: the account is read at once, then 2, 4
 *   and 8 s later, and only a read past the version sent and holding the value confirms it; if
 *   none does, the last read value shows with a warning that the pick may still apply.
 * - It applies `singleKeyShortcuts` to `ShortcutsService` and `reducedMotion` to `MotionService`
 *   at once (the shown value), and puts both back to their defaults (shortcuts on, motion
 *   following the device) when destroyed. The date format, the week start and the list density
 *   are read by the screens through `ACCOUNT_PREFERENCES` and its helpers.
 *
 * @type {ReturnType<typeof createAccountPreferencesStore>}
 */
export const AccountPreferencesStore: ReturnType<typeof createAccountPreferencesStore> =
  createAccountPreferencesStore();
