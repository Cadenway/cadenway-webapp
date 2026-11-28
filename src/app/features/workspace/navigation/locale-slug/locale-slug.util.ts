import {
  PRIMARY_OUTLET,
  type Router,
  type UrlSegment,
  type UrlSegmentGroup,
  type UrlTree,
} from '@angular/router';

import type { WorkspaceOrganization } from '../../models/workspace-context/workspace-context.interface';

/**
 * Function localeSlugRedirect
 *
 * @description
 * Recovers an old link of an organization whose slug is a locale code. Before the locale
 * segments, the workspace of an organization named `fr` was `/fr/…`; that address now opens the
 * `fr` build, which reads `/t/CAD-482` (or `/l/…`, `/d/…`) without the slug. When the build's
 * locale is the slug of one of the caller's organizations, the same address below that slug is
 * returned (`/fr/t/CAD-482` in the `fr` build), query and fragment kept. Null when no
 * organization has that slug, or when the address already starts with it, so a refused or unknown
 * organization never loops. Only `organizationGuard` uses it, and only for a first segment that
 * can never be a slug: any other address is read with its first segment as the slug.
 *
 * @param {Router} router - Router that builds the redirect.
 * @param {UrlTree} url - The address being opened, as the router reads it (below the base href).
 * @param {string} locale - The locale of this build (`LocaleService.current`).
 * @param {readonly WorkspaceOrganization[]} organizations - The caller's organizations.
 * @returns {UrlTree | null} The address below the organization's slug, or null.
 */
export function localeSlugRedirect(
  router: Router,
  url: UrlTree,
  locale: string,
  organizations: readonly WorkspaceOrganization[],
): UrlTree | null {
  if (!organizations.some((organization: WorkspaceOrganization) => organization.slug === locale)) {
    return null;
  }
  const children: Readonly<Record<string, UrlSegmentGroup>> = url.root.children;
  const segments: string[] =
    PRIMARY_OUTLET in children
      ? children[PRIMARY_OUTLET].segments.map((segment: UrlSegment): string => segment.path)
      : [];
  if (segments[0] === locale) return null;
  return router.createUrlTree(['/', locale, ...segments], {
    queryParams: url.queryParams,
    fragment: url.fragment ?? undefined,
  });
}
