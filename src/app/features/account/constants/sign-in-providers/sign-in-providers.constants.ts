import type { SignInProvider } from '../../models/sign-in-provider/sign-in-provider.interface';

/**
 * Constant SIGN_IN_PROVIDER_BRANDS
 *
 * @description
 * The brand name and svgl icon of each provider, as `Compte.dc.html` draws them (lines
 * 1469-1474). Brand names are not translated.
 *
 * @type {Readonly<Record<SignInProvider, { readonly name: string; readonly icon: string }>>}
 */
export const SIGN_IN_PROVIDER_BRANDS: Readonly<
  Record<SignInProvider, { readonly name: string; readonly icon: string }>
> = {
  google: { name: 'Google', icon: 'svglGoogle' },
  github: { name: 'GitHub', icon: 'svglGithubLight' },
  microsoft: { name: 'Microsoft', icon: 'svglMicrosoft' },
  gitlab: { name: 'GitLab', icon: 'svglGitlab' },
};

/**
 * Function isSignInProvider
 *
 * @description
 * Whether a value names a provider this version knows; a provider a later contract adds is left
 * out, since the card cannot name or draw it.
 *
 * @param {unknown} value - The value.
 * @returns {boolean} Whether it is a known provider.
 */
export function isSignInProvider(value: unknown): value is SignInProvider {
  return typeof value === 'string' && Object.hasOwn(SIGN_IN_PROVIDER_BRANDS, value);
}

/**
 * Function providerName
 *
 * @description
 * The brand name of a provider (`GitHub`).
 *
 * @param {SignInProvider} provider - The provider.
 * @returns {string} Its name.
 */
export function providerName(provider: SignInProvider): string {
  return SIGN_IN_PROVIDER_BRANDS[provider].name;
}
