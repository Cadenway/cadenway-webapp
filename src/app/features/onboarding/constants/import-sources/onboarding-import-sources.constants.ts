import type { OnboardingImportTool } from '../../models/onboarding-import/onboarding-import.type';

/**
 * Type OnboardingImportSource
 *
 * @description
 * A source card of the assistant's `Import` step (`App.dc.html` lines 4274-4279): a tool, `trello`,
 * `jira` or `csv` (a CSV file), or `later` (nothing imported).
 *
 * @type {OnboardingImportTool | 'later'}
 */
export type OnboardingImportSource = OnboardingImportTool | 'later';

/**
 * Interface OnboardingImportChoice
 *
 * @description
 * One source card of the `Import` step.
 */
export interface OnboardingImportChoice {
  // #region Properties
  /**
   * Property value
   *
   * @description
   * The source.
   *
   * @type {OnboardingImportSource}
   * @readonly
   */
  readonly value: OnboardingImportSource;

  /**
   * Property icon
   *
   * @description
   * Phosphor icon of the card.
   *
   * @type {string}
   * @readonly
   */
  readonly icon: string;

  /**
   * Property label
   *
   * @description
   * Name of the source.
   *
   * @type {string}
   * @readonly
   */
  readonly label: string;
  // #endregion
}

/**
 * Constant ONBOARDING_IMPORT_DEFAULT
 *
 * @description
 * The source checked by default: `later`, as in the mockup (`imp` defaults to `none`).
 *
 * @type {OnboardingImportSource}
 */
export const ONBOARDING_IMPORT_DEFAULT: OnboardingImportSource = 'later';

/**
 * Function onboardingImportSources
 *
 * @description
 * The four source cards in the mockup's order. Built on each call so the copy follows the runtime
 * locale.
 *
 * @returns {readonly OnboardingImportChoice[]} The source cards.
 */
export function onboardingImportSources(): readonly OnboardingImportChoice[] {
  return [
    {
      value: 'trello',
      icon: 'phosphorKanbanBold',
      label: $localize`:@@onboarding.wizard.import.trello:Trello`,
    },
    {
      value: 'jira',
      icon: 'phosphorBugBold',
      label: $localize`:@@onboarding.wizard.import.jira:Jira`,
    },
    {
      value: 'csv',
      icon: 'phosphorFileCsvBold',
      label: $localize`:@@onboarding.wizard.import.csv:CSV file`,
    },
    {
      value: 'later',
      icon: 'phosphorClockBold',
      label: $localize`:@@onboarding.wizard.import.later:Later`,
    },
  ];
}
