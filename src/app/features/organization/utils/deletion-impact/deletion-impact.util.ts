import { formatNumber } from '@angular/common';

import type { OrganizationDeletionImpact } from '../../models/organization-deletion/organization-deletion.interface';

/**
 * Constant GIGABYTE
 *
 * @description
 * Bytes in a gigabyte, as Billing measures the storage and the quotas page shows it.
 *
 * @type {number}
 */
const GIGABYTE: number = 1_000_000_000;

/**
 * Interface DeletionImpactPhrases
 *
 * @description
 * The counted words of the deletion texts, each in the build's locale and grammatical number
 * (`16 members`, `1 guest`, `6 spaces`, `1,284 tasks`, `1.2`); a part the gateway could not read
 * is null.
 */
export interface DeletionImpactPhrases {
  // #region Properties
  /**
   * Property members
   *
   * @description
   * The members who lose access.
   *
   * @type {string}
   * @readonly
   */
  readonly members: string;

  /**
   * Property guests
   *
   * @description
   * The guests who lose access.
   *
   * @type {string}
   * @readonly
   */
  readonly guests: string;

  /**
   * Property spaces
   *
   * @description
   * The spaces deleted, or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly spaces: string | null;

  /**
   * Property tasks
   *
   * @description
   * The tasks deleted, or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly tasks: string | null;

  /**
   * Property gigabytes
   *
   * @description
   * The gigabytes of files deleted, one decimal at most, without the unit; or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly gigabytes: string | null;
  // #endregion
}

/**
 * Function deletionImpactPhrases
 *
 * @description
 * Words the counts of a deletion impact, singular or plural by `Intl.PluralRules` of the locale.
 *
 * @param {OrganizationDeletionImpact} impact - What the deletion removes.
 * @param {string} locale - Locale of the build.
 * @returns {DeletionImpactPhrases} The counted words.
 */
export function deletionImpactPhrases(
  impact: OrganizationDeletionImpact,
  locale: string,
): DeletionImpactPhrases {
  const rules: Intl.PluralRules = new Intl.PluralRules(locale);
  const one: (count: number) => boolean = (count: number): boolean => rules.select(count) === 'one';
  const number: (count: number) => string = (count: number): string =>
    formatNumber(count, locale, '1.0-0');
  const members: string = number(impact.members);
  const guests: string = number(impact.guests);
  const spaces: string | null = impact.spaces === null ? null : number(impact.spaces);
  const tasks: string | null = impact.tasks === null ? null : number(impact.tasks);
  return {
    members: one(impact.members)
      ? $localize`:@@organization.general.delete-members-one:${members}:count: member`
      : $localize`:@@organization.general.delete-members-other:${members}:count: members`,
    guests: one(impact.guests)
      ? $localize`:@@organization.general.delete-guests-one:${guests}:count: guest`
      : $localize`:@@organization.general.delete-guests-other:${guests}:count: guests`,
    spaces:
      spaces === null || impact.spaces === null
        ? null
        : one(impact.spaces)
          ? $localize`:@@organization.general.delete-spaces-one:${spaces}:count: space`
          : $localize`:@@organization.general.delete-spaces-other:${spaces}:count: spaces`,
    tasks:
      tasks === null || impact.tasks === null
        ? null
        : one(impact.tasks)
          ? $localize`:@@organization.general.delete-tasks-one:${tasks}:count: task`
          : $localize`:@@organization.general.delete-tasks-other:${tasks}:count: tasks`,
    gigabytes:
      impact.storageBytes === null
        ? null
        : formatNumber(impact.storageBytes / GIGABYTE, locale, '1.0-1'),
  };
}
