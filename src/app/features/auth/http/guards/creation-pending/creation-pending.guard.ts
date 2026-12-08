import { inject } from '@angular/core';

import { OrganizationCreateStore } from '../../../state/organization-create/organization-create.store';

/**
 * Function leaveWhenCreationSettled
 *
 * @description
 * `canDeactivate` guard of the creation page: refuses to leave `/organizations/new` (the logo,
 * Back, a typed address) while the creation request runs, so that no second creation can start
 * while the first may still move the session in the background. Leaving is allowed again once it
 * settled, before the page opens its result.
 *
 * @returns {boolean} Whether the page can be left.
 */
export function leaveWhenCreationSettled(): boolean {
  return !inject(OrganizationCreateStore).creating();
}
