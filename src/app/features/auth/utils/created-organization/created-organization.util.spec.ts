import { describe, expect, it } from 'vitest';

import type { OrganizationChoice } from '../../models/organization/organization.interface';
import {
  CREATED_ORGANIZATION_LIFETIME_MS,
  createdOrganizationOf,
  createdOrganizationState,
  creationOutcomeOf,
  creationOutcomeState,
  readStoredCreatedOrganization,
  creationOutcomesText,
  CREATION_OUTCOMES_MAX,
  keptCreationOutcomes,
  readCreationOutcomes,
  keptLostLogosText,
  LOST_LOGOS_MAX,
  type LostLogo,
  lostLogosOf,
  storedCreatedOrganization,
  type StoredCreationOutcome,
  storedLostLogo,
  type UnresolvedCreation,
  withoutCreatedOrganization,
} from './created-organization.util';

/**
 * Constant studioNord
 *
 * @description
 * An organization the person has just created.
 *
 * @type {OrganizationChoice}
 */
const studioNord: OrganizationChoice = {
  id: 'org-studio-nord',
  name: 'Studio Nord',
  slug: 'studio-nord',
  role: 'owner',
  memberCount: 1,
  plan: 'free',
  deletion: null,
};

describe('createdOrganizationOf', () => {
  it('reads back the organization, its account and the logo flag handed over in the navigation state', () => {
    expect(
      createdOrganizationOf(createdOrganizationState(studioNord, 'user-camille', true)),
    ).toEqual({
      organization: studioNord,
      accountId: 'user-camille',
      logoLost: true,
    });
    expect(
      createdOrganizationOf(createdOrganizationState(studioNord, 'user-camille', false))?.logoLost,
    ).toBe(false);
  });

  it('ignores a handover that does not name the account that created it', () => {
    expect(createdOrganizationOf({ createdOrganization: studioNord })).toBeNull();
    expect(
      createdOrganizationOf({ createdOrganization: studioNord, createdAccountId: '' }),
    ).toBeNull();
    expect(
      createdOrganizationOf({ createdOrganization: studioNord, createdAccountId: 7 }),
    ).toBeNull();
  });

  it('ignores a missing or incomplete state', () => {
    expect(createdOrganizationOf(undefined)).toBeNull();
    expect(createdOrganizationOf({ navigationId: 3 })).toBeNull();
    expect(createdOrganizationOf({ createdOrganization: { id: 'org-studio-nord' } })).toBeNull();
    expect(
      createdOrganizationOf({ createdOrganization: { ...studioNord, role: 'superuser' } }),
    ).toBeNull();
  });
});

describe('readStoredCreatedOrganization', () => {
  const createdAt: number = Date.UTC(2026, 11, 8, 9, 0);
  const stored: string = storedCreatedOrganization(studioNord, 'user-camille', createdAt);

  it('reads back the record of the signed-in account within its lifetime', () => {
    expect(readStoredCreatedOrganization(stored, 'user-camille', createdAt + 60_000)).toEqual(
      studioNord,
    );
    expect(JSON.parse(stored)).toEqual({
      accountId: 'user-camille',
      createdAt,
      organization: {
        id: 'org-studio-nord',
        name: 'Studio Nord',
        slug: 'studio-nord',
        role: 'owner',
        memberCount: 1,
        plan: 'free',
      },
    });
  });

  it('tells apart the record of another account', () => {
    expect(readStoredCreatedOrganization(stored, 'user-noah', createdAt + 60_000)).toBe('foreign');
  });

  it('treats an expired, future-dated or unreadable record as stale', () => {
    expect(
      readStoredCreatedOrganization(
        stored,
        'user-camille',
        createdAt + CREATED_ORGANIZATION_LIFETIME_MS,
      ),
    ).toBe('stale');
    expect(readStoredCreatedOrganization(stored, 'user-camille', createdAt - 1)).toBe('stale');
    expect(readStoredCreatedOrganization('{', 'user-camille', createdAt)).toBe('stale');
    expect(
      readStoredCreatedOrganization(
        JSON.stringify({ accountId: 'user-camille', createdAt, organization: { id: 'x' } }),
        'user-camille',
        createdAt,
      ),
    ).toBe('stale');
  });
});

describe('lost logo records', () => {
  const createdAt: number = Date.UTC(2026, 11, 8, 9, 0);
  const stored: string = storedLostLogo(studioNord, 'user-camille', createdAt);

  it('reads the single record of an earlier version as a list of one, for its account only', () => {
    expect(lostLogosOf(stored, 'user-camille')).toEqual([
      { organizationId: 'org-studio-nord', name: 'Studio Nord' },
    ]);
    expect(lostLogosOf(stored, 'user-noah')).toEqual([]);
    expect(lostLogosOf('not json', 'user-camille')).toEqual([]);
    expect(
      lostLogosOf(
        JSON.stringify({ accountId: 'user-camille', createdAt, name: 'Studio Nord' }),
        'user-camille',
      ),
    ).toEqual([]);
  });

  it('keeps or forgets the notice of one creation only, bounded to the most recent ones', () => {
    const pivot: OrganizationChoice = { ...studioNord, id: 'org-pivot', name: 'Pivot' };
    const both: string | null = keptLostLogosText(
      stored,
      'user-camille',
      'org-pivot',
      storedLostLogo(pivot, 'user-camille', createdAt + 1),
    );
    expect(lostLogosOf(both, 'user-camille')).toEqual([
      { organizationId: 'org-studio-nord', name: 'Studio Nord' },
      { organizationId: 'org-pivot', name: 'Pivot' },
    ]);
    expect(
      lostLogosOf(keptLostLogosText(both, 'user-camille', 'org-studio-nord', null), 'user-camille'),
    ).toEqual([{ organizationId: 'org-pivot', name: 'Pivot' }]);
    expect(keptLostLogosText(stored, 'user-camille', 'org-studio-nord', null)).toBeNull();

    let many: string | null = null;
    for (let index: number = 0; index <= LOST_LOGOS_MAX; index += 1) {
      const id: string = `org-${String(index)}`;
      many = keptLostLogosText(
        many,
        'user-camille',
        id,
        storedLostLogo({ ...studioNord, id }, 'user-camille', createdAt + index),
      );
    }
    const kept: LostLogo[] = lostLogosOf(many, 'user-camille');
    expect(kept).toHaveLength(LOST_LOGOS_MAX);
    expect(kept.at(0)?.organizationId).toBe('org-1');
  });
});
describe('withoutCreatedOrganization', () => {
  it('drops the handed-over organization and keeps the rest of the history state', () => {
    expect(
      withoutCreatedOrganization({
        navigationId: 4,
        ...createdOrganizationState(studioNord, 'user-camille', true),
      }),
    ).toEqual({ navigationId: 4 });
    expect(withoutCreatedOrganization(null)).toEqual({});
  });
});

describe('an unresolved creation', () => {
  const unresolved: UnresolvedCreation = {
    key: '019afb2c-4d1e-7a3b-8c5d-6e7f8a9b0c1d',
    accountId: 'user-camille',
    name: 'Studio Nord',
    outcome: 'duplicate',
  };

  it('hands it over in the navigation state with its account, and ignores an incomplete one', () => {
    expect(creationOutcomeOf({ navigationId: 3, ...creationOutcomeState(unresolved) })).toEqual(
      unresolved,
    );
    expect(creationOutcomeOf({ creationOutcome: 'unknown' })).toBeNull();
    expect(creationOutcomeOf({ creationOutcome: { ...unresolved, outcome: 'other' } })).toBeNull();
    expect(creationOutcomeOf({ creationOutcome: { ...unresolved, key: '' } })).toBeNull();
    expect(withoutCreatedOrganization(creationOutcomeState(unresolved))).toEqual({});
  });

  it('reads back the stored records however old, dropping incomplete ones', () => {
    const stored: StoredCreationOutcome = { ...unresolved, createdAt: 0 };
    const text: string | null = creationOutcomesText([stored]);

    expect(readCreationOutcomes(text)).toEqual([stored]);
    expect(readCreationOutcomes(JSON.stringify([stored, { ...stored, createdAt: 'x' }]))).toEqual([
      stored,
    ]);
    expect(readCreationOutcomes('{')).toEqual([]);
    expect(readCreationOutcomes(null)).toEqual([]);
    expect(creationOutcomesText([])).toBeNull();
  });

  it('keeps one record per key and the most recent of the tab only, oldest first', () => {
    const records: StoredCreationOutcome[] = Array.from(
      { length: CREATION_OUTCOMES_MAX },
      (_: unknown, index: number): StoredCreationOutcome => ({
        ...unresolved,
        key: `key-${String(index)}`,
        createdAt: index,
      }),
    );
    const kept: StoredCreationOutcome[] = keptCreationOutcomes(records, {
      ...unresolved,
      key: 'key-new',
      createdAt: 100,
    });

    expect(kept).toHaveLength(CREATION_OUTCOMES_MAX);
    expect(kept[0]?.key).toBe('key-1');
    expect(kept.at(-1)?.key).toBe('key-new');
    expect(
      keptCreationOutcomes(records, { ...unresolved, key: 'key-3', createdAt: 200 }).filter(
        (record: StoredCreationOutcome) => record.key === 'key-3',
      ),
    ).toEqual([{ ...unresolved, key: 'key-3', createdAt: 200 }]);
  });
});
