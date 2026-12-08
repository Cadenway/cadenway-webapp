import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { SlotContribution } from '@shared/layout-slot';
import { describe, expect, it } from 'vitest';

import { RuntimeConfigStore } from '@core/config';

import { CreationSignOut } from '../../ui/components/creation-sign-out/creation-sign-out.component';
import { LegalLinks } from '../../ui/components/legal-links/legal-links.component';
import { ThemeToggle } from '../../ui/components/theme-toggle/theme-toggle.component';
import { withCreationSignOut, withLegalLinks, withThemeToggle } from './auth-layout-slots.provider';

/**
 * Function legalLinks
 *
 * @description
 * Builds the legal links contribution with a given site address.
 *
 * @param {string | undefined} siteUrl - The configured site, or undefined.
 * @returns {SlotContribution} The contribution.
 */
function legalLinks(siteUrl: string | undefined): SlotContribution {
  TestBed.configureTestingModule({
    providers: [
      {
        provide: RuntimeConfigStore,
        useValue: { config: signal({ apiUrl: 'http://api.localhost', siteUrl }) },
      },
    ],
  });
  return TestBed.runInInjectionContext(() => withLegalLinks().useFactory());
}

describe('auth layout slot contributions', () => {
  it('contributes the theme button', () => {
    expect(withThemeToggle().useFactory()).toEqual({
      id: 'auth-theme',
      order: 20,
      component: ThemeToggle,
    });
  });

  it('contributes the creation sign-out before the theme button', () => {
    expect(withCreationSignOut().useFactory()).toEqual({
      id: 'auth-creation-sign-out',
      order: 10,
      component: CreationSignOut,
    });
  });

  it('passes the configured site to the legal links, or null without one', () => {
    expect(legalLinks('https://cadenway.example')).toEqual({
      id: 'auth-legal',
      order: 10,
      component: LegalLinks,
      inputs: { siteUrl: 'https://cadenway.example' },
    });
    TestBed.resetTestingModule();
    expect(legalLinks(undefined).inputs).toEqual({ siteUrl: null });
  });
});
