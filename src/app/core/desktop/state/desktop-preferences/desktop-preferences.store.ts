import { computed, inject, type Signal, type Type } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

import type { DesktopBridge } from '../../models/desktop-bridge/desktop-bridge.interface';
import type {
  DesktopPreferenceKey,
  DesktopPreferences,
} from '../../models/desktop-preferences/desktop-preferences.interface';
import { DESKTOP_BRIDGE } from '../../tokens/desktop-bridge/desktop-bridge.token';

/**
 * Type DesktopPreferencesStatus
 *
 * @description
 * Where the read of the shell's settings stands.
 *
 * @type {'idle' | 'loading' | 'ready' | 'failed'}
 */
type DesktopPreferencesStatus = 'idle' | 'loading' | 'ready' | 'failed';

/**
 * Interface DesktopPreferencesState
 *
 * @description
 * The settings the shell confirmed, the changes still being written and the state of the read.
 */
interface DesktopPreferencesState {
  // #region Properties
  /**
   * Property _confirmed
   *
   * @description
   * The settings as the shell last answered them, or null before the first read succeeds.
   *
   * @type {DesktopPreferences | null}
   * @readonly
   */
  readonly _confirmed: DesktopPreferences | null;

  /**
   * Property _pending
   *
   * @description
   * The values being written, shown at once over the confirmed ones.
   *
   * @type {Partial<DesktopPreferences>}
   * @readonly
   */
  readonly _pending: Partial<DesktopPreferences>;

  /**
   * Property _status
   *
   * @description
   * The state of the read.
   *
   * @type {DesktopPreferencesStatus}
   * @readonly
   */
  readonly _status: DesktopPreferencesStatus;
  // #endregion
}

/**
 * Interface DesktopPreferencesStoreInstance
 *
 * @description
 * The desktop shell's settings, shared by the features that follow them.
 */
export interface DesktopPreferencesStoreInstance {
  // #region Properties
  /**
   * Property readable
   *
   * @description
   * Whether the shell offers its settings (`preferences.read`).
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly readable: Signal<boolean>;

  /**
   * Property writable
   *
   * @description
   * Whether the shell lets the application change them (`preferences.read` and
   * `preferences.write`).
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly writable: Signal<boolean>;

  /**
   * Property preferences
   *
   * @description
   * The settings with the changes being written, or null before the first read succeeds.
   *
   * @type {Signal<DesktopPreferences | null>}
   * @readonly
   */
  readonly preferences: Signal<DesktopPreferences | null>;

  /**
   * Property loading
   *
   * @description
   * Whether the settings are being read with none to show yet.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly loading: Signal<boolean>;

  /**
   * Property failed
   *
   * @description
   * Whether the last read failed.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly failed: Signal<boolean>;

  /**
   * Property notifications
   *
   * @description
   * Whether system notifications are on: the setting once read, true for a shell without
   * `preferences.read` (it keeps no such setting), false while unread or after a failed read.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly notifications: Signal<boolean>;

  /**
   * Property badge
   *
   * @description
   * Whether the icon badge is on, read as `notifications` is.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly badge: Signal<boolean>;
  // #endregion

  // #region Methods
  /**
   * Method load
   *
   * @description
   * Reads the settings from the shell, unless they are being read; after a failure it reads again
   * (`Retry`). Nothing without `preferences.read`.
   *
   * @returns {Promise<void>} Resolves once the read settles.
   */
  load(): Promise<void>;

  /**
   * Method change
   *
   * @description
   * Writes one setting: it shows at once, then the shell's answer replaces all of them. A refusal
   * shows the confirmed value again, unless a later change of that setting is pending.
   *
   * @param {DesktopPreferenceKey} key - The setting.
   * @param {boolean} value - Its new value.
   * @returns {Promise<boolean>} True once written; false when refused, without
   * `preferences.write` or before the settings were read.
   */
  change(key: DesktopPreferenceKey, value: boolean): Promise<boolean>;
  // #endregion
}

/**
 * Constant initialState
 *
 * @description
 * Nothing read and nothing being written.
 *
 * @type {DesktopPreferencesState}
 */
const initialState: DesktopPreferencesState = { _confirmed: null, _pending: {}, _status: 'idle' };

/**
 * Function withoutPending
 *
 * @description
 * The pending changes without one setting, when it still holds the given value.
 *
 * @param {Partial<DesktopPreferences>} pending - The pending changes.
 * @param {DesktopPreferenceKey} key - The setting.
 * @param {boolean} value - The value that was written.
 * @returns {Partial<DesktopPreferences>} The remaining changes.
 */
function withoutPending(
  pending: Partial<DesktopPreferences>,
  key: DesktopPreferenceKey,
  value: boolean,
): Partial<DesktopPreferences> {
  if (pending[key] !== value) return pending;
  return Object.fromEntries(
    Object.entries(pending).filter(([name]: [string, unknown]) => name !== key),
  );
}

/**
 * Function createDesktopPreferencesStore
 *
 * @description
 * Creates the desktop settings store.
 *
 * @returns {Type<DesktopPreferencesStoreInstance>} Injectable store constructor.
 */
function createDesktopPreferencesStore(): Type<DesktopPreferencesStoreInstance> {
  return signalStore(
    { providedIn: 'root' },
    withState(initialState),
    withComputed((store) => {
      const bridge: DesktopBridge = inject(DESKTOP_BRIDGE);
      const readable: boolean = bridge.supports('preferences.read');
      const preferences: Signal<DesktopPreferences | null> = computed(
        (): DesktopPreferences | null => {
          const confirmed: DesktopPreferences | null = store._confirmed();
          return confirmed === null ? null : { ...confirmed, ...store._pending() };
        },
      );
      const writable: boolean = readable && bridge.supports('preferences.write');
      return {
        readable: computed((): boolean => readable),
        writable: computed((): boolean => writable),
        preferences,
        loading: computed(
          (): boolean => store._status() === 'loading' && store._confirmed() === null,
        ),
        failed: computed((): boolean => store._status() === 'failed'),
        notifications: computed((): boolean => !readable || preferences()?.notifications === true),
        badge: computed((): boolean => !readable || preferences()?.badge === true),
      };
    }),
    withMethods((store, bridge: DesktopBridge = inject(DESKTOP_BRIDGE)) => ({
      async load(): Promise<void> {
        if (!store.readable() || store._status() === 'loading') return;
        patchState(store, { _status: 'loading' });
        try {
          const confirmed: DesktopPreferences = await bridge.getPreferences();
          patchState(store, { _confirmed: confirmed, _status: 'ready' });
        } catch {
          patchState(store, { _status: 'failed' });
        }
      },
      async change(key: DesktopPreferenceKey, value: boolean): Promise<boolean> {
        if (!store.writable() || store._confirmed() === null) return false;
        patchState(store, { _pending: { ...store._pending(), [key]: value } });
        try {
          const confirmed: DesktopPreferences = await bridge.setPreferences({ [key]: value });
          patchState(store, {
            _confirmed: confirmed,
            _pending: withoutPending(store._pending(), key, value),
          });
          return true;
        } catch {
          patchState(store, { _pending: withoutPending(store._pending(), key, value) });
          return false;
        }
      },
    })),
  );
}

/**
 * Constant DesktopPreferencesStore
 *
 * @description
 * Root store of the desktop shell's settings (`preferences.read`, `preferences.write`), read by
 * Account's Preferences page, which shows and changes them, and by the inbox, which follows the
 * notifications and badge settings. The settings belong to the device, not to the person, so the
 * store is never reset. In a browser, or with a shell without `preferences.read`, it reads
 * nothing.
 *
 * @type {ReturnType<typeof createDesktopPreferencesStore>}
 */
export const DesktopPreferencesStore: ReturnType<typeof createDesktopPreferencesStore> =
  createDesktopPreferencesStore();
