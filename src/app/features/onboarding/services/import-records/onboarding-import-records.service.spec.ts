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
  spaceId: 'sp-product',
  firstListId: 'l-backlog',
  source: 'trello',
  fileName: 'produit.json',
  uploadId: 'u-1',
  createKey: 'k-create',
  importId: null,
  step: 'creating',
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

  it('reads a corrupt record, or one that cannot replay its creation, as none', () => {
    localStorage.setItem('cadenway-onboarding-import:u-camille:o-atelier', '{not json');
    expect(records.read('u-camille', 'o-atelier')).toBeNull();

    records.write('u-camille', 'o-atelier', { ...RECORD, createKey: null });
    expect(records.read('u-camille', 'o-atelier')).toBeNull();

    records.write('u-camille', 'o-atelier', { ...RECORD, source: 'asana' as 'csv' });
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
