import type {
  OnboardingImportTool,
  OnboardingImportUploadError,
} from '../../models/onboarding-import/onboarding-import.type';

/**
 * Constant IMPORT_MAX_BYTES
 *
 * @description
 * Largest import file, in bytes: 20 MiB (`ImportFileSize` of `components/imports.yaml`).
 *
 * @type {number}
 */
export const IMPORT_MAX_BYTES: number = 20_971_520;

/**
 * Function importExtension
 *
 * @description
 * The extension a tool's file must carry: `.json` for a Trello board export, `.csv` for a Jira
 * export or a CSV file (`ImportFileName`).
 *
 * @param {OnboardingImportTool} tool - The tool.
 * @returns {string} The extension, with its dot.
 */
export function importExtension(tool: OnboardingImportTool): string {
  return tool === 'trello' ? '.json' : '.csv';
}

/**
 * Function importContentType
 *
 * @description
 * The media type declared for a tool's file (`ImportContentType`): `application/json` for Trello,
 * `text/csv` otherwise. The browser's own type for a CSV file varies by system, so the declared
 * one is used for the reservation and the transfer alike.
 *
 * @param {OnboardingImportTool} tool - The tool.
 * @returns {'application/json' | 'text/csv'} The media type.
 */
export function importContentType(tool: OnboardingImportTool): 'application/json' | 'text/csv' {
  return tool === 'trello' ? 'application/json' : 'text/csv';
}

/**
 * Function importFileProblem
 *
 * @description
 * Checks a chosen file against the contract's bounds before anything is sent: the tool's extension
 * (ignoring case), at least one byte and 20 MiB at most, and a name of 5 to 255 characters once
 * trimmed (`ImportFileName`).
 *
 * @param {OnboardingImportTool} tool - The tool chosen.
 * @param {File} file - The file.
 * @returns {OnboardingImportUploadError | null} The first rule broken, or null.
 */
export function importFileProblem(
  tool: OnboardingImportTool,
  file: File,
): OnboardingImportUploadError | null {
  const name: string = file.name.trim();
  if (!name.toLowerCase().endsWith(importExtension(tool))) return 'type';
  if (file.size === 0) return 'empty';
  if (file.size > IMPORT_MAX_BYTES) return 'size';
  if (name.length < 5 || name.length > 255) return 'name';
  return null;
}
