import { type ApiProblem, readProblem } from '@core/api';

import { isSignInProvider } from '../../constants/sign-in-providers/sign-in-providers.constants';
import type {
  SignInProvider,
  SignInProviderRefusal,
} from '../../models/sign-in-provider/sign-in-provider.interface';

/**
 * Constant REFUSALS
 *
 * @description
 * The refusal each stable problem code of the sign-in provider routes means.
 *
 * @type {Readonly<Record<string, SignInProviderRefusal>>}
 */
const REFUSALS: Readonly<Record<string, SignInProviderRefusal>> = {
  'auth.provider-link-expired': 'expired',
  'auth.provider-link-cancelled': 'cancelled',
  'auth.provider-link-failed': 'failed',
  'auth.provider-account-linked-elsewhere': 'linked-elsewhere',
  'auth.provider-already-linked': 'already-linked',
  'auth.provider-not-enabled': 'not-enabled',
  'auth.last-sign-in-method': 'last-method',
};

/**
 * Function refusalOf
 *
 * @description
 * The refusal a failed call means, from its stable problem code; any other failure is
 * `unavailable`.
 *
 * @param {unknown} error - What the call rejected with.
 * @returns {SignInProviderRefusal} The refusal.
 */
export function refusalOf(error: unknown): SignInProviderRefusal {
  const code: string | null = readProblem(error)?.code ?? null;
  if (code === null || !Object.hasOwn(REFUSALS, code)) return 'unavailable';
  return REFUSALS[code] ?? 'unavailable';
}

/**
 * Function refusedProvider
 *
 * @description
 * The provider a refusal names in `details.provider`, or null.
 *
 * @param {unknown} error - What the call rejected with.
 * @returns {SignInProvider | null} The provider.
 */
export function refusedProvider(error: unknown): SignInProvider | null {
  const problem: ApiProblem | null = readProblem(error);
  const provider: unknown = problem?.details?.['provider'];
  return isSignInProvider(provider) ? provider : null;
}

/**
 * Function refusalText
 *
 * @description
 * The sentence that says why a provider was not linked or unlinked, worded after the contract's
 * problem titles (`auth.yaml`, tag `sign-in-providers`); the last-method refusal is the card's
 * own lead (`Compte.dc.html` line 317).
 *
 * @param {SignInProviderRefusal} reason - The refusal.
 * @param {string | null} name - The provider's brand name, when known.
 * @returns {string} The sentence.
 */
export function refusalText(reason: SignInProviderRefusal, name: string | null): string {
  switch (reason) {
    case 'expired':
      return $localize`:@@account.security.provider-expired:The link expired: start again.`;
    case 'cancelled':
      return $localize`:@@account.security.provider-cancelled:The link was cancelled.`;
    case 'failed':
      return $localize`:@@account.security.provider-failed:Linking this provider failed: try again.`;
    case 'linked-elsewhere':
      return name === null
        ? $localize`:@@account.security.provider-linked-elsewhere-any:This account is already linked to another Cadenway account.`
        : $localize`:@@account.security.provider-linked-elsewhere:This ${name}:name: account is already linked to another Cadenway account.`;
    case 'already-linked':
      return $localize`:@@account.security.provider-already-linked:An account of this provider is already linked to your account.`;
    case 'not-enabled':
      return $localize`:@@account.security.provider-not-enabled:This sign-in provider is not available.`;
    case 'last-method':
      return $localize`:@@account.security.provider-last-method:Keep at least one method: password or linked provider.`;
    default:
      return $localize`:@@account.security.try-again:Try again in a moment.`;
  }
}

/**
 * Function linkFailedTitle
 *
 * @description
 * The title of a link that failed, naming the provider when known.
 *
 * @param {string | null} name - The provider's brand name.
 * @returns {string} The title.
 */
export function linkFailedTitle(name: string | null): string {
  return name === null
    ? $localize`:@@account.security.provider-link-failed-any:The provider could not be linked`
    : $localize`:@@account.security.provider-link-failed:${name}:name: could not be linked`;
}
