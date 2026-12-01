import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { AuthService, type CurrentUser } from '@cadenway/api-client';
import { NEVER, of, throwError, TimeoutError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import type {
  AccountPreferencesSettings,
  AccountPreferencesWrite,
} from '../../../models/account-preferences/account-preferences.interface';
import { AccountChangedError } from '../notification-preferences-api/account-changed.error';
import { WriteNotSentError } from '../notification-preferences-api/write-not-sent.error';
import { AccountPreferencesApi, WRITE_TIMEOUT } from './account-preferences-api.service';

/**
 * Function camille
 *
 * @description
 * Camille Martin's account as the gateway answers it.
 *
 * @param {number} version - Version of the account.
 * @param {Partial<CurrentUser>} changes - Changes over the defaults.
 * @returns {CurrentUser} The current user.
 */
function camille(version: number, changes: Partial<CurrentUser> = {}): CurrentUser {
  return {
    id: 'u-camille',
    name: 'Camille Martin',
    email: 'camille.martin@ateliernord.fr',
    language: 'fr',
    displayName: null,
    jobTitle: null,
    timeZone: 'Europe/Paris',
    dateFormat: 'numeric',
    weekStart: 'monday',
    listDensity: 'standard',
    reducedMotion: false,
    singleKeyShortcuts: true,
    version,
    ...changes,
  };
}

describe('AccountPreferencesApi', () => {
  let auth: { getCurrentUser: Mock; updateCurrentUser: Mock };
  let request: Mock;
  let api: AccountPreferencesApi;

  beforeEach(() => {
    auth = {
      getCurrentUser: vi.fn(() => of(camille(7))),
      updateCurrentUser: vi.fn(() => of(camille(8, { listDensity: 'compact' }))),
    };
    request = vi.fn(
      (_name: string, _options: LockOptions, run: () => Promise<void>): Promise<void> => run(),
    );
    vi.stubGlobal('navigator', { locks: { request } });
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: auth }] });
    api = TestBed.inject(AccountPreferencesApi);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('reads the preferences of the signed-in account, under the shared lock', async () => {
    const settings: AccountPreferencesSettings = await api.read('u-camille');

    expect(settings.version).toBe(7);
    expect(settings.preferences?.listDensity).toBe('standard');
    expect(request.mock.calls[0]?.[1]).toMatchObject({ mode: 'shared' });
  });

  it('refuses to read the preferences of another account', async () => {
    auth.getCurrentUser.mockReturnValueOnce(of({ ...camille(7), id: 'u-nora' }));

    await expect(api.read('u-camille')).rejects.toBeInstanceOf(AccountChangedError);
  });

  it('sends one preference alone against its version, under the exclusive lock', async () => {
    const saved: AccountPreferencesWrite = await api.write(
      { key: 'listDensity', value: 'compact' },
      7,
      'u-camille',
    );

    expect(saved.saved).toBe(true);
    expect(saved.settings.version).toBe(8);
    expect(auth.updateCurrentUser).toHaveBeenCalledWith(
      { listDensity: 'compact' },
      { headers: { 'If-Match': '"7"' } },
    );
    expect(request.mock.calls[0]?.[1]).toMatchObject({ mode: 'exclusive' });
  });

  it('reports a 200 without the preference sent as not saved', async () => {
    auth.updateCurrentUser.mockReturnValueOnce(of(camille(7, { reducedMotion: undefined })));

    const answer: AccountPreferencesWrite = await api.write(
      { key: 'reducedMotion', value: true },
      7,
      'u-camille',
    );

    expect(answer).toEqual({ settings: { preferences: null, version: 7 }, saved: false });
  });

  it('sends nothing once another account holds the session', async () => {
    auth.getCurrentUser.mockReturnValueOnce(of({ ...camille(7), id: 'u-nora' }));

    await expect(
      api.write({ key: 'weekStart', value: 'sunday' }, 7, 'u-camille'),
    ).rejects.toBeInstanceOf(AccountChangedError);
    expect(auth.updateCurrentUser).not.toHaveBeenCalled();
  });

  it('says a write was not sent when the account check fails', async () => {
    auth.getCurrentUser.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 0 })));

    await expect(
      api.write({ key: 'weekStart', value: 'sunday' }, 7, 'u-camille'),
    ).rejects.toBeInstanceOf(WriteNotSentError);
    expect(auth.updateCurrentUser).not.toHaveBeenCalled();
  });

  it('releases the exclusive lock once a patch goes unanswered, so the next session operation runs', async () => {
    vi.useFakeTimers();
    let held: Promise<void> = Promise.resolve();
    request.mockImplementation(
      (_name: string, _options: LockOptions, run: () => Promise<void>): Promise<void> => {
        const turn: Promise<void> = held.then(run);
        held = turn.then(
          (): void => undefined,
          (): void => undefined,
        );
        return turn;
      },
    );
    auth.updateCurrentUser.mockReturnValueOnce(NEVER);

    const writing: Promise<void> = expect(
      api.write({ key: 'listDensity', value: 'compact' }, 7, 'u-camille'),
    ).rejects.toBeInstanceOf(TimeoutError);
    const reading: Promise<AccountPreferencesSettings> = api.read('u-camille');
    await vi.advanceTimersByTimeAsync(WRITE_TIMEOUT);

    await writing;
    await expect(reading).resolves.toMatchObject({ version: 7 });
  });

  it('rejects a refusal of the patch as it is', async () => {
    const mismatch: HttpErrorResponse = new HttpErrorResponse({
      status: 412,
      error: { type: 'about:blank', status: 412, code: 'request.version-mismatch' },
    });
    auth.updateCurrentUser.mockReturnValueOnce(throwError(() => mismatch));

    await expect(
      api.write({ key: 'singleKeyShortcuts', value: false }, 7, 'u-camille'),
    ).rejects.toBe(mismatch);
  });
});
