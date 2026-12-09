import { describe, expect, it } from 'vitest';

import { uuidV7 } from './uuid-v7.util';

/**
 * Constant KEY_PATTERN
 *
 * @description
 * The pattern of `OrganizationCreationIdempotencyKey` in `organizations.yaml`.
 *
 * @type {RegExp}
 */
const KEY_PATTERN: RegExp =
  /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-7[0-9A-Fa-f]{3}-[89ABab][0-9A-Fa-f]{3}-[0-9A-Fa-f]{12}$/u;

describe('uuidV7', () => {
  it('writes the instant on the first 48 bits, then the version and the variant', () => {
    const key: string = uuidV7(0x0193_4a1b_2c3d, (bytes: Uint8Array) => {
      bytes.fill(0xff);
    });

    expect(key).toBe('01934a1b-2c3d-7fff-bfff-ffffffffffff');
    expect(KEY_PATTERN.test(key)).toBe(true);
    expect(Number.parseInt(key.replaceAll('-', '').slice(0, 12), 16)).toBe(0x0193_4a1b_2c3d);
  });

  it('keeps the random bits and clears those the version and variant take', () => {
    expect(
      uuidV7(1, (bytes: Uint8Array) => {
        bytes.fill(0);
      }),
    ).toBe('00000000-0001-7000-8000-000000000000');
  });

  it('gives distinct keys matching the contract pattern with the platform random source', () => {
    const keys: Set<string> = new Set<string>(
      Array.from({ length: 50 }, () => uuidV7(Date.UTC(2026, 11, 8))),
    );

    expect(keys.size).toBe(50);
    for (const key of keys) expect(KEY_PATTERN.test(key)).toBe(true);
  });

  it('refuses an instant that does not fit 48 bits', () => {
    expect(() => uuidV7(-1)).toThrow(RangeError);
    expect(() => uuidV7(2 ** 48)).toThrow(RangeError);
    expect(() => uuidV7(1.5)).toThrow(RangeError);
  });
});
