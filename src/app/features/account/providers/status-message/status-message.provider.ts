import type { Provider } from '@angular/core';

import { StatusMessageStore } from '../../state/status-message/status-message.store';

/**
 * Function provideStatusMessage
 *
 * @description
 * Provides `StatusMessageStore`, the person's status message. Give it to the `/:org` route, after
 * the workspace context it binds to, so the account menu of both shells and the profile share one
 * copy across organization switches, dropped with that route when the person signs out.
 *
 * @returns {Provider[]} The status message store.
 */
export function provideStatusMessage(): Provider[] {
  return [StatusMessageStore];
}
