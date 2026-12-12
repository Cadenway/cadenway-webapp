import { describe, expect, it } from 'vitest';

import { desktopFailureMessage } from './desktop-handoff-message.util';

describe('desktopFailureMessage', () => {
  it('names the attempts left when the gateway gives them', () => {
    expect(desktopFailureMessage('password-incorrect', null, null)).toBe('Incorrect password.');
    expect(desktopFailureMessage('password-incorrect', 2, null)).toBe(
      'Incorrect password. Attempts left: 2.',
    );
    expect(desktopFailureMessage('code-incorrect', 1, null)).toBe(
      'Incorrect or already used code. Attempts left: 1.',
    );
    expect(desktopFailureMessage('sso-code-incorrect', 3, null)).toContain('Attempts left: 3.');
  });

  it('names the end of a lockout in minutes, when known and ahead', () => {
    expect(desktopFailureMessage('locked', null, 1_000 + 14 * 60_000 + 1, 1_000)).toBe(
      'Too many attempts. Try again in 15 min.',
    );
    expect(desktopFailureMessage('locked', null, 500, 1_000)).toBe(
      'Too many attempts. Try again later.',
    );
    expect(desktopFailureMessage('locked', null, null)).toBe('Too many attempts. Try again later.');
  });

  it('has a message for every other failure', () => {
    for (const failure of [
      'email-code-incorrect',
      'email-code-expired',
      'email-code-throttled',
      'email-code-unconfirmed',
      'approval-expired',
      'confirm-again',
      'sso-failed',
      'sso-expired',
      'sso-superseded',
      'storage-unavailable',
      'unavailable',
    ] as const) {
      expect(desktopFailureMessage(failure, null, null)).not.toBe('');
    }
  });
});
