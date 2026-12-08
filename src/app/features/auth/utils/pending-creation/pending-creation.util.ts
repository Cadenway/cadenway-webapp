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
 * Function readPendingCreations
 *
 * @description
 * The entries the tab keeps, at most one per account. A missing or unreadable record reads as
 * none, and an incomplete entry is left out.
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
 * Function pendingCreationsText
 *
 * @description
 * The record to store for the entries, or null to remove it once none is left.
 *
 * @param {readonly PendingCreation[]} entries - The entries.
 * @returns {string | null} The record, or null.
 */
export function pendingCreationsText(entries: readonly PendingCreation[]): string | null {
  return entries.length === 0 ? null : JSON.stringify(entries);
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
