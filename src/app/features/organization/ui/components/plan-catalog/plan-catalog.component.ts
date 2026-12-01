import {
  booleanAttribute,
  Component,
  computed,
  inject,
  input,
  type InputSignal,
  type InputSignalWithTransform,
  LOCALE_ID,
  model,
  type ModelSignal,
  output,
  type OutputEmitterRef,
  type Signal,
} from '@angular/core';
import { CwBadge } from '@cadenway/ui/components/badge';
import { CwButton } from '@cadenway/ui/components/button';
import { CwToggleGroup, CwToggleGroupItem } from '@cadenway/ui/components/toggle-group';
import { NgIcon } from '@ng-icons/core';

import type { PlanOffer, PlanPrice } from '../../../models/billing-plan/billing-plan.interface';
import { planLines } from '../../../models/billing-plan/plan-lines.util';
import { formatMinorUnits } from '../../../models/subscription-details/billing-format.util';
import { planName } from '../../../utils/plan-label/plan-label.util';

/**
 * Type OfferAction
 *
 * @description
 * What a plan card's button does: nothing for the current plan (`current`), the return to Free
 * (`downgrade`), the Team Checkout (`upgrade`), the request to the sales team (`sales`), or no
 * button (`none`).
 *
 * @type {'current' | 'downgrade' | 'upgrade' | 'sales' | 'none'}
 */
type OfferAction = 'current' | 'downgrade' | 'upgrade' | 'sales' | 'none';

/**
 * Interface OfferCard
 *
 * @description
 * One plan card as drawn.
 */
interface OfferCard {
  // #region Properties
  /**
   * Property plan
   *
   * @description
   * Plan key.
   *
   * @type {string}
   * @readonly
   */
  readonly plan: string;

  /**
   * Property name
   *
   * @description
   * Plan name.
   *
   * @type {string}
   * @readonly
   */
  readonly name: string;

  /**
   * Property current
   *
   * @description
   * Whether it is the organization's plan.
   *
   * @type {boolean}
   * @readonly
   */
  readonly current: boolean;

  /**
   * Property amount
   *
   * @description
   * The price per seat and per month, or null without one.
   *
   * @type {string | null}
   * @readonly
   */
  readonly amount: string | null;

  /**
   * Property unit
   *
   * @description
   * What the price is for (`per seat per month, billed yearly`, `on quote`), or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly unit: string | null;

  /**
   * Property lines
   *
   * @description
   * Allowances and features.
   *
   * @type {readonly string[]}
   * @readonly
   */
  readonly lines: readonly string[];

  /**
   * Property action
   *
   * @description
   * What its button does.
   *
   * @type {OfferAction}
   * @readonly
   */
  readonly action: OfferAction;

  /**
   * Property label
   *
   * @description
   * Its button's text.
   *
   * @type {string}
   * @readonly
   */
  readonly label: string;

  /**
   * Property disabled
   *
   * @description
   * Whether its button is disabled.
   *
   * @type {boolean}
   * @readonly
   */
  readonly disabled: boolean;
  // #endregion
}

/**
 * Interface IntervalOption
 *
 * @description
 * A billing interval the owner may choose for Checkout.
 */
interface IntervalOption {
  // #region Properties
  /**
   * Property value
   *
   * @description
   * Interval key.
   *
   * @type {string}
   * @readonly
   */
  readonly value: string;

  /**
   * Property label
   *
   * @description
   * Its name.
   *
   * @type {string}
   * @readonly
   */
  readonly label: string;
  // #endregion
}

/**
 * Constant INTERVAL_LABELS
 *
 * @description
 * Names of the intervals of the toggle; a later interval shows its key.
 *
 * @type {Readonly<Record<string, string>>}
 */
const INTERVAL_LABELS: Readonly<Record<string, string>> = {
  month: $localize`:@@organization.billing.interval-month:Monthly`,
  year: $localize`:@@organization.billing.interval-year:Annual`,
};

/**
 * Constant SELF_SERVICE
 *
 * @description
 * Statuses of a paid subscription the owner may change.
 *
 * @type {ReadonlySet<string>}
 */
const SELF_SERVICE: ReadonlySet<string> = new Set(['active', 'trialing']);

/**
 * Component PlanCatalog
 *
 * @description
 * `Change plan` of `Organisation.dc.html` lines 343-360: one card per plan of the catalog, in its
 * order, with the name, `Current plan` on the organization's own, the price per seat and per month
 * of the interval chosen (served by Billing, never written here), the allowances and the features.
 * When the self-service plan has more than one price, `Monthly` and `Annual` choose the interval
 * Checkout uses; it starts on the plan's default interval.
 *
 * Each card's button: `Current plan`, disabled, on the organization's plan; `Downgrade` on the Free
 * card for an active Team subscription (disabled once the return to Free is scheduled);
 * `Upgrade to the Team plan` on the self-service card from the Free plan (disabled without a
 * price for the interval, withheld while a payment awaits confirmation); `Contact the sales team`
 * on the plan sold on quotation. Presentational: every action is emitted.
 */
@Component({
  selector: 'cw-plan-catalog',
  imports: [CwBadge, CwButton, CwToggleGroup, CwToggleGroupItem, NgIcon],
  templateUrl: './plan-catalog.component.html',
})
export class PlanCatalog {
  // #region Properties
  /**
   * Property plans
   *
   * @description
   * The catalog.
   *
   * @type {InputSignal<readonly PlanOffer[]>}
   * @readonly
   */
  public readonly plans: InputSignal<readonly PlanOffer[]> = input.required<readonly PlanOffer[]>();

  /**
   * Property currentPlan
   *
   * @description
   * The organization's plan, or null while unknown.
   *
   * @type {InputSignal<string | null>}
   * @readonly
   */
  public readonly currentPlan: InputSignal<string | null> = input<string | null>(null);

  /**
   * Property status
   *
   * @description
   * Status of the organization's subscription, or null while unknown.
   *
   * @type {InputSignal<string | null>}
   * @readonly
   */
  public readonly status: InputSignal<string | null> = input<string | null>(null);

  /**
   * Property downgradeScheduled
   *
   * @description
   * Whether the return to Free is already scheduled.
   *
   * @type {InputSignalWithTransform<boolean, unknown>}
   * @readonly
   */
  public readonly downgradeScheduled: InputSignalWithTransform<boolean, unknown> = input(false, {
    transform: booleanAttribute,
  });

  /**
   * Property locked
   *
   * @description
   * Whether a change of the subscription waits or is of unknown outcome.
   *
   * @type {InputSignalWithTransform<boolean, unknown>}
   * @readonly
   */
  public readonly locked: InputSignalWithTransform<boolean, unknown> = input(false, {
    transform: booleanAttribute,
  });

  /**
   * Property upgrading
   *
   * @description
   * Whether a Checkout is being opened.
   *
   * @type {InputSignalWithTransform<boolean, unknown>}
   * @readonly
   */
  public readonly upgrading: InputSignalWithTransform<boolean, unknown> = input(false, {
    transform: booleanAttribute,
  });

  /**
   * Property upgradeHidden
   *
   * @description
   * Whether the upgrade is withheld while a payment awaits Billing's confirmation.
   *
   * @type {InputSignalWithTransform<boolean, unknown>}
   * @readonly
   */
  public readonly upgradeHidden: InputSignalWithTransform<boolean, unknown> = input(false, {
    transform: booleanAttribute,
  });

  /**
   * Property interval
   *
   * @description
   * The interval chosen for Checkout, or null for the self-service plan's default.
   *
   * @type {ModelSignal<string | null>}
   * @readonly
   */
  public readonly interval: ModelSignal<string | null> = model<string | null>(null);

  /**
   * Property upgradeRequested
   *
   * @description
   * Emitted with the interval of the Checkout to open.
   *
   * @type {OutputEmitterRef<string | null>}
   * @readonly
   */
  public readonly upgradeRequested: OutputEmitterRef<string | null> = output<string | null>();

  /**
   * Property downgradeRequested
   *
   * @description
   * Emitted by `Downgrade`.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly downgradeRequested: OutputEmitterRef<void> = output();

  /**
   * Property salesRequested
   *
   * @description
   * Emitted by `Contact the sales team`.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly salesRequested: OutputEmitterRef<void> = output();

  /**
   * Property locale
   *
   * @description
   * Locale of the prices and counts.
   *
   * @type {string}
   * @readonly
   */
  private readonly locale: string = inject(LOCALE_ID);

  /**
   * Property selfService
   *
   * @description
   * The plan sold through Checkout, or null.
   *
   * @type {Signal<PlanOffer | null>}
   * @readonly
   */
  private readonly selfService: Signal<PlanOffer | null> = computed(
    (): PlanOffer | null =>
      this.plans().find((offer: PlanOffer): boolean => offer.availability === 'self-service') ??
      null,
  );

  /**
   * Property chosen
   *
   * @description
   * The interval in effect: the one chosen, else the default of the self-service plan, else its
   * first price's.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly chosen: Signal<string | null> = computed((): string | null => {
    const offer: PlanOffer | null = this.selfService();
    const picked: string | null = this.interval();
    if (offer === null) return picked;
    if (picked !== null && offer.prices.some((price: PlanPrice) => price.interval === picked)) {
      return picked;
    }
    return offer.defaultInterval ?? offer.prices.at(0)?.interval ?? null;
  });

  /**
   * Property intervals
   *
   * @description
   * The intervals of the self-service plan's prices; the toggle shows from two.
   *
   * @type {Signal<readonly IntervalOption[]>}
   * @readonly
   */
  protected readonly intervals: Signal<readonly IntervalOption[]> = computed(
    (): readonly IntervalOption[] =>
      (this.selfService()?.prices ?? []).map((price: PlanPrice): IntervalOption => ({
        value: price.interval,
        label: Object.hasOwn(INTERVAL_LABELS, price.interval)
          ? INTERVAL_LABELS[price.interval]
          : price.interval,
      })),
  );

  /**
   * Property cards
   *
   * @description
   * The plan cards as drawn.
   *
   * @type {Signal<readonly OfferCard[]>}
   * @readonly
   */
  protected readonly cards: Signal<readonly OfferCard[]> = computed((): readonly OfferCard[] => {
    const interval: string | null = this.chosen();
    const currency: string | null =
      this.plans()
        .flatMap((offer: PlanOffer) => offer.prices)
        .at(0)?.currency ?? null;
    return this.plans().map((offer: PlanOffer): OfferCard => {
      const price: PlanPrice | null =
        offer.prices.find((candidate: PlanPrice) => candidate.interval === interval) ??
        offer.prices.at(0) ??
        null;
      return {
        plan: offer.plan,
        name: planName(offer.plan),
        current: offer.plan === this.currentPlan(),
        ...this.priceOf(offer, price, currency),
        lines: planLines(offer, this.locale),
        ...this.actionOf(offer, price !== null && price.interval === interval),
      };
    });
  });
  // #endregion

  // #region Methods
  /**
   * Method choose
   *
   * @description
   * Applies the interval the toggle picked; deselecting keeps the one in effect.
   *
   * @param {unknown} value - The toggle's value.
   */
  protected choose(value: unknown): void {
    if (typeof value === 'string' && value !== '') this.interval.set(value);
  }

  /**
   * Method act
   *
   * @description
   * Emits what a card's button does.
   *
   * @param {OfferCard} card - The card.
   */
  protected act(card: OfferCard): void {
    switch (card.action) {
      case 'downgrade':
        this.downgradeRequested.emit();
        break;
      case 'upgrade':
        this.upgradeRequested.emit(this.chosen());
        break;
      case 'sales':
        this.salesRequested.emit();
        break;
      case 'current':
      case 'none':
        break;
    }
  }

  /**
   * Method priceOf
   *
   * @description
   * A card's price and unit: zero on the included plan (in the catalog's currency), the monthly
   * price per seat of the interval on a priced plan, `on quote` for a plan sold on quotation.
   *
   * @param {PlanOffer} offer - The plan.
   * @param {PlanPrice | null} price - Its price for the interval in effect, or null.
   * @param {string | null} currency - Currency of the catalog's prices, or null.
   * @returns {{ amount: string | null; unit: string | null }} The price and its unit.
   */
  private priceOf(
    offer: PlanOffer,
    price: PlanPrice | null,
    currency: string | null,
  ): { amount: string | null; unit: string | null } {
    if (offer.availability === 'included') {
      return currency === null
        ? { amount: $localize`:@@organization.billing.price-included:Included`, unit: null }
        : { amount: formatMinorUnits(0, currency, this.locale), unit: null };
    }
    if (offer.availability === 'contact-sales' && price === null) {
      return { amount: null, unit: $localize`:@@organization.billing.price-quote:on quote` };
    }
    if (price === null) {
      return {
        amount: null,
        unit: $localize`:@@organization.billing.price-unavailable:Price not available`,
      };
    }
    return {
      amount: formatMinorUnits(price.monthlyUnitAmountMinorUnits, price.currency, this.locale),
      unit:
        price.interval === 'year'
          ? $localize`:@@organization.billing.unit-yearly:per seat per month, billed yearly`
          : price.interval === 'month'
            ? $localize`:@@organization.billing.unit-monthly:per seat per month, billed monthly`
            : $localize`:@@organization.billing.unit-per-seat:per seat per month`,
    };
  }

  /**
   * Method actionOf
   *
   * @description
   * A card's button.
   *
   * @param {PlanOffer} offer - The plan.
   * @param {boolean} priced - Whether it has a price for the interval in effect.
   * @returns {{ action: OfferAction; label: string; disabled: boolean }} The button.
   */
  private actionOf(
    offer: PlanOffer,
    priced: boolean,
  ): { action: OfferAction; label: string; disabled: boolean } {
    const current: string | null = this.currentPlan();
    if (offer.plan === current) {
      return {
        action: 'current',
        label: $localize`:@@organization.billing.plan-current:Current plan`,
        disabled: true,
      };
    }
    if (current === null) return { action: 'none', label: '', disabled: true };
    if (
      offer.availability === 'included' &&
      current === this.selfService()?.plan &&
      SELF_SERVICE.has(this.status() ?? '')
    ) {
      return {
        action: 'downgrade',
        label: $localize`:@@organization.billing.downgrade:Downgrade`,
        disabled: this.locked() || this.downgradeScheduled(),
      };
    }
    if (offer.availability === 'self-service' && current === 'free' && !this.upgradeHidden()) {
      return {
        action: 'upgrade',
        label: $localize`:@@organization.billing.upgrade:Upgrade to the ${planName(offer.plan)}:plan: plan`,
        disabled: !priced || this.upgrading(),
      };
    }
    if (offer.availability === 'contact-sales') {
      return {
        action: 'sales',
        label: $localize`:@@organization.billing.contact-sales:Contact the sales team`,
        disabled: false,
      };
    }
    return { action: 'none', label: '', disabled: true };
  }
  // #endregion
}
