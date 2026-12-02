import { formatDate } from '@angular/common';
import {
  Component,
  inject,
  input,
  type InputSignal,
  LOCALE_ID,
  output,
  type OutputEmitterRef,
  type Signal,
} from '@angular/core';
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
import {
  CwTable,
  CwTableBody,
  CwTableCell,
  CwTableContainer,
  CwTableHead,
  CwTableHeader,
  CwTableRow,
} from '@cadenway/ui/components/table';
import { NgIcon } from '@ng-icons/core';

import { initialsOf } from '@shared/initials';

import { injectAccountDatePattern } from '@features/account/ports/account-preferences';

import type {
  AuditActorFilter,
  AuditActorView,
  AuditEntryView,
} from '../../../models/audit-entry/audit-entry.interface';
import type { MemberRole } from '../../../models/member/member.interface';
import { memberRoleLabel } from '../../../models/member/member-role-label.util';
import { planName } from '../../../utils/plan-label';

/**
 * Interface AuditEntryLine
 *
 * @description
 * What a row of the log shows, worded for the locale.
 */
interface AuditEntryLine {
  // #region Properties
  /**
   * Property icon
   *
   * @description
   * Phosphor icon of the action.
   *
   * @type {string}
   * @readonly
   */
  readonly icon: string;

  /**
   * Property warning
   *
   * @description
   * Whether the icon takes the warning tone (a quota alert), as the mockup's.
   *
   * @type {boolean}
   * @readonly
   */
  readonly warning: boolean;

  /**
   * Property action
   *
   * @description
   * The action, a verb phrase after the author.
   *
   * @type {string}
   * @readonly
   */
  readonly action: string;

  /**
   * Property target
   *
   * @description
   * The muted text after the action, or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly target: string | null;
  // #endregion
}

/**
 * Constant KNOWN_ROLES
 *
 * @description
 * The roles `memberRoleLabel` names; another role a later contract adds shows its key.
 *
 * @type {ReadonlySet<string>}
 */
const KNOWN_ROLES: ReadonlySet<string> = new Set<string>(['owner', 'admin', 'member', 'guest']);

/**
 * Function roleName
 *
 * @description
 * The name of a role of an entry, or its key for a role this version does not know.
 *
 * @param {string | null} role - The role, or null.
 * @returns {string | null} Its name, or null.
 */
function roleName(role: string | null): string | null {
  if (role === null) return null;
  return KNOWN_ROLES.has(role) ? memberRoleLabel(role as MemberRole) : role;
}

/**
 * Function deletedAccount
 *
 * @description
 * The label of a person whose account was deleted since.
 *
 * @returns {string} The label.
 */
function deletedAccount(): string {
  return $localize`:@@organization.audit-log.deleted-account:Deleted account`;
}

/**
 * Function linkSummary
 *
 * @description
 * The settings of an invitation link an entry recorded, or null when it recorded none.
 *
 * @param {AuditEntryView} entry - The entry.
 * @returns {string | null} The summary.
 */
function linkSummary(entry: AuditEntryView): string | null {
  const days: number | null = entry.details.validityDays;
  if (days === null) return null;
  const domain: string | null = entry.details.allowedEmailDomain;
  const length: string =
    days === 1
      ? $localize`:@@organization.audit-log.link-day:1 day`
      : $localize`:@@organization.audit-log.link-days:${days}:count: days`;
  return domain === null
    ? $localize`:@@organization.audit-log.link-anyone:Anyone with the link, ${length}:length:`
    : $localize`:@@organization.audit-log.link-domain:@${domain}:domain: addresses, ${length}:length:`;
}

/**
 * Function transferEnd
 *
 * @description
 * Why a transfer of ownership ended without happening, or null for an unknown reason.
 *
 * @param {string | null} reason - The recorded reason.
 * @returns {string | null} Its wording.
 */
function transferEnd(reason: string | null): string | null {
  switch (reason) {
    case 'cancelled':
      return $localize`:@@organization.audit-log.transfer-cancelled:cancelled`;
    case 'replaced':
      return $localize`:@@organization.audit-log.transfer-replaced:replaced by a new request`;
    case 'declined':
      return $localize`:@@organization.audit-log.transfer-declined:declined`;
    case 'recipient-ineligible':
      return $localize`:@@organization.audit-log.transfer-ineligible:no longer eligible`;
    default:
      return null;
  }
}

/**
 * Function quotaMetric
 *
 * @description
 * The quota an alert was sent for, with its threshold (`Storage at 80%`,
 * `API calls (month) at 80%`); a metric a later contract adds shows its code.
 *
 * @param {string | null} metric - The recorded metric.
 * @param {number} percent - The threshold reached, in percent.
 * @returns {string} The wording.
 */
function quotaMetric(metric: string | null, percent: number): string {
  switch (metric) {
    case 'storage':
      return $localize`:@@organization.audit-log.quota-storage:Storage at ${percent}:percent:%`;
    case 'seats':
      return $localize`:@@organization.audit-log.quota-seats:Seats at ${percent}:percent:%`;
    case 'api-calls':
      return $localize`:@@organization.audit-log.quota-api-calls:API calls (month) at ${percent}:percent:%`;
    case 'automation-runs':
      return $localize`:@@organization.audit-log.quota-automation-runs:Automation runs (month) at ${percent}:percent:%`;
    default:
      return $localize`:@@organization.audit-log.quota-other:${metric ?? ''}:metric: at ${percent}:percent:%`;
  }
}

/**
 * Function quotaTarget
 *
 * @description
 * The quota an alert was sent for, with its threshold, then the month a monthly allowance was
 * measured when recorded (`API calls (month) at 80% · November 2026`). The month is written in
 * UTC, the time zone of Billing's monthly period, as the `Quotas and usage` section does.
 *
 * @param {AuditEntryView} entry - The entry.
 * @param {string} locale - Locale of the build.
 * @returns {string | null} The wording, or null without a threshold.
 */
function quotaTarget(entry: AuditEntryView, locale: string): string | null {
  const percent: number | null = entry.details.thresholdPercent;
  if (percent === null) return null;
  const quota: string = quotaMetric(entry.details.metric, percent);
  const start: string | null = entry.details.periodStart;
  if (start === null) return quota;
  const month: string = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(start));
  return `${quota} · ${month}`;
}

/**
 * Function arrow
 *
 * @description
 * Joins a before and an after with an arrow, as the mockup's `Member → Administrator`.
 *
 * @param {string | null} before - What it was.
 * @param {string | null} after - What it became.
 * @returns {string | null} The change, or the side known, or null.
 */
function arrow(before: string | null, after: string | null): string | null {
  if (before !== null && after !== null) return `${before} → ${after}`;
  return after ?? before;
}

/**
 * Function lineOf
 *
 * @description
 * Words an entry: its icon, the action after the author and its target, from the action and
 * the details recorded. An action this version does not know keeps a generic label and its key.
 *
 * @param {AuditEntryView} entry - The entry.
 * @param {string} locale - Locale of the build, for the month of a monthly quota alert.
 * @returns {AuditEntryLine} The wording.
 */
export function lineOf(entry: AuditEntryView, locale: string): AuditEntryLine {
  const label: string | null = entry.target?.label ?? null;
  const named: string = label ?? deletedAccount();
  const line: (icon: string, action: string, target: string | null) => AuditEntryLine = (
    icon: string,
    action: string,
    target: string | null,
  ): AuditEntryLine => ({ icon, warning: false, action, target });
  switch (entry.kind) {
    case 'organization.created':
      return line(
        'phosphorBuildingsBold',
        $localize`:@@organization.audit-log.organization-created:created the organization`,
        label,
      );
    case 'organization.updated':
      return line(
        'phosphorPencilSimpleBold',
        $localize`:@@organization.audit-log.organization-updated:updated the organization profile`,
        label,
      );
    case 'organization.logo-changed':
      return line(
        'phosphorImageBold',
        $localize`:@@organization.audit-log.logo-changed:changed the logo`,
        label,
      );
    case 'ownership-transfer.requested':
      return line(
        'phosphorCrownSimpleBold',
        $localize`:@@organization.audit-log.transfer-requested:offered the ownership to`,
        named,
      );
    case 'ownership-transfer.cancelled': {
      const end: string | null = transferEnd(entry.details.reason);
      return line(
        'phosphorCrownSimpleBold',
        $localize`:@@organization.audit-log.transfer-ended:ended the transfer of ownership to`,
        end === null ? named : `${named} · ${end}`,
      );
    }
    case 'organization.ownership-transferred':
      return line(
        'phosphorCrownSimpleBold',
        $localize`:@@organization.audit-log.ownership-transferred:transferred the ownership`,
        arrow(entry.details.previousOwnerName ?? deletedAccount(), named),
      );
    case 'member.joined':
      return line(
        'phosphorUserPlusBold',
        $localize`:@@organization.audit-log.member-joined:joined the organization`,
        roleName(entry.details.role),
      );
    case 'member.role-changed':
      return line(
        'phosphorUserGearBold',
        $localize`:@@organization.audit-log.role-changed:changed the role of ${named}:name:`,
        arrow(roleName(entry.details.previousRole), roleName(entry.details.role)),
      );
    case 'member.removed':
      return line(
        'phosphorUserMinusBold',
        $localize`:@@organization.audit-log.member-removed:removed ${named}:name:`,
        roleName(entry.details.role),
      );
    case 'invitation.issued':
      return line(
        'phosphorEnvelopeSimpleBold',
        $localize`:@@organization.audit-log.invitation-issued:invited`,
        label,
      );
    case 'invitation.revoked':
      return line(
        'phosphorXCircleBold',
        $localize`:@@organization.audit-log.invitation-revoked:cancelled the invitation of`,
        label,
      );
    case 'invitation-link.created':
      return line(
        'phosphorLinkSimpleBold',
        $localize`:@@organization.audit-log.link-created:turned on the invitation link`,
        linkSummary(entry),
      );
    case 'invitation-link.regenerated':
      return line(
        'phosphorArrowsClockwiseBold',
        $localize`:@@organization.audit-log.link-regenerated:regenerated the invitation link`,
        linkSummary(entry),
      );
    case 'invitation-link.disabled':
      return line(
        'phosphorLinkBreakBold',
        $localize`:@@organization.audit-log.link-disabled:turned off the invitation link`,
        null,
      );
    case 'subscription.changed':
      return line(
        'phosphorCreditCardBold',
        $localize`:@@organization.audit-log.plan-changed:changed the plan`,
        entry.details.plan === null ? null : planName(entry.details.plan),
      );
    case 'quota.threshold-reached':
      return {
        icon: 'phosphorWarningFill',
        warning: true,
        action: $localize`:@@organization.audit-log.quota-alert:sent a quota alert`,
        target: quotaTarget(entry, locale),
      };
    default:
      return line(
        'phosphorClipboardTextBold',
        $localize`:@@organization.audit-log.unknown-action:made a change`,
        entry.action,
      );
  }
}

/**
 * Function actorName
 *
 * @description
 * The name the `Author` column shows: the recorded name of a person, `Cadenway` for the system,
 * or the kind of an automation or integration.
 *
 * @param {AuditActorView} actor - The author.
 * @returns {string} The name.
 */
export function actorName(actor: AuditActorView): string {
  switch (actor.kind) {
    case 'person':
      return actor.name ?? deletedAccount();
    case 'system':
      return 'Cadenway';
    case 'automation':
      return $localize`:@@organization.audit-log.actor-automation:Automation`;
    case 'integration':
      return $localize`:@@organization.audit-log.actor-integration:Git integration`;
    default:
      return actor.name ?? actor.id;
  }
}

/**
 * Component AuditLogTable
 *
 * @description
 * The table of the `Audit log` (`Organisation.dc.html` lines 638-651): `Date`, `Author` with the
 * author's initials, `Action` with its icon and muted target, and `IP address` (an em dash when
 * none was recorded). Dates follow the account's date format and the locale's time. Each author
 * is a button that narrows the log to their actions (`actorPicked`). While `loading`, skeleton
 * rows replace the entries; a completed read without entries shows `No action recorded`, or
 * `No action matches these filters` with `Clear filters` (`filtersCleared`) when filtered. Below
 * 768 px the rows become cards. It holds no state.
 */
@Component({
  selector: 'cw-audit-log-table',
  imports: [
    CwButton,
    CwEmpty,
    CwEmptyContent,
    CwEmptyDescription,
    CwEmptyHeader,
    CwEmptyMedia,
    CwEmptyTitle,
    CwSkeleton,
    CwTable,
    CwTableBody,
    CwTableCell,
    CwTableContainer,
    CwTableHead,
    CwTableHeader,
    CwTableRow,
    NgIcon,
  ],
  templateUrl: './audit-log-table.component.html',
})
export class AuditLogTable {
  // #region Properties
  /**
   * Property rows
   *
   * @description
   * The entries, the most recent first.
   *
   * @type {InputSignal<readonly AuditEntryView[]>}
   * @readonly
   */
  public readonly rows: InputSignal<readonly AuditEntryView[]> =
    input.required<readonly AuditEntryView[]>();

  /**
   * Property loading
   *
   * @description
   * Whether the entries of the current filters are being read.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly loading: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property filtered
   *
   * @description
   * Whether a filter narrows the log, for the empty state.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly filtered: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property actorPicked
   *
   * @description
   * Emits the author whose actions alone should show.
   *
   * @type {OutputEmitterRef<AuditActorFilter>}
   * @readonly
   */
  public readonly actorPicked: OutputEmitterRef<AuditActorFilter> = output<AuditActorFilter>();

  /**
   * Property filtersCleared
   *
   * @description
   * Emits when `Clear filters` is pressed.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly filtersCleared: OutputEmitterRef<void> = output();

  /**
   * Property skeleton
   *
   * @description
   * Placeholder rows shown while reading.
   *
   * @type {readonly number[]}
   * @readonly
   */
  protected readonly skeleton: readonly number[] = [0, 1, 2, 3, 4, 5, 6];

  /**
   * Property locale
   *
   * @description
   * Locale of the build, for dates and times.
   *
   * @type {string}
   * @readonly
   */
  private readonly locale: string = inject(LOCALE_ID);

  /**
   * Property datePattern
   *
   * @description
   * The account's date format.
   *
   * @type {Signal<string>}
   * @readonly
   */
  private readonly datePattern: Signal<string> = injectAccountDatePattern('mediumDate');
  // #endregion

  // #region Methods
  /**
   * Method line
   *
   * @description
   * The wording of an entry.
   *
   * @param {AuditEntryView} entry - The entry.
   * @returns {AuditEntryLine} Its icon, action and target.
   */
  protected line(entry: AuditEntryView): AuditEntryLine {
    return lineOf(entry, this.locale);
  }

  /**
   * Method author
   *
   * @description
   * The name of an entry's author.
   *
   * @param {AuditEntryView} entry - The entry.
   * @returns {string} The name.
   */
  protected author(entry: AuditEntryView): string {
    return actorName(entry.actor);
  }

  /**
   * Method initials
   *
   * @description
   * The initials of an entry's author.
   *
   * @param {AuditEntryView} entry - The entry.
   * @returns {string} The initials.
   */
  protected initials(entry: AuditEntryView): string {
    return initialsOf(actorName(entry.actor));
  }

  /**
   * Method filterLabel
   *
   * @description
   * Accessible name of an author's button.
   *
   * @param {AuditEntryView} entry - The entry.
   * @returns {string} The name.
   */
  protected filterLabel(entry: AuditEntryView): string {
    const name: string = actorName(entry.actor);
    return $localize`:@@organization.audit-log.filter-author:Show only the actions of ${name}:name:`;
  }

  /**
   * Method when
   *
   * @description
   * The date and time of an entry, in the account's date format and the locale's time.
   *
   * @param {AuditEntryView} entry - The entry.
   * @returns {string} `<date> · <time>`.
   */
  protected when(entry: AuditEntryView): string {
    const date: string = formatDate(entry.occurredAt, this.datePattern(), this.locale);
    const time: string = formatDate(entry.occurredAt, 'shortTime', this.locale);
    return `${date} · ${time}`;
  }

  /**
   * Method pick
   *
   * @description
   * Narrows the log to an entry's author.
   *
   * @param {AuditEntryView} entry - The entry.
   */
  protected pick(entry: AuditEntryView): void {
    this.actorPicked.emit({ id: entry.actor.id, actor: entry.actor });
  }
  // #endregion
}
