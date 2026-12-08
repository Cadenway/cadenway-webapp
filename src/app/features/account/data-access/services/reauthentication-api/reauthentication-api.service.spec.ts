import { TestBed } from '@angular/core/testing';
import { AuthService } from '@cadenway/api-client';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { ReauthenticationApi } from './reauthentication-api.service';

describe('ReauthenticationApi', () => {
  let requestReauthenticationEmailCode: Mock;
  let reauthenticate: Mock;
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
    TestBed.configureTestingModule({
      providers: [
        ReauthenticationApi,
        { provide: AuthService, useValue: { requestReauthenticationEmailCode, reauthenticate } },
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
});
