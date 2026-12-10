import { TestBed } from '@angular/core/testing';
import { AuthService } from '@cadenway/api-client';
import { NEVER, of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { ReauthenticationApi } from './reauthentication-api.service';

describe('ReauthenticationApi', () => {
  let requestReauthenticationEmailCode: Mock;
  let reauthenticate: Mock;
  let startSsoReauthentication: Mock;
  let finishSsoReauthentication: Mock;
  let api: ReauthenticationApi;

  beforeEach(() => {
    requestReauthenticationEmailCode = vi.fn(() =>
      of({
        email: 'camille.martin@ateliernord.fr',
        expiresAt: '2026-11-08T13:17:00Z',
        resendAvailableAt: '2026-11-08T13:07:30Z',
      }),
    );
    reauthenticate = vi.fn(() => of(undefined));
    startSsoReauthentication = vi.fn(() =>
      of({ authorizationUrl: 'https://sso.ateliernord.example/saml/sso?SAMLRequest=abc' }),
    );
    finishSsoReauthentication = vi.fn(() =>
      of({ authenticatedAt: '2026-11-08T13:07:30Z', expiresAt: '2026-11-08T13:17:30Z' }),
    );
    TestBed.configureTestingModule({
      providers: [
        ReauthenticationApi,
        {
          provide: AuthService,
          useValue: {
            requestReauthenticationEmailCode,
            reauthenticate,
            startSsoReauthentication,
            finishSsoReauthentication,
          },
        },
      ],
    });
    api = TestBed.inject(ReauthenticationApi);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('returns the receipt of a requested code as a display model', async () => {
    await expect(api.requestEmailCode()).resolves.toEqual({
      email: 'camille.martin@ateliernord.fr',
      expiresAt: Date.parse('2026-11-08T13:17:00Z'),
      resendAvailableAt: Date.parse('2026-11-08T13:07:30Z'),
    });
  });

  it('reads the wait of a throttled request from the problem details', () => {
    expect(api.throttledUntil({ resendAvailableAt: '2026-11-08T13:07:30Z' })).toBe(
      Date.parse('2026-11-08T13:07:30Z'),
    );
    expect(api.throttledUntil(null)).toBeNull();
  });

  it('sends the proof as the gateway takes it', async () => {
    await api.reauthenticate({ emailCode: '182638', code: '675265' });

    expect(reauthenticate).toHaveBeenCalledExactlyOnceWith({
      emailCode: '182638',
      code: '675265',
    });
  });

  it('starts the confirmation at the company SSO with its attempt sequence and returns its address', async () => {
    await expect(api.startSso(new AbortController().signal, 1_796_900_000_000)).resolves.toBe(
      'https://sso.ateliernord.example/saml/sso?SAMLRequest=abc',
    );

    expect(startSsoReauthentication).toHaveBeenCalledExactlyOnceWith({
      attemptSequence: 1_796_900_000_000,
    });
  });

  it('cancels a start once the session lock it runs under ends', async () => {
    startSsoReauthentication.mockReturnValueOnce(NEVER);
    const lock: AbortController = new AbortController();
    const started: Promise<string> = api.startSso(lock.signal, 1_796_900_000_000);

    lock.abort(new Error('Lock released'));

    await expect(started).rejects.toThrow('Lock released');
  });

  it('finishes the confirmation at the company SSO with an empty body for sso', async () => {
    await api.finishSso(null);

    expect(finishSsoReauthentication).toHaveBeenCalledExactlyOnceWith({});
  });

  it('finishes the confirmation at the company SSO with the authenticator code', async () => {
    await api.finishSso('675265');

    expect(finishSsoReauthentication).toHaveBeenCalledExactlyOnceWith({ code: '675265' });
  });
});
