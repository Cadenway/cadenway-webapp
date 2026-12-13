import {
  Component,
  computed,
  inject,
  resource,
  type ResourceRef,
  type Signal,
  signal,
  type WritableSignal,
} from '@angular/core';
import { NgIcon } from '@ng-icons/core';
import { CwAlert, CwAlertActions, CwAlertDescription } from '@cadenway/ui/components/alert';
import { CwButton } from '@cadenway/ui/components/button';
import { CwCard } from '@cadenway/ui/components/card';
import { CwKbd } from '@cadenway/ui/components/kbd';
import { CwSelect, CwSelectOption } from '@cadenway/ui/components/select';
import { CwSkeleton } from '@cadenway/ui/components/skeleton';
import { CwSwitch } from '@cadenway/ui/components/switch';
import { CwToastService } from '@cadenway/ui/components/toast';
import { CwToggleGroup, CwToggleGroupItem } from '@cadenway/ui/components/toggle-group';

import {
  DESKTOP_BRIDGE,
  type DesktopBridge,
  DesktopPreferencesStore,
  type DesktopUpdateCheck,
} from '@core/desktop';
import { ThemeService } from '@core/theme';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import { ACCOUNT_LANGUAGE_OPTIONS } from '../../../constants/account-languages/account-languages.constants';
import type {
  AccountLanguage,
  AccountLanguageOption,
  AccountLanguageSettings,
} from '../../../data-access/services/language-api/account-language.interface';
import {
  type AccountPreferenceOption,
  DATE_FORMAT_OPTIONS,
  LIST_DENSITY_OPTIONS,
  WEEK_START_OPTIONS,
} from '../../../constants/account-preferences/account-preferences.constants';
import type {
  AccountPreferences,
  DateFormatPreference,
  ListDensityPreference,
  WeekStartPreference,
} from '../../../models/account-preferences/account-preferences.interface';
import { AccountLanguageSync } from '../../../services/account-language-sync/account-language-sync.service';
import { AccountPreferencesStore } from '../../../state/account-preferences/account-preferences.store';
import {
  DesktopAppCard,
  type DesktopSettingChange,
  type DesktopUpdateState,
} from '../../components/desktop-app-card/desktop-app-card.component';
import { ThemeCards, type ThemePick } from '../../components/theme-cards/theme-cards.component';

/**
 * Constant SKELETON_CARDS
 *
 * @description
 * Widths of the skeleton's cards and the shape of each row's control (`SK_SECTIONS.prefs` of
 * `Compte.dc.html`, lines 881-910: four rows, then three).
 *
 * @type {readonly { title: string; rows: readonly { width: string; control: string }[] }[]}
 */
const SKELETON_CARDS: readonly {
  title: string;
  rows: readonly { width: string; control: string }[];
}[] = [
  {
    title: 'w-4/5',
    rows: [
      { width: 'w-2/5', control: 'h-9 w-56 rounded-lg' },
      { width: 'w-2/3', control: 'h-5 w-9 rounded-full' },
      { width: 'w-3/5', control: 'h-8 w-24 rounded-lg' },
      { width: 'w-1/3', control: 'h-9 w-56 rounded-lg' },
    ],
  },
  {
    title: 'w-3/4',
    rows: [
      { width: 'w-1/3', control: 'h-5 w-9 rounded-full' },
      { width: 'w-4/5', control: 'h-8 w-24 rounded-lg' },
      { width: 'w-3/4', control: 'h-9 w-56 rounded-lg' },
    ],
  },
];

/**
 * Component PreferencesPage
 *
 * @description
 * The account settings section `Preferences` (mockup `Compte.dc.html` lines 405-505), in the
 * centred `max-w-3xl` column of the account settings, limited to what the backend stores today:
 *
 * - `Theme`: `ThemeCards` on `core/theme`'s `ThemeService`, applied at once with the circle
 *   transition from the chosen card, and kept per device.
 * - `Language and region`: the `Language` select, a view over the root-scoped
 *   `AccountLanguageSync`, which saves the account's language and applies its locale once
 *   confirmed, even after the page closed. The select shows the pending pick over the confirmed
 *   language. When the outcome of a save could not be confirmed, a neutral note says so, with
 *   `Retry`.
 *
 * - `Date format`, `Week start` and the `Display and accessibility` card (`List density`,
 *   `Reduce motion`, `Single-key shortcuts`): a view over the `/:org`-scoped
 *   `AccountPreferencesStore`, which the page reads again when it opens. Each control saves
 *   alone as the person picks it and shows the pick at once; the store puts back the confirmed
 *   value when the save fails. They show only while the account read carries the preferences
 *   (an older server neither returns nor saves them); a failed read of them shows an inline
 *   alert with `Retry`, the rest of the section staying usable.
 *
 * - `Desktop app` (mockup `Bureau.dc.html`, screen `préférences`), only in a desktop window whose
 *   shell offers `preferences.read`: `DesktopAppCard` over the root `DesktopPreferencesStore`,
 *   which the page reads again when it opens. Each switch writes through `preferences.write` and
 *   shows at once; a refusal puts it back with the `Could not save` toast. Without
 *   `preferences.write` the switches are disabled. The version line comes from the bridge and
 *   `Check for updates` (with `update.check`) shows the outcome on it.
 *
 * While the account loads, the section skeleton shows (`role="status"`, lines 82-121); a failed
 * read of the language throws from the template into the route's error boundary, whose Retry runs
 * the route again. Below 640 px the cards and the selects stack.
 */
@Component({
  selector: 'cw-preferences-page',
  imports: [
    CwAlert,
    CwAlertActions,
    CwAlertDescription,
    CwButton,
    CwCard,
    CwKbd,
    DesktopAppCard,
    CwSelect,
    CwSelectOption,
    CwSkeleton,
    CwSwitch,
    CwToggleGroup,
    CwToggleGroupItem,
    NgIcon,
    ThemeCards,
  ],
  templateUrl: './preferences-page.component.html',
})
export class PreferencesPage {
  // #region Properties
  /**
   * Property theme
   *
   * @description
   * The device's theme.
   *
   * @type {ThemeService}
   * @readonly
   */
  protected readonly theme: ThemeService = inject(ThemeService);

  /**
   * Property sync
   *
   * @description
   * The account's language, its saves and their outcome.
   *
   * @type {AccountLanguageSync}
   * @readonly
   */
  protected readonly sync: AccountLanguageSync = inject(AccountLanguageSync);

  /**
   * Property workspace
   *
   * @description
   * The signed-in person, whose account the language belongs to.
   *
   * @type {WorkspaceContextPort}
   * @readonly
   */
  private readonly workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);

  /**
   * Property account
   *
   * @description
   * The language the section starts from, read for the signed-in person through the sync.
   *
   * @type {ResourceRef<AccountLanguageSettings | undefined>}
   * @readonly
   */
  private readonly account: ResourceRef<AccountLanguageSettings | undefined> = resource({
    params: (): { userId: string } => ({ userId: this.workspace.user().id }),
    loader: ({
      params,
      abortSignal,
    }: {
      params: { userId: string };
      abortSignal: AbortSignal;
    }): Promise<AccountLanguageSettings> => this.sync.load(params.userId, abortSignal),
  });

  /**
   * Property loaded
   *
   * @description
   * Whether the section has read the account. Reading it throws once the read failed, so the
   * route's error boundary replaces the page.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly loaded: Signal<boolean> = computed(
    (): boolean => this.account.value() !== undefined,
  );

  /**
   * Property language
   *
   * @description
   * The language the select shows: the pending pick, else the confirmed one.
   *
   * @type {Signal<AccountLanguage | null>}
   * @readonly
   */
  protected readonly language: Signal<AccountLanguage | null> = computed(
    (): AccountLanguage | null =>
      this.sync.requested() ??
      this.sync.confirmed()?.language ??
      this.account.value()?.language ??
      null,
  );

  /**
   * Property languageOptions
   *
   * @description
   * The options of the select.
   *
   * @type {readonly AccountLanguageOption[]}
   * @readonly
   */
  protected readonly languageOptions: readonly AccountLanguageOption[] = ACCOUNT_LANGUAGE_OPTIONS;

  /**
   * Property skeletonCards
   *
   * @description
   * Widths of the skeleton's cards.
   *
   * @type {readonly { title: string; rows: readonly { width: string; control: string }[] }[]}
   * @readonly
   */
  protected readonly skeletonCards: readonly {
    title: string;
    rows: readonly { width: string; control: string }[];
  }[] = SKELETON_CARDS;

  /**
   * Property preferences
   *
   * @description
   * The account's date format, week start, list density, reduced motion and single-key
   * shortcuts, shared with the rest of the workspace.
   *
   * @type {InstanceType<typeof AccountPreferencesStore>}
   * @readonly
   */
  protected readonly preferences: InstanceType<typeof AccountPreferencesStore> =
    inject(AccountPreferencesStore);

  /**
   * Property shown
   *
   * @description
   * What the preference controls show, or null while they are not offered.
   *
   * @type {Signal<AccountPreferences | null>}
   * @readonly
   */
  protected readonly shown: Signal<AccountPreferences | null> = this.preferences.shown;

  /**
   * Property dateFormatOptions
   *
   * @description
   * The options of `Date format`.
   *
   * @type {readonly AccountPreferenceOption<DateFormatPreference>[]}
   * @readonly
   */
  protected readonly dateFormatOptions: readonly AccountPreferenceOption<DateFormatPreference>[] =
    DATE_FORMAT_OPTIONS;

  /**
   * Property weekStartOptions
   *
   * @description
   * The options of `Week start`.
   *
   * @type {readonly AccountPreferenceOption<WeekStartPreference>[]}
   * @readonly
   */
  protected readonly weekStartOptions: readonly AccountPreferenceOption<WeekStartPreference>[] =
    WEEK_START_OPTIONS;

  /**
   * Property densityOptions
   *
   * @description
   * The options of `List density`.
   *
   * @type {readonly AccountPreferenceOption<ListDensityPreference>[]}
   * @readonly
   */
  protected readonly densityOptions: readonly AccountPreferenceOption<ListDensityPreference>[] =
    LIST_DENSITY_OPTIONS;

  /**
   * Property desktop
   *
   * @description
   * The port to the desktop shell: its version and the check for updates.
   *
   * @type {DesktopBridge}
   * @readonly
   */
  protected readonly desktop: DesktopBridge = inject(DESKTOP_BRIDGE);

  /**
   * Property desktopSettings
   *
   * @description
   * The desktop shell's settings, shown in the `Desktop app` card when the shell offers them.
   *
   * @type {InstanceType<typeof DesktopPreferencesStore>}
   * @readonly
   */
  protected readonly desktopSettings: InstanceType<typeof DesktopPreferencesStore> =
    inject(DesktopPreferencesStore);

  /**
   * Property desktopUpdate
   *
   * @description
   * Where the check for updates asked from the card stands.
   *
   * @type {WritableSignal<DesktopUpdateState>}
   * @readonly
   */
  protected readonly desktopUpdate: WritableSignal<DesktopUpdateState> =
    signal<DesktopUpdateState>('idle');

  /**
   * Property toasts
   *
   * @description
   * Reports a desktop setting the shell refused.
   *
   * @type {CwToastService}
   * @readonly
   */
  private readonly toasts: CwToastService = inject(CwToastService);
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Reads the preferences again when the page opens over a copy read earlier in the session, so
   * a change made on another device shows; a first read still under way is not doubled. In the
   * desktop window it reads the shell's settings the same way.
   *
   * @constructor
   */
  public constructor() {
    if (this.preferences.loaded() || this.preferences.readFailed()) void this.preferences.load();
    if (this.desktopSettings.readable()) void this.desktopSettings.load();
  }
  // #endregion

  // #region Methods
  /**
   * Method changeDesktopSetting
   *
   * @description
   * Writes a desktop setting the person turned; a refusal puts the switch back and says so.
   *
   * @param {DesktopSettingChange} change - The setting and its new value.
   */
  protected async changeDesktopSetting(change: DesktopSettingChange): Promise<void> {
    if (await this.desktopSettings.change(change.key, change.value)) return;
    this.toasts.error($localize`:@@account.preferences.save-failed:Could not save`, {
      description: $localize`:@@account.preferences.preference-failed-text:The previous setting is back. Try again in a moment.`,
    });
  }

  /**
   * Method checkDesktopUpdates
   *
   * @description
   * Asks the shell to look for a newer version and shows the outcome on the version line; a
   * failure reads as unavailable.
   */
  protected async checkDesktopUpdates(): Promise<void> {
    if (this.desktopUpdate() === 'checking') return;
    this.desktopUpdate.set('checking');
    this.desktopUpdate.set(
      await this.desktop.checkForUpdates().catch((): DesktopUpdateCheck => 'unavailable'),
    );
  }

  /**
   * Method chooseDateFormat
   *
   * @description
   * Saves the picked date format; a value that names no option is ignored.
   *
   * @param {string | null} value - Value of the chosen option.
   */
  protected chooseDateFormat(value: string | null): void {
    const option: AccountPreferenceOption<DateFormatPreference> | undefined =
      DATE_FORMAT_OPTIONS.find(
        (candidate: AccountPreferenceOption<DateFormatPreference>): boolean =>
          candidate.value === value,
      );
    if (option) this.preferences.choose({ key: 'dateFormat', value: option.value });
  }

  /**
   * Method chooseWeekStart
   *
   * @description
   * Saves the picked week start; a value that names no option is ignored.
   *
   * @param {string | null} value - Value of the chosen option.
   */
  protected chooseWeekStart(value: string | null): void {
    const option: AccountPreferenceOption<WeekStartPreference> | undefined =
      WEEK_START_OPTIONS.find(
        (candidate: AccountPreferenceOption<WeekStartPreference>): boolean =>
          candidate.value === value,
      );
    if (option) this.preferences.choose({ key: 'weekStart', value: option.value });
  }

  /**
   * Method chooseDensity
   *
   * @description
   * Saves the picked list density; a value that names no option is ignored.
   *
   * @param {string | null | readonly string[]} value - Value of the toggle group.
   */
  protected chooseDensity(value: string | null | readonly string[]): void {
    const option: AccountPreferenceOption<ListDensityPreference> | undefined =
      LIST_DENSITY_OPTIONS.find(
        (candidate: AccountPreferenceOption<ListDensityPreference>): boolean =>
          candidate.value === value,
      );
    if (option) this.preferences.choose({ key: 'listDensity', value: option.value });
  }

  /**
   * Method changeReducedMotion
   *
   * @description
   * Saves `Reduce motion`.
   *
   * @param {boolean} enabled - Whether the switch is on.
   */
  protected changeReducedMotion(enabled: boolean): void {
    this.preferences.choose({ key: 'reducedMotion', value: enabled });
  }

  /**
   * Method changeSingleKeyShortcuts
   *
   * @description
   * Saves `Single-key shortcuts`.
   *
   * @param {boolean} enabled - Whether the switch is on.
   */
  protected changeSingleKeyShortcuts(enabled: boolean): void {
    this.preferences.choose({ key: 'singleKeyShortcuts', value: enabled });
  }

  /**
   * Method chooseTheme
   *
   * @description
   * Applies the chosen theme on this device, spreading from its card.
   *
   * @param {ThemePick} pick - The chosen theme and its card's centre.
   */
  protected chooseTheme(pick: ThemePick): void {
    this.theme.set(pick.preference, pick.origin);
  }

  /**
   * Method chooseLanguage
   *
   * @description
   * Saves the picked language through the sync; a value that names no option is ignored.
   *
   * @param {AccountLanguage | null} value - Value of the chosen option.
   */
  protected chooseLanguage(value: AccountLanguage | null): void {
    const option: AccountLanguageOption | undefined = ACCOUNT_LANGUAGE_OPTIONS.find(
      (candidate: AccountLanguageOption): boolean => candidate.value === value,
    );
    if (option) this.sync.choose(option.value);
  }
  // #endregion
}
