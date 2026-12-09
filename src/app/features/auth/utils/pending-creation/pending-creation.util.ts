import type {
  CreationProof,
  OrganizationCreationBody,
  PendingCreation,
} from '../../models/organization-creation/organization-creation.interface';
import type { PrimaryUse, TeamSize } from '../../models/organization/organization.interface';

/**
 * Constant TEAM_SIZES
 *
 * @description
 * Team sizes a stored body may hold.
 *
 * @type {readonly TeamSize[]}
 */
const TEAM_SIZES: readonly TeamSize[] = ['1-5', '6-20', '21-100', 'over-100'];

/**
 * Constant PRIMARY_USES
 *
 * @description
 * Main uses a stored body may hold.
 *
 * @type {readonly PrimaryUse[]}
 */
const PRIMARY_USES: readonly PrimaryUse[] = [
  'product-engineering',
  'agency-client-projects',
  'marketing-content',
  'operations-support',
  'other',
];

/**
 * Function isRecord
 *
 * @description
 * Whether a parsed value is a plain object.
 *
 * @param {unknown} value - Parsed value.
 * @returns {boolean} True for an object that is not an array.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Function creationBody
 *
 * @description
 * A stored body, checked field by field, or null when it is not one the form could have sent.
 *
 * @param {unknown} value - Parsed value.
 * @returns {OrganizationCreationBody | null} The body, or null.
 */
function creationBody(value: unknown): OrganizationCreationBody | null {
  if (!isRecord(value)) return null;
  const name: unknown = value['name'];
  const teamSize: unknown = value['teamSize'];
  const primaryUse: unknown = value['primaryUse'];
  const inviteEmails: unknown = value['inviteEmails'];
  if (
    typeof name !== 'string' ||
    !TEAM_SIZES.includes(teamSize as TeamSize) ||
    !PRIMARY_USES.includes(primaryUse as PrimaryUse)
  ) {
    return null;
  }
  const body: OrganizationCreationBody = {
    name,
    teamSize: teamSize as TeamSize,
    primaryUse: primaryUse as PrimaryUse,
  };
  if (inviteEmails === undefined) return body;
  if (!Array.isArray(inviteEmails)) return null;
  const emails: unknown[] = inviteEmails;
  if (!emails.every((email: unknown): email is string => typeof email === 'string')) return null;
  return { ...body, inviteEmails: emails };
}

/**
 * Function isTime
 *
 * @description
 * Whether a parsed value is a whole number of milliseconds since the epoch.
 *
 * @param {unknown} value - Parsed value.
 * @returns {boolean} True for a non-negative safe integer.
 */
function isTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/**
 * Function pendingCreation
 *
 * @description
 * A stored entry, checked field by field, or null when it is incomplete.
 *
 * @param {unknown} value - Parsed value.
 * @returns {PendingCreation | null} The entry, or null.
 */
function pendingCreation(value: unknown): PendingCreation | null {
  if (!isRecord(value)) return null;
  const body: OrganizationCreationBody | null = creationBody(value['body']);
  const fallback: unknown = value['fallbackPauseMs'];
  if (
    body === null ||
    typeof value['key'] !== 'string' ||
    value['key'] === '' ||
    typeof value['accountId'] !== 'string' ||
    value['accountId'] === '' ||
    !isTime(value['submittedAt']) ||
    !isTime(value['sendings']) ||
    !isTime(value['notBefore']) ||
    (fallback !== null && !isTime(fallback)) ||
    typeof value['protectedByReplay'] !== 'boolean' ||
    typeof value['withLogo'] !== 'boolean' ||
    typeof value['renewed'] !== 'boolean'
  ) {
    return null;
  }
  return {
    key: value['key'],
    body,
    submittedAt: value['submittedAt'],
    accountId: value['accountId'],
    sendings: value['sendings'],
    protectedByReplay: value['protectedByReplay'],
    notBefore: value['notBefore'],
    fallbackPauseMs: fallback,
    withLogo: value['withLogo'],
    renewed: value['renewed'],
  };
}

/**
 * Function readPendingCreation
 *
 * @description
 * The entry stored under its own key, or null when missing, unreadable or incomplete.
 *
 * @param {string | null} text - The stored entry.
 * @returns {PendingCreation | null} The entry, or null.
 */
export function readPendingCreation(text: string | null): PendingCreation | null {
  if (text === null) return null;
  try {
    return pendingCreation(JSON.parse(text));
  } catch {
    return null;
  }
}

/**
 * Function pendingCreationText
 *
 * @description
 * The text to store for an entry under its own key, its fields in a fixed order, so that a stored
 * entry read back compares equal to the one written.
 *
 * @param {PendingCreation} entry - The entry.
 * @returns {string} The text.
 */
export function pendingCreationText(entry: PendingCreation): string {
  return JSON.stringify({
    key: entry.key,
    body: entry.body,
    submittedAt: entry.submittedAt,
    accountId: entry.accountId,
    sendings: entry.sendings,
    protectedByReplay: entry.protectedByReplay,
    notBefore: entry.notBefore,
    fallbackPauseMs: entry.fallbackPauseMs,
    withLogo: entry.withLogo,
    renewed: entry.renewed,
  });
}

/**
 * Function currentPendingCreations
 *
 * @description
 * One entry per account: when an account's superseded entry could not be removed, the most
 * recently submitted one (then the greatest key, a time-ordered UUID) is its current one.
 *
 * @param {readonly PendingCreation[]} entries - The stored entries.
 * @returns {PendingCreation[]} The current entries.
 */
export function currentPendingCreations(entries: readonly PendingCreation[]): PendingCreation[] {
  return entries.filter(
    (entry: PendingCreation) =>
      !entries.some(
        (other: PendingCreation) =>
          other.accountId === entry.accountId &&
          (other.submittedAt > entry.submittedAt ||
            (other.submittedAt === entry.submittedAt && other.key > entry.key)),
      ),
  );
}

/**
 * Function readPendingCreations
 *
 * @description
 * The entries of the shared list the previous version kept under one key, which the tab migrates
 * to one key per entry. A missing or unreadable record reads as none, and an incomplete entry is
 * left out.
 *
 * @param {string | null} text - The stored record.
 * @returns {PendingCreation[]} The entries.
 */
export function readPendingCreations(text: string | null): PendingCreation[] {
  if (text === null) return [];
  try {
    const value: unknown = JSON.parse(text);
    if (!Array.isArray(value)) return [];
    return value
      .map(pendingCreation)
      .filter((entry: PendingCreation | null): entry is PendingCreation => entry !== null);
  } catch {
    return [];
  }
}

/**
 * Constant PENDING_CREATION_KEEP_MS
 *
 * @description
 * How long an entry is kept at most, in milliseconds from its first submission: 24 hours, well
 * past the server's replay records, so its outcome can no longer be learnt from its key.
 *
 * @type {number}
 */
export const PENDING_CREATION_KEEP_MS: number = 86_400_000;

/**
 * Constant OTHER_PENDING_CREATIONS_MAX
 *
 * @description
 * How many entries of other accounts are kept beside the one being written; the oldest go first.
 *
 * @type {number}
 */
export const OTHER_PENDING_CREATIONS_MAX: number = 5;

/**
 * Function keptPendingCreations
 *
 * @description
 * The entries to keep once `entry` replaces the one of its account: entries older than
 * `PENDING_CREATION_KEEP_MS` are dropped, and at most `OTHER_PENDING_CREATIONS_MAX` entries of
 * other accounts are kept, the most recently submitted. An entry of another account is otherwise
 * kept, even past the automatic retry deadline, until its own account opens the creation page.
 *
 * @param {readonly PendingCreation[]} stored - The stored entries.
 * @param {PendingCreation} entry - The entry written.
 * @param {number} now - The current instant, in milliseconds since the epoch.
 * @returns {PendingCreation[]} The entries to store.
 */
export function keptPendingCreations(
  stored: readonly PendingCreation[],
  entry: PendingCreation,
  now: number,
): PendingCreation[] {
  const others: PendingCreation[] = stored
    .filter(
      (other: PendingCreation) =>
        other.accountId !== entry.accountId && now - other.submittedAt < PENDING_CREATION_KEEP_MS,
    )
    .sort(
      (first: PendingCreation, second: PendingCreation) => second.submittedAt - first.submittedAt,
    )
    .slice(0, OTHER_PENDING_CREATIONS_MAX);
  return [...others, entry];
}

/**
 * Function evictedPendingCreations
 *
 * @description
 * The entries of other accounts that `keptPendingCreations` drops: past `PENDING_CREATION_KEEP_MS`
 * or beyond `OTHER_PENDING_CREATIONS_MAX`. An entry sent at least once may have created its
 * organization, so its outcome must be recorded for its account before it goes; the replaced
 * entry of the written entry's account is not evicted.
 *
 * @param {readonly PendingCreation[]} stored - The stored entries.
 * @param {readonly PendingCreation[]} kept - The entries `keptPendingCreations` keeps.
 * @param {PendingCreation} entry - The entry written.
 * @returns {PendingCreation[]} The evicted entries.
 */
export function evictedPendingCreations(
  stored: readonly PendingCreation[],
  kept: readonly PendingCreation[],
  entry: PendingCreation,
): PendingCreation[] {
  return stored.filter(
    (other: PendingCreation) =>
      other.accountId !== entry.accountId &&
      !kept.some((still: PendingCreation) => still.key === other.key),
  );
}

/**
 * Function readCreationProof
 *
 * @description
 * The stored proof of replay protection, or null when absent or unreadable.
 *
 * @param {string | null} text - The stored record.
 * @returns {CreationProof | null} The proof, or null.
 */
export function readCreationProof(text: string | null): CreationProof | null {
  if (text === null) return null;
  try {
    const value: unknown = JSON.parse(text);
    if (
      !isRecord(value) ||
      typeof value['accountId'] !== 'string' ||
      typeof value['supported'] !== 'boolean' ||
      typeof value['keyStatusSeen'] !== 'boolean'
    ) {
      return null;
    }
    return {
      accountId: value['accountId'],
      supported: value['supported'],
      keyStatusSeen: value['keyStatusSeen'],
    };
  } catch {
    return null;
  }
}

/**
 * Function isReplayProtected
 *
 * @description
 * Whether replay protection is proven for the session of an account.
 *
 * @param {CreationProof | null} proof - The stored proof.
 * @param {string} accountId - The signed-in account.
 * @returns {boolean} True when proven for that account.
 */
export function isReplayProtected(proof: CreationProof | null, accountId: string): boolean {
  return (
    proof !== null && proof.accountId === accountId && (proof.supported || proof.keyStatusSeen)
  );
}
