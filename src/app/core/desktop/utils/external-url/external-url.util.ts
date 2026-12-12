/**
 * Constant EXTERNAL_URL_MAX_LENGTH
 *
 * @description
 * The longest address handed to the browser or the shell, in characters.
 *
 * @type {number}
 */
const EXTERNAL_URL_MAX_LENGTH: number = 8_192;

/**
 * Constant EXTERNAL_PROTOCOLS
 *
 * @description
 * The only schemes an address may use to leave the application: a web page over HTTPS and an
 * e-mail address. `http:`, `javascript:`, `data:`, `file:`, `cadenway:` and every other scheme
 * are refused.
 *
 * @type {ReadonlySet<string>}
 */
const EXTERNAL_PROTOCOLS: ReadonlySet<string> = new Set(['https:', 'mailto:']);

/**
 * Function externalUrlOf
 *
 * @description
 * Checks an address before it leaves the application: it must be absolute (a relative address
 * does not parse), use `https:` or `mailto:`, carry no credentials (`user:pass@`) and stay within
 * `EXTERNAL_URL_MAX_LENGTH`.
 *
 * @param {unknown} url - The address to check.
 * @returns {string | null} The normalized address, or null when it is refused.
 */
export function externalUrlOf(url: unknown): string | null {
  if (typeof url !== 'string' || url.length > EXTERNAL_URL_MAX_LENGTH) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (!EXTERNAL_PROTOCOLS.has(parsed.protocol)) return null;
  if (parsed.username !== '' || parsed.password !== '') return null;
  return parsed.href;
}
