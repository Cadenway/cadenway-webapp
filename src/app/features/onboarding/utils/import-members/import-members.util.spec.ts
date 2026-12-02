import { describe, expect, it } from 'vitest';

import type { OnboardingDirectoryMember } from '../../models/onboarding-import/onboarding-import.interface';
import { proposeMemberPairs } from './import-members.util';

/**
 * Constant DIRECTORY
 *
 * @description
 * Members of Atelier Nord other than guests, from the mockup; two share a name.
 *
 * @type {readonly OnboardingDirectoryMember[]}
 */
const DIRECTORY: readonly OnboardingDirectoryMember[] = [
  { userId: 'u-camille', name: 'Camille Martin', email: 'camille.martin@ateliernord.fr' },
  { userId: 'u-ines', name: 'Inès Robert', email: 'ines.robert@ateliernord.fr' },
  { userId: 'u-lucas-1', name: 'Lucas Petit', email: 'lucas.petit@ateliernord.fr' },
  { userId: 'u-lucas-2', name: 'Lucas Petit', email: 'l.petit@ateliernord.fr' },
];

describe('proposeMemberPairs', () => {
  it('pairs by e-mail address first, without regard to case', () => {
    expect(
      proposeMemberPairs(
        [{ value: 'Camille', displayName: 'Inès Robert', email: 'CAMILLE.MARTIN@ateliernord.fr' }],
        DIRECTORY,
      ),
    ).toEqual([{ value: 'Camille', userId: 'u-camille' }]);
  });

  it('reads a value that is an address as the e-mail address', () => {
    expect(
      proposeMemberPairs(
        [{ value: 'ines.robert@ateliernord.fr', displayName: null, email: null }],
        DIRECTORY,
      ),
    ).toEqual([{ value: 'ines.robert@ateliernord.fr', userId: 'u-ines' }]);
  });

  it('pairs by the exact name only when one member carries it', () => {
    expect(
      proposeMemberPairs(
        [
          { value: 'inesr', displayName: ' Inès Robert ', email: null },
          { value: 'lucasp', displayName: 'Lucas Petit', email: null },
          { value: 'camille martin', displayName: null, email: null },
          { value: 'Camille Martin', displayName: null, email: 'unknown@example.com' },
        ],
        DIRECTORY,
      ),
    ).toEqual([
      { value: 'inesr', userId: 'u-ines' },
      { value: 'Camille Martin', userId: 'u-camille' },
    ]);
  });
});
