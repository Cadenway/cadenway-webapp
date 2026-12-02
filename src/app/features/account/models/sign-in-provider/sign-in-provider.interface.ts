/**
 * Type SignInProvider
 *
 * @description
 * The social providers a deployment can configure (`OAuthSignInProvider` of the contract), in the
 * order the screens show them.
 *
 * @type {'google' | 'github' | 'microsoft' | 'gitlab'}
 */
export type SignInProvider = 'google' | 'github' | 'microsoft' | 'gitlab';

/**
 * Interface SignInProviderRow
 *
 * @description
 * One row of the `Sign-in providers` card: a provider the deployment offers, linked or not, or a
 * link whose provider is no longer configured.
 */
export interface SignInProviderRow {
  // #region Properties
  /**
   * Property provider
   *
   * @description
   * The provider.
   *
   * @type {SignInProvider}
   * @readonly
   */
  readonly provider: SignInProvider;

  /**
   * Property name
   *
   * @description
   * Its brand name, never translated (`GitHub`).
   *
   * @type {string}
   * @readonly
   */
  readonly name: string;

  /**
   * Property icon
   *
   * @description
   * Its brand icon of `@cadenway/icons` (svgl).
   *
   * @type {string}
   * @readonly
   */
  readonly icon: string;

  /**
   * Property linked
   *
   * @description
   * Whether the account has a link of this provider.
   *
   * @type {boolean}
   * @readonly
   */
  readonly linked: boolean;

  /**
   * Property accountLabel
   *
   * @description
   * How the link names the provider account (`@cmartin`), or null when the provider gave none or
   * nothing is linked. Display only.
   *
   * @type {string | null}
   * @readonly
   */
  readonly accountLabel: string | null;

  /**
   * Property enabled
   *
   * @description
   * Whether the deployment configures the provider. A link whose provider is not configured signs
   * nobody in and cannot be made again; it can still be removed.
   *
   * @type {boolean}
   * @readonly
   */
  readonly enabled: boolean;
  // #endregion
}

/**
 * Interface SignInProvidersOverview
 *
 * @description
 * What the `Sign-in providers` card reads: its rows and whether the account has a password.
 */
export interface SignInProvidersOverview {
  // #region Properties
  /**
   * Property rows
   *
   * @description
   * One row per configured provider, in the gateway's order, then one per link whose provider
   * is no longer configured.
   *
   * @type {readonly SignInProviderRow[]}
   * @readonly
   */
  readonly rows: readonly SignInProviderRow[];

  /**
   * Property hasPassword
   *
   * @description
   * Whether the account has a password, the method kept besides the links.
   *
   * @type {boolean}
   * @readonly
   */
  readonly hasPassword: boolean;
  // #endregion
}

/**
 * Type SignInProviderRefusal
 *
 * @description
 * Why the gateway refused to link or unlink a provider, from its stable problem code:
 * `expired` (`auth.provider-link-expired`), `cancelled` (`auth.provider-link-cancelled`), `failed`
 * (`auth.provider-link-failed`), `linked-elsewhere` (`auth.provider-account-linked-elsewhere`),
 * `already-linked` (`auth.provider-already-linked`), `not-enabled` (`auth.provider-not-enabled`),
 * `last-method` (`auth.last-sign-in-method`), or `unavailable` for any other failure.
 *
 * @type {'expired' | 'cancelled' | 'failed' | 'linked-elsewhere' | 'already-linked' | 'not-enabled' | 'last-method' | 'unavailable'}
 */
export type SignInProviderRefusal =
  | 'expired'
  | 'cancelled'
  | 'failed'
  | 'linked-elsewhere'
  | 'already-linked'
  | 'not-enabled'
  | 'last-method'
  | 'unavailable';

/**
 * Type LinkStartOutcome
 *
 * @description
 * How `Link` ended: the provider's authorization address to send the browser to, a refusal, or
 * nothing to show (`cancelled`: the reauthentication was closed, the page or the account changed;
 * `skipped`: another write runs or the card is not read).
 *
 * @type {{ readonly kind: 'redirect'; readonly url: string } | { readonly kind: 'refused'; readonly reason: SignInProviderRefusal } | { readonly kind: 'cancelled' | 'skipped' }}
 */
export type LinkStartOutcome =
  | { readonly kind: 'redirect'; readonly url: string }
  | { readonly kind: 'refused'; readonly reason: SignInProviderRefusal }
  | { readonly kind: 'cancelled' | 'skipped' };

/**
 * Type UnlinkOutcome
 *
 * @description
 * How `Unlink` ended: removed (a link already gone counts as removed), refused, unconfirmed (the
 * answer was lost and no read again showed the link gone), or nothing to show.
 *
 * @type {{ readonly kind: 'unlinked' | 'unconfirmed' | 'cancelled' | 'skipped' } | { readonly kind: 'refused'; readonly reason: SignInProviderRefusal }}
 */
export type UnlinkOutcome =
  | { readonly kind: 'unlinked' | 'unconfirmed' | 'cancelled' | 'skipped' }
  | { readonly kind: 'refused'; readonly reason: SignInProviderRefusal };

/**
 * Type LinkFinishOutcome
 *
 * @description
 * How the link continuation ended, shown by the `Sign-in providers` card once the page returns
 * to it: linked (with the provider), refused (with the provider when the gateway names it), or
 * unconfirmed (the answer was lost: the card's read tells whether the link was made).
 *
 * @type {{ readonly kind: 'linked'; readonly provider: SignInProvider } | { readonly kind: 'refused'; readonly reason: SignInProviderRefusal; readonly provider: SignInProvider | null } | { readonly kind: 'unconfirmed' }}
 */
export type LinkFinishOutcome =
  | { readonly kind: 'linked'; readonly provider: SignInProvider }
  | {
      readonly kind: 'refused';
      readonly reason: SignInProviderRefusal;
      readonly provider: SignInProvider | null;
    }
  | { readonly kind: 'unconfirmed' };
