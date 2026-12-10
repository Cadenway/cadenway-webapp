import { DOCUMENT, inject, Service } from '@angular/core';

import type {
  SsoReauthenticationMethod,
  SsoReauthenticationReturn,
} from '../../models/reauthentication/reauthentication.interface';

/**
 * Constant RETURN_KEY
 *
 * @description
 * The `sessionStorage` key of the confirmation at the company SSO in progress in this tab.
 *
 * @type {string}
 */
const RETURN_KEY: string = 'cadenway-sso-reauthentication';

/**
 * Constant RETURN_LIFETIME
 *
 * @description
 * How long a kept return stays usable, in milliseconds: the 10 minutes a flow lasts at the
 * identity provider plus the 2 minutes of its receipt.
 *
 * @type {number}
 */
const RETURN_LIFETIME: number = 12 * 60 * 1000;

/**
 * Constant SSO_METHODS
 *
 * @description
 * The methods a kept return may name.
 *
 * @type {readonly SsoReauthenticationMethod[]}
 */
const SSO_METHODS: readonly SsoReauthenticationMethod[] = ['sso', 'sso-and-authenticator-app'];

/**
 * Function isApplicationPath
 *
 * @description
 * Whether a kept path stays in this application: it starts with one slash, not two, and holds no
 * backslash or control character, so the return never leaves for another origin.
 *
 * @param {unknown} value - The kept value.
 * @returns {boolean} True for an application path.
 */
function isApplicationPath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 2_048 &&
    value.startsWith('/') &&
    !value.startsWith('//') &&
    !/[\\\p{Cc}]/u.test(value)
  );
}

/**
 * Function parseReturn
 *
 * @description
 * Reads a kept return, refusing one that is malformed, names another method or is too old to
 * belong to a flow still in progress.
 *
 * @param {string} raw - The stored JSON.
 * @param {number} now - The current time, in milliseconds since the epoch.
 * @returns {SsoReauthenticationReturn | null} The return, or null.
 */
function parseReturn(raw: string, now: number): SsoReauthenticationReturn | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const record: Record<string, unknown> = value as Record<string, unknown>;
  const method: unknown = record['method'];
  const startedAt: unknown = record['startedAt'];
  const returnUrl: unknown = record['returnUrl'];
  if (!SSO_METHODS.some((known: SsoReauthenticationMethod): boolean => known === method)) {
    return null;
  }
  if (typeof startedAt !== 'number' || !Number.isFinite(startedAt)) return null;
  if (startedAt > now || now - startedAt > RETURN_LIFETIME) return null;
  if (!isApplicationPath(returnUrl)) return null;
  return { returnUrl, method: method as SsoReauthenticationMethod, startedAt };
}

/**
 * Service SsoReauthenticationReturns
 *
 * @description
 * Keeps, in this tab only (`sessionStorage`, never a URL), where the action waiting for a
 * confirmation at the company SSO was and which method it started with, while the browser is at
 * the identity provider. The continuation page takes it once: a second read finds nothing. A
 * return older than a flow and its receipt, malformed, or naming a path outside the application
 * is dropped. Storage the browser refuses keeps nothing, and the continuation page then treats
 * the confirmation as expired. It holds no secret: the receipt travels in an HttpOnly cookie.
 */
@Service()
export class SsoReauthenticationReturns {
  // #region Properties
  /**
   * Property storage
   *
   * @description
   * The tab storage, or null when the browser refuses it.
   *
   * @type {Storage | null}
   * @readonly
   */
  private readonly storage: Storage | null = ((): Storage | null => {
    try {
      return inject(DOCUMENT).defaultView?.sessionStorage ?? null;
    } catch {
      return null;
    }
  })();
  // #endregion

  // #region Methods
  /**
   * Method keep
   *
   * @description
   * Keeps the return of a confirmation that is about to leave for the identity provider,
   * replacing an earlier one.
   *
   * @param {SsoReauthenticationReturn} value - The return.
   */
  public keep(value: SsoReauthenticationReturn): void {
    try {
      this.storage?.setItem(RETURN_KEY, JSON.stringify(value));
    } catch {
      // A full or refused storage keeps nothing: the continuation then starts over.
    }
  }

  /**
   * Method take
   *
   * @description
   * Returns the kept return and forgets it.
   *
   * @param {number} [now] - The current time, in milliseconds since the epoch.
   * @returns {SsoReauthenticationReturn | null} The return, or null when none is usable.
   */
  public take(now: number = Date.now()): SsoReauthenticationReturn | null {
    let raw: string | null;
    try {
      raw = this.storage?.getItem(RETURN_KEY) ?? null;
      this.storage?.removeItem(RETURN_KEY);
    } catch {
      return null;
    }
    return raw === null ? null : parseReturn(raw, now);
  }
  // #endregion
}
