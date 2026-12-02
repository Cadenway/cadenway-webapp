import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@cadenway/api-client';
import { firstValueFrom, NEVER, Observable, of, type Subscription, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { SessionUnconfirmedError } from '../../../services/session-lock/session-unconfirmed.error';
import { WriteOutcomeUnknownError } from '../../../services/session-lock/write-outcome-unknown.error';
import { SessionMutation } from './session-mutation.service';

/**
 * Constant MARKER
 *
 * @description
 * The `localStorage` key every tab reads for the session uncertainty.
 *
 * @type {string}
 */
const MARKER: string = 'cadenway-session-uncertain';

describe('SessionMutation', () => {
  let getCurrentUser: Mock;
  let mutations: SessionMutation;

  beforeEach(() => {
    vi.useFakeTimers();
    getCurrentUser = vi.fn(() => of({ id: 'u-camille', email: 'camille.martin@ateliernord.fr' }));
    vi.stubGlobal('navigator', {
      locks: {
        request: (_name: string, _options: LockOptions, run: () => Promise<void>): Promise<void> =>
          run(),
      },
    });
    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { getCurrentUser } }],
    });
    mutations = TestBed.inject(SessionMutation);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('runs a mutation under the lock without reading the session while nothing is uncertain', async () => {
    await expect(firstValueFrom(mutations.run(() => of('switched'), 'signed-in'))).resolves.toBe(
      'switched',
    );
    expect(getCurrentUser).not.toHaveBeenCalled();
  });

  it('marks every tab uncertain for 60 s once a mutation gets no answer within its bound', async () => {
    const outcome: Promise<unknown> = firstValueFrom(
      mutations.run(() => NEVER, 'any', 1_000),
    ).catch((error: unknown) => error);

    await vi.advanceTimersByTimeAsync(1_000);

    expect(await outcome).toBeInstanceOf(WriteOutcomeUnknownError);
    expect(Number(localStorage.getItem(MARKER))).toBe(Date.now() + 60_000);
  });

  it('reads the session first while uncertain, then lets a mutation of a signed-in page go, keeping the marker', async () => {
    localStorage.setItem(MARKER, String(Date.now() + 30_000));
    const operation: Mock = vi.fn(() => of('signed out'));

    await expect(firstValueFrom(mutations.run(operation, 'signed-in'))).resolves.toBe('signed out');
    expect(getCurrentUser).toHaveBeenCalledWith({ cache: 'no-store' });
    expect(operation).toHaveBeenCalledOnce();
    expect(localStorage.getItem(MARKER)).not.toBeNull();
  });

  it('records the marker under the lock when the bound expires after the subscriber left', async () => {
    const outcome: Mock = vi.fn();
    const left: Subscription = mutations
      .run(() => NEVER, 'signed-in', 1_000)
      .subscribe({ next: outcome, error: outcome });
    await vi.advanceTimersByTimeAsync(0);
    left.unsubscribe();

    await vi.advanceTimersByTimeAsync(1_000);

    expect(outcome).not.toHaveBeenCalled();
    expect(Number(localStorage.getItem(MARKER))).toBe(Date.now() + 60_000);
    await firstValueFrom(mutations.run(() => of('switched'), 'signed-in'));
    expect(getCurrentUser).toHaveBeenCalledOnce();
  });

  it('refuses a mutation, sending nothing, when the session no longer reads signed in', async () => {
    localStorage.setItem(MARKER, String(Date.now() + 30_000));
    getCurrentUser.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    const operation: Mock = vi.fn(() => of('switched'));

    const refused: unknown = await firstValueFrom(mutations.run(operation, 'signed-in')).catch(
      (error: unknown) => error,
    );

    expect(refused).toBeInstanceOf(SessionUnconfirmedError);
    expect((refused as SessionUnconfirmedError).state).toBe('signed-out');
    expect(operation).not.toHaveBeenCalled();
    expect(localStorage.getItem(MARKER)).not.toBeNull();
  });

  it('refuses a mutation and keeps the marker when the session read stalls past 8 s', async () => {
    localStorage.setItem(MARKER, String(Date.now() + 30_000));
    const cancelled: Mock = vi.fn();
    getCurrentUser.mockReturnValue(new Observable<never>(() => cancelled));
    const operation: Mock = vi.fn(() => of('switched'));

    const refused: Promise<unknown> = firstValueFrom(mutations.run(operation, 'signed-in')).catch(
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(8_000);

    expect(await refused).toMatchObject({ name: 'SessionUnconfirmedError', state: 'unread' });
    expect(cancelled).toHaveBeenCalledOnce();
    expect(operation).not.toHaveBeenCalled();
    expect(localStorage.getItem(MARKER)).not.toBeNull();
  });

  it('reads nothing for a sign-in, nor once the marker expired', async () => {
    localStorage.setItem(MARKER, String(Date.now() + 30_000));
    await firstValueFrom(mutations.run(() => of('signed in'), 'any'));
    expect(getCurrentUser).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(30_000);
    await firstValueFrom(mutations.run(() => of('switched'), 'signed-in'));
    expect(getCurrentUser).not.toHaveBeenCalled();
    expect(localStorage.getItem(MARKER)).toBeNull();
  });
});
