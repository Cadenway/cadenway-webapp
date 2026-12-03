import { DOCUMENT, inject, Service } from '@angular/core';

import { APP_LOCALES } from '@core/locale';

import type { OnboardingSpace } from '../../models/onboarding/onboarding.interface';
import type {
  OnboardingImportFinish,
  OnboardingImportRecord,
} from '../../models/onboarding-import/onboarding-import.interface';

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
const STEPS: ReadonlySet<string> = new Set([
  'finishing',
  'creating',
  'analyzing',
  'starting',
  'running',
]);

/**
 * Constant PRESETS
 *
 * @description
 * The templates a stored finish may name.
 *
 * @type {ReadonlySet<string>}
 */
const PRESETS: ReadonlySet<string> = new Set(['dev', 'mkt', 'agency', 'blank']);

/**
 * Constant LANGUAGES
 *
 * @description
 * The languages a stored finish may name: the locales the application is built in. A finish kept
 * before the body carried a language names none and is kept as stored, so it is sent again as the
 * same body under its key; any other value reads as corrupt.
 *
 * @type {ReadonlySet<string>}
 */
const LANGUAGES: ReadonlySet<string> = new Set<string>(APP_LOCALES);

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
 * Function isFinish
 *
 * @description
 * Checks a stored `Create the space`: its body, key and prefix rank.
 *
 * @param {unknown} value - The parsed value.
 * @returns {boolean} Whether it can be sent again.
 */
function isFinish(value: unknown): value is OnboardingImportFinish {
  if (typeof value !== 'object' || value === null) return false;
  const entry: Partial<Record<keyof OnboardingImportFinish, unknown>> = value;
  if (!isText(entry.key) || typeof entry.rank !== 'number' || !Number.isInteger(entry.rank)) {
    return false;
  }
  if (typeof entry.space !== 'object' || entry.space === null) return false;
  const space: Partial<Record<keyof OnboardingSpace, unknown>> = entry.space;
  return (
    isText(space.name) &&
    isText(space.prefix) &&
    isText(space.color) &&
    typeof space.preset === 'string' &&
    PRESETS.has(space.preset) &&
    (space.language === undefined ||
      (typeof space.language === 'string' && LANGUAGES.has(space.language)))
  );
}

/**
 * Function isImportRecord
 *
 * @description
 * Checks a stored record, since the storage may be edited or written by another version. Each
 * step must keep what resumes it: the finish sent (`finishing`), the space and the creation's key
 * and body (`creating`), or the import (later steps).
 *
 * @param {unknown} value - The parsed value.
 * @returns {boolean} Whether it is a record the assistant can resume.
 */
function isImportRecord(value: unknown): value is OnboardingImportRecord {
  if (typeof value !== 'object' || value === null) return false;
  const entry: Partial<Record<keyof OnboardingImportRecord, unknown>> = value;
  const shared: boolean =
    typeof entry.source === 'string' &&
    TOOLS.has(entry.source) &&
    isText(entry.fileName) &&
    typeof entry.fileSize === 'number' &&
    isText(entry.uploadId) &&
    isTextOrNull(entry.spaceId) &&
    isTextOrNull(entry.firstListId) &&
    isTextOrNull(entry.timeZone) &&
    isTextOrNull(entry.createKey) &&
    isTextOrNull(entry.importId) &&
    (entry.finish === null || isFinish(entry.finish)) &&
    typeof entry.step === 'string' &&
    STEPS.has(entry.step);
  if (!shared) return false;
  if (entry.step === 'finishing') return entry.finish !== null;
  if (!isText(entry.spaceId) || !isText(entry.firstListId)) return false;
  if (entry.step === 'creating') {
    return entry.importId !== null || (isText(entry.createKey) && isText(entry.timeZone));
  }
  return entry.importId !== null;
}

/**
 * Service OnboardingImportRecords
 *
 * @description
 * Keeps, in this browser's `localStorage`, the import the assistant submitted, per person and
 * organization (`cadenway-onboarding-import:<userId>:<organizationId>`), so neither another person
 * on the device nor another organization finds it. A record holds the tool, the file name and size,
 * the upload, the unconfirmed `Create the space` (its body and key), then the target space and the
 * identifiers that resume the import safely (`OnboardingImportRecord`), never the file's contents.
 * Inaccessible storage reads as no record and ignores writes, so the assistant still works,
 * without recovery after a reload. Auth's sign-out offers no hook a feature may subscribe to, so a
 * sign-out does not forget it.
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
          source: record.source,
          fileName: record.fileName,
          fileSize: record.fileSize,
          uploadId: record.uploadId,
          finish: record.finish,
          spaceId: record.spaceId,
          firstListId: record.firstListId,
          timeZone: record.timeZone,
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
