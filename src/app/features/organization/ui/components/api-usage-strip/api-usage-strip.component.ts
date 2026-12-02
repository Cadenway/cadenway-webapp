import { formatNumber, formatPercent } from '@angular/common';
import { Component, computed, inject, LOCALE_ID, type Signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CwButton } from '@cadenway/ui/components/button';
import { CwMeter, type CwMeterFormat, provideCwMeterLabels } from '@cadenway/ui/components/meter';
import { CwSkeleton } from '@cadenway/ui/components/skeleton';
import { NgIcon } from '@ng-icons/core';

import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import type {
  MonthlyCounter,
  MonthlyUsage,
} from '../../../models/billing-usage/billing-usage.interface';
import { utcDayMonth } from '../../../models/billing-usage/monthly-usage.util';
import { BillingUsageStore } from '../../../state/billing-usage/billing-usage.store';
import { waitText } from '../../../utils/retry-wait/retry-wait.util';
import { quotaZone, type QuotaZone } from '../quota-meters/quota-meters.component';

/**
 * Interface ApiUsageView
 *
 * @description
 * What the strip writes for the API calls read.
 */
interface ApiUsageView {
  // #region Properties
  /**
   * Property value
   *
   * @description
   * `412,000 / 500,000` for a limit, the count alone otherwise.
   *
   * @type {string}
   * @readonly
   */
  readonly value: string;

  /**
   * Property note
   *
   * @description
   * `Set by your contract.` or `Unlimited.` without a limit, then `Counted since <date>.` when
   * counting started after the period's start; empty without either.
   *
   * @type {string}
   * @readonly
   */
  readonly note: string;

  /**
   * Property used
   *
   * @description
   * Calls counted this month.
   *
   * @type {number}
   * @readonly
   */
  readonly used: number;

  /**
   * Property limit
   *
   * @description
   * Monthly limit, or null without one (no gauge then).
   *
   * @type {number | null}
   * @readonly
   */
  readonly limit: number | null;

  /**
   * Property zone
   *
   * @description
   * Zone of the gauge, as the quotas section draws it.
   *
   * @type {QuotaZone}
   * @readonly
   */
  readonly zone: QuotaZone;

  /**
   * Property valueText
   *
   * @description
   * Accessible value of the gauge (`412,000 of 500,000, 82%`).
   *
   * @type {string}
   * @readonly
   */
  readonly valueText: string;
  // #endregion
}

/**
 * Component ApiUsageStrip
 *
 * @description
 * The API usage strip of Account's `API tokens` (`Compte.dc.html` lines 535-540): `API calls for
 * <organization> this month: 412,000 / 500,000`, a small gauge in the quotas section's zones
 * (balise from 80 %, grenat from 90 %) and `See quotas`, which opens
 * `/<slug>/organization/quotas`. A count without a limit (unlimited, or set by the Enterprise
 * contract) shows without a gauge; a count measured since after the period's start adds
 * `Counted since <date>.`, as the quotas section does. It provides its own `BillingUsageStore`, which reads for an
 * owner only: for anyone else, and after a `403`, `404` or `412`, the strip shows nothing. While
 * the read runs a skeleton strip holds its place; a failure shows an inline alert with when to try
 * again (Billing's `Retry-After` for a `503`) and `Retry`.
 */
@Component({
  selector: 'cw-api-usage-strip',
  imports: [CwButton, CwMeter, CwSkeleton, NgIcon, RouterLink],
  providers: [
    BillingUsageStore,
    provideCwMeterLabels(() => ({
      free: $localize`:@@organization.quotas.meter-free:Free`,
      unmeasured: $localize`:@@organization.quotas.meter-unmeasured:Not measured`,
      threshold: $localize`:@@organization.quotas.meter-threshold:Capacity`,
    })),
  ],
  host: { class: 'contents' },
  templateUrl: './api-usage-strip.component.html',
})
export class ApiUsageStrip {
  // #region Properties
  /**
   * Property usage
   *
   * @description
   * Monthly counters of the current organization, read for this strip.
   *
   * @type {InstanceType<typeof BillingUsageStore>}
   * @readonly
   */
  protected readonly usage: InstanceType<typeof BillingUsageStore> = inject(BillingUsageStore);

  /**
   * Property workspace
   *
   * @description
   * Workspace context of the organization's name and address.
   *
   * @type {WorkspaceContextPort}
   * @readonly
   */
  private readonly workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);

  /**
   * Property locale
   *
   * @description
   * Application locale of the numbers.
   *
   * @type {string}
   * @readonly
   */
  private readonly locale: string = inject(LOCALE_ID);

  /**
   * Property label
   *
   * @description
   * The gauge's accessible name (`API calls for Atelier Nord this month`).
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly label: Signal<string> = computed((): string => {
    const organization: string = this.workspace.organization().name;
    return $localize`:@@organization.api-usage.label:API calls for ${organization}:organization: this month`;
  });

  /**
   * Property lead
   *
   * @description
   * The strip's sentence before the value (`API calls for Atelier Nord this month:`).
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly lead: Signal<string> = computed((): string => {
    const organization: string = this.workspace.organization().name;
    return $localize`:@@organization.api-usage.lead:API calls for ${organization}:organization: this month:`;
  });

  /**
   * Property quotasLink
   *
   * @description
   * Address of the quotas section.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly quotasLink: Signal<string> = computed(
    (): string => `/${this.workspace.organization().slug}/organization/quotas`,
  );

  /**
   * Property view
   *
   * @description
   * What the strip writes once the API calls are read, or null.
   *
   * @type {Signal<ApiUsageView | null>}
   * @readonly
   */
  protected readonly view: Signal<ApiUsageView | null> = computed((): ApiUsageView | null => {
    const usage: MonthlyUsage | null = this.usage.current();
    if (usage === null) return null;
    const counter: MonthlyCounter = usage.apiCalls;
    const used: string = formatNumber(counter.used, this.locale, '1.0-0');
    const sinceDate: string = utcDayMonth(counter.measuredSince, this.locale);
    const since: string =
      counter.measuredSince > usage.periodStart
        ? $localize`:@@organization.quotas.usage-since:Counted since ${sinceDate}:date:.`
        : '';
    const note: (main: string) => string = (main: string): string =>
      [main, since].filter((part: string): boolean => part !== '').join(' ');
    if (counter.allowance.kind !== 'limited') {
      return {
        value: used,
        note: note(
          counter.allowance.kind === 'unlimited'
            ? $localize`:@@organization.quotas.usage-unlimited:Unlimited.`
            : $localize`:@@organization.quotas.usage-contract:Set by your contract.`,
        ),
        used: counter.used,
        limit: null,
        zone: 'normal',
        valueText: used,
      };
    }
    const limit: number = counter.allowance.limit;
    const max: string = formatNumber(limit, this.locale, '1.0-0');
    const share: string = formatPercent(counter.used / limit, this.locale, '1.0-0');
    return {
      value: `${used} / ${max}`,
      note: note(''),
      used: counter.used,
      limit,
      zone: quotaZone(counter.used, limit),
      valueText: $localize`:@@organization.api-usage.value-text:${used}:used: of ${max}:limit:, ${share}:share:`,
    };
  });

  /**
   * Property wait
   *
   * @description
   * When to try again after a failed read.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly wait: Signal<string> = computed((): string =>
    waitText(this.usage.retryAfter()),
  );
  // #endregion

  // #region Methods
  /**
   * Method format
   *
   * @description
   * The gauge's accessible value.
   *
   * @param {ApiUsageView} view - What the strip writes.
   * @returns {CwMeterFormat} The formatter.
   */
  protected format(view: ApiUsageView): CwMeterFormat {
    return (): string => view.valueText;
  }
  // #endregion
}
