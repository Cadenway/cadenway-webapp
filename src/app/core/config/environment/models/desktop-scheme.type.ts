/**
 * Type DesktopScheme
 *
 * @description
 * The address scheme of the desktop build paired with this environment: `cadenway` for
 * production, `cadenway-staging` for staging and `cadenway-dev` for the shell's `pnpm dev`. The
 * browser sign-in page hands the code back to that build only, through `<scheme>://auth/callback`.
 *
 * @type {'cadenway' | 'cadenway-staging' | 'cadenway-dev'}
 */
export type DesktopScheme = 'cadenway' | 'cadenway-staging' | 'cadenway-dev';
