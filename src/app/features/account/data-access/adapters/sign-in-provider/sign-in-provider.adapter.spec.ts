import type { EnabledSignInProviders, LinkedSignInProviders } from '@cadenway/api-client';
import { describe, expect, it } from 'vitest';

import { providerDestination, toSignInProvidersOverview } from './sign-in-provider.adapter';

/**
 * Constant LINKED
 *
 * @description
 * Camille Martin's card in the contract's example: Google and GitHub linked.
 *
 * @type {LinkedSignInProviders}
 */
const LINKED: LinkedSignInProviders = {
  items: [
    {
      provider: 'google',
      accountLabel: 'camille.martin@ateliernord.fr',
      enabled: true,
      linkedAt: '2026-03-03T10:30:00Z',
      lastUsedAt: '2026-11-06T08:15:00Z',
    },
    {
      provider: 'github',
      accountLabel: '@cmartin',
      enabled: true,
      linkedAt: '2026-05-12T16:05:00Z',
      lastUsedAt: '2026-11-09T07:42:00Z',
    },
  ],
  hasPassword: true,
};

describe('sign-in provider adapter', () => {
  it('draws one row per configured provider, linked or not, in the gateway order', () => {
    const enabled: EnabledSignInProviders = {
      providers: [{ provider: 'github' }, { provider: 'microsoft' }],
    };

    expect(toSignInProvidersOverview(enabled, LINKED)).toEqual({
      rows: [
        {
          provider: 'github',
          name: 'GitHub',
          icon: 'svglGithubLight',
          linked: true,
          accountLabel: '@cmartin',
          enabled: true,
        },
        {
          provider: 'microsoft',
          name: 'Microsoft',
          icon: 'svglMicrosoft',
          linked: false,
          accountLabel: null,
          enabled: true,
        },
        {
          provider: 'google',
          name: 'Google',
          icon: 'svglGoogle',
          linked: true,
          accountLabel: 'camille.martin@ateliernord.fr',
          enabled: false,
        },
      ],
      hasPassword: true,
    });
  });

  it('leaves out a provider this version does not know', () => {
    const enabled: EnabledSignInProviders = {
      providers: [{ provider: 'okta' as 'github' }, { provider: 'github' }],
    };
    expect(
      toSignInProvidersOverview(enabled, { items: [], hasPassword: false }).rows.map(
        (row: { provider: string }) => row.provider,
      ),
    ).toEqual(['github']);
  });

  it('accepts only an HTTPS authorization address without credentials', () => {
    expect(
      providerDestination({ authorizationUrl: 'https://github.com/login/oauth/authorize' }),
    ).toBe('https://github.com/login/oauth/authorize');
    expect(() =>
      providerDestination({ authorizationUrl: 'http://github.com/authorize' }),
    ).toThrow();
    expect(() =>
      providerDestination({ authorizationUrl: 'https://user:secret@github.com/authorize' }),
    ).toThrow();
  });
});
