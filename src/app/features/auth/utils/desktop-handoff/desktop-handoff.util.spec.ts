import { describe, expect, it } from 'vitest';

import {
  confirmationCodeOf,
  DESKTOP_SSO_RETURN_MAX_AGE_MS,
  desktopCallbackUrl,
  desktopSignInPath,
  handoffCodeFromFragment,
  isCodeChallenge,
  isCodeVerifier,
  isHandoffState,
  readSsoReturn,
  ssoReturnRecord,
} from './desktop-handoff.util';

/**
 * Constant CHALLENGE
 *
 * @description
 * The `S256` challenge of RFC 7636, appendix B.
 *
 * @type {string}
 */
const CHALLENGE: string = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

/**
 * Constant STATE
 *
 * @description
 * A well-formed state.
 *
 * @type {string}
 */
const STATE: string = 'r4nd0m-St4te_0123456789';

describe('desktop handoff utilities', () => {
  it('accepts only 32-byte base64url challenges and codes', () => {
    expect(isCodeChallenge(CHALLENGE)).toBe(true);
    expect(isCodeChallenge(`${CHALLENGE.slice(0, 42)}d`)).toBe(false);
    expect(isCodeChallenge(CHALLENGE.slice(1))).toBe(false);
    expect(isCodeChallenge(`${CHALLENGE.slice(0, 41)}+M`)).toBe(false);
    expect(isCodeChallenge(42)).toBe(false);
  });

  it('accepts states of 16 to 128 base64url characters', () => {
    expect(isHandoffState(STATE)).toBe(true);
    expect(isHandoffState('a'.repeat(15))).toBe(false);
    expect(isHandoffState('a'.repeat(128))).toBe(true);
    expect(isHandoffState('a'.repeat(129))).toBe(false);
    expect(isHandoffState('a'.repeat(15) + '=')).toBe(false);
  });

  it('accepts PKCE verifiers only', () => {
    expect(isCodeVerifier('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe(true);
    expect(isCodeVerifier('short')).toBe(false);
    expect(isCodeVerifier(null)).toBe(false);
  });

  it('derives the confirmation code from the SHA-256 of the challenge in base32', async () => {
    // SHA-256 of the challenge starts 0d 29 9b 1e: 00001 10100 10100 11001 10110 00111.
    await expect(confirmationCodeOf(CHALLENGE)).resolves.toBe('BUUZWH');
  });

  it('builds the desktop callback and the sign-in page with encoded values', () => {
    expect(desktopCallbackUrl('cadenway', 'a+b/c', 'd e')).toBe(
      'cadenway://auth/callback?code=a%2Bb%2Fc&state=d%20e',
    );
    expect(desktopCallbackUrl('cadenway-staging', CHALLENGE, STATE)).toBe(
      `cadenway-staging://auth/callback?code=${CHALLENGE}&state=${STATE}`,
    );
    expect(desktopCallbackUrl('cadenway-dev', CHALLENGE, STATE)).toBe(
      `cadenway-dev://auth/callback?code=${CHALLENGE}&state=${STATE}`,
    );
    expect(desktopSignInPath(CHALLENGE, STATE)).toBe(
      `/auth/desktop/sign-in?challenge=${CHALLENGE}&state=${STATE}`,
    );
  });

  it('reads a well-formed code from the fragment only', () => {
    expect(handoffCodeFromFragment(`code=${CHALLENGE}`)).toBe(CHALLENGE);
    expect(handoffCodeFromFragment('code=short')).toBeNull();
    expect(handoffCodeFromFragment('')).toBeNull();
    expect(handoffCodeFromFragment(null)).toBeNull();
  });

  it('stores the SSO record and reads it back while it is fresh', () => {
    const now: number = 1_796_900_000_000;
    const record: string = ssoReturnRecord({
      challenge: CHALLENGE,
      state: STATE,
      methods: ['sso-and-authenticator-app'],
      startedAt: now,
    });

    expect(JSON.parse(record)).toEqual({
      challenge: CHALLENGE,
      state: STATE,
      methods: ['sso-and-authenticator-app'],
      startedAt: now,
    });
    expect(readSsoReturn(record, now + 1_000)).toEqual({
      challenge: CHALLENGE,
      state: STATE,
      methods: ['sso-and-authenticator-app'],
      startedAt: now,
    });
    expect(readSsoReturn(record, now + DESKTOP_SSO_RETURN_MAX_AGE_MS + 1)).toBeNull();
  });

  it('reads a malformed record as none', () => {
    const now: number = 1_796_900_000_000;
    expect(readSsoReturn(null, now)).toBeNull();
    expect(readSsoReturn('{', now)).toBeNull();
    expect(readSsoReturn('"text"', now)).toBeNull();
    expect(
      readSsoReturn(
        JSON.stringify({ challenge: 'bad', state: STATE, methods: ['sso'], startedAt: now }),
        now,
      ),
    ).toBeNull();
    expect(
      readSsoReturn(
        JSON.stringify({
          challenge: CHALLENGE,
          state: STATE,
          methods: ['password'],
          startedAt: now,
        }),
        now,
      ),
    ).toBeNull();
    expect(
      readSsoReturn(
        JSON.stringify({ challenge: CHALLENGE, state: STATE, methods: ['sso'], startedAt: 'now' }),
        now,
      ),
    ).toBeNull();
  });
});
