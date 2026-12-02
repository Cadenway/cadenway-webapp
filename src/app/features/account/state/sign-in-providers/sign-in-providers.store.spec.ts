import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef, signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { WriteOutcomeUnknownError } from '@features/auth';
import { WORKSPACE_CONTEXT } from '@features/workspace/ports/workspace-context';

import { SignInProvidersApi } from '../../data-access/services/sign-in-providers-api/sign-in-providers-api.service';
import type {
  SignInProviderRow,
  SignInProvidersOverview,
} from '../../models/sign-in-provider/sign-in-provider.interface';
import { ReauthenticationCancelledError } from '../../reauthentication/reauthentication-cancelled.error';
import { ReauthenticationService } from '../../reauthentication/reauthentication.service';
import { SECURITY_REREAD_DELAYS } from '../security/security-reread-delays.token';
import { SignInProvidersStore } from './sign-in-providers.store';

/**
 * Function row
 *
 * @description
 * A row of the card.
 *
 * @param {SignInProviderRow['provider']} provider - Its provider.
 * @param {string | null} accountLabel - The linked account, or null when not linked.
 * @param {boolean} [enabled] - Whether the deployment configures the provider.
 * @returns {SignInProviderRow} The row.
 */
function row(
  provider: SignInProviderRow['provider'],
  accountLabel: string | null,
  enabled: boolean = true,
): SignInProviderRow {
  const names: Record<SignInProviderRow['provider'], string> = {
    google: 'Google',
    github: 'GitHub',
    microsoft: 'Microsoft',
    gitlab: 'GitLab',
  };
  return {
    provider,
    name: names[provider],
    icon: `svgl-${provider}`,
    linked: accountLabel !== null,
    accountLabel,
    enabled,
  };
}

/**
 * Constant CARD
 *
 * @description
 * Camille's card: GitHub linked, Google not linked, and a Microsoft link the deployment no
 * longer configures.
 *
 * @type {SignInProvidersOverview}
 */
const CARD: SignInProvidersOverview = {
  rows: [
    row('google', null),
    row('github', '@cmartin'),
    row('microsoft', 'camille@nord.fr', false),
  ],
  hasPassword: true,
};

/**
 * Function problem
 *
 * @description
 * A refused call of the gateway.
 *
 * @param {number} status - HTTP status.
 * @param {string} code - Problem code.
 * @returns {HttpErrorResponse} The error.
 */
function problem(status: number, code: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { type: 'about:blank', status, code } });
}

describe('SignInProvidersStore', () => {
  let api: Record<string, Mock>;
  let run: Mock;
  let user: WritableSignal<{ id: string }>;

  /**
   * Function store
   *
   * @description
   * Creates the store and waits for its read.
   *
   * @returns {Promise<InstanceType<typeof SignInProvidersStore>>} The store after the read.
   */
  async function store(): Promise<InstanceType<typeof SignInProvidersStore>> {
    TestBed.configureTestingModule({
      providers: [
        SignInProvidersStore,
        { provide: SECURITY_REREAD_DELAYS, useValue: [0, 0, 0, 0] },
        { provide: SignInProvidersApi, useValue: api },
        { provide: ReauthenticationService, useValue: { run } },
        { provide: WORKSPACE_CONTEXT, useValue: { user } },
      ],
    });
    const instance: InstanceType<typeof SignInProvidersStore> =
      TestBed.inject(SignInProvidersStore);
    await TestBed.inject(ApplicationRef).whenStable();
    return instance;
  }

  beforeEach(() => {
    api = {
      overview: vi.fn(() => Promise.resolve(CARD)),
      startLink: vi.fn(() => Promise.resolve('https://github.com/login/oauth/authorize?state=s')),
      unlink: vi.fn(() => Promise.resolve()),
    };
    run = vi.fn((operation: () => Promise<unknown>) => operation());
    user = signal({ id: 'u-camille' });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('reads the card of the workspace account, and keeps a failed read in the card', async () => {
    api['overview'].mockRejectedValueOnce(problem(503, 'upstream.unavailable'));
    const instance: InstanceType<typeof SignInProvidersStore> = await store();
    expect(api['overview']).toHaveBeenCalledWith('u-camille', expect.any(AbortSignal));
    expect(instance.failed()).toBe(true);
    expect(instance.overview()).toBeUndefined();

    instance.reload();
    await TestBed.inject(ApplicationRef).whenStable();
    expect(instance.failed()).toBe(false);
    expect(instance.overview()?.rows).toHaveLength(3);
  });

  it('starts a link through the reauthentication and returns the provider address', async () => {
    const instance: InstanceType<typeof SignInProvidersStore> = await store();
    await expect(instance.link('google')).resolves.toEqual({
      kind: 'redirect',
      url: 'https://github.com/login/oauth/authorize?state=s',
    });
    expect(run).toHaveBeenCalledTimes(1);
    expect(api['startLink']).toHaveBeenCalledWith('u-camille', 'google');
    expect(instance.busy()).toBeNull();
  });

  it('maps a refused start, and shows nothing for a closed reauthentication', async () => {
    const instance: InstanceType<typeof SignInProvidersStore> = await store();
    api['startLink'].mockRejectedValueOnce(problem(409, 'auth.provider-not-enabled'));
    await expect(instance.link('google')).resolves.toEqual({
      kind: 'refused',
      reason: 'not-enabled',
    });
    run.mockRejectedValueOnce(new ReauthenticationCancelledError());
    await expect(instance.link('google')).resolves.toEqual({ kind: 'cancelled' });
  });

  it('shows the row unlinked once removed, and drops a link no longer configured', async () => {
    const instance: InstanceType<typeof SignInProvidersStore> = await store();
    await expect(instance.unlink('github')).resolves.toEqual({ kind: 'unlinked' });
    expect(api['unlink']).toHaveBeenCalledWith('u-camille', 'github');
    expect(instance.overview()?.rows.find((item) => item.provider === 'github')).toMatchObject({
      linked: false,
      accountLabel: null,
    });

    await expect(instance.unlink('microsoft')).resolves.toEqual({ kind: 'unlinked' });
    expect(instance.overview()?.rows.map((item) => item.provider)).toEqual(['google', 'github']);
  });

  it('refuses to remove the last sign-in method and keeps the link', async () => {
    const instance: InstanceType<typeof SignInProvidersStore> = await store();
    api['unlink'].mockRejectedValueOnce(problem(409, 'auth.last-sign-in-method'));
    await expect(instance.unlink('github')).resolves.toEqual({
      kind: 'refused',
      reason: 'last-method',
    });
    expect(instance.overview()?.rows.find((item) => item.provider === 'github')?.linked).toBe(true);
    expect(instance.sending()).toBe(false);
  });

  it('counts a link already gone as removed', async () => {
    const instance: InstanceType<typeof SignInProvidersStore> = await store();
    api['unlink'].mockRejectedValueOnce(problem(404, 'sign-in-provider.not-found'));
    await expect(instance.unlink('github')).resolves.toEqual({ kind: 'unlinked' });
  });

  it('reads the card again after a lost answer and settles on what it shows', async () => {
    const instance: InstanceType<typeof SignInProvidersStore> = await store();
    api['unlink'].mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    api['overview'].mockResolvedValueOnce({
      ...CARD,
      rows: [row('google', null), row('github', null), row('microsoft', 'camille@nord.fr', false)],
    });
    await expect(instance.unlink('github')).resolves.toEqual({ kind: 'unlinked' });

    api['unlink'].mockRejectedValueOnce(problem(504, 'upstream.timeout'));
    await expect(instance.unlink('microsoft')).resolves.toEqual({ kind: 'unconfirmed' });
    expect(api['overview']).toHaveBeenCalledTimes(6);
    expect(instance.sending()).toBe(false);
  });

  it('reads the card again after a removal the session lock bound cut short, never a refusal', async () => {
    const instance: InstanceType<typeof SignInProvidersStore> = await store();
    api['unlink'].mockRejectedValueOnce(new WriteOutcomeUnknownError(20_000));
    api['overview'].mockResolvedValueOnce({
      ...CARD,
      rows: [row('google', null), row('github', null), row('microsoft', 'camille@nord.fr', false)],
    });
    await expect(instance.unlink('github')).resolves.toEqual({ kind: 'unlinked' });
    expect(api['unlink']).toHaveBeenCalledOnce();

    api['unlink'].mockRejectedValueOnce(new WriteOutcomeUnknownError(20_000));
    await expect(instance.unlink('microsoft')).resolves.toEqual({ kind: 'unconfirmed' });
  });

  it('takes 503 upstream.unavailable as a refusal, with no read again', async () => {
    const instance: InstanceType<typeof SignInProvidersStore> = await store();
    api['unlink'].mockRejectedValueOnce(problem(503, 'upstream.unavailable'));
    await expect(instance.unlink('github')).resolves.toEqual({
      kind: 'refused',
      reason: 'unavailable',
    });
    expect(api['overview']).toHaveBeenCalledTimes(1);
  });

  it('drops a removal once another account shows', async () => {
    const instance: InstanceType<typeof SignInProvidersStore> = await store();
    run.mockImplementationOnce(async (operation: () => Promise<unknown>) => {
      user.set({ id: 'u-lea' });
      return operation();
    });
    await expect(instance.unlink('github')).resolves.toEqual({ kind: 'cancelled' });
    expect(api['unlink']).not.toHaveBeenCalled();
  });
});
