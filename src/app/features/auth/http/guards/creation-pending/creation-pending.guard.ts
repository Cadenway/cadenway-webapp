import { inject } from '@angular/core';

import { OrganizationCreateStore } from '../../../state/organization-create/organization-create.store';

/**
 * Function leaveWhenCreationSettled
 *
 * @description
 * `canDeactivate` guard of the creation page: refuses to leave `/organizations/new` (the logo,
 * Back, a typed address) while a request of the creation (its sending, then the move of the
 * session to the new organization and the logo upload) or the header's sign-out runs. Leaving
 * would drop the route's `OrganizationCreateStore` while the first request may still move the
 * session, or in the middle of the sign-out. While a creation only waits to be sent again
 * (`Sign in again` included), leaving is allowed: its entry stays in the tab's storage, and the
 * page resumes it, with the same key and body, when it opens again.
 *
 * @returns {boolean} Whether the page can be left.
 */
export function leaveWhenCreationSettled(): boolean {
  const creation: OrganizationCreateStore = inject(OrganizationCreateStore);
  return !creation.sending() && !creation.signingOut();
}
