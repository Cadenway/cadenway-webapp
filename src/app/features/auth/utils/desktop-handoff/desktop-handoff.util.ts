import type { DesktopScheme } from '@core/config';

import type {
  DesktopApprovalMethod,
  DesktopSsoReturn,
} from '../../models/desktop-handoff/desktop-handoff.interface';

/**
 * Constant DESKTOP_SIGN_IN_PATH
 *
 * @description
 * The browser page where the person confirms a desktop sign-in.
 *
 * @type {string}
 */
export const DESKTOP_SIGN_IN_PATH: string = '/auth/desktop/sign-in';

/**
 * Constant DESKTOP_SSO_RETURN_MAX_AGE_MS
 *
 * @description
 * How long a confirmation at the company SSO may take before its return counts as expired: the
 * lifetime of the gateway's SSO flows, 10 minutes.
 *
 * @type {number}
 */
export const DESKTOP_SSO_RETURN_MAX_AGE_MS: number = 10 * 60_000;

/**
 * Constant HANDOFF_VALUE_PATTERN
 *
 * @description
 * A 32-byte value in unpadded base64url, the shape of an `S256` challenge and of a handoff code:
 * 43 characters whose last one only carries the 4 bits left.
 *
 * @type {RegExp}
 */
const HANDOFF_VALUE_PATTERN: RegExp = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/u;

/**
 * Constant HANDOFF_STATE_PATTERN
 *
 * @description
 * The `state` the page accepts from the desktop window: 16 to 128 base64url characters.
 *
 * @type {RegExp}
 */
const HANDOFF_STATE_PATTERN: RegExp = /^[A-Za-z0-9_-]{16,128}$/u;

/**
 * Constant CODE_VERIFIER_PATTERN
 *
 * @description
 * A PKCE `code_verifier` (RFC 7636, section 4.1): 43 to 128 unreserved characters.
 *
 * @type {RegExp}
 */
const CODE_VERIFIER_PATTERN: RegExp = /^[A-Za-z0-9._~-]{43,128}$/u;

/**
 * Constant BASE32_ALPHABET
 *
 * @description
 * The base32 alphabet of RFC 4648, upper case.
 *
 * @type {string}
 */
const BASE32_ALPHABET: string = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * Constant CONFIRMATION_CODE_LENGTH
 *
 * @description
 * The characters of the confirmation code both windows show.
 *
 * @type {number}
 */
const CONFIRMATION_CODE_LENGTH: number = 6;

/**
 * Constant SSO_METHODS
 *
 * @description
 * The methods that confirm at the company SSO.
 *
 * @type {ReadonlySet<string>}
 */
const SSO_METHODS: ReadonlySet<string> = new Set<DesktopApprovalMethod>([
  'sso',
  'sso-and-authenticator-app',
]);

/**
 * Function isCodeChallenge
 *
 * @description
 * Whether a value is an `S256` code challenge.
 *
 * @param {unknown} value - The value.
 * @returns {boolean} True for 43 base64url characters encoding 32 bytes.
 */
export function isCodeChallenge(value: unknown): value is string {
  return typeof value === 'string' && HANDOFF_VALUE_PATTERN.test(value);
}

/**
 * Function isHandoffCode
 *
 * @description
 * Whether a value has the shape of a handoff code (32 bytes in unpadded base64url).
 *
 * @param {unknown} value - The value.
 * @returns {boolean} True for 43 base64url characters encoding 32 bytes.
 */
export function isHandoffCode(value: unknown): value is string {
  return typeof value === 'string' && HANDOFF_VALUE_PATTERN.test(value);
}

/**
 * Function isHandoffState
 *
 * @description
 * Whether a value is a `state` the page passes back to the desktop window.
 *
 * @param {unknown} value - The value.
 * @returns {boolean} True for 16 to 128 base64url characters.
 */
export function isHandoffState(value: unknown): value is string {
  return typeof value === 'string' && HANDOFF_STATE_PATTERN.test(value);
}

/**
 * Function isCodeVerifier
 *
 * @description
 * Whether a value is a PKCE code verifier.
 *
 * @param {unknown} value - The value.
 * @returns {boolean} True for 43 to 128 unreserved characters.
 */
export function isCodeVerifier(value: unknown): value is string {
  return typeof value === 'string' && CODE_VERIFIER_PATTERN.test(value);
}

/**
 * Function confirmationCodeOf
 *
 * @description
 * The confirmation code both the desktop window and the browser page show for a challenge, as
 * the contract defines it: the first 6 characters of the base32 encoding (RFC 4648, upper case,
 * no padding) of the SHA-256 of the ASCII challenge. 6 characters take 30 bits, so the first 4
 * bytes of the digest are enough.
 *
 * @param {string} challenge - The `S256` challenge.
 * @param {SubtleCrypto} [subtle] - The digest implementation.
 * @returns {Promise<string>} The 6-character code.
 */
export async function confirmationCodeOf(
  challenge: string,
  subtle: SubtleCrypto = globalThis.crypto.subtle,
): Promise<string> {
  const digest: Uint8Array = new Uint8Array(
    await subtle.digest('SHA-256', new TextEncoder().encode(challenge)),
  );
  let bits: number = 0;
  let value: number = 0;
  let code: string = '';
  for (const byte of digest) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5 && code.length < CONFIRMATION_CODE_LENGTH) {
      code += BASE32_ALPHABET.charAt((value >>> (bits - 5)) & 31);
      bits -= 5;
    }
    value &= (1 << bits) - 1;
    if (code.length === CONFIRMATION_CODE_LENGTH) break;
  }
  return code;
}

/**
 * Function desktopCallbackUrl
 *
 * @description
 * The `<scheme>://auth/callback` address that hands a code to the desktop window, the only
 * address that ever carries a handoff code. The scheme is the desktop build paired with this
 * environment (`desktopScheme` of `config.json`), so a staging page never wakes the production
 * application.
 *
 * @param {DesktopScheme} scheme - The scheme of the desktop build.
 * @param {string} code - The handoff code.
 * @param {string} state - The state the desktop window gave.
 * @returns {string} The address, both values encoded.
 */
export function desktopCallbackUrl(scheme: DesktopScheme, code: string, state: string): string {
  return `${scheme}://auth/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`;
}

/**
 * Function desktopSignInPath
 *
 * @description
 * The application path of the browser page for a challenge and state.
 *
 * @param {string} challenge - The `S256` challenge.
 * @param {string} state - The state.
 * @returns {string} The path with its query.
 */
export function desktopSignInPath(challenge: string, state: string): string {
  return `${DESKTOP_SIGN_IN_PATH}?challenge=${encodeURIComponent(challenge)}&state=${encodeURIComponent(state)}`;
}

/**
 * Function handoffCodeFromFragment
 *
 * @description
 * The handoff code of the completion page's fragment (`#code=<code>`), when well-formed.
 *
 * @param {string | null} fragment - The fragment, without `#`.
 * @returns {string | null} The code, or null.
 */
export function handoffCodeFromFragment(fragment: string | null): string | null {
  if (fragment === null || fragment === '') return null;
  const code: string | null = new URLSearchParams(fragment).get('code');
  return isHandoffCode(code) ? code : null;
}

/**
 * Function ssoReturnRecord
 *
 * @description
 * The stored form of what the continuation page needs after the company SSO.
 *
 * @param {DesktopSsoReturn} entry - The challenge, state, methods and start.
 * @returns {string} The JSON record.
 */
export function ssoReturnRecord(entry: DesktopSsoReturn): string {
  return JSON.stringify({
    challenge: entry.challenge,
    state: entry.state,
    methods: entry.methods,
    startedAt: entry.startedAt,
  });
}

/**
 * Function readSsoReturn
 *
 * @description
 * Reads a stored record back: a well-formed challenge and state, at least one SSO method, and a
 * start less than `DESKTOP_SSO_RETURN_MAX_AGE_MS` away from now (either way, should the clock
 * have moved). Anything else reads as no record.
 *
 * @param {string | null} raw - The stored record.
 * @param {number} now - The current instant, in milliseconds since the epoch.
 * @returns {DesktopSsoReturn | null} The record, or null.
 */
export function readSsoReturn(raw: string | null, now: number): DesktopSsoReturn | null {
  if (raw === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const record: Record<string, unknown> = value as Record<string, unknown>;
  const challenge: unknown = record['challenge'];
  const state: unknown = record['state'];
  const methods: unknown = record['methods'];
  const startedAt: unknown = record['startedAt'];
  if (!isCodeChallenge(challenge) || !isHandoffState(state) || !Array.isArray(methods)) return null;
  if (typeof startedAt !== 'number' || !Number.isFinite(startedAt)) return null;
  if (Math.abs(now - startedAt) > DESKTOP_SSO_RETURN_MAX_AGE_MS) return null;
  const sso: DesktopApprovalMethod[] = methods.filter(
    (method: unknown): method is DesktopApprovalMethod =>
      typeof method === 'string' && SSO_METHODS.has(method),
  );
  return sso.length === 0 ? null : { challenge, state, methods: sso, startedAt };
}
