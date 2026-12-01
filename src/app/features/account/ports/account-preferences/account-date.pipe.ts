import { formatDate } from '@angular/common';
import { inject, LOCALE_ID, Pipe, type PipeTransform } from '@angular/core';

import type { AccountPreferencesPort } from './account-preferences-port.interface';
import { ACCOUNT_PREFERENCES } from './account-preferences.token';
import { accountDatePattern } from './account-preferences.util';

/**
 * Class AccountDatePipe
 *
 * @description
 * `{{ value | cwAccountDate: 'd MMM' }}` writes a date in the account's date format (`numeric`
 * `08/11/2026`, `abbreviated` `8 Nov 2026`, `iso` `2026-11-08`) in the build's locale, or with
 * the screen's own pattern given as argument while the account does not serve its preferences.
 * A plain date (`2026-11-08`) is the local calendar day. It is impure: a change of the account's
 * format rewrites the dates shown.
 */
@Pipe({ name: 'cwAccountDate', pure: false })
export class AccountDatePipe implements PipeTransform {
  // #region Properties
  /**
   * Property port
   *
   * @description
   * The account's preferences.
   *
   * @type {AccountPreferencesPort}
   * @readonly
   */
  private readonly port: AccountPreferencesPort = inject(ACCOUNT_PREFERENCES);

  /**
   * Property locale
   *
   * @description
   * Locale of the build.
   *
   * @type {string}
   * @readonly
   */
  private readonly locale: string = inject(LOCALE_ID);
  // #endregion

  // #region Methods
  /**
   * Method transform
   *
   * @description
   * Writes the date.
   *
   * @param {string | number | Date | null | undefined} value - The date, or nothing.
   * @param {string} fallback - The screen's own pattern.
   * @returns {string} The date, or an empty text without one.
   */
  public transform(value: string | number | Date | null | undefined, fallback: string): string {
    if (value === null || value === undefined || value === '') return '';
    return formatDate(value, accountDatePattern(this.port, fallback), this.locale);
  }
  // #endregion
}
