import { inject } from '@angular/core';

import { OrganizationCreateStore } from '../../../state/organization-create/organization-create.store';

/**
 * Function leaveWhenCreationSettled
 *
 * @description
 * `canDeactivate` guard of the creation page: refuses to leave `/organizations/new` (the logo,
 * Back, a typed address) while the creation request or the header's sign-out runs. Leaving would
 * drop the route's `OrganizationCreateStore`, so coming back would let a second creation start
 * while the first may still move the session, or a creation start in the middle of the sign-out.
 * Leaving is allowed again once the request settled, before the page or the sign-out opens what
 * follows.
 *
 * @returns {boolean} Whether the page can be left.
 */
export function leaveWhenCreationSettled(): boolean {
  const creation: OrganizationCreateStore = inject(OrganizationCreateStore);
  return !creation.creating() && !creation.signingOut();
}
