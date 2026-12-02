import type { AuditEntry, AuditEntryPage } from '@cadenway/api-client';

import type {
  AuditActionKind,
  AuditActorKind,
  AuditDetailsView,
  AuditEntryPageView,
  AuditEntryView,
} from '../../../models/audit-entry/audit-entry.interface';

/**
 * Constant KNOWN_ACTIONS
 *
 * @description
 * The actions `AuditAction` of `@cadenway/contracts` 0.51.0 lists, which have their own label.
 *
 * @type {ReadonlySet<string>}
 */
const KNOWN_ACTIONS: ReadonlySet<string> = new Set<string>([
  'organization.created',
  'organization.updated',
  'organization.logo-changed',
  'ownership-transfer.requested',
  'ownership-transfer.cancelled',
  'organization.ownership-transferred',
  'member.joined',
  'member.role-changed',
  'member.removed',
  'invitation.issued',
  'invitation.revoked',
  'invitation-link.created',
  'invitation-link.regenerated',
  'invitation-link.disabled',
  'subscription.changed',
  'quota.threshold-reached',
]);

/**
 * Function text
 *
 * @description
 * Keeps a string member of an answer, or null for anything else.
 *
 * @param {unknown} value - The member.
 * @returns {string | null} The string, or null.
 */
function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/**
 * Function count
 *
 * @description
 * Keeps a finite number member of an answer, or null for anything else.
 *
 * @param {unknown} value - The member.
 * @returns {number | null} The number, or null.
 */
function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Function instant
 *
 * @description
 * Keeps a string member of an answer that parses as a date, or null for anything else.
 *
 * @param {unknown} value - The member.
 * @returns {string | null} The instant, or null.
 */
function instant(value: unknown): string | null {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null;
}

/**
 * Function actorKind
 *
 * @description
 * Maps `actor.type` to the author kind; a type a later contract adds is `other`.
 *
 * @param {string} type - The actor type of the entry.
 * @returns {AuditActorKind} The kind of author.
 */
function actorKind(type: string): AuditActorKind {
  switch (type) {
    case 'user':
      return 'person';
    case 'system':
      return 'system';
    case 'automation':
      return 'automation';
    case 'git':
      return 'integration';
    default:
      return 'other';
  }
}

/**
 * Function toAuditDetails
 *
 * @description
 * Keeps the details an action needs, ignoring the members this version does not know.
 *
 * @param {AuditEntry['details']} details - The details of the entry.
 * @returns {AuditDetailsView} The details, each null when absent.
 */
function toAuditDetails(details: AuditEntry['details'] | undefined): AuditDetailsView {
  const value: Partial<Record<keyof AuditDetailsView, unknown>> = details ?? {};
  return {
    role: text(value.role),
    previousRole: text(value.previousRole),
    plan: text(value.plan),
    metric: text(value.metric),
    thresholdPercent: count(value.thresholdPercent),
    periodStart: instant(value.periodStart),
    validityDays: count(value.validityDays),
    allowedEmailDomain: text(value.allowedEmailDomain),
    reason: text(value.reason),
    previousOwnerName: text(value.previousOwnerName),
  };
}

/**
 * Function toAuditEntry
 *
 * @description
 * Maps an audit entry of the API to the row the log shows; an action this version does not know
 * keeps its entry as `unknown`.
 *
 * @param {AuditEntry} entry - The entry.
 * @returns {AuditEntryView} The row.
 */
export function toAuditEntry(entry: AuditEntry): AuditEntryView {
  return {
    id: entry.id,
    occurredAt: entry.occurredAt,
    action: entry.action,
    kind: KNOWN_ACTIONS.has(entry.action) ? (entry.action as AuditActionKind) : 'unknown',
    actor: {
      kind: actorKind(entry.actor.type),
      id: entry.actor.id,
      name: text(entry.actor.name),
    },
    target:
      entry.target === null ? null : { type: entry.target.type, label: text(entry.target.label) },
    ipAddress: text(entry.ipAddress),
    details: toAuditDetails(entry.details),
  };
}

/**
 * Function toAuditEntryPage
 *
 * @description
 * Maps a page of the log; a missing or invalid retention falls back to the 90 days of the
 * contract's default plans.
 *
 * @param {AuditEntryPage} page - The page.
 * @returns {AuditEntryPageView} The rows, the next cursor and the retention.
 */
export function toAuditEntryPage(page: AuditEntryPage): AuditEntryPageView {
  const retention: number | null = count(page.retentionDays);
  return {
    items: page.items.map(toAuditEntry),
    nextCursor: page.nextCursor ?? null,
    retentionDays: retention !== null && retention >= 1 ? retention : 90,
  };
}

/**
 * Function fileNameOf
 *
 * @description
 * Reads the file name of a `Content-Disposition` header (`filename*` first).
 *
 * @param {string | null} disposition - The header value.
 * @returns {string | null} The file name, or null.
 */
export function fileNameOf(disposition: string | null): string | null {
  if (!disposition) return null;
  const encoded: string | undefined = /filename\*=UTF-8''([^;]+)/iu.exec(disposition)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded);
    } catch {
      return null;
    }
  }
  return /filename="?([^";]+)"?/iu.exec(disposition)?.[1] ?? null;
}
