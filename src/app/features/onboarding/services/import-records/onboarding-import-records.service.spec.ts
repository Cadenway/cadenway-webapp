import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { OnboardingImportRecord } from '../../models/onboarding-import/onboarding-import.interface';
import { OnboardingImportRecords } from './onboarding-import-records.service';

/**
 * Constant RECORD
 *
 * @description
 * Camille's Trello import into the `Product` space, its creation's answer lost.
 *
 * @type {OnboardingImportRecord}
 */
const RECORD: OnboardingImportRecord = {
  source: 'trello',
  fileName: 'produit.json',
  fileSize: 18,
  uploadId: 'u-1',
  finish: null,
  spaceId: 'sp-product',
  firstListId: 'l-backlog',
  timeZone: 'Europe/Paris',
  createKey: 'k-create',
  importId: null,
  step: 'creating',
};

/**
 * Constant FINISHING
 *
 * @description
 * The same import while `Create the space` is unconfirmed.
 *
 * @type {OnboardingImportRecord}
 */
const FINISHING: OnboardingImportRecord = {
  ...RECORD,
  finish: {
    space: { name: 'Product', prefix: 'PRO', preset: 'dev', color: 'violet', language: 'en' },
    key: 'k-finish',
    rank: 0,
  },
  spaceId: null,
  firstListId: null,
  timeZone: null,
  createKey: null,
  step: 'finishing',
};

describe('OnboardingImportRecords', () => {
  let records: OnboardingImportRecords;

  beforeEach(() => {
    records = TestBed.inject(OnboardingImportRecords);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('keeps a record per person and organization, and forgets it', () => {
    records.write('u-camille', 'o-atelier', RECORD);

    expect(records.read('u-camille', 'o-atelier')).toEqual(RECORD);
    expect(records.read('u-ines', 'o-atelier')).toBeNull();
    expect(records.read('u-camille', 'o-studio')).toBeNull();
    expect(localStorage.getItem('cadenway-onboarding-import:u-camille:o-atelier')).not.toContain(
      'Produit',
    );

    records.clear('u-camille', 'o-atelier');
    expect(records.read('u-camille', 'o-atelier')).toBeNull();
  });

  it('keeps an unconfirmed Create the space with its body and key', () => {
    records.write('u-camille', 'o-atelier', FINISHING);

    expect(records.read('u-camille', 'o-atelier')).toEqual(FINISHING);
  });

  it('reads a corrupt record, or one that cannot replay its creation, as none', () => {
    localStorage.setItem('cadenway-onboarding-import:u-camille:o-atelier', '{not json');
    expect(records.read('u-camille', 'o-atelier')).toBeNull();

    records.write('u-camille', 'o-atelier', { ...RECORD, createKey: null });
    expect(records.read('u-camille', 'o-atelier')).toBeNull();

    records.write('u-camille', 'o-atelier', { ...RECORD, timeZone: null });
    expect(records.read('u-camille', 'o-atelier')).toBeNull();

    records.write('u-camille', 'o-atelier', { ...FINISHING, finish: null });
    expect(records.read('u-camille', 'o-atelier')).toBeNull();

    records.write('u-camille', 'o-atelier', { ...RECORD, source: 'asana' as 'csv' });
    expect(records.read('u-camille', 'o-atelier')).toBeNull();
  });

  it('keeps a finish without a language, from before the body carried one, exactly as stored', () => {
    const legacy: OnboardingImportRecord = {
      ...FINISHING,
      finish: {
        space: { name: 'Product', prefix: 'PRO', preset: 'dev', color: 'violet' },
        key: 'k-finish',
        rank: 0,
      },
    };
    localStorage.setItem('cadenway-onboarding-import:u-camille:o-atelier', JSON.stringify(legacy));

    const read: OnboardingImportRecord | null = records.read('u-camille', 'o-atelier');

    expect(read).toEqual(legacy);
    expect(read?.finish?.space).not.toHaveProperty('language');
  });

  it('reads a kept finish naming a language the application is not built in as none', () => {
    records.write('u-camille', 'o-atelier', {
      ...FINISHING,
      finish: {
        space: {
          name: 'Product',
          prefix: 'PRO',
          preset: 'dev',
          color: 'violet',
          language: 'de' as 'en',
        },
        key: 'k-finish',
        rank: 0,
      },
    });

    expect(records.read('u-camille', 'o-atelier')).toBeNull();
  });

  it('works without accessible storage, keeping nothing', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });

    expect(() => {
      records.write('u-camille', 'o-atelier', RECORD);
    }).not.toThrow();
    expect(records.read('u-camille', 'o-atelier')).toBeNull();
  });
});
