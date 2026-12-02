/**
 * Type AuditCategory
 *
 * @description
 * A group of audit actions the log can be filtered by (`AuditCategoryRequest` of
 * `openapi/public/organizations.yaml`): the profile, logo and transfer of ownership, the members,
 * the invitations and the invitation link, and the plan and quota facts of billing.
 *
 * @type {'organization' | 'members' | 'invitations' | 'billing'}
 */
export type AuditCategory = 'organization' | 'members' | 'invitations' | 'billing';

/**
 * Type AuditActionKind
 *
 * @description
 * The actions this version of the application has a label for, one per `AuditAction` of the
 * contract; `unknown` stands for an action a later contract adds, which keeps its entry with a
 * generic label rather than hiding it.
 *
 * @type {string}
 */
export type AuditActionKind =
  | 'organization.created'
  | 'organization.updated'
  | 'organization.logo-changed'
  | 'ownership-transfer.requested'
  | 'ownership-transfer.cancelled'
  | 'organization.ownership-transferred'
  | 'member.joined'
  | 'member.role-changed'
  | 'member.removed'
  | 'invitation.issued'
  | 'invitation.revoked'
  | 'invitation-link.created'
  | 'invitation-link.regenerated'
  | 'invitation-link.disabled'
  | 'subscription.changed'
  | 'quota.threshold-reached'
  | 'unknown';

/**
 * Type AuditActorKind
 *
 * @description
 * Who did it: a person (also for a personal API token, recorded as its user), Cadenway itself
 * (`system`), an automation rule, a Git integration, or a type a later contract adds.
 *
 * @type {'person' | 'system' | 'automation' | 'integration' | 'other'}
 */
export type AuditActorKind = 'person' | 'system' | 'automation' | 'integration' | 'other';

/**
 * Interface AuditActorView
 *
 * @description
 * The author of an entry (column `Author`).
 */
export interface AuditActorView {
  // #region Properties
  /**
   * Property kind
   *
   * @description
   * What kind of author it is.
   *
   * @type {AuditActorKind}
   * @readonly
   */
  readonly kind: AuditActorKind;

  /**
   * Property id
   *
   * @description
   * The `actor.id` the log filters by: an account id, a rule id, an integration id or a service
   * name.
   *
   * @type {string}
   * @readonly
   */
  readonly id: string;

  /**
   * Property name
   *
   * @description
   * Name of the person when the entry was recorded; null for any other kind and once the account
   * is deleted.
   *
   * @type {string | null}
   * @readonly
   */
  readonly name: string | null;
  // #endregion
}

/**
 * Interface AuditTargetView
 *
 * @description
 * What the action was on (the muted text after the action).
 */
export interface AuditTargetView {
  // #region Properties
  /**
   * Property type
   *
   * @description
   * `organization`, `member`, `invitation`, `invitation-link`, `quota` or a later type.
   *
   * @type {string}
   * @readonly
   */
  readonly type: string;

  /**
   * Property label
   *
   * @description
   * The name of the organization or member, or the invited address, as recorded; null for a quota
   * or an invitation link and once a member's account is deleted.
   *
   * @type {string | null}
   * @readonly
   */
  readonly label: string | null;
  // #endregion
}

/**
 * Interface AuditDetailsView
 *
 * @description
 * The few values an action needs to be read; each is null when the entry does not carry it.
 */
export interface AuditDetailsView {
  // #region Properties
  /**
   * Property role
   *
   * @description
   * The role joined, given or left, or granted by an invitation or a link.
   *
   * @type {string | null}
   * @readonly
   */
  readonly role: string | null;

  /**
   * Property previousRole
   *
   * @description
   * The role before a role change.
   *
   * @type {string | null}
   * @readonly
   */
  readonly previousRole: string | null;

  /**
   * Property plan
   *
   * @description
   * The plan after a change of subscription.
   *
   * @type {string | null}
   * @readonly
   */
  readonly plan: string | null;

  /**
   * Property metric
   *
   * @description
   * The metric of a quota alert: `seats`, `storage`, or the monthly `api-calls` and
   * `automation-runs` today; a later contract may add metrics (extensible enum).
   *
   * @type {string | null}
   * @readonly
   */
  readonly metric: string | null;

  /**
   * Property periodStart
   *
   * @description
   * For a monthly allowance (`api-calls`, `automation-runs`), the first instant of the UTC calendar
   * month measured, an ISO 8601 instant; null for `seats` and `storage` or when not recorded.
   *
   * @type {string | null}
   * @readonly
   */
  readonly periodStart: string | null;

  /**
   * Property thresholdPercent
   *
   * @description
   * The share of a quota an alert was sent at, in percent.
   *
   * @type {number | null}
   * @readonly
   */
  readonly thresholdPercent: number | null;

  /**
   * Property validityDays
   *
   * @description
   * How many days an invitation link works.
   *
   * @type {number | null}
   * @readonly
   */
  readonly validityDays: number | null;

  /**
   * Property allowedEmailDomain
   *
   * @description
   * The domain an invitation link is kept to; null for anybody or when not recorded.
   *
   * @type {string | null}
   * @readonly
   */
  readonly allowedEmailDomain: string | null;

  /**
   * Property reason
   *
   * @description
   * Why a transfer of ownership ended without happening.
   *
   * @type {string | null}
   * @readonly
   */
  readonly reason: string | null;

  /**
   * Property previousOwnerName
   *
   * @description
   * Name of the previous owner of an ownership transfer, null once that account is deleted.
   *
   * @type {string | null}
   * @readonly
   */
  readonly previousOwnerName: string | null;
  // #endregion
}

/**
 * Interface AuditEntryView
 *
 * @description
 * One line of the `Audit log`. Entries never change once recorded.
 */
export interface AuditEntryView {
  // #region Properties
  /**
   * Property id
   *
   * @description
   * Id of the entry.
   *
   * @type {string}
   * @readonly
   */
  readonly id: string;

  /**
   * Property occurredAt
   *
   * @description
   * When the action was committed, an ISO 8601 UTC instant.
   *
   * @type {string}
   * @readonly
   */
  readonly occurredAt: string;

  /**
   * Property action
   *
   * @description
   * The action as the API named it.
   *
   * @type {string}
   * @readonly
   */
  readonly action: string;

  /**
   * Property kind
   *
   * @description
   * The action this version has a label for, or `unknown`.
   *
   * @type {AuditActionKind}
   * @readonly
   */
  readonly kind: AuditActionKind;

  /**
   * Property actor
   *
   * @description
   * Who did it.
   *
   * @type {AuditActorView}
   * @readonly
   */
  readonly actor: AuditActorView;

  /**
   * Property target
   *
   * @description
   * What the action was on, or null.
   *
   * @type {AuditTargetView | null}
   * @readonly
   */
  readonly target: AuditTargetView | null;

  /**
   * Property ipAddress
   *
   * @description
   * Address of the client, or null when none was recorded (shown as an em dash).
   *
   * @type {string | null}
   * @readonly
   */
  readonly ipAddress: string | null;

  /**
   * Property details
   *
   * @description
   * The values the action needs to be read.
   *
   * @type {AuditDetailsView}
   * @readonly
   */
  readonly details: AuditDetailsView;
  // #endregion
}

/**
 * Interface AuditEntryPageView
 *
 * @description
 * One page of the log, the most recent entry first.
 */
export interface AuditEntryPageView {
  // #region Properties
  /**
   * Property items
   *
   * @description
   * The entries of the page.
   *
   * @type {readonly AuditEntryView[]}
   * @readonly
   */
  readonly items: readonly AuditEntryView[];

  /**
   * Property nextCursor
   *
   * @description
   * Cursor of the next page, null on the last.
   *
   * @type {string | null}
   * @readonly
   */
  readonly nextCursor: string | null;

  /**
   * Property retentionDays
   *
   * @description
   * How many days the log keeps an entry of this organization (90, or 730 on Enterprise).
   *
   * @type {number}
   * @readonly
   */
  readonly retentionDays: number;
  // #endregion
}

/**
 * Type AuditPeriod
 *
 * @description
 * The period filter: the whole log the retention keeps, or the last day, 7 days or 30 days.
 *
 * @type {'all' | 'day' | 'week' | 'month'}
 */
export type AuditPeriod = 'all' | 'day' | 'week' | 'month';

/**
 * Interface AuditActorFilter
 *
 * @description
 * The author the log is narrowed to, with the name shown on its filter chip.
 */
export interface AuditActorFilter {
  // #region Properties
  /**
   * Property id
   *
   * @description
   * The `actor.id` sent as `actorId`.
   *
   * @type {string}
   * @readonly
   */
  readonly id: string;

  /**
   * Property actor
   *
   * @description
   * The author as an entry showed it, for the chip's label.
   *
   * @type {AuditActorView}
   * @readonly
   */
  readonly actor: AuditActorView;
  // #endregion
}

/**
 * Interface AuditQuery
 *
 * @description
 * The filters of a read or an export, as the API takes them; null members are not sent.
 */
export interface AuditQuery {
  // #region Properties
  /**
   * Property category
   *
   * @description
   * The category to keep, or null for every category.
   *
   * @type {AuditCategory | null}
   * @readonly
   */
  readonly category: AuditCategory | null;

  /**
   * Property actorId
   *
   * @description
   * The author to keep, or null for every author.
   *
   * @type {string | null}
   * @readonly
   */
  readonly actorId: string | null;

  /**
   * Property occurredFrom
   *
   * @description
   * The UTC instant entries start at, or null for the whole log.
   *
   * @type {string | null}
   * @readonly
   */
  readonly occurredFrom: string | null;
  // #endregion
}

/**
 * Interface AuditExportFile
 *
 * @description
 * The CSV file of an export, with the name the gateway gave it.
 */
export interface AuditExportFile {
  // #region Properties
  /**
   * Property fileName
   *
   * @description
   * Safe file name from `Content-Disposition`, or a fallback.
   *
   * @type {string}
   * @readonly
   */
  readonly fileName: string;

  /**
   * Property content
   *
   * @description
   * The CSV text, header row included.
   *
   * @type {string}
   * @readonly
   */
  readonly content: string;
  // #endregion
}
