import type { ReauthenticationEmailCodeSent } from '@cadenway/api-client';

import type { ReauthenticationEmailDelivery } from '../../../models/reauthentication/reauthentication.interface';
import { resendAvailableAtOf } from '../profile/profile.adapter';

/**
 * Function toEmailDelivery
 *
 * @description
 * Maps the receipt of a reauthentication code to the display model: the gateway's timestamps
 * become milliseconds since the epoch, which the dialog compares with its clock.
 *
 * @param {ReauthenticationEmailCodeSent} dto - The receipt the gateway answered.
 * @returns {ReauthenticationEmailDelivery} The display model.
 */
export function toEmailDelivery(dto: ReauthenticationEmailCodeSent): ReauthenticationEmailDelivery {
  return {
    email: dto.email,
    expiresAt: Date.parse(dto.expiresAt),
    resendAvailableAt: Date.parse(dto.resendAvailableAt),
  };
}

/**
 * Function throttledUntilOf
 *
 * @description
 * When another code can be requested, from the `details.resendAvailableAt` of a
 * `429 auth.code-throttled` problem.
 *
 * @param {Readonly<Record<string, unknown>> | null} details - The problem's `details`.
 * @returns {number | null} Milliseconds since the epoch, or null when the problem does not say.
 */
export function throttledUntilOf(details: Readonly<Record<string, unknown>> | null): number | null {
  return resendAvailableAtOf(details);
}
