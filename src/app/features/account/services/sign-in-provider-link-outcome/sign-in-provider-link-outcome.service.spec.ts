import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { WriteOutcomeUnknownError } from '@features/auth';

import { AccountChangedError } from '../../data-access/services/notification-preferences-api/account-changed.error';
import { WriteNotSentError } from '../../data-access/services/notification-preferences-api/write-not-sent.error';
import { SignInProvidersApi } from '../../data-access/services/sign-in-providers-api/sign-in-providers-api.service';
import { SignInProviderLinkOutcome } from './sign-in-provider-link-outcome.service';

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

describe('SignInProviderLinkOutcome', () => {
  let finishLink: Mock;
  let outcome: SignInProviderLinkOutcome;

  beforeEach(() => {
    finishLink = vi.fn(() => Promise.resolve('github'));
    TestBed.configureTestingModule({
      providers: [
        SignInProviderLinkOutcome,
        { provide: SignInProvidersApi, useValue: { finishLink } },
      ],
    });
    outcome = TestBed.inject(SignInProviderLinkOutcome);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('keeps a link made for the card, which takes it once', async () => {
    await expect(outcome.finish('u-camille')).resolves.toEqual({
      kind: 'linked',
      provider: 'github',
    });
    expect(finishLink).toHaveBeenCalledWith('u-camille');
    expect(outcome.outcome()).toEqual({ kind: 'linked', provider: 'github' });
    expect(outcome.take()).toEqual({ kind: 'linked', provider: 'github' });
    expect(outcome.outcome()).toBeNull();
    expect(outcome.take()).toBeNull();
  });

  it('keeps the stable refusal with the provider it names', async () => {
    finishLink.mockRejectedValueOnce(
      problem(409, 'auth.provider-account-linked-elsewhere', { provider: 'github' }),
    );
    await outcome.finish('u-camille');
    expect(outcome.take()).toEqual({
      kind: 'refused',
      reason: 'linked-elsewhere',
      provider: 'github',
    });

    finishLink.mockRejectedValueOnce(problem(422, 'auth.provider-link-expired'));
    await outcome.finish('u-camille');
    expect(outcome.take()).toEqual({ kind: 'refused', reason: 'expired', provider: null });
  });

  it('calls a lost answer unconfirmed, and keeps nothing for another account', async () => {
    finishLink.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    await outcome.finish('u-camille');
    expect(outcome.take()).toEqual({ kind: 'unconfirmed' });

    finishLink.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 201, statusText: 'Created', error: 'not json' }),
    );
    await outcome.finish('u-camille');
    expect(outcome.take()).toEqual({ kind: 'unconfirmed' });

    finishLink.mockRejectedValueOnce(new WriteOutcomeUnknownError(20_000));
    await outcome.finish('u-camille');
    expect(outcome.take()).toEqual({ kind: 'unconfirmed' });

    finishLink.mockRejectedValueOnce(new WriteNotSentError(new Error('Timeout has occurred')));
    await outcome.finish('u-camille');
    expect(outcome.take()).toEqual({ kind: 'refused', reason: 'unavailable', provider: null });

    finishLink.mockRejectedValueOnce(new AccountChangedError());
    await expect(outcome.finish('u-camille')).resolves.toBeNull();
    expect(outcome.take()).toBeNull();
  });
});
