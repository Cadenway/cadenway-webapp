import type {
  StatusMessageClearAfter,
  StatusMessageIcon,
} from '../../models/status-message/status-message.interface';

/**
 * Interface StatusMessageIconOption
 *
 * @description
 * A pictogram of the icon picker.
 */
export interface StatusMessageIconOption {
  // #region Properties
  /**
   * Property value
   *
   * @description
   * The contract's value.
   *
   * @type {StatusMessageIcon}
   * @readonly
   */
  readonly value: StatusMessageIcon;

  /**
   * Property icon
   *
   * @description
   * The Phosphor icon drawing it, registered by `provideCadenwayIcons()`.
   *
   * @type {string}
   * @readonly
   */
  readonly icon: string;

  /**
   * Property label
   *
   * @description
   * Its accessible name (`Meeting`).
   *
   * @type {string}
   * @readonly
   */
  readonly label: string;
  // #endregion
}

/**
 * Interface StatusMessagePreset
 *
 * @description
 * A suggestion of the editor, which sets the text and the pictogram.
 */
export interface StatusMessagePreset {
  // #region Properties
  /**
   * Property key
   *
   * @description
   * Stable key of the suggestion.
   *
   * @type {string}
   * @readonly
   */
  readonly key: string;

  /**
   * Property text
   *
   * @description
   * The text it sets (`In a meeting`).
   *
   * @type {string}
   * @readonly
   */
  readonly text: string;

  /**
   * Property icon
   *
   * @description
   * The pictogram it sets.
   *
   * @type {StatusMessageIcon}
   * @readonly
   */
  readonly icon: StatusMessageIcon;
  // #endregion
}

/**
 * Interface StatusMessageClearAfterOption
 *
 * @description
 * A choice of `Clear after`.
 */
export interface StatusMessageClearAfterOption {
  // #region Properties
  /**
   * Property value
   *
   * @description
   * The contract's value.
   *
   * @type {StatusMessageClearAfter}
   * @readonly
   */
  readonly value: StatusMessageClearAfter;

  /**
   * Property label
   *
   * @description
   * The chip's label (`1 h`).
   *
   * @type {string}
   * @readonly
   */
  readonly label: string;

  /**
   * Property inline
   *
   * @description
   * The choice inside a sentence (`cleared after today`), lowercased as the mockup writes it; null
   * for `never`, which no sentence mentions.
   *
   * @type {string | null}
   * @readonly
   */
  readonly inline: string | null;
  // #endregion
}

/**
 * Constant STATUS_MESSAGE_MAX_LENGTH
 *
 * @description
 * The longest text the contract accepts, in UTF-16 code units, as the counter `n / 80` and the
 * input's `maxlength` count them.
 *
 * @type {number}
 */
export const STATUS_MESSAGE_MAX_LENGTH: number = 80;

/**
 * Constant STATUS_MESSAGE_ICONS
 *
 * @description
 * The pictograms of the picker, with the original choices in mockup order (`STATUS_ICONS`,
 * `App.dc.html` line 4144) followed by the additional choices accepted by the contract.
 *
 * @type {readonly StatusMessageIconOption[]}
 */
export const STATUS_MESSAGE_ICONS: readonly StatusMessageIconOption[] = [
  {
    value: 'chat',
    icon: 'phosphorChatCircleBold',
    label: $localize`:@@account.status-message.icon-chat:Message`,
  },
  {
    value: 'users',
    icon: 'phosphorUsersThreeBold',
    label: $localize`:@@account.status-message.icon-users:Meeting`,
  },
  {
    value: 'airplane',
    icon: 'phosphorAirplaneBold',
    label: $localize`:@@account.status-message.icon-airplane:Travel`,
  },
  {
    value: 'car',
    icon: 'phosphorCarBold',
    label: $localize`:@@account.status-message.icon-car:Commute`,
  },
  {
    value: 'train',
    icon: 'phosphorTrainBold',
    label: $localize`:@@account.status-message.icon-train:Train`,
  },
  {
    value: 'house',
    icon: 'phosphorHouseBold',
    label: $localize`:@@account.status-message.icon-house:Remote work`,
  },
  {
    value: 'headphones',
    icon: 'phosphorHeadphonesBold',
    label: $localize`:@@account.status-message.icon-headphones:Focus`,
  },
  {
    value: 'code',
    icon: 'phosphorCodeBold',
    label: $localize`:@@account.status-message.icon-code:Development`,
  },
  {
    value: 'pencil',
    icon: 'phosphorPencilSimpleBold',
    label: $localize`:@@account.status-message.icon-pencil:Writing`,
  },
  {
    value: 'lightbulb',
    icon: 'phosphorLightbulbBold',
    label: $localize`:@@account.status-message.icon-lightbulb:Idea`,
  },
  {
    value: 'calendar',
    icon: 'phosphorCalendarBold',
    label: $localize`:@@account.status-message.icon-calendar:Calendar`,
  },
  {
    value: 'coffee',
    icon: 'phosphorCoffeeBold',
    label: $localize`:@@account.status-message.icon-coffee:Break`,
  },
  {
    value: 'fork-knife',
    icon: 'phosphorForkKnifeBold',
    label: $localize`:@@account.status-message.icon-fork-knife:Meal`,
  },
  {
    value: 'barbell',
    icon: 'phosphorBarbellBold',
    label: $localize`:@@account.status-message.icon-barbell:Sport`,
  },
  {
    value: 'book',
    icon: 'phosphorBookBold',
    label: $localize`:@@account.status-message.icon-book:Training`,
  },
  {
    value: 'thermometer',
    icon: 'phosphorThermometerBold',
    label: $localize`:@@account.status-message.icon-thermometer:Sick`,
  },
  {
    value: 'sun-horizon',
    icon: 'phosphorSunHorizonBold',
    label: $localize`:@@account.status-message.icon-sun-horizon:Time off`,
  },
  {
    value: 'moon',
    icon: 'phosphorMoonBold',
    label: $localize`:@@account.status-message.icon-moon:Rest`,
  },
  {
    value: 'buildings',
    icon: 'phosphorBuildingsBold',
    label: $localize`:@@account.status-message.icon-buildings:At the office`,
  },
  {
    value: 'desktop',
    icon: 'phosphorDesktopBold',
    label: $localize`:@@account.status-message.icon-desktop:At the computer`,
  },
  {
    value: 'calendar-check',
    icon: 'phosphorCalendarCheckBold',
    label: $localize`:@@account.status-message.icon-calendar-check:Appointment`,
  },
  {
    value: 'clock-countdown',
    icon: 'phosphorClockCountdownBold',
    label: $localize`:@@account.status-message.icon-clock-countdown:Back soon`,
  },
  {
    value: 'bell-slash',
    icon: 'phosphorBellSlashBold',
    label: $localize`:@@account.status-message.icon-bell-slash:Notifications muted`,
  },
  {
    value: 'leaf',
    icon: 'phosphorLeafBold',
    label: $localize`:@@account.status-message.icon-leaf:Outdoors`,
  },
  {
    value: 'mountains',
    icon: 'phosphorMountainsBold',
    label: $localize`:@@account.status-message.icon-mountains:In the mountains`,
  },
  {
    value: 'trophy',
    icon: 'phosphorTrophyBold',
    label: $localize`:@@account.status-message.icon-trophy:Celebration`,
  },
  {
    value: 'briefcase',
    icon: 'phosphorBriefcaseBold',
    label: $localize`:@@account.status-message.icon-briefcase:Working`,
  },
  {
    value: 'lightning',
    icon: 'phosphorLightningBold',
    label: $localize`:@@account.status-message.icon-lightning:Urgent`,
  },
  {
    value: 'shield-check',
    icon: 'phosphorShieldCheckBold',
    label: $localize`:@@account.status-message.icon-shield-check:On duty`,
  },
  {
    value: 'flag',
    icon: 'phosphorFlagBold',
    label: $localize`:@@account.status-message.icon-flag:Milestone`,
  },
];

/**
 * Constant STATUS_MESSAGE_PRESETS
 *
 * @description
 * The suggestions in the mockup's order (`STATUS_PRESETS`, `App.dc.html` lines 4130-4136).
 *
 * @type {readonly StatusMessagePreset[]}
 */
export const STATUS_MESSAGE_PRESETS: readonly StatusMessagePreset[] = [
  {
    key: 'meeting',
    text: $localize`:@@account.status-message.preset-meeting:In a meeting`,
    icon: 'users',
  },
  {
    key: 'travel',
    text: $localize`:@@account.status-message.preset-travel:Traveling`,
    icon: 'airplane',
  },
  {
    key: 'focus',
    text: $localize`:@@account.status-message.preset-focus:Focusing`,
    icon: 'headphones',
  },
  { key: 'sick', text: $localize`:@@account.status-message.preset-sick:Sick`, icon: 'thermometer' },
  {
    key: 'vacation',
    text: $localize`:@@account.status-message.preset-vacation:On vacation`,
    icon: 'sun-horizon',
  },
];

/**
 * Constant STATUS_MESSAGE_CLEAR_AFTER
 *
 * @description
 * The choices of `Clear after` in the mockup's order (`STATUS_UNTIL`, `App.dc.html` line 4145).
 *
 * @type {readonly StatusMessageClearAfterOption[]}
 */
export const STATUS_MESSAGE_CLEAR_AFTER: readonly StatusMessageClearAfterOption[] = [
  {
    value: '30-minutes',
    label: $localize`:@@account.status-message.after-30-minutes:30 min`,
    inline: $localize`:@@account.status-message.after-30-minutes-inline:30 min`,
  },
  {
    value: '1-hour',
    label: $localize`:@@account.status-message.after-1-hour:1 h`,
    inline: $localize`:@@account.status-message.after-1-hour-inline:1 h`,
  },
  {
    value: '4-hours',
    label: $localize`:@@account.status-message.after-4-hours:4 h`,
    inline: $localize`:@@account.status-message.after-4-hours-inline:4 h`,
  },
  {
    value: 'today',
    label: $localize`:@@account.status-message.after-today:Today`,
    inline: $localize`:@@account.status-message.after-today-inline:today`,
  },
  {
    value: 'never',
    label: $localize`:@@account.status-message.after-never:Never`,
    inline: null,
  },
];

/**
 * Function statusMessageIcon
 *
 * @description
 * The picker option of a pictogram.
 *
 * @param {StatusMessageIcon} value - The pictogram.
 * @returns {StatusMessageIconOption} Its option; `chat`'s for a value without one.
 */
export function statusMessageIcon(value: StatusMessageIcon): StatusMessageIconOption {
  return (
    STATUS_MESSAGE_ICONS.find((option: StatusMessageIconOption) => option.value === value) ??
    STATUS_MESSAGE_ICONS[0]
  );
}
