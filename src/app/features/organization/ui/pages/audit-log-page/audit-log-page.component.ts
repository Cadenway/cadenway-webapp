import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, type Signal } from '@angular/core';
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
import { provideCwSelectLabels } from '@cadenway/ui/components/select';
import { CwSkeleton } from '@cadenway/ui/components/skeleton';
import { CwToastService } from '@cadenway/ui/components/toast';
import { NgIcon } from '@ng-icons/core';

import type { AuditActorFilter } from '../../../models/audit-entry/audit-entry.interface';
import {
  type AuditExportOutcome,
  AuditLogStore,
  type AuditLogStoreInstance,
} from '../../../state/audit-log/audit-log.store';
import { saveCsvFile } from '../../../utils/usage-csv/usage-csv.util';
import { AuditLogFilters } from '../../components/audit-log-filters/audit-log-filters.component';
import { AuditLogTable } from '../../components/audit-log-table/audit-log-table.component';

/**
 * Constant DAYS_PER_YEAR
 *
 * @description
 * A retention that is a whole number of these days is said in years (730 days, `2 years`).
 *
 * @type {number}
 */
const DAYS_PER_YEAR: number = 365;

/**
 * Component AuditLogPage
 *
 * @description
 * The organization settings section `Audit log` (`Organisation.dc.html` lines 630-652), for the
 * owner and administrators: the title, the lead naming the retention the API answers
 * (`retentionDays`, 90 days or 2 years on Enterprise), `Export (CSV)`, the filters, the table of
 * entries, the most recent first, and `Show more` while a next page exists.
 *
 * States: the section skeleton until the organization's first page answers; a failed first read
 * throws into the route's error boundary (`Could not load this section`, whose `Retry` runs the
 * route again). After it, a failed read of other filters shows the section's error panel in place
 * with `Retry`, and a failed `Show more` keeps the rows with an inline alert and its own `Retry`.
 *
 * The export downloads, through the API, the entries matching the filters shown, saved under the
 * gateway's file name (`Export ready`, `<file> downloaded.`). More than 10,000 entries toasts
 * `Too many entries to export` with the limit the API answered and how to narrow it; a browser
 * that refuses the download toasts the mockup's `Export not possible`. An export answered after
 * an organization switch or once the page is gone saves and says nothing.
 */
@Component({
  selector: 'cw-audit-log-page',
  imports: [
    AuditLogFilters,
    AuditLogTable,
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
    NgIcon,
  ],
  providers: [
    AuditLogStore,
    provideCwSelectLabels(() => ({
      placeholder: $localize`:@@organization.audit-log.select-placeholder:Choose…`,
      emptyText: $localize`:@@organization.audit-log.select-empty:No option`,
    })),
  ],
  templateUrl: './audit-log-page.component.html',
})
export class AuditLogPage {
  // #region Properties
  /**
   * Property store
   *
   * @description
   * State of the section.
   *
   * @type {AuditLogStoreInstance}
   * @readonly
   */
  protected readonly store: AuditLogStoreInstance = inject(AuditLogStore);

  /**
   * Property skeleton
   *
   * @description
   * Placeholder rows of the section skeleton.
   *
   * @type {readonly number[]}
   * @readonly
   */
  protected readonly skeleton: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

  /**
   * Property primary
   *
   * @description
   * Whether the organization's first page answered while nothing is shown yet. Reading it after a
   * failed first read throws the resource's error, which the route's error boundary renders.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly primary: Signal<boolean> = computed(
    (): boolean => !this.store.shown() && this.store.entries.value() !== undefined,
  );

  /**
   * Property lead
   *
   * @description
   * The lead under the title, naming the retention of the last answer.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly lead: Signal<string> = computed((): string => {
    const days: number = this.store.retentionDays() ?? 90;
    if (days % DAYS_PER_YEAR === 0) {
      const years: number = days / DAYS_PER_YEAR;
      return years === 1
        ? $localize`:@@organization.audit-log.lead-year:Sensitive actions of the last year: members, invitations, billing and settings.`
        : $localize`:@@organization.audit-log.lead-years:Sensitive actions of the last ${years}:count: years: members, invitations, billing and settings.`;
    }
    return $localize`:@@organization.audit-log.lead:Sensitive actions of the last ${days}:count: days: members, invitations, billing and settings.`;
  });

  /**
   * Property toasts
   *
   * @description
   * Says how an export ended.
   *
   * @type {CwToastService}
   * @readonly
   */
  private readonly toasts: CwToastService = inject(CwToastService);

  /**
   * Property document
   *
   * @description
   * Document whose window saves the export.
   *
   * @type {Document}
   * @readonly
   */
  private readonly document: Document = inject(DOCUMENT);
  // #endregion

  // #region Methods
  /**
   * Method pickActor
   *
   * @description
   * Narrows the log to an author picked in the table.
   *
   * @param {AuditActorFilter} actor - The author.
   */
  protected pickActor(actor: AuditActorFilter): void {
    this.store.setActor(actor);
  }

  /**
   * Method exportCsv
   *
   * @description
   * `Export (CSV)`: downloads the entries matching the filters and says how it ended.
   *
   * @returns {Promise<void>} Resolves once the export ended.
   */
  protected async exportCsv(): Promise<void> {
    const outcome: AuditExportOutcome = await this.store.exportCsv();
    switch (outcome.kind) {
      case 'ready': {
        const fileName: string = outcome.file.fileName;
        if (!saveCsvFile(this.document, fileName, outcome.file.content)) {
          this.toasts.error(
            $localize`:@@organization.audit-log.export-blocked:Export not possible`,
            {
              description: $localize`:@@organization.audit-log.export-blocked-text:The browser blocked the download. Allow downloads for this page, then try again.`,
            },
          );
          return;
        }
        this.toasts.success($localize`:@@organization.audit-log.exported:Export ready`, {
          description: $localize`:@@organization.audit-log.exported-text:${fileName}:file: downloaded.`,
        });
        return;
      }
      case 'row-limit': {
        const limit: string =
          outcome.maxRows === null ? '' : outcome.maxRows.toLocaleString($localize.locale);
        this.toasts.error(
          $localize`:@@organization.audit-log.export-too-large:Too many entries to export`,
          {
            description:
              outcome.maxRows === null
                ? $localize`:@@organization.audit-log.export-too-large-text-generic:Choose a shorter period or a category, then export again.`
                : $localize`:@@organization.audit-log.export-too-large-text:An export holds at most ${limit}:limit: entries. Choose a shorter period or a category, then export again.`,
          },
        );
        return;
      }
      case 'failed':
        this.toasts.error($localize`:@@organization.audit-log.export-failed:Export failed`, {
          description: $localize`:@@organization.audit-log.export-failed-text:The audit log could not be exported. Try again in a moment.`,
        });
        return;
      default:
        return;
    }
  }
  // #endregion
}
