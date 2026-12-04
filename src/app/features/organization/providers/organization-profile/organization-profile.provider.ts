import { inject, type Provider, type Signal } from '@angular/core';

import { ORGANIZATION_LOGO_URL } from '../../ports/organization-logo';
import { OrganizationProfileReadStore } from '../../state/organization-profile/organization-profile-read.store';

/**
 * Function provideOrganizationProfile
 *
 * @description
 * Shares the organization profile read between its General page and the settings navigation
 * inside `/:org`. The rail can read the logo without depending on the profile store's state.
 *
 * @returns {readonly Provider[]} The read store and the logo signal it owns.
 */
export function provideOrganizationProfile(): readonly Provider[] {
  return [
    OrganizationProfileReadStore,
    {
      provide: ORGANIZATION_LOGO_URL,
      useFactory: (): Signal<string | null> => inject(OrganizationProfileReadStore).logoUrl,
    },
  ];
}
