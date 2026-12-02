import type {
  Import,
  ImportSourceMember,
  ImportStart,
  ImportUpload,
  Member,
} from '@cadenway/api-client';

import type {
  OnboardingDirectoryMember,
  OnboardingImportPair,
  OnboardingImportPerson,
  OnboardingImportRun,
  OnboardingImportTransfer,
} from '../../../models/onboarding-import/onboarding-import.interface';
import type {
  OnboardingImportStatus,
  OnboardingImportTool,
} from '../../../models/onboarding-import/onboarding-import.type';

/**
 * Constant IMPORT_STATUSES
 *
 * @description
 * The statuses this client knows (`ImportStatus` of @cadenway/contracts 0.59.0).
 *
 * @type {ReadonlySet<string>}
 */
const IMPORT_STATUSES: ReadonlySet<string> = new Set<string>([
  'analyzing',
  'ready',
  'queued',
  'running',
  'completed',
  'failed',
  'cancelled',
  'expired',
]);

/**
 * Constant IMPORT_TOOLS
 *
 * @description
 * The sources this client knows (`ImportSourceValue`).
 *
 * @type {ReadonlySet<string>}
 */
const IMPORT_TOOLS: ReadonlySet<string> = new Set<string>(['trello', 'jira', 'csv']);

/**
 * Function toImportTransfer
 *
 * @description
 * Maps a signed upload to the display model; an unreadable expiry reads as already expired, so the
 * next attempt reserves again.
 *
 * @param {ImportUpload} upload - The gateway's answer.
 * @returns {OnboardingImportTransfer} The transfer.
 */
export function toImportTransfer(upload: ImportUpload): OnboardingImportTransfer {
  const expiresAt: number = Date.parse(upload.expiresAt);
  return {
    uploadId: upload.uploadId,
    url: upload.url,
    fields: { ...upload.fields },
    expiresAt: Number.isNaN(expiresAt) ? 0 : expiresAt,
  };
}

/**
 * Function toImportPerson
 *
 * @description
 * Maps a source person of the analysis.
 *
 * @param {ImportSourceMember} member - The person.
 * @returns {OnboardingImportPerson} The display model.
 */
function toImportPerson(member: ImportSourceMember): OnboardingImportPerson {
  return { value: member.value, displayName: member.displayName, email: member.email };
}

/**
 * Function toImportRun
 *
 * @description
 * Maps an import to the display model. A status a later contract adds reads as `other`, a source
 * it adds as null.
 *
 * @param {Import} answer - The gateway's answer.
 * @returns {OnboardingImportRun} The import.
 */
export function toImportRun(answer: Import): OnboardingImportRun {
  const status: OnboardingImportStatus = IMPORT_STATUSES.has(answer.status)
    ? (answer.status as OnboardingImportStatus)
    : 'other';
  return {
    id: answer.id,
    source: IMPORT_TOOLS.has(answer.source) ? (answer.source as OnboardingImportTool) : null,
    status,
    people: answer.analysis?.members.map(toImportPerson) ?? [],
    progress: answer.progress ? { done: answer.progress.done, total: answer.progress.total } : null,
    result: answer.result
      ? {
          firstListId: answer.result.lists[0]?.listId ?? null,
          tasksCreated: answer.result.tasksCreated + answer.result.subtasksCreated,
          skippedCount: answer.result.skippedCount,
          adjustedCount: answer.result.adjustedCount,
        }
      : null,
    failure: answer.failure?.code ?? null,
  };
}

/**
 * Function toDirectoryMember
 *
 * @description
 * Maps a member of the directory.
 *
 * @param {Member} member - The member.
 * @returns {OnboardingDirectoryMember} The display model.
 */
export function toDirectoryMember(member: Member): OnboardingDirectoryMember {
  return { userId: member.userId, name: member.name, email: member.email };
}

/**
 * Function toImportStart
 *
 * @description
 * The body of `startImport`: the member pairs only. The statuses are not sent: an omitted status
 * takes the analysis's `suggestedStatus`, which is the assistant's proposal, and a suggestion
 * hidden since the analysis then falls back to `todo` instead of refusing the start with
 * `422 import.status-hidden`.
 *
 * @param {readonly OnboardingImportPair[]} pairs - The member pairs.
 * @returns {ImportStart} The body.
 */
export function toImportStart(pairs: readonly OnboardingImportPair[]): ImportStart {
  return {
    memberMapping: pairs.map((pair: OnboardingImportPair): { value: string; userId: string } => ({
      value: pair.value,
      userId: pair.userId,
    })),
  };
}
