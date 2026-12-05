/**
 * Function taskLabelKey
 *
 * @description
 * Matches a task label by the same canonical spelling as the task service.
 * The original name is retained for display and writes.
 *
 * @param {string} name - Label name from a task or the list's label catalog.
 * @returns {string} The key used for equality and deduplication.
 */
export function taskLabelKey(name: string): string {
  return name.trim().normalize('NFC').toLowerCase();
}
