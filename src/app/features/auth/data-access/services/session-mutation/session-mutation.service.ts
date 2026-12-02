import { inject, Service } from '@angular/core';
import { AuthService } from '@cadenway/api-client';
import { defer, type Observable, tap, timeout } from 'rxjs';

import { readProblem } from '@core/api';

import {
  SESSION_READ_BOUND_MS,
  underLock,
  withSessionLock,
} from '../../../services/session-lock/session-lock.service';
import { SessionUnconfirmedError } from '../../../services/session-lock/session-unconfirmed.error';
import {
  clearSessionUncertainty,
  isSessionUncertain,
  markSessionUncertain,
} from '../../../services/session-lock/session-uncertainty';
import { WriteOutcomeUnknownError } from '../../../services/session-lock/write-outcome-unknown.error';

/**
 * Type SessionBelief
 *
 * @description
 * What the page starting a session mutation believes the session holds: `signed-in` for a page
 * shown to a signed-in person (sign-out, organization switches), `any` for a mutation that
 * replaces the session whatever it holds (the sign-in steps, whose cookie comes with their own
 * answer).
 *
 * @type {'signed-in' | 'any'}
 */
export type SessionBelief = 'signed-in' | 'any';

/**
 * Service SessionMutation
 *
 * @description
 * Runs the exclusive session mutations (sign-in steps, sign-out, organization switches) under
 * `withSessionLock`, behind a cross-tab uncertainty fence. A mutation that ends with
 * `WriteOutcomeUnknownError` may still be committed by the gateway after the lock is released, so
 * it records a marker every tab sees (`markSessionUncertain`, 60 s). While it runs, the next
 * mutation that holds a belief reads the session first, under the same lock, within
 * `SESSION_READ_BOUND_MS`: a session that still reads signed in clears the marker and lets the
 * mutation go; one that reads signed out (`401`) clears it and refuses the mutation
 * (`SessionUnconfirmedError` `signed-out`); a read without an answer keeps it and refuses the
 * mutation (`unread`). A refused mutation sent nothing and is to be tried again. A read after an
 * unknown outcome that settles the session (`settled`) clears the marker too.
 */
@Service()
export class SessionMutation {
  // #region Properties
  /**
   * Property auth
   *
   * @description
   * Generated auth operations, for the session read of the fence.
   *
   * @type {AuthService}
   * @readonly
   */
  private readonly auth: AuthService = inject(AuthService);
  // #endregion

  // #region Methods
  /**
   * Method run
   *
   * @description
   * Runs a mutation under the exclusive session lock behind the fence. The operation receives the
   * lock's signal; its single answer is awaited through `underLock`, so the lock's bound cancels it.
   *
   * @template T
   * @param {(signal: AbortSignal) => Observable<T>} operation - The mutation, emitting once.
   * @param {SessionBelief} belief - What the page believes the session holds.
   * @param {number} [boundMs] - The lock's bound, `SESSION_WRITE_BOUND_MS` by default.
   * @returns {Observable<T>} The answer.
   * @throws {SessionUnconfirmedError} When the fence refused the mutation.
   * @throws {WriteOutcomeUnknownError} When the mutation was not answered within the bound.
   */
  public run<T>(
    operation: (signal: AbortSignal) => Observable<T>,
    belief: SessionBelief,
    boundMs?: number,
  ): Observable<T> {
    return withSessionLock(
      (signal: AbortSignal) =>
        defer(async (): Promise<T> => {
          if (belief === 'signed-in' && isSessionUncertain()) await this.confirmSignedIn(signal);
          return underLock(operation(signal), signal);
        }),
      'exclusive',
      boundMs,
    ).pipe(
      tap({
        error: (error: unknown): void => {
          if (error instanceof WriteOutcomeUnknownError) markSessionUncertain();
        },
      }),
    );
  }

  /**
   * Method settled
   *
   * @description
   * Forgets the marker once a read after an unknown outcome told what the session holds.
   */
  public settled(): void {
    clearSessionUncertainty();
  }

  /**
   * Method confirmSignedIn
   *
   * @description
   * The fence: reads the session's account under the lock within `SESSION_READ_BOUND_MS`.
   *
   * @param {AbortSignal} signal - The lock's signal.
   * @returns {Promise<void>} Resolves when the session still reads signed in.
   * @throws {SessionUnconfirmedError} When it reads signed out, or does not answer.
   */
  private async confirmSignedIn(signal: AbortSignal): Promise<void> {
    try {
      await underLock(
        this.auth
          .getCurrentUser({ cache: 'no-store' })
          .pipe(timeout({ first: SESSION_READ_BOUND_MS })),
        signal,
      );
    } catch (error: unknown) {
      signal.throwIfAborted();
      if (readProblem(error)?.status !== 401) throw new SessionUnconfirmedError('unread', error);
      clearSessionUncertainty();
      throw new SessionUnconfirmedError('signed-out', error);
    }
    clearSessionUncertainty();
  }
  // #endregion
}
