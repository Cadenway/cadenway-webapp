import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  LOCALE_ID,
  type Signal,
  signal,
  type WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, type ParamMap, Router } from '@angular/router';
import {
  CwAlert,
  CwAlertActions,
  CwAlertDescription,
  CwAlertTitle,
} from '@cadenway/ui/components/alert';
import { CwButton } from '@cadenway/ui/components/button';
import {
  CwEmpty,
  CwEmptyContent,
  CwEmptyDescription,
  CwEmptyHeader,
  CwEmptyMedia,
  CwEmptyTitle,
} from '@cadenway/ui/components/empty';
import { CwSkeleton } from '@cadenway/ui/components/skeleton';
import { CwToastService } from '@cadenway/ui/components/toast';
import { NgIcon } from '@ng-icons/core';

import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import type { PortalFlow } from '../../../data-access/services/billing-api/billing-api.service';
import type { PlanOffer } from '../../../models/billing-plan/billing-plan.interface';
import { billingDate } from '../../../models/subscription-details/billing-format.util';
import { paymentMethodLabel } from '../../../models/subscription-details/payment-method-label.util';
import type {
  SalesRequest,
  SubscriptionDetails,
} from '../../../models/subscription-details/subscription-details.interface';
import {
  BillingCheckoutStore,
  type CheckoutOutcome,
  type CheckoutReturn,
} from '../../../state/billing-checkout/billing-checkout.store';
import {
  BillingDetailsStore,
  type DetailsOutcome,
  type PortalOutcome,
  type UsageOverPlan,
} from '../../../state/billing-details/billing-details.store';
import { BillingPlansStore } from '../../../state/billing-plans/billing-plans.store';
import { InvoicesStore } from '../../../state/invoices/invoices.store';
import {
  type SalesRequestField,
  type SalesRequestOutcome,
  SalesRequestStore,
} from '../../../state/sales-request/sales-request.store';
import { SubscriptionStore } from '../../../state/subscription/subscription.store';
import { planName } from '../../../utils/plan-label/plan-label.util';
import { InvoicesTable } from '../../components/invoices-table/invoices-table.component';
import { PlanCard } from '../../components/plan-card/plan-card.component';
import { PlanCatalog } from '../../components/plan-catalog/plan-catalog.component';
import {
  type DowngradeUsage,
  DowngradeDialog,
} from '../../dialogs/downgrade-dialog/downgrade-dialog.component';
import { PaymentMethodDialog } from '../../dialogs/payment-method-dialog/payment-method-dialog.component';
import { SalesRequestDialog } from '../../dialogs/sales-request-dialog/sales-request-dialog.component';
import { SeatsDialog } from '../../dialogs/seats-dialog/seats-dialog.component';

/**
 * Type AreaState
 *
 * @description
 * What a secondary read's area shows: its content, a skeleton while it is read, Billing
 * unavailable (`503`, with Retry), another failure (with Retry), or nothing while it is not read.
 *
 * @type {'ready' | 'loading' | 'unavailable' | 'failed' | 'none'}
 */
type AreaState = 'ready' | 'loading' | 'unavailable' | 'failed' | 'none';

/**
 * Constant CHECKOUT_RETURN
 *
 * @description
 * Query parameter of Stripe's return address (`?checkout=success` or `?checkout=cancel`), which
 * Billing's `BILLING_STRIPE_CHECKOUT_SUCCESS_URL` and `BILLING_STRIPE_CHECKOUT_CANCEL_URL` set;
 * the slug-less `/org/billing` redirects it to the session's organization.
 *
 * @type {string}
 */
const CHECKOUT_RETURN: string = 'checkout';

/**
 * Function waitText
 *
 * @description
 * When to try again after a `429` or `503`: in the seconds `Retry-After` named, or in a moment.
 *
 * @param {number | null} seconds - Seconds to wait, or null.
 * @returns {string} The sentence.
 */
function waitText(seconds: number | null): string {
  if (seconds === null) {
    return $localize`:@@organization.billing.try-again-moment:Try again in a moment.`;
  }
  return seconds === 1
    ? $localize`:@@organization.billing.try-again-second:Try again in 1 second.`
    : $localize`:@@organization.billing.try-again-seconds:Try again in ${seconds}:count: seconds.`;
}

/**
 * Component BillingPage
 *
 * @description
 * The organization settings section `Billing` (mockup `Organisation.dc.html` lines 318-378 and
 * the dialogs of lines 672-694 and 724-738), for the owner.
 *
 * The page provides the page-scoped `InvoicesStore`, `BillingCheckoutStore`,
 * `BillingDetailsStore`, `BillingPlansStore` and `SalesRequestStore`. The first invoices page is
 * the primary read: the section skeleton shows until it and the subscription details answered,
 * and its failure reaches the route's error boundary. The details (plan card) and the catalog
 * (`Change plan`) are secondary reads: each keeps its own area with a skeleton, `Billing is
 * unavailable right now` for a `503` (with Billing's `Retry-After` and `Retry`), or the section's
 * error panel with `Retry`.
 *
 * The plan card shows the plan, the interval, the price and the renewal, the seats, the next
 * invoice, the payment method and the billing details, each part Billing could not read from
 * Stripe shown as such. `Manage seats` opens the seats dialog: more seats apply at once, fewer
 * are scheduled for the renewal, whose notice offers `Keep <n> seats`. `Downgrade` on the Free
 * card opens `Switch to the Free plan?`, which says what to remove first and schedules the return
 * at the renewal; its notice offers `Keep <plan>`. The Team card opens the Stripe Checkout at the
 * interval chosen (`Monthly`, `Annual`); `Edit` under the payment method opens the payment dialog,
 * then the Stripe Billing Portal; `Edit billing details` opens the portal's home page. `Contact the
 * sales team` opens the sales request dialog. Each outcome toasts; a change whose answer was lost
 * shows `The last change is not confirmed yet` with `Reload` and `Try again`, and no other change
 * starts meanwhile.
 *
 * Back from Stripe, `?checkout=success` or `?checkout=cancel` toasts the outcome once and leaves
 * the address; after a success the plan is read again until it is no longer Free (see
 * `BillingCheckoutStore`). The page's toasts are dismissed when it is left or the organization
 * changes, and its dialogs close on a switch.
 */
@Component({
  selector: 'cw-billing-page',
  imports: [
    CwAlert,
    CwAlertActions,
    CwAlertDescription,
    CwAlertTitle,
    CwButton,
    CwEmpty,
    CwEmptyContent,
    CwEmptyDescription,
    CwEmptyHeader,
    CwEmptyMedia,
    CwEmptyTitle,
    CwSkeleton,
    DowngradeDialog,
    InvoicesTable,
    NgIcon,
    PaymentMethodDialog,
    PlanCard,
    PlanCatalog,
    SalesRequestDialog,
    SeatsDialog,
  ],
  providers: [
    InvoicesStore,
    BillingDetailsStore,
    BillingPlansStore,
    SalesRequestStore,
    BillingCheckoutStore,
  ],
  templateUrl: './billing-page.component.html',
})
export class BillingPage {
  // #region Properties
  /**
   * Property invoices
   *
   * @description
   * The organization's invoices, page by page.
   *
   * @type {InstanceType<typeof InvoicesStore>}
   * @readonly
   */
  protected readonly invoices: InstanceType<typeof InvoicesStore> = inject(InvoicesStore);

  /**
   * Property checkout
   *
   * @description
   * The upgrade through Stripe Checkout.
   *
   * @type {InstanceType<typeof BillingCheckoutStore>}
   * @readonly
   */
  protected readonly checkout: InstanceType<typeof BillingCheckoutStore> =
    inject(BillingCheckoutStore);

  /**
   * Property details
   *
   * @description
   * The subscription details and the owner's changes.
   *
   * @type {InstanceType<typeof BillingDetailsStore>}
   * @readonly
   */
  protected readonly details: InstanceType<typeof BillingDetailsStore> =
    inject(BillingDetailsStore);

  /**
   * Property catalog
   *
   * @description
   * The plan catalog.
   *
   * @type {InstanceType<typeof BillingPlansStore>}
   * @readonly
   */
  protected readonly catalog: InstanceType<typeof BillingPlansStore> = inject(BillingPlansStore);

  /**
   * Property sales
   *
   * @description
   * The request to the sales team.
   *
   * @type {InstanceType<typeof SalesRequestStore>}
   * @readonly
   */
  protected readonly sales: InstanceType<typeof SalesRequestStore> = inject(SalesRequestStore);

  /**
   * Property subscriptions
   *
   * @description
   * The plan and usage of the workspace organization, shared with the shell; the storage in use
   * it serves feeds the downgrade dialog.
   *
   * @type {InstanceType<typeof SubscriptionStore>}
   * @readonly
   */
  protected readonly subscriptions: InstanceType<typeof SubscriptionStore> =
    inject(SubscriptionStore);

  /**
   * Property workspace
   *
   * @description
   * Workspace context: the organization shown.
   *
   * @type {WorkspaceContextPort}
   * @readonly
   */
  private readonly workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);

  /**
   * Property toasts
   *
   * @description
   * Toasts of the settings shell.
   *
   * @type {CwToastService}
   * @readonly
   */
  private readonly toasts: CwToastService = inject(CwToastService);

  /**
   * Property route
   *
   * @description
   * The section's route, for Stripe's return parameter.
   *
   * @type {ActivatedRoute}
   * @readonly
   */
  private readonly route: ActivatedRoute = inject(ActivatedRoute);

  /**
   * Property router
   *
   * @description
   * Router, to leave the return parameter.
   *
   * @type {Router}
   * @readonly
   */
  private readonly router: Router = inject(Router);

  /**
   * Property locale
   *
   * @description
   * Locale of the dates in the toasts.
   *
   * @type {string}
   * @readonly
   */
  private readonly locale: string = inject(LOCALE_ID);

  /**
   * Property shownToasts
   *
   * @description
   * Toasts the page showed, dismissed when it is left or the organization changes.
   *
   * @type {string[]}
   * @readonly
   */
  private readonly shownToasts: string[] = [];

  /**
   * Property sentTo
   *
   * @description
   * Slug of the organization this page sent a successful return to, so it sends it once.
   *
   * @type {string | null}
   */
  private sentTo: string | null = null;

  /**
   * Property seatsOpen
   *
   * @description
   * Whether the seats dialog is open.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly seatsOpen: WritableSignal<boolean> = signal<boolean>(false);

  /**
   * Property seatsError
   *
   * @description
   * The refusal the seats dialog shows, or null.
   *
   * @type {WritableSignal<string | null>}
   * @readonly
   */
  protected readonly seatsError: WritableSignal<string | null> = signal<string | null>(null);

  /**
   * Property downgradeOpen
   *
   * @description
   * Whether the downgrade dialog is open.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly downgradeOpen: WritableSignal<boolean> = signal<boolean>(false);

  /**
   * Property downgradeRefused
   *
   * @description
   * Billing's figures after it refused the downgrade, or null.
   *
   * @type {WritableSignal<UsageOverPlan | null>}
   * @readonly
   */
  protected readonly downgradeRefused: WritableSignal<UsageOverPlan | null> =
    signal<UsageOverPlan | null>(null);

  /**
   * Property paymentOpen
   *
   * @description
   * Whether the payment method dialog is open.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly paymentOpen: WritableSignal<boolean> = signal<boolean>(false);

  /**
   * Property salesOpen
   *
   * @description
   * Whether the sales request dialog is open.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly salesOpen: WritableSignal<boolean> = signal<boolean>(false);

  /**
   * Property salesRefused
   *
   * @description
   * Fields Billing refused in the sales request.
   *
   * @type {WritableSignal<readonly SalesRequestField[]>}
   * @readonly
   */
  protected readonly salesRefused: WritableSignal<readonly SalesRequestField[]> = signal<
    readonly SalesRequestField[]
  >([]);

  /**
   * Property salesEmailRequired
   *
   * @description
   * Whether Billing needs an address to answer.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly salesEmailRequired: WritableSignal<boolean> = signal<boolean>(false);

  /**
   * Property interval
   *
   * @description
   * The interval chosen for Checkout, or null for the plan's default.
   *
   * @type {WritableSignal<string | null>}
   * @readonly
   */
  protected readonly interval: WritableSignal<string | null> = signal<string | null>(null);

  /**
   * Property primary
   *
   * @description
   * Whether the first invoices page answered while nothing is shown yet. Reading it after a
   * failed first read throws the resource's error, which the route's error boundary renders.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly primary: Signal<boolean> = computed(
    (): boolean => !this.invoices.shown() && this.invoices.invoices.value() !== undefined,
  );

  /**
   * Property loadingSection
   *
   * @description
   * Whether the section skeleton shows: until the first invoices page of the organization and
   * its subscription details answered.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly loadingSection: Signal<boolean> = computed(
    (): boolean => !this.invoices.shown() || this.details.loading(),
  );

  /**
   * Property plan
   *
   * @description
   * The subscription details shown, or null.
   *
   * @type {Signal<SubscriptionDetails | null>}
   * @readonly
   */
  protected readonly plan: Signal<SubscriptionDetails | null> = computed(
    (): SubscriptionDetails | null => this.details.current(),
  );

  /**
   * Property planState
   *
   * @description
   * What the plan area shows.
   *
   * @type {Signal<AreaState>}
   * @readonly
   */
  protected readonly planState: Signal<AreaState> = computed((): AreaState => {
    if (this.plan() !== null) return 'ready';
    if (this.details.unavailable()) return 'unavailable';
    if (this.details.failed()) return 'failed';
    const status: string = this.details.details.status();
    return status === 'loading' || status === 'reloading' ? 'loading' : 'none';
  });

  /**
   * Property catalogState
   *
   * @description
   * What the `Change plan` area shows.
   *
   * @type {Signal<AreaState>}
   * @readonly
   */
  protected readonly catalogState: Signal<AreaState> = computed((): AreaState => {
    if (this.catalog.plans().length > 0) return 'ready';
    if (this.catalog.unavailable()) return 'unavailable';
    if (this.catalog.failed()) return 'failed';
    return this.catalog.loading() || this.catalog.catalog.status() === 'reloading'
      ? 'loading'
      : 'none';
  });

  /**
   * Property planWait
   *
   * @description
   * When to read the details again after a `503`.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly planWait: Signal<string> = computed((): string =>
    waitText(this.details.retryAfter()),
  );

  /**
   * Property catalogWait
   *
   * @description
   * When to read the catalog again after a `503`.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly catalogWait: Signal<string> = computed((): string =>
    waitText(this.catalog.retryAfter()),
  );

  /**
   * Property description
   *
   * @description
   * The section's subtitle, naming the organization.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly description: Signal<string> = computed(
    (): string =>
      $localize`:@@organization.billing.description:Plan, seats, payment method and invoices of the organization ${this.workspace.organization().name}:organization:. Visible to the owner only.`,
  );

  /**
   * Property organizationName
   *
   * @description
   * Name of the organization shown.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly organizationName: Signal<string> = computed(
    (): string => this.workspace.organization().name,
  );

  /**
   * Property downgradeUsage
   *
   * @description
   * The usage the downgrade dialog compares with the Free plan: the seats in use of the details,
   * the storage of the shared subscription and the Free plan's limits of the catalog.
   *
   * @type {Signal<DowngradeUsage>}
   * @readonly
   */
  protected readonly downgradeUsage: Signal<DowngradeUsage> = computed((): DowngradeUsage => {
    const free: PlanOffer | undefined = this.catalog
      .plans()
      .find((offer: PlanOffer): boolean => offer.availability === 'included');
    return {
      seatsInUse: this.plan()?.seats.used ?? 0,
      seatLimit: free?.limits.seatLimit ?? null,
      storageBytesUsed: this.subscriptions.current()?.storageUsedBytes ?? null,
      storageByteLimit: free?.limits.storageByteLimit ?? null,
    };
  });

  /**
   * Property paymentLabel
   *
   * @description
   * The current payment method's name for the payment dialog, or null.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly paymentLabel: Signal<string | null> = computed((): string | null => {
    const method: SubscriptionDetails['paymentMethod'] = this.plan()?.paymentMethod ?? null;
    return method === null ? null : paymentMethodLabel(method);
  });

  /**
   * Property paymentCharged
   *
   * @description
   * `Current method, charged for the invoice of <date>`, or null without a next invoice.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly paymentCharged: Signal<string | null> = computed((): string | null => {
    const invoice: SubscriptionDetails['upcomingInvoice'] = this.plan()?.upcomingInvoice ?? null;
    if (invoice === null) return null;
    const date: string = billingDate(invoice.issuesAt, this.locale);
    return $localize`:@@organization.billing.payment-dialog-current:Current method, charged for the invoice of ${date}:date:`;
  });

  /**
   * Property uncertainText
   *
   * @description
   * What the notice of a change of unknown outcome says.
   *
   * @type {string}
   * @readonly
   */
  protected readonly uncertainText: string = $localize`:@@organization.billing.uncertain-text:Billing did not answer. Reload to check it, or try again: Billing applies it only once.`;

  /**
   * Property unconfirmedText
   *
   * @description
   * The note of a payment Billing has not confirmed after the last read.
   *
   * @type {string}
   * @readonly
   */
  protected readonly unconfirmedText: string = $localize`:@@organization.billing.unconfirmed-text:The plan still shows ${planName('free')}:plan:. The confirmation can take a few minutes.`;
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Toasts Stripe's return once and leaves its parameter, starting at once the confirmation of a
   * successful payment; closes the dialogs and dismisses the page's toasts when the organization
   * changes, and the toasts when the page is left.
   *
   * @constructor
   */
  public constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params: ParamMap): void => {
      const returned: string | null = params.get(CHECKOUT_RETURN);
      if (returned !== null) this.handleReturn(returned);
    });
    let organizationId: string = this.workspace.organization().id;
    effect((): void => {
      const current: string = this.workspace.organization().id;
      if (current === organizationId) return;
      organizationId = current;
      this.dismissToasts();
      this.seatsOpen.set(false);
      this.downgradeOpen.set(false);
      this.paymentOpen.set(false);
      this.salesOpen.set(false);
    });
    inject(DestroyRef).onDestroy((): void => {
      this.dismissToasts();
    });
  }
  // #endregion

  // #region Methods
  /**
   * Method upgrade
   *
   * @description
   * Opens the Stripe Checkout of the Team plan at an interval and toasts its outcome. A checkout
   * abandoned by a switch or by leaving the page, and a changed organization context, toast
   * nothing.
   *
   * @param {string | null} interval - The interval chosen, or null for the default.
   * @returns {Promise<void>} Resolves once the checkout ended.
   */
  protected async upgrade(interval: string | null): Promise<void> {
    const outcome: CheckoutOutcome = await this.checkout.start(interval);
    switch (outcome) {
      case 'redirected':
        this.track(
          this.toasts.loading(
            $localize`:@@organization.billing.redirecting:Redirecting to the payment provider…`,
          ),
        );
        break;
      case 'subscribed':
        this.subscriptions.retry();
        this.details.reload();
        this.track(
          this.toasts.info(
            $localize`:@@organization.billing.already-subscribed:The organization already has a paid plan`,
            {
              description: $localize`:@@organization.billing.already-subscribed-text:Its current plan is shown.`,
            },
          ),
        );
        break;
      case 'in-progress':
        this.track(
          this.toasts.error(
            $localize`:@@organization.billing.checkout-in-progress:Another payment is under way`,
            {
              description: $localize`:@@organization.billing.checkout-in-progress-text:Finish it or wait until it expires, then try again.`,
            },
          ),
        );
        break;
      case 'price-unavailable':
        this.catalog.retry();
        this.track(
          this.toasts.error(
            $localize`:@@organization.billing.price-gone:This price is no longer available`,
            {
              description: $localize`:@@organization.billing.price-gone-text:Choose another billing interval or try again later.`,
            },
          ),
        );
        break;
      case 'pending':
      case 'failed':
        this.track(
          this.toasts.error(
            $localize`:@@organization.billing.checkout-failed:The payment page could not be opened`,
            {
              description: $localize`:@@organization.billing.checkout-failed-text:Try again in a moment.`,
            },
          ),
        );
        break;
      case 'cancelled':
      case 'context-changed':
      case 'skipped':
        break;
    }
  }

  /**
   * Method openSeats
   *
   * @description
   * Opens the seats dialog without a previous refusal.
   */
  protected openSeats(): void {
    this.seatsError.set(null);
    this.seatsOpen.set(true);
  }

  /**
   * Method saveSeats
   *
   * @description
   * Asks for a number of seats and toasts the outcome; a request below the seats in use keeps
   * the dialog open with the count.
   *
   * @param {number} quantity - Seats to bill.
   * @returns {Promise<void>} Resolves once handled.
   */
  protected async saveSeats(quantity: number): Promise<void> {
    const billed: number | null = this.plan()?.seats.quantity ?? null;
    this.seatsError.set(null);
    const outcome: DetailsOutcome = await this.details.changeSeats(quantity);
    if (outcome.kind === 'below-usage') {
      const used: number = outcome.seatsInUse ?? this.plan()?.seats.used ?? quantity;
      this.seatsError.set(
        $localize`:@@organization.billing.seats-below-usage:${used}:count: seats are in use: keep at least ${used}:least:.`,
      );
      return;
    }
    if (outcome.kind === 'skipped') return;
    this.seatsOpen.set(false);
    if (outcome.kind !== 'done') {
      this.showRefusal(outcome);
      return;
    }
    const plan: string = planName(this.plan()?.plan ?? 'team');
    if (billed !== null && quantity < billed) {
      const renewal: string | null = this.plan()?.scheduledSeatChange?.effectiveAt ?? null;
      this.track(
        this.toasts.success(
          $localize`:@@organization.billing.seats-scheduled:Seat change scheduled`,
          {
            description:
              renewal === null
                ? $localize`:@@organization.billing.seats-scheduled-text-plain:${quantity}:count: seats from the renewal.`
                : $localize`:@@organization.billing.seats-scheduled-text:${quantity}:count: seats from the renewal on ${billingDate(renewal, this.locale)}:date:.`,
          },
        ),
      );
      return;
    }
    this.track(
      this.toasts.success($localize`:@@organization.billing.seats-updated:Seats updated`, {
        description: $localize`:@@organization.billing.seats-updated-text:${quantity}:count: seats on the ${plan}:plan: plan.`,
      }),
    );
  }

  /**
   * Method cancelSeatChange
   *
   * @description
   * Cancels the scheduled seat decrease and toasts the outcome.
   *
   * @returns {Promise<void>} Resolves once handled.
   */
  protected async cancelSeatChange(): Promise<void> {
    const outcome: DetailsOutcome = await this.details.cancelSeatChange();
    if (outcome.kind === 'done') {
      const seats: number = this.plan()?.seats.quantity ?? 0;
      this.track(
        this.toasts.success(
          $localize`:@@organization.billing.seat-change-cancelled:Seat change cancelled`,
          {
            description: $localize`:@@organization.billing.seat-change-cancelled-text:${seats}:count: seats stay billed at the renewal.`,
          },
        ),
      );
      return;
    }
    this.showRefusal(outcome);
  }

  /**
   * Method openDowngrade
   *
   * @description
   * Opens the downgrade dialog without a previous refusal.
   */
  protected openDowngrade(): void {
    this.downgradeRefused.set(null);
    this.downgradeOpen.set(true);
  }

  /**
   * Method confirmDowngrade
   *
   * @description
   * Schedules the return to Free and toasts the outcome; Billing's refusal for the usage keeps the
   * dialog open with its figures.
   *
   * @returns {Promise<void>} Resolves once handled.
   */
  protected async confirmDowngrade(): Promise<void> {
    const outcome: DetailsOutcome = await this.details.downgrade();
    if (outcome.kind === 'usage-exceeds') {
      this.downgradeRefused.set(
        outcome.usage ?? {
          seatsInUse: this.downgradeUsage().seatsInUse,
          seatLimit: this.downgradeUsage().seatLimit ?? 0,
          storageBytesUsed: this.downgradeUsage().storageBytesUsed ?? 0,
          storageByteLimit: this.downgradeUsage().storageByteLimit ?? 0,
        },
      );
      return;
    }
    if (outcome.kind === 'skipped') return;
    this.downgradeOpen.set(false);
    if (outcome.kind !== 'done') {
      this.showRefusal(outcome);
      return;
    }
    const effective: string | null = this.plan()?.scheduledPlanChange?.effectiveAt ?? null;
    this.track(
      this.toasts.success(
        $localize`:@@organization.billing.downgrade-scheduled:Switch to the ${planName('free')}:plan: plan scheduled`,
        {
          description:
            effective === null
              ? $localize`:@@organization.billing.downgrade-at-renewal:The change takes effect at the renewal.`
              : $localize`:@@organization.billing.downgrade-scheduled-text:It takes effect at the renewal on ${billingDate(effective, this.locale)}:date:.`,
        },
      ),
    );
  }

  /**
   * Method keepPlan
   *
   * @description
   * Cancels the scheduled return to Free and toasts the outcome.
   *
   * @returns {Promise<void>} Resolves once handled.
   */
  protected async keepPlan(): Promise<void> {
    const plan: string = planName(this.plan()?.plan ?? 'team');
    const outcome: DetailsOutcome = await this.details.keepPlan();
    if (outcome.kind === 'done') {
      this.track(
        this.toasts.success($localize`:@@organization.billing.plan-kept:${plan}:plan: plan kept`, {
          description: $localize`:@@organization.billing.plan-kept-text:The subscription renews on its current plan and seats.`,
        }),
      );
      return;
    }
    this.showRefusal(outcome);
  }

  /**
   * Method retryUncertain
   *
   * @description
   * Sends the change of unknown outcome again and toasts a refusal.
   *
   * @returns {Promise<void>} Resolves once handled.
   */
  protected async retryUncertain(): Promise<void> {
    const outcome: DetailsOutcome = await this.details.retryUncertain();
    if (outcome.kind !== 'done') this.showRefusal(outcome);
  }

  /**
   * Method openPortal
   *
   * @description
   * Opens the Stripe Billing Portal and toasts the outcome.
   *
   * @param {PortalFlow} flow - Where the portal opens.
   * @returns {Promise<void>} Resolves once handled.
   */
  protected async openPortal(flow: PortalFlow): Promise<void> {
    const outcome: PortalOutcome = await this.details.openPortal(flow);
    if (outcome !== 'skipped' && outcome !== 'dropped') this.paymentOpen.set(false);
    switch (outcome) {
      case 'redirected':
        this.track(
          this.toasts.loading(
            $localize`:@@organization.billing.redirecting:Redirecting to the payment provider…`,
            {
              description: $localize`:@@organization.billing.portal-redirecting-text:The secure page opens; you will come back here once the payment method is saved.`,
            },
          ),
        );
        break;
      case 'no-customer':
        this.track(
          this.toasts.info(
            $localize`:@@organization.billing.portal-no-customer:No payment account yet`,
            {
              description: $localize`:@@organization.billing.portal-no-customer-text:The secure page opens once a paid plan is subscribed.`,
            },
          ),
        );
        break;
      case 'rate-limited':
        this.track(
          this.toasts.error($localize`:@@organization.billing.rate-limited:Too many attempts`, {
            description: waitText(null),
          }),
        );
        break;
      case 'failed':
        this.track(
          this.toasts.error(
            $localize`:@@organization.billing.portal-failed:The secure page could not be opened`,
            {
              description: $localize`:@@organization.billing.checkout-failed-text:Try again in a moment.`,
            },
          ),
        );
        break;
      case 'dropped':
      case 'skipped':
        break;
    }
  }

  /**
   * Method openSales
   *
   * @description
   * Opens the sales request dialog without a previous refusal.
   */
  protected openSales(): void {
    this.salesRefused.set([]);
    this.salesEmailRequired.set(false);
    this.salesOpen.set(true);
  }

  /**
   * Method sendSales
   *
   * @description
   * Sends the request to the sales team and toasts the outcome; refused fields, a needed address
   * and a lost answer keep the dialog open.
   *
   * @param {SalesRequest} request - What the owner filled.
   * @returns {Promise<void>} Resolves once handled.
   */
  protected async sendSales(request: SalesRequest): Promise<void> {
    this.salesRefused.set([]);
    this.salesEmailRequired.set(false);
    this.showSales(await this.sales.submit(request));
  }

  /**
   * Method retrySales
   *
   * @description
   * Sends the request of unknown outcome again, with its body and key, and toasts the outcome.
   *
   * @returns {Promise<void>} Resolves once handled.
   */
  protected async retrySales(): Promise<void> {
    this.salesRefused.set([]);
    this.salesEmailRequired.set(false);
    this.showSales(await this.sales.retry());
  }

  /**
   * Method discardSales
   *
   * @description
   * Gives up the request of unknown outcome on the owner's explicit choice; the dialog's fields
   * unlock and the next request takes a new key.
   */
  protected discardSales(): void {
    this.sales.discard();
  }

  /**
   * Method showSales
   *
   * @description
   * Shows how a sales request ended: closes the dialog and toasts a recorded one; refused fields,
   * a needed address and a lost answer keep the dialog open (the kept request locks it).
   *
   * @param {SalesRequestOutcome} outcome - How it ended.
   */
  private showSales(outcome: SalesRequestOutcome): void {
    switch (outcome.kind) {
      case 'sent':
        this.salesOpen.set(false);
        this.track(
          this.toasts.success($localize`:@@organization.billing.sales-sent:Request sent`, {
            description: $localize`:@@organization.billing.sales-sent-text:The sales team answers you within one business day.`,
          }),
        );
        break;
      case 'email-required':
        this.salesEmailRequired.set(true);
        break;
      case 'invalid':
        this.salesRefused.set(outcome.fields);
        break;
      case 'rate-limited':
        this.track(
          this.toasts.error($localize`:@@organization.billing.rate-limited:Too many attempts`, {
            description: waitText(outcome.retryAfter),
          }),
        );
        break;
      case 'failed':
        this.track(
          this.toasts.error(
            $localize`:@@organization.billing.sales-failed:The request could not be sent`,
            {
              description: $localize`:@@organization.billing.checkout-failed-text:Try again in a moment.`,
            },
          ),
        );
        break;
      case 'uncertain':
      case 'locked':
      case 'dropped':
      case 'skipped':
        break;
    }
  }

  /**
   * Method showRefusal
   *
   * @description
   * Toasts why a change of the subscription did not apply. A change of unknown outcome shows the
   * page's notice instead; a dropped or skipped one shows nothing.
   *
   * @param {DetailsOutcome} outcome - How it ended.
   */
  private showRefusal(outcome: DetailsOutcome): void {
    let title: string;
    let description: string;
    switch (outcome.kind) {
      case 'outdated':
        title = $localize`:@@organization.billing.outdated:The subscription changed meanwhile`;
        description = $localize`:@@organization.billing.outdated-text:The current details are shown. Check them and try again.`;
        break;
      case 'busy':
        title = $localize`:@@organization.billing.busy:Another change is being applied`;
        description = waitText(null);
        break;
      case 'not-adjustable':
        title = $localize`:@@organization.billing.not-adjustable:The seats cannot be changed now`;
        description = $localize`:@@organization.billing.not-adjustable-text:Only an active Team subscription has seats to change, and they cannot be lowered while the return to Free is scheduled.`;
        break;
      case 'change-unavailable':
        title = $localize`:@@organization.billing.change-unavailable:The plan cannot be changed here`;
        description = $localize`:@@organization.billing.change-unavailable-text:Only an active Team subscription returns to Free by itself.`;
        break;
      case 'rate-limited':
        title = $localize`:@@organization.billing.rate-limited:Too many attempts`;
        description = waitText(outcome.retryAfter);
        break;
      case 'failed':
      case 'below-usage':
      case 'usage-exceeds':
        title = $localize`:@@organization.billing.change-failed:The change could not be saved`;
        description = waitText(null);
        break;
      case 'done':
      case 'uncertain':
      case 'dropped':
      case 'skipped':
        return;
    }
    this.track(this.toasts.error(title, { description }));
  }

  /**
   * Method handleReturn
   *
   * @description
   * Handles Stripe's return, which names no organization. A successful one is matched against the
   * checkout's key record: for the organization shown, its confirmation starts at once (so the
   * upgrade never shows), then the toast and the removal of the parameter follow the render; for
   * another organization of the same person, the page opens that organization's billing with the
   * parameter, once, where the guard switches the session; otherwise it toasts that the payment
   * was for another organization and confirms nothing. A cancelled return toasts and leaves.
   *
   * @param {string} returned - Value of `checkout`.
   */
  private handleReturn(returned: string): void {
    if (returned !== 'success') {
      afterNextRender((): void => {
        this.showReturn(returned);
        this.leaveReturn();
      });
      return;
    }
    const target: CheckoutReturn = this.checkout.returnTarget();
    if (target.kind === 'here') {
      void this.checkout.confirmPayment();
      afterNextRender((): void => {
        this.showReturn(returned);
        this.leaveReturn();
      });
      return;
    }
    if (target.kind === 'elsewhere' && this.sentTo !== target.slug) {
      this.sentTo = target.slug;
      afterNextRender((): void => {
        void this.router.navigate(['/', target.slug, 'organization', 'billing'], {
          queryParams: { [CHECKOUT_RETURN]: 'success' },
          replaceUrl: true,
        });
      });
      return;
    }
    afterNextRender((): void => {
      this.track(
        this.toasts.info(
          $localize`:@@organization.billing.checkout-elsewhere:This payment was for another organization`,
          {
            description: $localize`:@@organization.billing.checkout-elsewhere-text:Its plan shows in that organization's billing.`,
          },
        ),
      );
      this.leaveReturn();
    });
  }

  /**
   * Method leaveReturn
   *
   * @description
   * Removes Stripe's return parameter from the address.
   */
  private leaveReturn(): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { [CHECKOUT_RETURN]: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /**
   * Method showReturn
   *
   * @description
   * Toasts Stripe's return: a completed payment, whose plan the store confirms, or a cancelled
   * one. Another value toasts nothing.
   *
   * @param {string} returned - Value of `checkout`.
   */
  private showReturn(returned: string): void {
    if (returned === 'success') {
      this.track(
        this.toasts.success($localize`:@@organization.billing.checkout-success:Payment complete`, {
          description: $localize`:@@organization.billing.checkout-success-text:The new plan shows here as soon as the payment is confirmed.`,
        }),
      );
    } else if (returned === 'cancel') {
      this.track(
        this.toasts.info($localize`:@@organization.billing.checkout-cancelled:Payment cancelled`, {
          description: $localize`:@@organization.billing.checkout-cancelled-text:Your plan has not changed.`,
        }),
      );
    }
  }

  /**
   * Method track
   *
   * @description
   * Remembers a toast of the page.
   *
   * @param {string} id - Toast id.
   */
  private track(id: string): void {
    this.shownToasts.push(id);
  }

  /**
   * Method dismissToasts
   *
   * @description
   * Dismisses the toasts the page showed.
   */
  private dismissToasts(): void {
    for (const id of this.shownToasts.splice(0)) this.toasts.dismiss(id);
  }
  // #endregion
}
