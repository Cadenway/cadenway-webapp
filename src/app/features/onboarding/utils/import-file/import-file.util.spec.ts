import { describe, expect, it } from 'vitest';

import {
  IMPORT_MAX_BYTES,
  importContentType,
  importExtension,
  importFileProblem,
} from './import-file.util';

/**
 * Function sized
 *
 * @description
 * A file of a given name and size.
 *
 * @param {string} name - Its name.
 * @param {number} size - Its size, in bytes.
 * @returns {File} The file.
 */
function sized(name: string, size: number): File {
  const file: File = new File(['x'], name);
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

describe('importFileProblem', () => {
  it('takes the extension and media type of each tool', () => {
    expect(importExtension('trello')).toBe('.json');
    expect(importExtension('jira')).toBe('.csv');
    expect(importContentType('trello')).toBe('application/json');
    expect(importContentType('csv')).toBe('text/csv');
  });

  it('accepts a file of the tool, ignoring the case of its extension', () => {
    expect(importFileProblem('trello', sized('Produit.JSON', 2_457_600))).toBeNull();
    expect(importFileProblem('csv', sized('export-projets.csv', IMPORT_MAX_BYTES))).toBeNull();
  });

  it('refuses another extension, no byte, more than 20 MiB and a short name', () => {
    expect(importFileProblem('jira', sized('produit.json', 10))).toBe('type');
    expect(importFileProblem('csv', sized('export.csv', 0))).toBe('empty');
    expect(importFileProblem('csv', sized('export.csv', IMPORT_MAX_BYTES + 1))).toBe('size');
    expect(importFileProblem('csv', sized('.csv', 10))).toBe('name');
  });
});
