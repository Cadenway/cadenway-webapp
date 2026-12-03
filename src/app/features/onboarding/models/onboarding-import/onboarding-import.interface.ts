import type { OnboardingSpace } from '../onboarding/onboarding.interface';
import type {
  OnboardingImportRecordStep,
  OnboardingImportStatus,
  OnboardingImportTool,
} from './onboarding-import.type';

/**
 * Interface OnboardingImportTransfer
 *
 * @description
 * A reserved upload and its signed transfer (`ImportUpload`): a multipart POST to `url` with
 * `fields` unchanged, then the file as the last part `file`, without the application's credentials.
 * The URL and the fields are never logged.
 */
export interface OnboardingImportTransfer {
  // #region Properties
  /**
   * Property uploadId
   *
   * @description
   * The reservation, from which an import is created.
   *
   * @type {string}
   * @readonly
   */
  readonly uploadId: string;

  /**
   * Property url
   *
   * @description
   * The signed multipart destination.
   *
   * @type {string}
   * @readonly
   */
  readonly url: string;

  /**
   * Property fields
   *
   * @description
   * The signed form fields, appended before the file.
   *
   * @type {Readonly<Record<string, string>>}
   * @readonly
   */
  readonly fields: Readonly<Record<string, string>>;

  /**
   * Property expiresAt
   *
   * @description
   * Exclusive expiry of the signed transfer, in epoch milliseconds (five minutes after the
   * reservation).
   *
   * @type {number}
   * @readonly
   */
  readonly expiresAt: number;
  // #endregion
}

/**
 * Interface OnboardingImportPerson
 *
 * @description
 * A person of the source file (`ImportSourceMember`), whom the assistant pairs with a member.
 */
export interface OnboardingImportPerson {
  // #region Properties
  /**
   * Property value
   *
   * @description
   * The key sent back in `memberMapping` (Trello username, Jira account id, CSV cell).
   *
   * @type {string}
   * @readonly
   */
  readonly value: string;

  /**
   * Property displayName
   *
   * @description
   * The name the file gives, or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly displayName: string | null;

  /**
   * Property email
   *
   * @description
   * The address the file gives (a CSV cell), or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly email: string | null;
  // #endregion
}

/**
 * Interface OnboardingDirectoryMember
 *
 * @description
 * A member of the organization other than a guest (`GET /v1/members`), whom an imported task may be
 * assigned to.
 */
export interface OnboardingDirectoryMember {
  // #region Properties
  /**
   * Property userId
   *
   * @description
   * The account, sent in `memberMapping`.
   *
   * @type {string}
   * @readonly
   */
  readonly userId: string;

  /**
   * Property name
   *
   * @description
   * The account's full name.
   *
   * @type {string}
   * @readonly
   */
  readonly name: string;

  /**
   * Property email
   *
   * @description
   * The account's address.
   *
   * @type {string}
   * @readonly
   */
  readonly email: string;
  // #endregion
}

/**
 * Interface OnboardingImportPair
 *
 * @description
 * A source person paired with a member (`ImportMemberMapping`).
 */
export interface OnboardingImportPair {
  // #region Properties
  /**
   * Property value
   *
   * @description
   * The person's `value` in the analysis.
   *
   * @type {string}
   * @readonly
   */
  readonly value: string;

  /**
   * Property userId
   *
   * @description
   * The member's account.
   *
   * @type {string}
   * @readonly
   */
  readonly userId: string;
  // #endregion
}

/**
 * Interface OnboardingImportProgress
 *
 * @description
 * Tasks prepared so far while the import is `queued` or `running` (the write happens at the end).
 */
export interface OnboardingImportProgress {
  // #region Properties
  /**
   * Property done
   *
   * @description
   * Tasks prepared.
   *
   * @type {number}
   * @readonly
   */
  readonly done: number;

  /**
   * Property total
   *
   * @description
   * Tasks to prepare.
   *
   * @type {number}
   * @readonly
   */
  readonly total: number;
  // #endregion
}

/**
 * Interface OnboardingImportResult
 *
 * @description
 * What a completed import wrote (`ImportResult`).
 */
export interface OnboardingImportResult {
  // #region Properties
  /**
   * Property firstListId
   *
   * @description
   * The first list created, opened after the import, or null when the answer names none.
   *
   * @type {string | null}
   * @readonly
   */
  readonly firstListId: string | null;

  /**
   * Property tasksCreated
   *
   * @description
   * Tasks and subtasks created.
   *
   * @type {number}
   * @readonly
   */
  readonly tasksCreated: number;

  /**
   * Property skippedCount
   *
   * @description
   * Source items for which no task was created.
   *
   * @type {number}
   * @readonly
   */
  readonly skippedCount: number;

  /**
   * Property adjustedCount
   *
   * @description
   * Tasks created with at least one adjustment.
   *
   * @type {number}
   * @readonly
   */
  readonly adjustedCount: number;
  // #endregion
}

/**
 * Interface OnboardingImportRun
 *
 * @description
 * An import of the person, as the gateway last answered it (`Import`).
 */
export interface OnboardingImportRun {
  // #region Properties
  /**
   * Property id
   *
   * @description
   * The import.
   *
   * @type {string}
   * @readonly
   */
  readonly id: string;

  /**
   * Property source
   *
   * @description
   * The tool the file comes from, or null for a source a later contract adds.
   *
   * @type {OnboardingImportTool | null}
   * @readonly
   */
  readonly source: OnboardingImportTool | null;

  /**
   * Property status
   *
   * @description
   * Where it stands.
   *
   * @type {OnboardingImportStatus}
   * @readonly
   */
  readonly status: OnboardingImportStatus;

  /**
   * Property people
   *
   * @description
   * The source people of the analysis (the 200 most used), empty before `ready`.
   *
   * @type {readonly OnboardingImportPerson[]}
   * @readonly
   */
  readonly people: readonly OnboardingImportPerson[];

  /**
   * Property progress
   *
   * @description
   * Tasks prepared while `queued` or `running`, else null.
   *
   * @type {OnboardingImportProgress | null}
   * @readonly
   */
  readonly progress: OnboardingImportProgress | null;

  /**
   * Property result
   *
   * @description
   * What it wrote once `completed`, else null.
   *
   * @type {OnboardingImportResult | null}
   * @readonly
   */
  readonly result: OnboardingImportResult | null;

  /**
   * Property failure
   *
   * @description
   * The failure code once `failed` (`ImportFailureCode`, `file-missing`, `format-unrecognized`...),
   * else null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly failure: string | null;
  // #endregion
}

/**
 * Interface OnboardingImportTarget
 *
 * @description
 * The space the assistant provisioned and imports into.
 */
export interface OnboardingImportTarget {
  // #region Properties
  /**
   * Property spaceId
   *
   * @description
   * The space that receives the lists and tasks.
   *
   * @type {string}
   * @readonly
   */
  readonly spaceId: string;

  /**
   * Property firstListId
   *
   * @description
   * Its first list, opened when the import created none or is left.
   *
   * @type {string}
   * @readonly
   */
  readonly firstListId: string;
  // #endregion
}

/**
 * Interface OnboardingImportFinish
 *
 * @description
 * A `Create the space` sent with an import to follow: the `finishOnboarding` body, its
 * `Idempotency-Key` and the rank of its prefix, so the same body goes out again under the same key.
 */
export interface OnboardingImportFinish {
  // #region Properties
  /**
   * Property space
   *
   * @description
   * The finish body (name, prefix, template, color, language).
   *
   * @type {OnboardingSpace}
   * @readonly
   */
  readonly space: OnboardingSpace;

  /**
   * Property key
   *
   * @description
   * The `Idempotency-Key` it was sent with.
   *
   * @type {string}
   * @readonly
   */
  readonly key: string;

  /**
   * Property rank
   *
   * @description
   * Position of its prefix among the assistant's prefix candidates.
   *
   * @type {number}
   * @readonly
   */
  readonly rank: number;
  // #endregion
}

/**
 * Interface OnboardingImportRecord
 *
 * @description
 * What this browser keeps of an import the assistant submitted, per person and organization, so
 * a reload, a closed tab or a lost session finds it again: the tool, the file name and size, the
 * upload, the `Create the space` that provisions its space while that is unconfirmed, then the
 * target space and the identifiers that resume the import safely. Never the file's contents.
 */
export interface OnboardingImportRecord {
  // #region Properties
  /**
   * Property source
   *
   * @description
   * The tool the file comes from.
   *
   * @type {OnboardingImportTool}
   * @readonly
   */
  readonly source: OnboardingImportTool;

  /**
   * Property fileName
   *
   * @description
   * The file's name as declared to the gateway (trimmed), shown again; never used to find the
   * import.
   *
   * @type {string}
   * @readonly
   */
  readonly fileName: string;

  /**
   * Property fileSize
   *
   * @description
   * The file's size in bytes, shown again.
   *
   * @type {number}
   * @readonly
   */
  readonly fileSize: number;

  /**
   * Property uploadId
   *
   * @description
   * The uploaded reservation the import is created from.
   *
   * @type {string}
   * @readonly
   */
  readonly uploadId: string;

  /**
   * Property finish
   *
   * @description
   * The `Create the space` sent while its outcome is unconfirmed (step `finishing`), else null.
   *
   * @type {OnboardingImportFinish | null}
   * @readonly
   */
  readonly finish: OnboardingImportFinish | null;

  /**
   * Property spaceId
   *
   * @description
   * The space that receives the import, once provisioned, else null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly spaceId: string | null;

  /**
   * Property firstListId
   *
   * @description
   * Its first list, once provisioned, else null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly firstListId: string | null;

  /**
   * Property timeZone
   *
   * @description
   * The time zone of the creation body, sent again unchanged with `createKey`.
   *
   * @type {string | null}
   * @readonly
   */
  readonly timeZone: string | null;

  /**
   * Property createKey
   *
   * @description
   * The `Idempotency-Key` of the creation while its outcome is unknown, else null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly createKey: string | null;

  /**
   * Property importId
   *
   * @description
   * The import, once its creation answered, else null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly importId: string | null;

  /**
   * Property step
   *
   * @description
   * The last write the assistant was about to send, or had sent.
   *
   * @type {OnboardingImportRecordStep}
   * @readonly
   */
  readonly step: OnboardingImportRecordStep;
  // #endregion
}

/**
 * Interface OnboardingImportResumed
 *
 * @description
 * A kept import whose space is provisioned: it resumes into that space.
 */
export interface OnboardingImportResumed {
  // #region Properties
  /**
   * Property kind
   *
   * @description
   * Tells it apart from an unconfirmed finish.
   *
   * @type {'import'}
   * @readonly
   */
  readonly kind: 'import';

  /**
   * Property target
   *
   * @description
   * The space it goes into.
   *
   * @type {OnboardingImportTarget}
   * @readonly
   */
  readonly target: OnboardingImportTarget;
  // #endregion
}

/**
 * Interface OnboardingImportUnconfirmed
 *
 * @description
 * A kept import whose `Create the space` was sent but not confirmed: the assistant reconciles it
 * with the onboarding progress before the import goes on.
 */
export interface OnboardingImportUnconfirmed {
  // #region Properties
  /**
   * Property kind
   *
   * @description
   * Tells it apart from a provisioned import.
   *
   * @type {'finish'}
   * @readonly
   */
  readonly kind: 'finish';

  /**
   * Property finish
   *
   * @description
   * The finish sent.
   *
   * @type {OnboardingImportFinish}
   * @readonly
   */
  readonly finish: OnboardingImportFinish;
  // #endregion
}

/**
 * Type OnboardingImportRestored
 *
 * @description
 * What `OnboardingImportStore.restore` found in the browser's record.
 *
 * @type {OnboardingImportResumed | OnboardingImportUnconfirmed}
 */
export type OnboardingImportRestored = OnboardingImportResumed | OnboardingImportUnconfirmed;
