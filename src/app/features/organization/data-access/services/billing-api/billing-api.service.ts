import { HttpErrorResponse, type HttpResponse } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import {
  type BillingPlanCatalog,
  type BillingPlanChangeResult,
  type BillingPortalSession,
  type BillingSalesRequestReceipt,
  type BillingSeatChange,
  BillingService,
  type BillingSubscription,
  type BillingSubscriptionDetails,
  type BillingUsage,
} from '@cadenway/api-client';
import { firstValueFrom, fromEvent, type Observable, takeUntil } from 'rxjs';

import type { PlanOffer } from '../../../models/billing-plan/billing-plan.interface';
import type { MonthlyUsage } from '../../../models/billing-usage/billing-usage.interface';
import type { InvoicePage } from '../../../models/invoice/invoice.interface';
import type { OrganizationSubscription } from '../../../models/organization-subscription/organization-subscription.interface';
import type {
  PlanChange,
  SalesRequest,
  SeatChange,
  SubscriptionDetails,
} from '../../../models/subscription-details/subscription-details.interface';
import { toPlanOffers } from '../../adapters/billing-plan/billing-plan.adapter';
import { toMonthlyUsage } from '../../adapters/billing-usage/billing-usage.adapter';
import {
  type InvoicePageDto,
  secureUrl,
  toInvoicePage,
} from '../../adapters/invoice/invoice.adapter';
import { toOrganizationSubscription } from '../../adapters/subscription/subscription.adapter';
import {
  ifMatch,
  toPlanChange,
  toSalesRequestBody,
  toSeatChange,
  toSubscriptionDetails,
  versionOfEtag,
} from '../../adapters/subscription-details/subscription-details.adapter';

/**
 * Type PortalFlow
 *
 * @description
 * Where the Stripe Billing Portal opens: its home page, or the change of payment method.
 *
 * @type {'overview' | 'payment-method-update'}
 */
export type PortalFlow = 'overview' | 'payment-method-update';

/**
 * Constant RETURN_PATH
 *
 * @description
 * The pattern `BillingPortalRequest.returnPath` accepts; another path is left out, so Billing
 * returns to its configured Billing page.
 *
 * @type {RegExp}
 */
const RETURN_PATH: RegExp = /^\/(?!\/)[A-Za-z0-9._~%/?=&-]*$/u;

/**
 * Function retryAfterSeconds
 *
 * @description
 * The delay a `429` or `503` names in `Retry-After`, in whole seconds, or null when the answer
 * names none (or an HTTP date, which the gateway does not send).
 *
 * @param {unknown} error - A failed call.
 * @returns {number | null} Seconds to wait, at least one.
 */
export function retryAfterSeconds(error: unknown): number | null {
  if (!(error instanceof HttpErrorResponse) || error.status === 0) return null;
  const value: string | null = error.headers.get('Retry-After');
  if (value === null || !/^\d{1,9}$/u.test(value.trim())) return null;
  return Math.max(1, Number(value.trim()));
}

/**
 * Interface CheckoutSessionDto
 *
 * @description
 * The field of `BillingCheckoutSession` (`billing-payments.yaml`) the service reads; api-client
 * 1.3.0 does not export the generated type.
 */
interface CheckoutSessionDto {
  // #region Properties
  /**
   * Property url
   *
   * @description
   * Temporary Stripe Checkout address.
   *
   * @type {string}
   * @readonly
   */
  readonly url: string;
  // #endregion
}

/**
 * Function abortable
 *
 * @description
 * Reads the first value of a request, given up when the signal aborts.
 *
 * @template T
 * @param {Observable<T>} source - Request of the generated client.
 * @param {AbortSignal} [signal] - Abort signal of the resource.
 * @returns {Promise<T>} The answer.
 */
function abortable<T>(source: Observable<T>, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted();
  return firstValueFrom(signal ? source.pipe(takeUntil(fromEvent(signal, 'abort'))) : source);
}

/**
 * Service BillingApi
 *
 * @description
 * The organization feature's access to Billing, mapped to display models. Every operation answers
 * an owner only (others get `403`) and carries the workspace organization pin.
 */
@Service()
export class BillingApi {
  // #region Properties
  /**
   * Property billing
   *
   * @description
   * Generated billing operations.
   *
   * @type {BillingService}
   * @readonly
   */
  private readonly billing: BillingService = inject(BillingService);
  // #endregion

  // #region Methods
  /**
   * Method subscription
   *
   * @description
   * Reads the current organization's plan and usage. Only an owner may read it; others get `403`.
   *
   * @returns {Promise<OrganizationSubscription>} The plan and usage.
   */
  public async subscription(): Promise<OrganizationSubscription> {
    const subscription: BillingSubscription = await firstValueFrom(
      this.billing.getBillingSubscription(),
    );
    return toOrganizationSubscription(subscription);
  }

  /**
   * Method usage
   *
   * @description
   * Reads the current organization's monthly API calls and automation runs
   * (`GET /v1/billing/usage`). Only an owner may read them; others get `403`. Rejects with `503`
   * (with `Retry-After`) while Billing cannot read its counters or the plan, and with an error
   * when the answer does not follow the contract.
   *
   * @param {AbortSignal} [signal] - Abort signal of the resource.
   * @returns {Promise<MonthlyUsage>} The counters of the month.
   */
  public async usage(signal?: AbortSignal): Promise<MonthlyUsage> {
    const usage: BillingUsage = await abortable(this.billing.getBillingUsage(), signal);
    return toMonthlyUsage(usage);
  }

  /**
   * Method invoices
   *
   * @description
   * Reads one page of the organization's issued invoices, newest first. An organization that
   * never paid has none. Rejects with `400 billing.invalid-cursor` for a cursor of another
   * listing.
   *
   * @param {string | null} cursor - Cursor of the page, null for the first.
   * @param {number} limit - Page size (1 to 100).
   * @param {AbortSignal} [signal] - Abort signal of the resource.
   * @returns {Promise<InvoicePage>} The page.
   */
  public async invoices(
    cursor: string | null,
    limit: number,
    signal?: AbortSignal,
  ): Promise<InvoicePage> {
    const page: InvoicePageDto = await abortable(
      this.billing.listBillingInvoices(cursor === null ? { limit } : { cursor, limit }),
      signal,
    );
    return toInvoicePage(page);
  }

  /**
   * Method checkout
   *
   * @description
   * Starts Stripe Checkout of the Team plan, an upgrade from Free. The same key replays the
   * original answer for 24 hours, so a retry after an unknown outcome sends the key again. Rejects
   * with `409 billing.subscription-active` once a paid plan exists, `409
   * billing.checkout-in-progress` while another Checkout is pending, and `409
   * idempotency.request-in-progress` while the same request still runs.
   *
   * `409 billing.price-unavailable` when Billing has no active price for the interval.
   *
   * @param {string} idempotencyKey - Key of this checkout (`Idempotency-Key`).
   * @param {string | null} interval - `month` or `year`, or null for the plan's default interval.
   * @returns {Promise<string>} The HTTPS address of the hosted Checkout.
   * @throws {Error} When the answer is not an HTTPS address.
   */
  public async checkout(idempotencyKey: string, interval: string | null): Promise<string> {
    const session: CheckoutSessionDto = await firstValueFrom(
      this.billing.startBillingCheckout(
        interval === 'month' || interval === 'year' ? { plan: 'team', interval } : { plan: 'team' },
        { headers: { 'Idempotency-Key': idempotencyKey } },
      ),
    );
    const url: string | null = secureUrl(session.url);
    if (url === null) throw new Error('Billing answered a Checkout address that is not HTTPS.');
    return url;
  }

  /**
   * Method plans
   *
   * @description
   * Reads the plan catalog: Free, Team and Enterprise with their allowances, features and prices.
   * Any signed-in session may read it.
   *
   * @param {AbortSignal} [signal] - Abort signal of the resource.
   * @returns {Promise<PlanOffer[]>} The plans, from the smallest to the largest.
   */
  public async plans(signal?: AbortSignal): Promise<PlanOffer[]> {
    const catalog: BillingPlanCatalog = await abortable(this.billing.listBillingPlans(), signal);
    return toPlanOffers(catalog);
  }

  /**
   * Method details
   *
   * @description
   * Reads the subscription details of the organization: plan, status, version, seats, price,
   * renewal, scheduled changes, next invoice, payment method and billing details. A Stripe part
   * Billing could not read in time is null and named in `partial`. Owner only.
   *
   * @param {AbortSignal} [signal] - Abort signal of the resource.
   * @returns {Promise<SubscriptionDetails>} The details.
   */
  public async details(signal?: AbortSignal): Promise<SubscriptionDetails> {
    const details: BillingSubscriptionDetails = await abortable(
      this.billing.getBillingSubscriptionDetails(),
      signal,
    );
    return toSubscriptionDetails(details);
  }

  /**
   * Method updateSeats
   *
   * @description
   * Asks for a number of billed seats: more take effect at once, prorated; fewer are scheduled for
   * the renewal; the current quantity cancels a scheduled decrease. The same key replays the
   * original answer for 24 hours without checking `If-Match` again.
   *
   * @param {number} quantity - Seats to bill (1 to 10,000).
   * @param {number} version - Version the change was made from (`If-Match`).
   * @param {string} idempotencyKey - Key of this change (`Idempotency-Key`).
   * @returns {Promise<SeatChange>} The seats after the change.
   */
  public async updateSeats(
    quantity: number,
    version: number,
    idempotencyKey: string,
  ): Promise<SeatChange> {
    const change: BillingSeatChange = await firstValueFrom(
      this.billing.updateBillingSeats(
        { quantity },
        { headers: { 'If-Match': ifMatch(version), 'Idempotency-Key': idempotencyKey } },
      ),
    );
    return toSeatChange(change);
  }

  /**
   * Method cancelSeatChange
   *
   * @description
   * Cancels the seat decrease scheduled for the renewal; answers also when none is scheduled.
   *
   * @param {number} version - Version the change was made from (`If-Match`).
   * @param {string} idempotencyKey - Key of this change (`Idempotency-Key`).
   * @returns {Promise<number | null>} The version its `ETag` names, or null when it names none.
   */
  public async cancelSeatChange(version: number, idempotencyKey: string): Promise<number | null> {
    const response: HttpResponse<void> = await firstValueFrom(
      this.billing.cancelBillingSeatChange({
        headers: { 'If-Match': ifMatch(version), 'Idempotency-Key': idempotencyKey },
        observe: 'response',
      }),
    );
    return versionOfEtag(response.headers.get('ETag'));
  }

  /**
   * Method scheduleDowngrade
   *
   * @description
   * Schedules the return to the Free plan at the end of the billing period. Rejects with `409
   * billing.usage-exceeds-plan` (with the usage in `details`) while the organization uses more
   * than the Free plan allows.
   *
   * @param {number} version - Version the change was made from (`If-Match`).
   * @param {string} idempotencyKey - Key of this change (`Idempotency-Key`).
   * @returns {Promise<PlanChange>} The plan change now scheduled.
   */
  public async scheduleDowngrade(version: number, idempotencyKey: string): Promise<PlanChange> {
    const change: BillingPlanChangeResult = await firstValueFrom(
      this.billing.scheduleBillingPlanChange(
        { plan: 'free' },
        { headers: { 'If-Match': ifMatch(version), 'Idempotency-Key': idempotencyKey } },
      ),
    );
    return toPlanChange(change);
  }

  /**
   * Method cancelDowngrade
   *
   * @description
   * Cancels the scheduled return to the Free plan; answers also when none is scheduled.
   *
   * @param {number} version - Version the change was made from (`If-Match`).
   * @param {string} idempotencyKey - Key of this change (`Idempotency-Key`).
   * @returns {Promise<PlanChange>} No plan change, and the version its `ETag` names.
   */
  public async cancelDowngrade(version: number, idempotencyKey: string): Promise<PlanChange> {
    const response: HttpResponse<void> = await firstValueFrom(
      this.billing.cancelBillingPlanChange({
        headers: { 'If-Match': ifMatch(version), 'Idempotency-Key': idempotencyKey },
        observe: 'response',
      }),
    );
    return { version: versionOfEtag(response.headers.get('ETag')), scheduledPlanChange: null };
  }

  /**
   * Method portal
   *
   * @description
   * Opens a new, short-lived Stripe Billing Portal session. Each call creates its own session, so
   * it takes no key. Rejects with `409 billing.customer-missing` for an organization that never
   * had a Stripe customer.
   *
   * @param {PortalFlow} flow - Where the portal opens.
   * @param {string | null} returnPath - Path of the application the portal returns to, left out
   * when it does not match the contract's pattern.
   * @returns {Promise<string>} The HTTPS address of the portal.
   * @throws {Error} When the answer is not an HTTPS address.
   */
  public async portal(flow: PortalFlow, returnPath: string | null): Promise<string> {
    const session: BillingPortalSession = await firstValueFrom(
      this.billing.openBillingPortal(
        returnPath !== null && returnPath.length <= 512 && RETURN_PATH.test(returnPath)
          ? { flow, returnPath }
          : { flow },
      ),
    );
    const url: string | null = secureUrl(session.url);
    if (url === null) throw new Error('Billing answered a portal address that is not HTTPS.');
    return url;
  }

  /**
   * Method salesRequest
   *
   * @description
   * Asks the sales team about the Enterprise plan. The same key with an equivalent body replays
   * the original answer for 24 hours; within 7 days of a previous request, Billing answers that
   * one. Rejects with `409 billing.contact-email-required` when no address can be answered.
   *
   * @param {SalesRequest} request - What the owner filled.
   * @param {string} idempotencyKey - Key of this request (`Idempotency-Key`).
   * @returns {Promise<string>} When Billing recorded the request, an ISO 8601 instant.
   */
  public async salesRequest(request: SalesRequest, idempotencyKey: string): Promise<string> {
    const receipt: BillingSalesRequestReceipt = await firstValueFrom(
      this.billing.submitBillingSalesRequest(toSalesRequestBody(request), {
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    );
    return receipt.submittedAt;
  }
  // #endregion
}
