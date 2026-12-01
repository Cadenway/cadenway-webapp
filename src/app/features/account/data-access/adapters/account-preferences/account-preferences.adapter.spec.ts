import type { CurrentUser } from '@cadenway/api-client';
import { describe, expect, it } from 'vitest';

import type { AccountPreferencesSettings } from '../../../models/account-preferences/account-preferences.interface';
import { holdsPreference, toAccountPreferencesSettings } from './account-preferences.adapter';

/**
 * Constant CAMILLE
 *
 * @description
 * Camille Martin's account as a gateway of `@cadenway/contracts` 0.50.0 answers it.
 *
 * @type {CurrentUser}
 */
const CAMILLE: CurrentUser = {
  id: 'u-camille',
  name: 'Camille Martin',
  email: 'camille.martin@ateliernord.fr',
  language: 'fr',
  displayName: 'camille',
  jobTitle: 'Responsable produit',
  timeZone: 'Europe/Paris',
  dateFormat: 'abbreviated',
  weekStart: 'sunday',
  listDensity: 'compact',
  reducedMotion: true,
  singleKeyShortcuts: false,
  version: 7,
};

describe('toAccountPreferencesSettings', () => {
  it('maps the five preferences and the version', () => {
    expect(toAccountPreferencesSettings(CAMILLE)).toEqual({
      preferences: {
        dateFormat: 'abbreviated',
        weekStart: 'sunday',
        listDensity: 'compact',
        reducedMotion: true,
        singleKeyShortcuts: false,
      },
      version: 7,
    });
  });

  it.each(['dateFormat', 'weekStart', 'listDensity', 'reducedMotion', 'singleKeyShortcuts'])(
    'offers none when %s is missing, as from an older server',
    (missing: string) => {
      const dto: CurrentUser = { ...CAMILLE, [missing]: undefined };

      expect(toAccountPreferencesSettings(dto)).toEqual({ preferences: null, version: 7 });
    },
  );

  it('reads values a later version adds as the contract defaults', () => {
    const settings: AccountPreferencesSettings = toAccountPreferencesSettings({
      ...CAMILLE,
      dateFormat: 'relative',
      weekStart: 'friday',
      listDensity: 'spacious',
    });

    expect(settings.preferences).toMatchObject({
      dateFormat: 'numeric',
      weekStart: 'monday',
      listDensity: 'standard',
    });
  });
});

describe('holdsPreference', () => {
  it('holds a change only when the answer carries the value sent', () => {
    expect(holdsPreference(CAMILLE, { key: 'weekStart', value: 'sunday' })).toBe(true);
    expect(holdsPreference(CAMILLE, { key: 'weekStart', value: 'monday' })).toBe(false);
    expect(holdsPreference(CAMILLE, { key: 'reducedMotion', value: true })).toBe(true);
  });

  it('never takes an unknown value for the default sent', () => {
    expect(
      holdsPreference(
        { ...CAMILLE, dateFormat: 'relative' },
        { key: 'dateFormat', value: 'numeric' },
      ),
    ).toBe(false);
  });

  it('never holds a change in an answer without the preferences', () => {
    const older: CurrentUser = { ...CAMILLE, listDensity: undefined };

    expect(holdsPreference(older, { key: 'reducedMotion', value: true })).toBe(false);
  });
});
