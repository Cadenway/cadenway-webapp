import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import {
  linkFailedTitle,
  refusalOf,
  refusalText,
  refusedProvider,
} from './sign-in-provider-refusal.util';

/**
 * Function problem
 *
 * @description
 * A refused call of the gateway.
 *
 * @param {number} status - HTTP status.
 * @param {string} code - Problem code.
 * @param {Record<string, unknown>} [details] - Problem details.
 * @returns {HttpErrorResponse} The error.
 */
function problem(
  status: number,
  code: string,
  details?: Record<string, unknown>,
): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { type: 'about:blank', status, code, details } });
}

describe('sign-in provider refusal', () => {
  it('reads the refusal and the provider a problem names', () => {
    expect(refusalOf(problem(409, 'auth.last-sign-in-method', { provider: 'google' }))).toBe(
      'last-method',
    );
    expect(refusalOf(problem(422, 'auth.provider-link-expired'))).toBe('expired');
    expect(refusalOf(problem(409, 'auth.provider-account-linked-elsewhere'))).toBe(
      'linked-elsewhere',
    );
    expect(refusalOf(problem(429, 'rate-limit.exceeded'))).toBe('unavailable');
    expect(refusalOf(new Error('offline'))).toBe('unavailable');
    expect(refusedProvider(problem(422, 'auth.provider-link-failed', { provider: 'github' }))).toBe(
      'github',
    );
    expect(refusedProvider(problem(422, 'auth.provider-link-failed', { provider: 'okta' }))).toBe(
      null,
    );
    expect(refusedProvider(problem(422, 'auth.provider-link-expired'))).toBeNull();
  });

  it('words each refusal, naming the provider when known', () => {
    expect(refusalText('last-method', 'GitHub')).toBe(
      'Keep at least one method: password or linked provider.',
    );
    expect(refusalText('linked-elsewhere', 'GitHub')).toBe(
      'This GitHub account is already linked to another Cadenway account.',
    );
    expect(refusalText('linked-elsewhere', null)).toBe(
      'This account is already linked to another Cadenway account.',
    );
    expect(refusalText('unavailable', null)).toBe('Try again in a moment.');
    expect(linkFailedTitle('GitHub')).toBe('GitHub could not be linked');
    expect(linkFailedTitle(null)).toBe('The provider could not be linked');
  });
});
