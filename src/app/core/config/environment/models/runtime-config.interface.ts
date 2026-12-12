import type { DesktopScheme } from './desktop-scheme.type';

/**
 * Interface RuntimeConfig
 *
 * @description
 * REST gateway address, with the optional Realtime gateway and public site addresses and the
 * scheme of the paired desktop build.
 */
export interface RuntimeConfig {
  // #region Properties
  /**
   * Property apiUrl
   *
   * @description
   * Base URL of the REST gateway.
   *
   * @type {string}
   * @readonly
   */
  readonly apiUrl: string;

  /**
   * Property realtimeUrl
   *
   * @description
   * Base URL of the WebSocket gateway, when enabled.
   *
   * @type {string | undefined}
   * @readonly
   */
  readonly realtimeUrl?: string;

  /**
   * Property siteUrl
   *
   * @description
   * Base URL of the public site (privacy, terms and help pages), when the environment has one.
   * Screens that link to the site hide those links when it is absent.
   *
   * @type {string | undefined}
   * @readonly
   */
  readonly siteUrl?: string;

  /**
   * Property statusUrl
   *
   * @description
   * Address of the public status page, when the environment has one. The unavailable error state
   * offers `Service status` only when it is set.
   *
   * @type {string | undefined}
   * @readonly
   */
  readonly statusUrl?: string;

  /**
   * Property desktopScheme
   *
   * @description
   * The scheme of the desktop build paired with this environment (`cadenway-staging` in staging,
   * `cadenway-dev` with the local stack), when it is not the production `cadenway`.
   *
   * @type {DesktopScheme | undefined}
   * @readonly
   */
  readonly desktopScheme?: DesktopScheme;
  // #endregion
}
