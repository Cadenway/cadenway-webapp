import { describe, expect, it } from 'vitest';

import { isReservedSlug, isSlugShaped, workspacePath } from './reserved-slugs.constants';

describe('isSlugShaped', () => {
  it('accepts the slug rule of the contract', () => {
    expect(isSlugShaped('fr')).toBe(true);
    expect(isSlugShaped('atelier-nord')).toBe(true);
    expect(isSlugShaped('a'.repeat(63))).toBe(true);
  });

  it('refuses a segment that can never be a slug', () => {
    for (const segment of ['t', 'l', 'd', '', 'a'.repeat(64), 'Atelier', 'atelier--nord', '-a']) {
      expect(isSlugShaped(segment)).toBe(false);
    }
  });
});

describe('reserved slugs', () => {
  it('recognizes the fixed first segments without regard to case', () => {
    expect(isReservedSlug('home')).toBe(true);
    expect(isReservedSlug('Organizations')).toBe(true);
    expect(isReservedSlug('atelier-nord')).toBe(false);
  });

  it('opens the organization choice instead of a reserved or empty slug', () => {
    expect(workspacePath('atelier-nord')).toBe('/atelier-nord');
    expect(workspacePath('home')).toBe('/organizations');
    expect(workspacePath('login')).toBe('/organizations');
    expect(workspacePath('')).toBe('/organizations');
  });
});
