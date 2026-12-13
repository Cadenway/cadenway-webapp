import {
  Component,
  computed,
  input,
  type InputSignal,
  linkedSignal,
  output,
  type OutputEmitterRef,
  type Signal,
  type WritableSignal,
} from '@angular/core';
import { disabled, type FieldTree, form, FormField } from '@angular/forms/signals';
import { CwAlert, CwAlertActions, CwAlertDescription } from '@cadenway/ui/components/alert';
import { CwButton } from '@cadenway/ui/components/button';
import { CwCard } from '@cadenway/ui/components/card';
import { CwKbd } from '@cadenway/ui/components/kbd';
import { CwSkeleton } from '@cadenway/ui/components/skeleton';
import { CwSwitch } from '@cadenway/ui/components/switch';
import { NgIcon } from '@ng-icons/core';

import type { DesktopPreferenceKey, DesktopPreferences, DesktopUpdateCheck } from '@core/desktop';

/**
 * Type DesktopUpdateState
 *
 * @description
 * Where the check for updates stands: not asked, running, or its outcome.
 *
 * @type {'idle' | 'checking' | DesktopUpdateCheck}
 */
export type DesktopUpdateState = 'idle' | 'checking' | DesktopUpdateCheck;

/**
 * Interface DesktopSettingChange
 *
 * @description
 * A switch the person turned.
 */
export interface DesktopSettingChange {
  // #region Properties
  /**
   * Property key
   *
   * @description
   * The setting.
   *
   * @type {DesktopPreferenceKey}
   * @readonly
   */
  readonly key: DesktopPreferenceKey;

  /**
   * Property value
   *
   * @description
   * Its new value.
   *
   * @type {boolean}
   * @readonly
   */
  readonly value: boolean;
  // #endregion
}

/**
 * Interface DesktopSettingsModel
 *
 * @description
 * The switches of the card, an optional setting the shell left out reading as off (its switch is
 * hidden).
 */
interface DesktopSettingsModel {
  // #region Properties
  /**
   * Property notifications
   *
   * @description
   * System notifications.
   *
   * @type {boolean}
   */
  notifications: boolean;

  /**
   * Property badge
   *
   * @description
   * Badge on the icon.
   *
   * @type {boolean}
   */
  badge: boolean;

  /**
   * Property launchAtLogin
   *
   * @description
   * Launch when the computer starts.
   *
   * @type {boolean}
   */
  launchAtLogin: boolean;

  /**
   * Property closeToTray
   *
   * @description
   * Close to the system tray.
   *
   * @type {boolean}
   */
  closeToTray: boolean;

  /**
   * Property globalShortcut
   *
   * @description
   * Global shortcut.
   *
   * @type {boolean}
   */
  globalShortcut: boolean;
  // #endregion
}

/**
 * Component DesktopAppCard
 *
 * @description
 * The `Desktop app` card of Account › Preferences (mockup `Bureau.dc.html`, screen `préférences`):
 * the switches of the desktop shell's settings in the mockup's order (system notifications, badge
 * on the icon, launch at startup, close to the tray, global shortcut `Ctrl Shift Space`), an
 * optional one only when the shell offers it, then the version line and `Check for updates`. The
 * switches are a Signal Form over the settings it is given; each turn emits `changed`, and all of
 * them are disabled when the shell cannot change its settings. While the settings are read it
 * shows skeleton rows; a failed read shows an alert with `Retry`. The version line follows the
 * check: checking, latest version, downloading, ready or unavailable.
 */
@Component({
  selector: 'cw-desktop-app-card',
  imports: [
    CwAlert,
    CwAlertActions,
    CwAlertDescription,
    CwButton,
    CwCard,
    CwKbd,
    CwSkeleton,
    CwSwitch,
    FormField,
    NgIcon,
  ],
  templateUrl: './desktop-app-card.component.html',
})
export class DesktopAppCard {
  // #region Properties
  /**
   * Property preferences
   *
   * @description
   * The shell's settings, or null while unread.
   *
   * @type {InputSignal<DesktopPreferences | null>}
   * @readonly
   */
  public readonly preferences: InputSignal<DesktopPreferences | null> =
    input.required<DesktopPreferences | null>();

  /**
   * Property loading
   *
   * @description
   * Whether the settings are being read.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly loading: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property failed
   *
   * @description
   * Whether the last read failed.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly failed: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property writable
   *
   * @description
   * Whether the shell lets the switches change its settings.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly writable: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property version
   *
   * @description
   * The shell's version, or null when unknown.
   *
   * @type {InputSignal<string | null>}
   * @readonly
   */
  public readonly version: InputSignal<string | null> = input<string | null>(null);

  /**
   * Property checkable
   *
   * @description
   * Whether the shell can look for updates, which shows `Check for updates`.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly checkable: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property update
   *
   * @description
   * Where the check for updates stands.
   *
   * @type {InputSignal<DesktopUpdateState>}
   * @readonly
   */
  public readonly update: InputSignal<DesktopUpdateState> = input<DesktopUpdateState>('idle');

  /**
   * Property changed
   *
   * @description
   * Emits each switch the person turns.
   *
   * @type {OutputEmitterRef<DesktopSettingChange>}
   * @readonly
   */
  public readonly changed: OutputEmitterRef<DesktopSettingChange> = output<DesktopSettingChange>();

  /**
   * Property retried
   *
   * @description
   * Emits when the person asks to read the settings again.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly retried: OutputEmitterRef<void> = output();

  /**
   * Property checked
   *
   * @description
   * Emits when the person asks to look for updates.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly checked: OutputEmitterRef<void> = output();

  /**
   * Property model
   *
   * @description
   * The switches, following the settings each time they change.
   *
   * @type {WritableSignal<DesktopSettingsModel>}
   * @readonly
   */
  protected readonly model: WritableSignal<DesktopSettingsModel> = linkedSignal(
    (): DesktopSettingsModel => {
      const preferences: DesktopPreferences | null = this.preferences();
      return {
        notifications: preferences?.notifications ?? false,
        badge: preferences?.badge ?? false,
        launchAtLogin: preferences?.launchAtLogin ?? false,
        closeToTray: preferences?.closeToTray ?? false,
        globalShortcut: preferences?.globalShortcut ?? false,
      };
    },
  );

  /**
   * Property settingsForm
   *
   * @description
   * The Signal Form of the switches, disabled when the shell cannot change its settings.
   *
   * @type {FieldTree<DesktopSettingsModel>}
   * @readonly
   */
  protected readonly settingsForm: FieldTree<DesktopSettingsModel> = form(this.model, (path) => {
    disabled(path, { when: (): boolean => !this.writable() });
  });

  /**
   * Property versionLine
   *
   * @description
   * The version and, once asked, the outcome of the check for updates.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly versionLine: Signal<string | null> = computed((): string | null => {
    const version: string | null = this.version();
    if (version === null) return null;
    switch (this.update()) {
      case 'checking':
        return $localize`:@@account.preferences.desktop.version-checking:Cadenway Desktop ${version}:version: · checking for updates…`;
      case 'up-to-date':
        return $localize`:@@account.preferences.desktop.version-up-to-date:Cadenway Desktop ${version}:version: · you have the latest version.`;
      case 'downloading':
        return $localize`:@@account.preferences.desktop.version-downloading:Cadenway Desktop ${version}:version: · a new version is downloading.`;
      case 'ready':
        return $localize`:@@account.preferences.desktop.version-ready:Cadenway Desktop ${version}:version: · a new version will be installed at the next restart.`;
      case 'unavailable':
        return $localize`:@@account.preferences.desktop.version-unavailable:Cadenway Desktop ${version}:version: · updates could not be checked.`;
      default:
        return $localize`:@@account.preferences.desktop.version-line:Cadenway Desktop ${version}:version:`;
    }
  });
  // #endregion

  // #region Methods
  /**
   * Method turn
   *
   * @description
   * Emits the switch the person turned. The switch also reports the values the form writes into
   * it, which match the given settings; only a value that differs from them is a change.
   *
   * @param {DesktopPreferenceKey} key - The setting.
   * @param {boolean} value - Its new value.
   */
  protected turn(key: DesktopPreferenceKey, value: boolean): void {
    const preferences: DesktopPreferences | null = this.preferences();
    if (preferences === null || preferences[key] === value || !this.writable()) return;
    this.changed.emit({ key, value });
  }
  // #endregion
}
