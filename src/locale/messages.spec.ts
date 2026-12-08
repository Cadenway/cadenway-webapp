import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { ɵparseTranslation as parseTranslation } from '@angular/localize';

/**
 * Interface Catalog
 *
 * @description
 * A message catalog in Angular's JSON translation format.
 */
interface Catalog {
  // #region Properties
  /**
   * Property locale
   *
   * @description
   * Locale of the messages: `en` for the extracted source, `fr` for the translation.
   *
   * @type {string}
   * @readonly
   */
  readonly locale: string;

  /**
   * Property translations
   *
   * @description
   * Message text by `@@` id, placeholders written `{$NAME}` and ICU expressions inline.
   *
   * @type {Readonly<Record<string, string>>}
   * @readonly
   */
  readonly translations: Readonly<Record<string, string>>;
  // #endregion
}

/**
 * Function readCatalog
 *
 * @description
 * Reads a catalog of `src/locale/`.
 *
 * @param {string} name - File name inside `src/locale/`.
 * @returns {Catalog} The parsed catalog.
 */
function readCatalog(name: string): Catalog {
  return JSON.parse(readFileSync(resolve(process.cwd(), 'src/locale', name), 'utf8')) as Catalog;
}

/**
 * Function placeholders
 *
 * @description
 * Lists the names a message must keep in every translation: its `{$NAME}` placeholders and the
 * variables and interpolations of its ICU expressions.
 *
 * @param {string} text - Message text in the JSON format.
 * @returns {string} The sorted names, comma-separated.
 */
function placeholders(text: string): string {
  const icu: readonly string[] = [...text.matchAll(/\{([A-Z][A-Z0-9_]*)[,}]/g)].map(
    ([, name]: RegExpExecArray): string => name,
  );
  return [...new Set([...parseTranslation(text).placeholderNames, ...icu])].sort().join(',');
}

/**
 * Function findCatalogProblems
 *
 * @description
 * Compares the French catalog with the extracted source catalog: every source message needs a
 * non-empty French text with the same placeholders, and the French catalog keeps no text for a
 * removed message. At runtime a missing translation silently falls back to English.
 *
 * @param {Catalog} source - The extracted source catalog (`messages.json`).
 * @param {Catalog} french - The French catalog (`messages.fr.json`).
 * @returns {readonly string[]} One readable problem per faulty message id.
 */
function findCatalogProblems(source: Catalog, french: Catalog): readonly string[] {
  const problems: string[] = french.locale === 'fr' ? [] : ['catalog: locale is not fr'];
  for (const [id, text] of Object.entries(source.translations)) {
    const target: string | undefined = Object.hasOwn(french.translations, id)
      ? french.translations[id]
      : undefined;
    if (target === undefined) problems.push(`${id}: no French text`);
    else if (target.trim() === '') problems.push(`${id}: empty French text`);
    else if (placeholders(target) !== placeholders(text)) {
      problems.push(`${id}: placeholders differ from the source`);
    }
  }
  for (const id of Object.keys(french.translations)) {
    if (!Object.hasOwn(source.translations, id)) {
      problems.push(`${id}: French text without a source message`);
    }
  }
  return problems;
}

/**
 * Constant BORROWED_IDS
 *
 * @description
 * Message ids a feature still borrows from another feature, each a known follow-up: the auth
 * creation stepper reads the onboarding stepper copy, the sheet due editor the task due copy and
 * the task menu the row menu copy of spaces. Shared `core.` labels are not borrowed.
 *
 * @type {ReadonlySet<string>}
 */
const BORROWED_IDS: ReadonlySet<string> = new Set([
  'auth > onboarding.wizard.stepper.current',
  'auth > onboarding.wizard.stepper.done',
  'auth > onboarding.wizard.stepper.error',
  'auth > onboarding.wizard.stepper.of',
  'auth > onboarding.wizard.stepper.optional',
  'auth > onboarding.wizard.stepper.position',
  'auth > onboarding.wizard.stepper.step',
  'auth > onboarding.wizard.stepper.todo',
  'auth > onboarding.wizard.steps',
  'spaces > task.create.due-today',
  'spaces > task.properties.due-next-month',
  'spaces > task.properties.due-previous-month',
  'task > spaces.bulk.assign',
  'task > spaces.bulk.delete-action-one',
  'task > spaces.rows.assign-me',
  'task > spaces.rows.copy-key',
  'task > spaces.rows.copy-link',
  'task > spaces.rows.delete-many',
  'task > spaces.rows.duplicate',
  'task > spaces.rows.menu',
  'task > spaces.rows.menu-many',
  'task > spaces.rows.move',
  'task > spaces.rows.open',
  'task > spaces.rows.open-key',
  'task > spaces.rows.priority',
  'task > spaces.rows.remind',
  'task > spaces.rows.remind-many',
  'task > spaces.rows.status',
]);

/**
 * Function borrowedIds
 *
 * @description
 * Lists, for each feature under `src/app/features/`, the message ids its sources use that belong
 * to another feature, so that the copy of one screen can change without changing another's.
 *
 * @returns {readonly string[]} One `feature > id` entry per borrowed id, sorted.
 */
function borrowedIds(): readonly string[] {
  const root: string = resolve(process.cwd(), 'src/app/features');
  const found: Set<string> = new Set<string>();
  for (const path of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!/\.(ts|html)$/u.test(path) || path.endsWith('.spec.ts')) continue;
    const feature: string = path.split(/[\\/]/u)[0];
    const source: string = readFileSync(resolve(root, path), 'utf8');
    for (const [, id, owner] of source.matchAll(/@@(([a-z0-9-]+)\.[a-z0-9.-]+)/gu)) {
      if (owner !== feature && owner !== 'core') found.add(`${feature} > ${id}`);
    }
  }
  return [...found].sort();
}

describe('Feature message ids', () => {
  it('gives each feature its own ids, apart from the known borrowed ones', () => {
    expect(borrowedIds().filter((entry: string): boolean => !BORROWED_IDS.has(entry))).toEqual([]);
  });
});

describe('French message catalog', () => {
  it('translates every source message with the same placeholders and keeps no orphan text', () => {
    expect(
      findCatalogProblems(readCatalog('messages.json'), readCatalog('messages.fr.json')),
    ).toEqual([]);
  });

  it('reports missing, empty, mismatched and orphan French texts', () => {
    const source: Catalog = {
      locale: 'en',
      translations: {
        'a.one': 'One',
        'a.two': 'Two',
        'a.three': 'Three {$name}',
        'a.four': '{VAR_PLURAL, plural, =1 {one} other {{INTERPOLATION} items}}',
      },
    };
    const french: Catalog = {
      locale: 'fr',
      translations: {
        'a.two': ' ',
        'a.three': 'Three',
        'a.four': '{VAR_PLURAL, plural, =1 {single} other {several}}',
        'a.gone': 'Gone',
      },
    };

    expect(findCatalogProblems(source, french)).toEqual([
      'a.one: no French text',
      'a.two: empty French text',
      'a.three: placeholders differ from the source',
      'a.four: placeholders differ from the source',
      'a.gone: French text without a source message',
    ]);
  });
});
