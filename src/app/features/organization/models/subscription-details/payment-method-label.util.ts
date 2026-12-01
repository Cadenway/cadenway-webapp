import { cardBrand } from './billing-format.util';
import type { PaymentMethod } from './subscription-details.interface';

/**
 * Function paymentMethodLabel
 *
 * @description
 * A payment method as the plan card names it: `Visa •••• 4242`, `SEPA Direct Debit •••• 1234`,
 * `Other method`; the last digits only when Stripe gives them.
 *
 * @param {PaymentMethod} method - The method.
 * @returns {string} Its name.
 */
export function paymentMethodLabel(method: PaymentMethod): string {
  const name: string =
    method.type === 'card'
      ? (cardBrand(method.brand) ?? $localize`:@@organization.billing.payment-card:Card`)
      : method.type === 'sepa-debit'
        ? $localize`:@@organization.billing.payment-sepa:SEPA Direct Debit`
        : $localize`:@@organization.billing.payment-other:Other method`;
  return method.last4 === null ? name : `${name} •••• ${method.last4}`;
}
