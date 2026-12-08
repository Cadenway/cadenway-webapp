import type { ReauthenticationEmailCodeSent } from '@cadenway/api-client';
import { describe, expect, it } from 'vitest';

import { throttledUntilOf, toEmailDelivery } from './reauthentication.adapter';

describe('reauthentication adapter', () => {
  it('maps the receipt of a code to timestamps in milliseconds', () => {
    const dto: ReauthenticationEmailCodeSent = {
      email: 'camille.martin@ateliernord.fr',
      expiresAt: '2026-11-08T13:17:00Z',
      resendAvailableAt: '2026-11-08T13:07:30Z',
    };

    expect(toEmailDelivery(dto)).toEqual({
      email: 'camille.martin@ateliernord.fr',
      expiresAt: Date.parse('2026-11-08T13:17:00Z'),
      resendAvailableAt: Date.parse('2026-11-08T13:07:30Z'),
    });
  });

  it('reads the wait of a throttled request from the problem details', () => {
    expect(throttledUntilOf({ resendAvailableAt: '2026-11-08T13:07:30Z' })).toBe(
      Date.parse('2026-11-08T13:07:30Z'),
    );
  });

  it('gives no wait when the problem does not say or says it badly', () => {
    expect(throttledUntilOf(null)).toBeNull();
    expect(throttledUntilOf({})).toBeNull();
    expect(throttledUntilOf({ resendAvailableAt: 'soon' })).toBeNull();
    expect(throttledUntilOf({ resendAvailableAt: 42 })).toBeNull();
  });
});
