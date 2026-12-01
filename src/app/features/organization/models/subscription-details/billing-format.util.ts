/**
 * Constant CARD_BRANDS
 *
 * @description
 * Display names of the card networks Stripe names in lower case; another brand shows capitalized.
 *
 * @type {Readonly<Record<string, string>>}
 */
const CARD_BRANDS: Readonly<Record<string, string>> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'American Express',
  cartes_bancaires: 'Cartes Bancaires',
  discover: 'Discover',
  jcb: 'JCB',
  unionpay: 'UnionPay',
  diners: 'Diners Club',
};

/**
 * Function formatMinorUnits
 *
 * @description
 * Formats an amount given in the currency's smallest unit, with that currency's own decimals and
 * without decimals when the amount is whole (`€5`, `€5.50`).
 *
 * @param {number} amount - Amount in the currency's smallest unit.
 * @param {string} currency - ISO 4217 currency code.
 * @param {string} locale - Locale of the page.
 * @returns {string} The formatted amount.
 */
export function formatMinorUnits(amount: number, currency: string, locale: string): string {
  const decimals: number =
    new Intl.NumberFormat(locale, { style: 'currency', currency }).resolvedOptions()
      .maximumFractionDigits ?? 2;
  const value: number = amount / 10 ** decimals;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: Number.isInteger(value) ? 0 : decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

/**
 * Function billingDate
 *
 * @description
 * Formats a billing instant as a long date in UTC, the time zone of Stripe's periods
 * (`March 1, 2027`).
 *
 * @param {string} instant - ISO 8601 instant.
 * @param {string} locale - Locale of the page.
 * @returns {string} The date.
 */
export function billingDate(instant: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(instant),
  );
}

/**
 * Function cardBrand
 *
 * @description
 * The display name of a card network, or null when Stripe names none.
 *
 * @param {string | null} brand - The network as Stripe names it.
 * @returns {string | null} The display name.
 */
export function cardBrand(brand: string | null): string | null {
  if (brand === null || brand.trim() === '') return null;
  const key: string = brand.toLowerCase();
  return Object.hasOwn(CARD_BRANDS, key)
    ? CARD_BRANDS[key]
    : brand.charAt(0).toUpperCase() + brand.slice(1);
}

/**
 * Function storageAmount
 *
 * @description
 * Formats a decimal byte allowance in gigabytes, or terabytes from 1,000 GB (`5 GB`, `1 TB`),
 * with the locale's grouping.
 *
 * @param {number} bytes - Decimal bytes.
 * @param {string} locale - Locale of the page.
 * @param {string} gigabytes - Unit of a gigabyte in the locale (`GB`).
 * @param {string} terabytes - Unit of a terabyte in the locale (`TB`).
 * @returns {string} The amount with its unit.
 */
export function storageAmount(
  bytes: number,
  locale: string,
  gigabytes: string,
  terabytes: string,
): string {
  const format: Intl.NumberFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  return bytes >= 1e12
    ? `${format.format(bytes / 1e12)} ${terabytes}`
    : `${format.format(bytes / 1e9)} ${gigabytes}`;
}
