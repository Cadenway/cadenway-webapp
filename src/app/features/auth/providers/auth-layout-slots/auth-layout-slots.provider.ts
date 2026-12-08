import { inject } from '@angular/core';
import type { SlotContribution, SlotFeature } from '@shared/layout-slot';

import { RuntimeConfigStore } from '@core/config';

import { CreationSignOut } from '../../ui/components/creation-sign-out/creation-sign-out.component';
import { LegalLinks } from '../../ui/components/legal-links/legal-links.component';
import { ThemeToggle } from '../../ui/components/theme-toggle/theme-toggle.component';

/**
 * Function withThemeToggle
 *
 * @description
 * Contributes the theme button to the header actions of the sign-in frame.
 *
 * @returns {SlotFeature<SlotContribution>} The contribution factory.
 */
export function withThemeToggle(): SlotFeature<SlotContribution> {
  return {
    useFactory: (): SlotContribution => ({ id: 'auth-theme', order: 20, component: ThemeToggle }),
  };
}

/**
 * Function withCreationSignOut
 *
 * @description
 * Contributes `Sign out`, before the theme button, to the header actions of organization
 * creation. The route providing it must also provide `OrganizationCreateStore`.
 *
 * @returns {SlotFeature<SlotContribution>} The contribution factory.
 */
export function withCreationSignOut(): SlotFeature<SlotContribution> {
  return {
    useFactory: (): SlotContribution => ({
      id: 'auth-creation-sign-out',
      order: 10,
      component: CreationSignOut,
    }),
  };
}

/**
 * Function withLegalLinks
 *
 * @description
 * Contributes the Privacy, Terms of use and Help links to the footer of the sign-in frame. They
 * point to the public site at the runtime `siteUrl` and render nothing when it is not configured.
 *
 * @returns {SlotFeature<SlotContribution>} The contribution factory.
 */
export function withLegalLinks(): SlotFeature<SlotContribution> {
  return {
    useFactory: (): SlotContribution => ({
      id: 'auth-legal',
      order: 10,
      component: LegalLinks,
      inputs: { siteUrl: inject(RuntimeConfigStore).config().siteUrl ?? null },
    }),
  };
}
