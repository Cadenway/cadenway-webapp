import type { SlotContribution, SlotFeature } from '@shared/layout-slot';

import { OrganizationSwitcher } from '../../ui/components/organization-switcher/organization-switcher.component';

/**
 * Function withOrganizationRow
 *
 * @description
 * Contributes the organization row to the shell's `sidebarHeader` slot, first: the organization's
 * avatar, its name, `<host>/<slug>` and a caret, opening the organizations menu. It is the one
 * organization selector at every width, since the rail shows the Cadenway logo. Bind it on the
 * `/:org` route, whose injector provides `WORKSPACE_CONTEXT`.
 *
 * @returns {SlotFeature<SlotContribution>} The slot contribution factory.
 */
export function withOrganizationRow(): SlotFeature<SlotContribution> {
  return {
    useFactory: (): SlotContribution => ({
      id: 'workspace.organization-row',
      order: 0,
      component: OrganizationSwitcher,
    }),
  };
}
