import {
  booleanAttribute,
  Component,
  computed,
  inject,
  input,
  type InputSignal,
  type InputSignalWithTransform,
  LOCALE_ID,
  output,
  type OutputEmitterRef,
  type Signal,
} from '@angular/core';
import {
  CwAlert,
  CwAlertActions,
  CwAlertDescription,
  CwAlertTitle,
} from '@cadenway/ui/components/alert';
import { CwBadge } from '@cadenway/ui/components/badge';
import { CwButton } from '@cadenway/ui/components/button';
import { NgIcon } from '@ng-icons/core';

import type { PortalFlow } from '../../../data-access/services/billing-api/billing-api.service';
import {
  billingDate,
  formatMinorUnits,
} from '../../../models/subscription-details/billing-format.util';
import { paymentMethodLabel } from '../../../models/subscription-details/payment-method-label.util';
import type {
  PaymentMethod,
  ScheduledPlanChange,
  ScheduledSeatChange,
  SubscriptionDetails,
} from '../../../models/subscription-details/subscription-details.interface';
import { SELF_SERVICE_STATUSES } from '../../../state/billing-details/billing-details.store';
import { planName } from '../../../utils/plan-label/plan-label.util';

/**
 * Interface StatusNote
 *
 * @description
 * The warning of a subscription whose payment needs attention.
 */
interface StatusNote {
  // #region Properties
  /**
   * Property title
   *
   * @description
   * Title of the warning.
   *
   * @type {string}
   * @readonly
   */
  readonly title: string;

  /**
   * Property text
   *
   * @description
   * What it means and what to do.
   *
   * @type {string}
   * @readonly
   */
  readonly text: string;

  /**
   * Property payment
   *
   * @description
   * Whether changing the payment method helps, which offers the portal.
   *
   * @type {boolean}
   * @readonly
   */
  readonly payment: boolean;
  // #endregion
}

/**
 * Interface Tile
 *
 * @description
 * One figure of the plan card: its value and the line under it, or the unavailable note.
 */
interface Tile {
  // #region Properties
  /**
   * Property value
   *
   * @description
   * The figure.
   *
   * @type {string}
   * @readonly
   */
  readonly value: string;

  /**
   * Property note
   *
   * @description
   * The line under it, or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly note: string | null;

  /**
   * Property unavailable
   *
   * @description
   * Whether Billing could not read it from Stripe in time.
   *
   * @type {boolean}
   * @readonly
   */
  readonly unavailable: boolean;
  // #endregion
}

/**
 * Constant UNAVAILABLE
 *
 * @description
 * What shows in place of a part Billing could not read from Stripe in time.
 *
 * @type {string}
 */
const UNAVAILABLE: string = $localize`:@@organization.billing.part-unavailable:Not available right now`;

/**
 * Component PlanCard
 *
 * @description
 * The current plan of `Organisation.dc.html` lines 323-340: `<plan> plan` with the interval badge
 * (`Annual`, `Monthly`), the price per seat and per month and the renewal, `Manage seats` for an
 * active Team subscription, then the seats, the next invoice and the payment method, and the
 * billing details (invoice address, billing address, VAT number). On the Free plan only the seats
 * show. A part Billing could not read from Stripe in time (`partial`) says
 * `Not available right now` in place, never a made-up value. A subscription whose payment needs
 * attention (`past-due`, `unpaid`, `incomplete`, `paused`) shows a warning, with the payment
 * method change for a failed payment. A seat decrease scheduled for the renewal shows with
 * `Keep <n> seats`, which cancels it; a scheduled return to Free shows with `Keep <plan>`.
 *
 * Presentational: every action is emitted. While `locked`, the changes are disabled; the button of
 * the change under way shows its spinner.
 */
@Component({
  selector: 'cw-plan-card',
  imports: [CwAlert, CwAlertActions, CwAlertDescription, CwAlertTitle, CwBadge, CwButton, NgIcon],
  templateUrl: './plan-card.component.html',
})
export class PlanCard {
  // #region Properties
  /**
   * Property details
   *
   * @description
   * The subscription shown.
   *
   * @type {InputSignal<SubscriptionDetails>}
   * @readonly
   */
  public readonly details: InputSignal<SubscriptionDetails> = input.required<SubscriptionDetails>();

  /**
   * Property locked
   *
   * @description
   * Whether a change waits for Billing or is of unknown outcome, so none other may start.
   *
   * @type {InputSignalWithTransform<boolean, unknown>}
   * @readonly
   */
  public readonly locked: InputSignalWithTransform<boolean, unknown> = input(false, {
    transform: booleanAttribute,
  });

  /**
   * Property pending
   *
   * @description
   * The change waiting for Billing, whose button shows its spinner, or null.
   *
   * @type {InputSignal<string | null>}
   * @readonly
   */
  public readonly pending: InputSignal<string | null> = input<string | null>(null);

  /**
   * Property opening
   *
   * @description
   * The portal flow being opened, or null.
   *
   * @type {InputSignal<PortalFlow | null>}
   * @readonly
   */
  public readonly opening: InputSignal<PortalFlow | null> = input<PortalFlow | null>(null);

  /**
   * Property seatsRequested
   *
   * @description
   * Emitted by `Manage seats`.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly seatsRequested: OutputEmitterRef<void> = output();

  /**
   * Property paymentRequested
   *
   * @description
   * Emitted by `Edit` under the payment method.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly paymentRequested: OutputEmitterRef<void> = output();

  /**
   * Property portalRequested
   *
   * @description
   * Emitted with the portal flow to open: the billing details, or the payment method of a failed
   * payment.
   *
   * @type {OutputEmitterRef<PortalFlow>}
   * @readonly
   */
  public readonly portalRequested: OutputEmitterRef<PortalFlow> = output<PortalFlow>();

  /**
   * Property seatChangeCancelled
   *
   * @description
   * Emitted by `Keep <n> seats`.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly seatChangeCancelled: OutputEmitterRef<void> = output();

  /**
   * Property planKept
   *
   * @description
   * Emitted by `Keep <plan>`.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly planKept: OutputEmitterRef<void> = output();

  /**
   * Property locale
   *
   * @description
   * Locale of the amounts and dates.
   *
   * @type {string}
   * @readonly
   */
  private readonly locale: string = inject(LOCALE_ID);

  /**
   * Property unavailableText
   *
   * @description
   * What shows in place of a part Billing could not read from Stripe in time.
   *
   * @type {string}
   * @readonly
   */
  protected readonly unavailableText: string = UNAVAILABLE;

  /**
   * Property title
   *
   * @description
   * `<plan> plan`.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly title: Signal<string> = computed(
    (): string =>
      $localize`:@@organization.billing.plan-title:${planName(this.details().plan)}:plan: plan`,
  );

  /**
   * Property paid
   *
   * @description
   * Whether the organization has a paid subscription, which shows its invoice and payment parts.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly paid: Signal<boolean> = computed(
    (): boolean => this.details().status !== 'none' && this.details().plan !== 'free',
  );

  /**
   * Property interval
   *
   * @description
   * The interval badge (`Annual`, `Monthly`), or null without a known price interval.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly interval: Signal<string | null> = computed((): string | null => {
    switch (this.details().price?.interval) {
      case 'year':
        return $localize`:@@organization.billing.interval-year:Annual`;
      case 'month':
        return $localize`:@@organization.billing.interval-month:Monthly`;
      default:
        return null;
    }
  });

  /**
   * Property priceLine
   *
   * @description
   * The price per seat and per month with how it is billed, and the renewal; null when neither
   * is known.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly priceLine: Signal<string | null> = computed((): string | null => {
    const details: SubscriptionDetails = this.details();
    const parts: string[] = [];
    if (details.price !== null) {
      const amount: string = formatMinorUnits(
        details.price.monthlyUnitAmountMinorUnits,
        details.price.currency,
        this.locale,
      );
      parts.push(
        details.price.interval === 'year'
          ? $localize`:@@organization.billing.price-yearly:${amount}:price: per seat per month, billed yearly`
          : details.price.interval === 'month'
            ? $localize`:@@organization.billing.price-monthly:${amount}:price: per seat per month, billed monthly`
            : $localize`:@@organization.billing.price-per-seat:${amount}:price: per seat per month`,
      );
    } else if (details.partial.includes('price')) {
      parts.push(UNAVAILABLE);
    }
    if (details.renewsAt !== null) {
      const date: string = billingDate(details.renewsAt, this.locale);
      parts.push($localize`:@@organization.billing.renews-on:renews on ${date}:date:`);
    }
    return parts.length === 0 ? null : parts.join(' · ');
  });

  /**
   * Property seatsAdjustable
   *
   * @description
   * Whether `Manage seats` shows: an active or trialing Team subscription with billed seats.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly seatsAdjustable: Signal<boolean> = computed(
    (): boolean =>
      this.details().plan === 'team' &&
      SELF_SERVICE_STATUSES.has(this.details().status) &&
      this.details().seats.quantity !== null,
  );

  /**
   * Property seatsFree
   *
   * @description
   * `<n> available`, never below zero.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly seatsFree: Signal<string> = computed((): string => {
    const free: number = Math.max(0, this.details().seats.limit - this.details().seats.used);
    return free === 1
      ? $localize`:@@organization.billing.seats-free-one:1 available`
      : $localize`:@@organization.billing.seats-free:${free}:count: available`;
  });

  /**
   * Property nextInvoice
   *
   * @description
   * The next invoice tile: its amount, and its date with its reason.
   *
   * @type {Signal<Tile>}
   * @readonly
   */
  protected readonly nextInvoice: Signal<Tile> = computed((): Tile => {
    const details: SubscriptionDetails = this.details();
    const invoice: SubscriptionDetails['upcomingInvoice'] = details.upcomingInvoice;
    if (invoice === null) {
      return details.partial.includes('upcomingInvoice')
        ? { value: UNAVAILABLE, note: null, unavailable: true }
        : {
            value: $localize`:@@organization.billing.next-invoice-none:None`,
            note: null,
            unavailable: false,
          };
    }
    const date: string = billingDate(invoice.issuesAt, this.locale);
    const reason: string | null =
      invoice.reason === 'seat-adjustment'
        ? $localize`:@@organization.billing.invoice-reason-seats:seats added during the year`
        : invoice.reason === 'renewal'
          ? $localize`:@@organization.billing.invoice-reason-renewal:renewal`
          : null;
    return {
      value: formatMinorUnits(invoice.totalMinorUnits, invoice.currency, this.locale),
      note: reason === null ? date : `${date} · ${reason}`,
      unavailable: false,
    };
  });

  /**
   * Property paymentMethod
   *
   * @description
   * The payment method tile: `Visa •••• 4242`, `SEPA Direct Debit •••• 1234`, `None`, or the
   * unavailable note.
   *
   * @type {Signal<Tile>}
   * @readonly
   */
  protected readonly paymentMethod: Signal<Tile> = computed((): Tile => {
    const details: SubscriptionDetails = this.details();
    const method: PaymentMethod | null = details.paymentMethod;
    if (method === null) {
      return details.partial.includes('paymentMethod')
        ? { value: UNAVAILABLE, note: null, unavailable: true }
        : {
            value: $localize`:@@organization.billing.payment-none:None`,
            note: null,
            unavailable: false,
          };
    }
    return { value: paymentMethodLabel(method), note: null, unavailable: false };
  });

  /**
   * Property contact
   *
   * @description
   * The billing details row: shown with values, as unavailable, or not at all without a Stripe
   * customer.
   *
   * @type {Signal<'shown' | 'unavailable' | 'none'>}
   * @readonly
   */
  protected readonly contact: Signal<'shown' | 'unavailable' | 'none'> = computed(
    (): 'shown' | 'unavailable' | 'none' => {
      if (this.details().billingContact !== null) return 'shown';
      return this.details().partial.includes('billingContact') ? 'unavailable' : 'none';
    },
  );

  /**
   * Property status
   *
   * @description
   * The warning of a subscription whose payment needs attention, or null.
   *
   * @type {Signal<StatusNote | null>}
   * @readonly
   */
  protected readonly status: Signal<StatusNote | null> = computed((): StatusNote | null => {
    switch (this.details().status) {
      case 'past-due':
        return {
          title: $localize`:@@organization.billing.status-past-due:The last payment failed`,
          text: $localize`:@@organization.billing.status-past-due-text:Stripe tries it again. Update the payment method to keep the plan.`,
          payment: true,
        };
      case 'unpaid':
        return {
          title: $localize`:@@organization.billing.status-unpaid:The subscription is unpaid`,
          text: $localize`:@@organization.billing.status-unpaid-text:Stripe could not collect the last invoice. Update the payment method.`,
          payment: true,
        };
      case 'incomplete':
        return {
          title: $localize`:@@organization.billing.status-incomplete:The first payment is pending`,
          text: $localize`:@@organization.billing.status-incomplete-text:The plan applies once the payment is confirmed.`,
          payment: false,
        };
      case 'paused':
        return {
          title: $localize`:@@organization.billing.status-paused:The subscription is paused`,
          text: $localize`:@@organization.billing.status-paused-text:Nothing is billed until it resumes.`,
          payment: false,
        };
      default:
        return null;
    }
  });

  /**
   * Property seatChange
   *
   * @description
   * The scheduled seat decrease's title, text and button, or null.
   *
   * @type {Signal<{ title: string; text: string; keep: string } | null>}
   * @readonly
   */
  protected readonly seatChange: Signal<{ title: string; text: string; keep: string } | null> =
    computed((): { title: string; text: string; keep: string } | null => {
      const change: ScheduledSeatChange | null = this.details().scheduledSeatChange;
      if (change === null) return null;
      const date: string = billingDate(change.effectiveAt, this.locale);
      const seats: number = this.details().seats.quantity ?? this.details().seats.limit;
      const quantity: number = change.quantity;
      const requested: number = change.requestedQuantity;
      const kept: string = $localize`:@@organization.billing.seat-change-text:${seats}:count: seats stay billed until the renewal.`;
      const inUse: string =
        quantity === requested
          ? ''
          : ` ${$localize`:@@organization.billing.seat-change-in-use:You asked for ${requested}:requested:; ${quantity}:count: seats are in use, so ${quantity}:billed: will be billed.`}`;
      return {
        title: $localize`:@@organization.billing.seat-change-title:${quantity}:count: seats from ${date}:date:`,
        text: `${kept}${inUse}`,
        keep: $localize`:@@organization.billing.seat-change-keep:Keep ${seats}:count: seats`,
      };
    });

  /**
   * Property planChange
   *
   * @description
   * The scheduled plan change's title, text and button, or null.
   *
   * @type {Signal<{ title: string; text: string; keep: string } | null>}
   * @readonly
   */
  protected readonly planChange: Signal<{ title: string; text: string; keep: string } | null> =
    computed((): { title: string; text: string; keep: string } | null => {
      const change: ScheduledPlanChange | null = this.details().scheduledPlanChange;
      if (change === null) return null;
      const target: string = planName(change.plan);
      const current: string = planName(this.details().plan);
      const date: string = billingDate(change.effectiveAt, this.locale);
      return {
        title: $localize`:@@organization.billing.downgrade-scheduled:Switch to the ${target}:plan: plan scheduled`,
        text: $localize`:@@organization.billing.downgrade-scheduled-text:It takes effect at the renewal on ${date}:date:.`,
        keep: $localize`:@@organization.billing.keep-plan:Keep ${current}:plan:`,
      };
    });
  // #endregion
}
