import type { DesktopScheme } from '../../models/desktop-scheme.type';

/**
 * Constant DESKTOP_SCHEMES
 *
 * @description
 * The only values `config.json` may give `desktopScheme`: one per desktop build.
 *
 * @type {readonly DesktopScheme[]}
 */
export const DESKTOP_SCHEMES: readonly DesktopScheme[] = [
  'cadenway',
  'cadenway-staging',
  'cadenway-dev',
];

/**
 * Constant DEFAULT_DESKTOP_SCHEME
 *
 * @description
 * The scheme of the production desktop build, used when `config.json` sets no `desktopScheme`.
 *
 * @type {DesktopScheme}
 */
export const DEFAULT_DESKTOP_SCHEME: DesktopScheme = 'cadenway';
