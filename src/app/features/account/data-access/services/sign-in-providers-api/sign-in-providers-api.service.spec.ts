import { TestBed } from '@angular/core/testing';
import { AuthService, SignInProvidersService } from '@cadenway/api-client';
import { finalize, map, of, throwError, timer } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { AccountChangedError } from '../notification-preferences-api/account-changed.error';
import { WriteNotSentError } from '../notification-preferences-api/write-not-sent.error';
import { SignInProvidersApi } from './sign-in-providers-api.service';

describe('SignInProvidersApi', () => {
  let auth: { getCurrentUser: Mock };
  let providers: Record<string, Mock>;
  let api: SignInProvidersApi;

  beforeEach(() => {
    auth = { getCurrentUser: vi.fn(() => of({ id: 'u-camille' })) };
    providers = {
      listEnabledSignInProviders: vi.fn(() => of({ providers: [{ provider: 'github' }] })),
      listLinkedSignInProviders: vi.fn(() =>
        of({
          items: [
            {
              provider: 'github',
              accountLabel: '@cmartin',
              enabled: true,
              linkedAt: '2026-05-12T16:05:00Z',
              lastUsedAt: null,
            },
          ],
          hasPassword: true,
        }),
      ),
      startSignInProviderLink: vi.fn(() =>
        of({ authorizationUrl: 'https://github.com/login/oauth/authorize?state=s' }),
      ),
      finishSignInProviderLink: vi.fn(() =>
        of({
          provider: 'github',
          accountLabel: '@cmartin',
          enabled: true,
          linkedAt: '2026-11-09T13:24:00Z',
          lastUsedAt: null,
        }),
      ),
      unlinkSignInProvider: vi.fn(() => of(undefined)),
    };
    vi.stubGlobal('navigator', {
      locks: {
        request: (_name: string, _options: LockOptions, run: () => Promise<void>): Promise<void> =>
          run(),
      },
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: SignInProvidersService, useValue: providers },
      ],
    });
    api = TestBed.inject(SignInProvidersApi);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
  });

  it('reads the configured providers and the links of the checked account', async () => {
    await expect(api.overview('u-camille')).resolves.toEqual({
      rows: [
        {
          provider: 'github',
          name: 'GitHub',
          icon: 'svglGithubLight',
          linked: true,
          accountLabel: '@cmartin',
          enabled: true,
        },
      ],
      hasPassword: true,
    });
    expect(auth.getCurrentUser).toHaveBeenCalled();
  });

  it('reads and writes nothing for another account', async () => {
    await expect(api.overview('u-lea')).rejects.toBeInstanceOf(AccountChangedError);
    await expect(api.unlink('u-lea', 'github')).rejects.toBeInstanceOf(AccountChangedError);
    expect(providers['listLinkedSignInProviders']).not.toHaveBeenCalled();
    expect(providers['unlinkSignInProvider']).not.toHaveBeenCalled();
  });

  it('reads no provider once the shared lock ended during the account check', async () => {
    vi.useFakeTimers();
    const torn: string[] = [];
    const answered: string[] = [];
    auth.getCurrentUser.mockReturnValueOnce(timer(7_900).pipe(map(() => ({ id: 'u-camille' }))));
    for (const name of ['listEnabledSignInProviders', 'listLinkedSignInProviders']) {
      providers[name].mockReturnValueOnce(
        timer(500).pipe(
          map(() => {
            answered.push(name);
            return { providers: [], items: [], hasPassword: true };
          }),
          finalize(() => torn.push(name)),
        ),
      );
    }
    const read: Promise<unknown> = api.overview('u-camille');
    const settled: Promise<unknown> = read.catch((error: unknown) => error);

    await vi.advanceTimersByTimeAsync(9_000);

    await expect(settled).resolves.toBeInstanceOf(Error);
    await expect(read).rejects.toBeDefined();
    expect(answered).toEqual([]);
    expect(torn.sort()).toEqual(['listEnabledSignInProviders', 'listLinkedSignInProviders']);
    vi.useRealTimers();
  });

  it('never reads once the caller aborts while the read waits for the session lock', async () => {
    let granted: (() => void) | null = null;
    vi.stubGlobal('navigator', {
      locks: {
        request: (_name: string, options: LockOptions, run: () => Promise<void>): Promise<void> =>
          new Promise<void>((resolve: () => void, reject: (reason: Error) => void) => {
            options.signal?.addEventListener('abort', () => {
              reject(new Error('The lock request was withdrawn.'));
            });
            granted = () => {
              void run().then(resolve);
            };
          }),
      },
    });
    const controller: AbortController = new AbortController();
    const read: Promise<unknown> = api.overview('u-camille', controller.signal);

    controller.abort(new Error('The page left.'));
    await expect(read).rejects.toThrow('The page left.');
    (granted as (() => void) | null)?.();
    await new Promise<void>((resolve: () => void) => {
      setTimeout(resolve);
    });

    expect(auth.getCurrentUser).not.toHaveBeenCalled();
    expect(providers['listEnabledSignInProviders']).not.toHaveBeenCalled();
    expect(providers['listLinkedSignInProviders']).not.toHaveBeenCalled();
  });

  it('starts, finishes and removes a link', async () => {
    await expect(api.startLink('u-camille', 'github')).resolves.toBe(
      'https://github.com/login/oauth/authorize?state=s',
    );
    expect(providers['startSignInProviderLink']).toHaveBeenCalledWith({ provider: 'github' });
    await expect(api.finishLink('u-camille')).resolves.toBe('github');
    expect(providers['finishSignInProviderLink']).toHaveBeenCalledWith({});
    await api.unlink('u-camille', 'github');
    expect(providers['unlinkSignInProvider']).toHaveBeenCalledWith('github');
  });

  it('refuses an authorization address that is not HTTPS', async () => {
    providers['startSignInProviderLink'].mockReturnValueOnce(
      of({ authorizationUrl: 'http://github.com/authorize' }),
    );
    await expect(api.startLink('u-camille', 'github')).rejects.toThrow();
  });

  it('tells a write never sent from a lost answer', async () => {
    auth.getCurrentUser.mockReturnValueOnce(
      throwError(() => new Error('The session lock could not be taken.')),
    );
    await expect(api.unlink('u-camille', 'github')).rejects.toBeInstanceOf(WriteNotSentError);
    expect(providers['unlinkSignInProvider']).not.toHaveBeenCalled();
  });
});
