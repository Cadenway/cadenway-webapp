import type {
  EnabledSignInProvider,
  EnabledSignInProviders,
  FederatedAuthorization,
  LinkedSignInProvider,
  LinkedSignInProviders,
} from '@cadenway/api-client';

import {
  isSignInProvider,
  SIGN_IN_PROVIDER_BRANDS,
} from '../../../constants/sign-in-providers/sign-in-providers.constants';
import type {
  SignInProvider,
  SignInProviderRow,
  SignInProvidersOverview,
} from '../../../models/sign-in-provider/sign-in-provider.interface';

/**
 * Function toSignInProvidersOverview
 *
 * @description
 * Builds the card's rows as `listLinkedSignInProviders` describes them: one per configured
 * provider, in the gateway's order, linked or not, then one per link whose provider is no longer
 * configured (`enabled: false`), which stays removable. A provider this version does not know is
 * left out.
 *
 * @param {EnabledSignInProviders} enabled - The configured providers.
 * @param {LinkedSignInProviders} linked - The links of the account.
 * @returns {SignInProvidersOverview} The card.
 */
export function toSignInProvidersOverview(
  enabled: EnabledSignInProviders,
  linked: LinkedSignInProviders,
): SignInProvidersOverview {
  const links: Map<SignInProvider, LinkedSignInProvider> = new Map<
    SignInProvider,
    LinkedSignInProvider
  >();
  for (const link of linked.items) {
    if (isSignInProvider(link.provider)) links.set(link.provider, link);
  }
  const rows: SignInProviderRow[] = [];
  const shown: Set<SignInProvider> = new Set<SignInProvider>();
  for (const { provider } of enabled.providers as readonly EnabledSignInProvider[]) {
    if (!isSignInProvider(provider) || shown.has(provider)) continue;
    shown.add(provider);
    const link: LinkedSignInProvider | undefined = links.get(provider);
    rows.push({
      provider,
      ...SIGN_IN_PROVIDER_BRANDS[provider],
      linked: link !== undefined,
      accountLabel: link?.accountLabel ?? null,
      enabled: true,
    });
  }
  for (const [provider, link] of links) {
    if (shown.has(provider)) continue;
    rows.push({
      provider,
      ...SIGN_IN_PROVIDER_BRANDS[provider],
      linked: true,
      accountLabel: link.accountLabel,
      enabled: false,
    });
  }
  return { rows, hasPassword: linked.hasPassword };
}

/**
 * Function providerDestination
 *
 * @description
 * Accepts only the contracted HTTPS authorization URL, without credentials, before the browser
 * is handed to it.
 *
 * @param {FederatedAuthorization} authorization - The gateway's answer.
 * @returns {string} The normalized destination.
 * @throws {Error} When the destination is not a bounded HTTPS URL without credentials.
 */
export function providerDestination({ authorizationUrl }: FederatedAuthorization): string {
  const url: URL = new URL(authorizationUrl);
  if (
    authorizationUrl.length > 8_192 ||
    url.protocol !== 'https:' ||
    url.username !== '' ||
    url.password !== ''
  ) {
    throw new Error('The gateway returned an invalid provider authorization URL.');
  }
  return url.href;
}
