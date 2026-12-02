import { formatNumber, formatPercent } from '@angular/common';
import {
  Component,
  computed,
  DOCUMENT,
  inject,
  LOCALE_ID,
  type Signal,
  signal,
  type WritableSignal,
} from '@angular/core';
import { CwAlert, CwAlertActions, CwAlertDescription } from '@cadenway/ui/components/alert';
import { CwButton } from '@cadenway/ui/components/button';
import {
  CwEmpty,
  CwEmptyContent,
  CwEmptyDescription,
  CwEmptyHeader,
  CwEmptyMedia,
  CwEmptyTitle,
} from '@cadenway/ui/components/empty';
import { provideCwMeterLabels } from '@cadenway/ui/components/meter';
import { CwSkeleton } from '@cadenway/ui/components/skeleton';
import { CwToastService } from '@cadenway/ui/components/toast';
import { NgIcon } from '@ng-icons/core';

import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import type {
  MonthlyCounter,
  MonthlyUsage,
} from '../../../models/billing-usage/billing-usage.interface';
import {
  type CycleBounds,
  cycleBounds,
  daysUntilReset,
  limitReachedAt,
  utcDayMonth,
} from '../../../models/billing-usage/monthly-usage.util';
import { takesSingular } from '../../../models/member/plural-form.util';
import type { OrganizationSubscription } from '../../../models/organization-subscription/organization-subscription.interface';
import {
  BillingUsageStore,
  type MonthlyUsageRefresh,
} from '../../../state/billing-usage/billing-usage.store';
import { SubscriptionStore } from '../../../state/subscription/subscription.store';
import { planName } from '../../../utils/plan-label';
import { waitText } from '../../../utils/retry-wait/retry-wait.util';
import {
  csvDelimiter,
  csvNumber,
  saveCsvFile,
  toCsv,
  usageFileName,
} from '../../../utils/usage-csv/usage-csv.util';
import { LargestFilesDialog } from '../../dialogs/largest-files-dialog/largest-files-dialog.component';
import {
  type QuotaMeter,
  QuotaMeters,
  type QuotaRow,
  quotaZone,
  type QuotaZone,
} from '../../components/quota-meters/quota-meters.component';

/**
 * Type MonthlyMetric
 *
 * @description
 * A monthly counter of the limits card.
 *
 * @type {'api-calls' | 'automation-runs'}
 */
type MonthlyMetric = 'api-calls' | 'automation-runs';

/**
 * Constant GIGABYTE
 *
 * @description
 * Bytes in a gigabyte, as Billing counts quotas and the storage banner shows them.
 *
 * @type {number}
 */
const GIGABYTE: number = 1_000_000_000;

/**
 * Component QuotasPage
 *
 * @description
 * The organization settings section `Quotas and usage` (`Organisation.dc.html` lines 380-408),
 * owner only: the title with the cycle line and `Export usage (CSV)`, and the `<plan> plan limits`
 * card with the seats and attachment storage meters (balise from 80 %, grenat from 90 %), the
 * monthly API calls and automation runs, and the guests count, which has no limit in the contract.
 * The monthly counters come from the page-scoped `BillingUsageStore` (`getBillingUsage`), a
 * secondary read: their gauge skeletons show while it runs, and a failure (`503` with Billing's
 * `Retry-After`, or any other) takes their place with `Retry`, leaving the rest of the page shown.
 * A limited counter shows `<used> / <limit>`, the room left or, when the month's pace reaches the
 * limit before the period ends, the day it will (`limitReachedAt`); an unlimited counter or one set
 * by the Enterprise contract shows its count without a gauge; a counter measured since after the
 * period's start says so. The cycle line gives the UTC month and the days until the counters
 * reset. The stat tiles, the webhooks meter, the storage split and the alerts card are not
 * served and not rendered. Below the limits, `See files` opens
 * `LargestFilesDialog`, which lists the organization's largest attachments; the storage split it
 * sits in on the mockup (lines 412-425) is not served, so it stands in its own card. It reads the shared `SubscriptionStore` of the `/:org` route, which outlives the
 * page, so the page reads it again when it opens (`SubscriptionStore.refresh()`, which keeps the
 * figures shown meanwhile; nothing more is sent while the first read is under way). The section
 * skeleton shows until the first answer, a failed read shows the section's error panel in place
 * with `Retry` (`SubscriptionStore.retry()`), and a failed refresh keeps the figures with the note
 * `The latest usage could not be loaded.` and its own `Retry`. A `403` or `404`, after which the
 * workspace recovery leaves the section, shows nothing. A failed refresh of the monthly counters
 * shows the same note, whose `Retry` reads both again. The export first refreshes the
 * subscription and the monthly counters of the organization shown and waits for both, then
 * writes the rows shown, client side, as `<slug>-usage-<yyyy>-<mm>.csv`, and toasts its outcome;
 * when either refresh fails it writes nothing and the note shows, and when the organization
 * changed meanwhile, or Billing refused the counters, it writes nothing and toasts why. The cycle
 * line follows the usage store's minute clock and the forecasts the time the counters were
 * received; the store reads them again at their period's end and every 5 minutes while visible.
 */
@Component({
  selector: 'cw-quotas-page',
  imports: [
    CwAlert,
    CwAlertActions,
    CwAlertDescription,
    CwButton,
    CwEmpty,
    CwEmptyContent,
    CwEmptyDescription,
    CwEmptyHeader,
    CwEmptyMedia,
    CwEmptyTitle,
    CwSkeleton,
    LargestFilesDialog,
    NgIcon,
    QuotaMeters,
  ],
  providers: [
    BillingUsageStore,
    provideCwMeterLabels(() => ({
      free: $localize`:@@organization.quotas.meter-free:Free`,
      unmeasured: $localize`:@@organization.quotas.meter-unmeasured:Not measured`,
      threshold: $localize`:@@organization.quotas.meter-threshold:Capacity`,
    })),
  ],
  templateUrl: './quotas-page.component.html',
})
export class QuotasPage {
  // #region Properties
  /**
   * Property store
   *
   * @description
   * Plan and usage of the current organization, shared with the shell.
   *
   * @type {InstanceType<typeof SubscriptionStore>}
   * @readonly
   */
  protected readonly store: InstanceType<typeof SubscriptionStore> = inject(SubscriptionStore);

  /**
   * Property usage
   *
   * @description
   * Monthly API calls and automation runs of the current organization, read for this page.
   *
   * @type {InstanceType<typeof BillingUsageStore>}
   * @readonly
   */
  protected readonly usage: InstanceType<typeof BillingUsageStore> = inject(BillingUsageStore);

  /**
   * Property skeletonRows
   *
   * @description
   * Rows of the skeleton card, one per meter.
   *
   * @type {readonly number[]}
   * @readonly
   */
  protected readonly skeletonRows: readonly number[] = [0, 1, 2];

  /**
   * Property exporting
   *
   * @description
   * Whether an export is refreshing the figures; another click meanwhile does nothing.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly exporting: WritableSignal<boolean> = signal(false);

  /**
   * Property filesOpen
   *
   * @description
   * Whether the largest files dialog shows.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly filesOpen: WritableSignal<boolean> = signal(false);

  /**
   * Property workspace
   *
   * @description
   * Workspace context of the export's file name.
   *
   * @type {WorkspaceContextPort}
   * @readonly
   */
  private readonly workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);

  /**
   * Property locale
   *
   * @description
   * Application locale of the numbers and of the CSV separators.
   *
   * @type {string}
   * @readonly
   */
  private readonly locale: string = inject(LOCALE_ID);

  /**
   * Property document
   *
   * @description
   * Document the download goes through.
   *
   * @type {Document}
   * @readonly
   */
  private readonly document: Document = inject(DOCUMENT);

  /**
   * Property toasts
   *
   * @description
   * Toasts of the export's outcome.
   *
   * @type {CwToastService}
   * @readonly
   */
  private readonly toasts: CwToastService = inject(CwToastService);

  /**
   * Property limitsTitle
   *
   * @description
   * Title of the limits card, also the export's section column (`Team plan limits`).
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly limitsTitle: Signal<string> = computed((): string => {
    const plan: string = planName(this.store.current()?.plan ?? '');
    return $localize`:@@organization.quotas.limits-title:${plan}:plan: plan limits`;
  });

  /**
   * Property cycle
   *
   * @description
   * The line under the title once the monthly counters are read: the UTC month they measure, its
   * month and year written once (`Cycle from November 1 to 30, 2026`, in French `Cycle du 1er au
   * 30 novembre 2026`), and the days until they reset at the store's minute clock
   * (`Organisation.dc.html` line 382); null otherwise.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly cycle: Signal<string | null> = computed((): string | null => {
    const usage: MonthlyUsage | null = this.usage.current();
    if (usage === null) return null;
    const { start, end }: CycleBounds = cycleBounds(
      usage.periodStart,
      usage.periodEnd - 1,
      this.locale,
    );
    const days: number = daysUntilReset(usage.periodEnd, this.usage.now());
    if (days === 0) {
      return $localize`:@@organization.quotas.cycle-today:Cycle from ${start}:start: to ${end}:end: · monthly counters reset today.`;
    }
    return takesSingular(days)
      ? $localize`:@@organization.quotas.cycle-one:Cycle from ${start}:start: to ${end}:end: · monthly counters reset in ${days}:days: day.`
      : $localize`:@@organization.quotas.cycle:Cycle from ${start}:start: to ${end}:end: · monthly counters reset in ${days}:days: days.`;
  });

  /**
   * Property meters
   *
   * @description
   * Rows of the limits card for the subscription read: seats, storage, the monthly API calls and
   * automation runs (their skeletons, their failed read or nothing, by the usage state) and guests;
   * empty while the subscription is unread.
   *
   * @type {Signal<readonly QuotaRow[]>}
   * @readonly
   */
  protected readonly meters: Signal<readonly QuotaRow[]> = computed((): readonly QuotaRow[] => {
    const subscription: OrganizationSubscription | null = this.store.current();
    if (subscription === null) return [];
    return [
      this.seats(subscription),
      this.storage(subscription),
      ...this.monthlyRows(),
      {
        id: 'guests',
        label: $localize`:@@organization.quotas.guests:Guests`,
        used: subscription.guestCount,
        limit: null,
        text: this.count(subscription.guestCount),
        note: $localize`:@@organization.quotas.guests-note:Free, limited to specific lists.`,
        zone: 'normal',
      },
    ];
  });
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Reads the shared subscription again, since the figures shown may date from an earlier page.
   *
   * @constructor
   */
  public constructor() {
    void this.store.refresh();
  }
  // #endregion

  // #region Methods
  /**
   * Method refreshFigures
   *
   * @description
   * `Retry` of the refresh note: reads the subscription and the monthly counters again, while the
   * figures shown stay.
   */
  protected refreshFigures(): void {
    void this.store.refresh();
    void this.usage.refresh();
  }

  /**
   * Method exportUsage
   *
   * @description
   * Downloads the usage shown as CSV (`Organisation.dc.html` lines 1943-1950): `Section`,
   * `Metric`, `Value`, `Limit` and `Usage or change`, one row per meter, the storage in
   * gigabytes, the guests and an unlimited or contract monthly counter without a limit or a share
   * (monthly counters not read leave no row), and the share of the limit as it is, above
   * 100 % too (only the gauge stops at its end). Numbers use the locale's decimal separator without
   * grouping, and the cells its separator (`;` in French). The subscription and the monthly
   * counters are both read again first, for the organization shown when the export started, and
   * the file is written only once both answered, with counters read after the export started
   * (`fresh`): when either read fails nothing is written and the refresh note shows with its
   * `Retry`; when Billing refuses the counters (`403`, `404`) they are cleared and `Export not
   * possible` says so; when the organization changed meanwhile nothing is written and `Export not
   * possible` says to try again.
   * Toasts `Export ready` with the file name, or `Export not possible` when the browser refuses
   * the download.
   *
   * @returns {Promise<void>} Resolves once the file was handed to the browser or given up.
   */
  protected async exportUsage(): Promise<void> {
    if (this.exporting()) return;
    this.exporting.set(true);
    const organizationId: string = this.workspace.organization().id;
    const [fresh, usage]: readonly [boolean, MonthlyUsageRefresh] = await Promise.all([
      this.store.refresh(),
      this.usage.refresh(),
    ]).finally((): void => {
      this.exporting.set(false);
    });
    const failed: string = $localize`:@@organization.quotas.export-failed:Export not possible`;
    if (this.workspace.organization().id !== organizationId || usage === 'dropped') {
      this.toasts.error(failed, {
        description: $localize`:@@organization.quotas.export-switched-text:The organization changed during the export. Try again.`,
      });
      return;
    }
    if (usage === 'refused') {
      this.toasts.error(failed, {
        description: $localize`:@@organization.quotas.export-refused-text:Billing no longer gives you the usage of this organization.`,
      });
      return;
    }
    if (!fresh || usage !== 'fresh' || this.store.current() === null) return;
    if (this.usage.current() === null) return;
    const section: string = this.limitsTitle();
    const rows: string[][] = [
      [
        $localize`:@@organization.quotas.csv-section:Section`,
        $localize`:@@organization.quotas.csv-metric:Metric`,
        $localize`:@@organization.quotas.csv-value:Value`,
        $localize`:@@organization.quotas.csv-limit:Limit`,
        $localize`:@@organization.quotas.csv-usage:Usage or change`,
      ],
    ];
    for (const meter of this.meters()) {
      if (meter.id === 'monthly-usage' || meter.loading === true) continue;
      const storage: boolean = meter.id === 'storage';
      const scale: number = storage ? GIGABYTE : 1;
      const digits: number = storage ? 1 : 0;
      rows.push([
        section,
        storage ? $localize`:@@organization.quotas.csv-storage:Storage (GB)` : meter.label,
        csvNumber(meter.used / scale, this.locale, digits),
        meter.limit === null ? '' : csvNumber(meter.limit / scale, this.locale, digits),
        meter.limit === null || meter.limit <= 0
          ? ''
          : formatPercent(meter.used / meter.limit, this.locale, '1.1-1'),
      ]);
    }
    const fileName: string = usageFileName(this.workspace.organization().slug, new Date());
    if (!saveCsvFile(this.document, fileName, toCsv(rows, csvDelimiter(this.locale)))) {
      this.toasts.error($localize`:@@organization.quotas.export-failed:Export not possible`, {
        description: $localize`:@@organization.quotas.export-failed-text:The browser blocked the download. Allow downloads for this page, then try again.`,
      });
      return;
    }
    this.toasts.success($localize`:@@organization.quotas.exported:Export ready`, {
      description: $localize`:@@organization.quotas.exported-text:${fileName}:file: downloaded.`,
    });
  }

  /**
   * Method monthlyRows
   *
   * @description
   * The rows of the monthly counters by the state of their read: the two gauges' skeletons while
   * it runs, the two counters once read, one failed-read row with when to try again and `Retry`,
   * or nothing for whoever may not read them.
   *
   * @returns {QuotaRow[]} The rows.
   */
  private monthlyRows(): QuotaRow[] {
    const labels: Readonly<Record<MonthlyMetric, string>> = {
      'api-calls': $localize`:@@organization.quotas.api-calls:API calls (month)`,
      'automation-runs': $localize`:@@organization.quotas.automation-runs:Automation runs (month)`,
    };
    switch (this.usage.state()) {
      case 'loading':
        return (['api-calls', 'automation-runs'] as const).map((id: MonthlyMetric): QuotaMeter => ({
          id,
          label: labels[id],
          used: 0,
          limit: 1,
          text: '',
          note: '',
          zone: 'normal',
          loading: true,
        }));
      case 'ready': {
        const usage: MonthlyUsage | null = this.usage.current();
        if (usage === null) return [];
        const observedAt: number = this.usage.observedAt() ?? this.usage.now();
        return [
          this.monthly('api-calls', labels['api-calls'], usage.apiCalls, usage, observedAt),
          this.monthly(
            'automation-runs',
            labels['automation-runs'],
            usage.automationRuns,
            usage,
            observedAt,
          ),
        ];
      }
      case 'unavailable':
        return [
          {
            id: 'monthly-usage',
            unavailable: true,
            message: $localize`:@@organization.quotas.usage-unavailable:The monthly API calls and automation runs are unavailable right now.`,
            detail: waitText(this.usage.retryAfter()),
          },
        ];
      case 'failed':
        return [
          {
            id: 'monthly-usage',
            unavailable: false,
            message: $localize`:@@organization.quotas.usage-failed:The monthly API calls and automation runs could not be loaded.`,
            detail: waitText(null),
          },
        ];
      default:
        return [];
    }
  }

  /**
   * Method monthly
   *
   * @description
   * The row of a monthly counter (`Organisation.dc.html` lines 1631-1632): a limited one shows
   * `<used> / <limit>` with its zone and note; an unlimited one, or one the Enterprise contract
   * sets, its count without a gauge and `Unlimited.` or `Set by your contract.`. A counter measured
   * since after the start of the period adds `Counted since <date>.`.
   *
   * @param {MonthlyMetric} id - Which counter.
   * @param {string} label - Its name.
   * @param {MonthlyCounter} counter - The counter read.
   * @param {MonthlyUsage} usage - The counters, for their period.
   * @param {number} observedAt - When the counters were received, in epoch milliseconds: the pace
   * of the forecast is measured at that instant, not at the advancing clock.
   * @returns {QuotaMeter} The row.
   */
  private monthly(
    id: MonthlyMetric,
    label: string,
    counter: MonthlyCounter,
    usage: MonthlyUsage,
    observedAt: number,
  ): QuotaMeter {
    const used: string = this.count(counter.used);
    const sinceDate: string = utcDayMonth(counter.measuredSince, this.locale);
    const since: string =
      counter.measuredSince > usage.periodStart
        ? $localize`:@@organization.quotas.usage-since:Counted since ${sinceDate}:date:.`
        : '';
    const note: (main: string) => string = (main: string): string =>
      since === '' ? main : `${main} ${since}`;
    switch (counter.allowance.kind) {
      case 'limited': {
        const limit: number = counter.allowance.limit;
        const zone: QuotaZone = quotaZone(counter.used, limit);
        return {
          id,
          label,
          used: counter.used,
          limit,
          text: `${used} / ${this.count(limit)}`,
          note: note(
            this.limitedNote(
              counter.used,
              limit,
              zone,
              limitReachedAt(counter, usage.periodStart, usage.periodEnd, observedAt),
            ),
          ),
          zone,
        };
      }
      case 'unlimited':
        return {
          id,
          label,
          used: counter.used,
          limit: null,
          text: used,
          note: note($localize`:@@organization.quotas.usage-unlimited:Unlimited.`),
          zone: 'normal',
        };
      default:
        return {
          id,
          label,
          used: counter.used,
          limit: null,
          text: used,
          note: note($localize`:@@organization.quotas.usage-contract:Set by your contract.`),
          zone: 'normal',
        };
    }
  }

  /**
   * Method limitedNote
   *
   * @description
   * The note of a limited monthly counter, by zone: the day the month's pace reaches the limit
   * when it does before the period ends (`High: at the current pace, the limit will be reached on
   * November 26.`), the limit reached, or the units left this month.
   *
   * @param {number} used - Units counted.
   * @param {number} limit - Monthly limit.
   * @param {QuotaZone} zone - Zone of the counter.
   * @param {number | null} reachedAt - When the pace reaches the limit, or null.
   * @returns {string} The note.
   */
  private limitedNote(
    used: number,
    limit: number,
    zone: QuotaZone,
    reachedAt: number | null,
  ): string {
    if (reachedAt !== null) {
      const date: string = utcDayMonth(reachedAt, this.locale);
      const forecasts: Readonly<Record<QuotaZone, string>> = {
        critical: $localize`:@@organization.quotas.usage-forecast-critical:Critical: at the current pace, the limit will be reached on ${date}:date:.`,
        high: $localize`:@@organization.quotas.usage-forecast-high:High: at the current pace, the limit will be reached on ${date}:date:.`,
        normal: $localize`:@@organization.quotas.usage-forecast:At the current pace, the limit will be reached on ${date}:date:.`,
      };
      return forecasts[zone];
    }
    if (used >= limit) {
      return $localize`:@@organization.quotas.usage-reached:Critical: the monthly limit is reached.`;
    }
    const left: string = this.count(limit - used);
    const notes: Readonly<Record<QuotaZone, string>> = {
      critical: $localize`:@@organization.quotas.usage-left-critical:Critical: ${left}:left: left this month.`,
      high: $localize`:@@organization.quotas.usage-left-high:High: ${left}:left: left this month.`,
      normal: $localize`:@@organization.quotas.usage-left:${left}:left: left this month.`,
    };
    return notes[zone];
  }

  /**
   * Method seats
   *
   * @description
   * The seats row: `18 / 25` and `7 free seats. Guests do not take a seat.`
   * (`Organisation.dc.html` line 1629), the singular picked by `Intl.PluralRules`.
   *
   * @param {OrganizationSubscription} subscription - Plan and usage.
   * @returns {QuotaMeter} The row.
   */
  private seats(subscription: OrganizationSubscription): QuotaMeter {
    const freeSeats: number = Math.max(0, subscription.seatsLimit - subscription.seatsUsed);
    const free: string = this.count(freeSeats);
    return {
      id: 'seats',
      label: $localize`:@@organization.quotas.seats:Seats`,
      used: subscription.seatsUsed,
      limit: subscription.seatsLimit,
      text: `${this.count(subscription.seatsUsed)} / ${this.count(subscription.seatsLimit)}`,
      note: takesSingular(freeSeats)
        ? $localize`:@@organization.quotas.seats-note-one:${free}:free: free seat. Guests do not take a seat.`
        : $localize`:@@organization.quotas.seats-note:${free}:free: free seats. Guests do not take a seat.`,
      zone: quotaZone(subscription.seatsUsed, subscription.seatsLimit),
    };
  }

  /**
   * Method storage
   *
   * @description
   * The attachment storage row, in gigabytes: `92.4 GB / 100 GB`, and by zone the free room, the
   * room left before new attachments are refused, or that they will be refused beyond the limit
   * (`Organisation.dc.html` line 1630).
   *
   * @param {OrganizationSubscription} subscription - Plan and usage.
   * @returns {QuotaMeter} The row.
   */
  private storage(subscription: OrganizationSubscription): QuotaMeter {
    const used: string = this.gigabytes(subscription.storageUsedBytes);
    const limit: string = this.gigabytes(subscription.storageLimitBytes);
    const free: string = this.gigabytes(
      Math.max(0, subscription.storageLimitBytes - subscription.storageUsedBytes),
    );
    const zone: QuotaZone = quotaZone(
      subscription.storageUsedBytes,
      subscription.storageLimitBytes,
    );
    const notes: Readonly<Record<QuotaZone, string>> = {
      critical: $localize`:@@organization.quotas.storage-note-critical:Critical: beyond ${limit}:limit: GB, new attachments will be refused.`,
      high: $localize`:@@organization.quotas.storage-note-high:High: ${free}:free: GB free before new attachments are refused.`,
      normal: $localize`:@@organization.quotas.storage-note:${free}:free: GB free.`,
    };
    return {
      id: 'storage',
      label: $localize`:@@organization.quotas.storage:Storage`,
      used: subscription.storageUsedBytes,
      limit: subscription.storageLimitBytes,
      text: $localize`:@@organization.quotas.storage-value:${used}:used: GB / ${limit}:limit: GB`,
      note: notes[zone],
      zone,
    };
  }

  /**
   * Method count
   *
   * @description
   * A count in the locale (`1,234`).
   *
   * @param {number} value - The count.
   * @returns {string} The text.
   */
  private count(value: number): string {
    return formatNumber(value, this.locale, '1.0-0');
  }

  /**
   * Method gigabytes
   *
   * @description
   * Bytes as gigabytes of 10^9 bytes with at most one decimal, as the storage banner writes them.
   *
   * @param {number} bytes - The amount.
   * @returns {string} The text, without the unit.
   */
  private gigabytes(bytes: number): string {
    return formatNumber(bytes / GIGABYTE, this.locale, '1.0-1');
  }
  // #endregion
}
