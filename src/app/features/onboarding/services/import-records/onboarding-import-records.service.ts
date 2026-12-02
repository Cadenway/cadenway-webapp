import { DOCUMENT, inject, Service } from '@angular/core';

import type { OnboardingImportRecord } from '../../models/onboarding-import/onboarding-import.interface';

/**
 * Constant RECORD_PREFIX
 *
 * @description
 * `localStorage` key prefix of the kept import records
 * (`cadenway-onboarding-import:<userId>:<organizationId>`).
 *
 * @type {string}
 */
const RECORD_PREFIX: string = 'cadenway-onboarding-import:';

/**
 * Constant TOOLS
 *
 * @description
 * The tools a stored record may name; anything else is dropped as corrupt.
 *
 * @type {ReadonlySet<string>}
 */
const TOOLS: ReadonlySet<string> = new Set(['trello', 'jira', 'csv']);

/**
 * Constant STEPS
 *
 * @description
 * The steps a stored record may name; anything else is dropped as corrupt.
 *
 * @type {ReadonlySet<string>}
 */
const STEPS: ReadonlySet<string> = new Set(['creating', 'analyzing', 'starting', 'running']);

/**
 * Function isText
 *
 * @description
 * Whether a stored value is a non-empty string.
 *
 * @param {unknown} value - The value.
 * @returns {boolean} Whether it is one.
 */
function isText(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

/**
 * Function isTextOrNull
 *
 * @description
 * Whether a stored value is a non-empty string or null.
 *
 * @param {unknown} value - The value.
 * @returns {boolean} Whether it is one.
 */
function isTextOrNull(value: unknown): value is string | null {
  return value === null || isText(value);
}

/**
 * Function isImportRecord
 *
 * @description
 * Checks a stored record, since the storage may be edited or written by another version. A record
 * without an import must keep what replays its creation (the upload and the key).
 *
 * @param {unknown} value - The parsed value.
 * @returns {boolean} Whether it is a record the assistant can resume.
 */
function isImportRecord(value: unknown): value is OnboardingImportRecord {
  if (typeof value !== 'object' || value === null) return false;
  const entry: Partial<Record<keyof OnboardingImportRecord, unknown>> = value;
  return (
    isText(entry.spaceId) &&
    isText(entry.firstListId) &&
    typeof entry.source === 'string' &&
    TOOLS.has(entry.source) &&
    isText(entry.fileName) &&
    isTextOrNull(entry.uploadId) &&
    isTextOrNull(entry.createKey) &&
    isTextOrNull(entry.importId) &&
    typeof entry.step === 'string' &&
    STEPS.has(entry.step) &&
    (entry.importId !== null || (entry.uploadId !== null && entry.createKey !== null))
  );
}

/**
 * Service OnboardingImportRecords
 *
 * @description
 * Keeps, in this browser's `localStorage`, the import the assistant submitted, per person and
 * organization (`cadenway-onboarding-import:<userId>:<organizationId>`), so neither another person
 * on the device nor another organization finds it. A record holds the target space, the tool, the
 * file name and the identifiers that resume the import safely (`OnboardingImportRecord`), never the
 * file's contents. Inaccessible storage reads as no record and ignores writes, so the assistant
 * still works, without recovery after a reload.
 */
@Service()
export class OnboardingImportRecords {
  // #region Properties
  /**
   * Property document
   *
   * @description
   * Document whose window holds the storage.
   *
   * @type {Document}
   * @readonly
   */
  private readonly document: Document = inject(DOCUMENT);
  // #endregion

  // #region Methods
  /**
   * Method read
   *
   * @description
   * The person's kept import in an organization; a corrupt record reads as none.
   *
   * @param {string} userId - The signed-in person.
   * @param {string} organizationId - Organization of the workspace.
   * @returns {OnboardingImportRecord | null} The record, or null.
   */
  public read(userId: string, organizationId: string): OnboardingImportRecord | null {
    try {
      const raw: string | null | undefined = this.document.defaultView?.localStorage.getItem(
        this.key(userId, organizationId),
      );
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      return isImportRecord(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  /**
   * Method write
   *
   * @description
   * Keeps the person's import in an organization, in place of any other.
   *
   * @param {string} userId - The signed-in person.
   * @param {string} organizationId - Organization of the workspace.
   * @param {OnboardingImportRecord} record - The record.
   */
  public write(userId: string, organizationId: string, record: OnboardingImportRecord): void {
    try {
      this.document.defaultView?.localStorage.setItem(
        this.key(userId, organizationId),
        JSON.stringify({
          spaceId: record.spaceId,
          firstListId: record.firstListId,
          source: record.source,
          fileName: record.fileName,
          uploadId: record.uploadId,
          createKey: record.createKey,
          importId: record.importId,
          step: record.step,
        }),
      );
    } catch {
      return;
    }
  }

  /**
   * Method clear
   *
   * @description
   * Forgets the person's import in an organization.
   *
   * @param {string} userId - The signed-in person.
   * @param {string} organizationId - Organization of the workspace.
   */
  public clear(userId: string, organizationId: string): void {
    try {
      this.document.defaultView?.localStorage.removeItem(this.key(userId, organizationId));
    } catch {
      return;
    }
  }

  /**
   * Method key
   *
   * @description
   * Storage key of a person's import in an organization.
   *
   * @param {string} userId - The signed-in person.
   * @param {string} organizationId - Organization of the workspace.
   * @returns {string} The storage key.
   */
  private key(userId: string, organizationId: string): string {
    return `${RECORD_PREFIX}${userId}:${organizationId}`;
  }
  // #endregion
}
