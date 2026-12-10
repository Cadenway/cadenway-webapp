import { HttpErrorResponse } from '@angular/common/http';
import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { ReauthenticationApi } from '../data-access/services/reauthentication-api/reauthentication-api.service';
import type {
  ReauthenticationAnswer,
  ReauthenticationEmailDelivery,
  ReauthenticationFailure,
} from '../models/reauthentication/reauthentication.interface';
import {
  type SsoReauthenticationPopup,
  type SsoReauthenticationPopupListener,
  SsoReauthenticationWindows,
} from '../services/sso-reauthentication-window/sso-reauthentication-window.service';
import { ReauthenticationCancelledError } from './reauthentication-cancelled.error';
import { ReauthenticationService } from './reauthentication.service';

/**
 * Function refusal
 *
 * @description
 * A gateway refusal with a problem body.
 *
 * @param {number} status - HTTP status.
 * @param {string} code - Problem code.
 * @param {Record<string, unknown>} [details] - Problem details.
 * @returns {HttpErrorResponse} The refusal.
 */
function refusal(
  status: number,
  code: string,
  details: Record<string, unknown> = {},
): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { code, details } });
}

/**
 * Function required
 *
 * @description
 * `403 auth.reauthentication-required` with the given methods.
 *
 * @param {readonly string[]} methods - `details.methods`.
 * @returns {HttpErrorResponse} The refusal.
 */
function required(methods: readonly string[]): HttpErrorResponse {
  return refusal(403, 'auth.reauthentication-required', { methods });
}

/**
 * Function rejecting
 *
 * @description
 * An operation that always rejects with the given refusal.
 *
 * @param {unknown} error - The refusal.
 * @returns {() => Promise<never>} The operation.
 */
function rejecting(error: unknown): () => Promise<never> {
  return vi.fn<() => Promise<never>>().mockRejectedValue(error);
}

/**
 * Type LockRequest
 *
 * @description
 * The `navigator.locks.request` overload `withSessionLock` calls.
 *
 * @type {(name: string, options: LockOptions, run: () => Promise<unknown>) => Promise<unknown>}
 */
type LockRequest = (
  name: string,
  options: LockOptions,
  run: () => Promise<unknown>,
) => Promise<unknown>;

/**
 * Function fakeLocks
 *
 * @description
 * A lock manager shared by the tabs of a spec that grants the session lock to one operation at a
 * time, in the order of the requests, as the browser does for exclusive requests.
 *
 * @returns {Mock<LockRequest>} The `request` method.
 */
function fakeLocks(): Mock<LockRequest> {
  let released: Promise<unknown> = Promise.resolve();
  return vi.fn<LockRequest>(
    (_name: string, _options: LockOptions, run: () => Promise<unknown>): Promise<unknown> => {
      const granted: Promise<unknown> = released.then(run);
      released = granted.catch((): undefined => undefined);
      return granted;
    },
  );
}

/**
 * Function begun
 *
 * @description
 * Waits until an attempt has begun, which happens once the session lock is granted.
 *
 * @param {FakePopup} attempt - The attempt.
 * @returns {Promise<void>} Resolves once `begin` was called.
 */
async function begun(attempt: FakePopup): Promise<void> {
  await vi.waitFor(() => {
    expect(attempt.begin).toHaveBeenCalled();
  });
}

/**
 * Interface FakePopup
 *
 * @description
 * A provider's window whose listener a spec calls.
 */
interface FakePopup extends SsoReauthenticationPopup {
  // #region Properties
  /**
   * Property navigate
   *
   * @description
   * Records where the window was sent.
   *
   * @type {Mock<(url: string) => void>}
   * @readonly
   */
  readonly navigate: Mock<(url: string) => void>;

  /**
   * Property begin
   *
   * @description
   * Records the listener of the attempt and returns its `attemptSequence`.
   *
   * @type {Mock<(listener: SsoReauthenticationPopupListener) => number>}
   * @readonly
   */
  readonly begin: Mock<(listener: SsoReauthenticationPopupListener) => number>;

  /**
   * Property close
   *
   * @description
   * Records that the window was closed.
   *
   * @type {Mock<() => void>}
   * @readonly
   */
  readonly close: Mock<() => void>;

  /**
   * Property returned
   *
   * @description
   * Signals the return of this attempt, as a continuation page would.
   *
   * @type {() => void}
   * @readonly
   */
  readonly returned: () => void;

  /**
   * Property superseded
   *
   * @description
   * Announces that another attempt started, as another tab would.
   *
   * @type {() => void}
   * @readonly
   */
  readonly superseded: () => void;
  // #endregion
}

/**
 * Constant FIRST_SEQUENCE
 *
 * @description
 * The `attemptSequence` the first fake attempt of a spec begins with; each later one adds 1.
 *
 * @type {number}
 */
const FIRST_SEQUENCE: number = 1_796_900_000_000;

/**
 * Function fakePopup
 *
 * @description
 * A provider's window for the service specs, whose `begin` returns `sequence`.
 *
 * @param {number} sequence - The `attemptSequence` of the attempt.
 * @returns {FakePopup} The window.
 */
function fakePopup(sequence: number = FIRST_SEQUENCE): FakePopup {
  let listener: SsoReauthenticationPopupListener | null = null;
  return {
    navigate: vi.fn(),
    begin: vi.fn((given: SsoReauthenticationPopupListener): number => {
      listener = given;
      return sequence;
    }),
    close: vi.fn(),
    returned: (): void => {
      if (listener === null) throw new Error('The attempt has not begun.');
      listener.returned();
    },
    superseded: (): void => {
      if (listener === null) throw new Error('The attempt has not begun.');
      listener.superseded();
    },
  };
}

/**
 * Interface Asked
 *
 * @description
 * An operation refused once for a confirmation at the company SSO, then answering `saved`, and
 * its result.
 */
interface Asked {
  // #region Properties
  /**
   * Property result
   *
   * @description
   * What `run` returns for the operation.
   *
   * @type {Promise<string>}
   * @readonly
   */
  readonly result: Promise<string>;

  /**
   * Property operation
   *
   * @description
   * The operation, to count its calls.
   *
   * @type {Mock<() => Promise<string>>}
   * @readonly
   */
  readonly operation: Mock<() => Promise<string>>;
  // #endregion
}
describe('ReauthenticationService', () => {
  const delivery: ReauthenticationEmailDelivery = {
    email: 'camille.martin@ateliernord.fr',
    expiresAt: Date.parse('2026-11-09T13:22:00Z'),
    resendAvailableAt: Date.parse('2026-11-09T13:13:00Z'),
  };
  let reauthenticate: Mock<(answer: ReauthenticationAnswer) => Promise<void>>;
  let requestEmailCode: Mock<() => Promise<ReauthenticationEmailDelivery>>;
  let navigate: Mock<(commands: readonly unknown[], extras?: unknown) => Promise<boolean>>;
  let startSso: Mock<(signal: AbortSignal, attemptSequence: number) => Promise<string>>;
  let finishSso: Mock<(code: string | null) => Promise<void>>;
  let open: Mock<() => SsoReauthenticationPopup | null>;
  let popup: FakePopup;
  let service: ReauthenticationService;
  let lockRequest: Mock<LockRequest>;

  beforeEach(() => {
    lockRequest = fakeLocks();
    vi.stubGlobal('navigator', { locks: { request: lockRequest } });
    reauthenticate = vi.fn(() => Promise.resolve());
    requestEmailCode = vi.fn(() => Promise.resolve(delivery));
    navigate = vi.fn(() => Promise.resolve(true));
    startSso = vi.fn(() => Promise.resolve('https://sso.ateliernord.example/saml/sso'));
    finishSso = vi.fn(() => Promise.resolve());
    popup = fakePopup();
    open = vi.fn(() => popup);
    TestBed.configureTestingModule({
      providers: [
        ReauthenticationService,
        { provide: SsoReauthenticationWindows, useValue: { open } },
        {
          provide: ReauthenticationApi,
          useValue: {
            reauthenticate,
            requestEmailCode,
            startSso,
            finishSso,
            throttledUntil: (details: Record<string, unknown> | null): number | null =>
              typeof details?.['resendAvailableAt'] === 'string'
                ? Date.parse(details['resendAvailableAt'])
                : null,
          },
        },
        { provide: Router, useValue: { url: '/atelier-nord/account/api-tokens', navigate } },
      ],
    });
    service = TestBed.inject(ReauthenticationService);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('returns the result of an operation that needs no reauthentication', async () => {
    await expect(service.run(() => Promise.resolve('created'))).resolves.toBe('created');

    expect(service.prompt()).toBeNull();
  });

  it('passes any other refusal through untouched', async () => {
    const forbidden: HttpErrorResponse = refusal(403, 'organization.access-denied');

    await expect(service.run(rejecting(forbidden))).rejects.toBe(forbidden);

    expect(service.prompt()).toBeNull();
  });

  it('asks for the password, confirms it, then repeats the operation once', async () => {
    const operation: Mock<() => Promise<string>> = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(required(['password']))
      .mockResolvedValueOnce('created');

    const result: Promise<string> = service.run(operation);
    await vi.waitFor(() => {
      expect(service.prompt()?.method).toBe('password');
    });
    await service.answer({ password: 'correct horse battery' });

    await expect(result).resolves.toBe('created');
    expect(reauthenticate).toHaveBeenCalledExactlyOnceWith({ password: 'correct horse battery' });
    expect(operation).toHaveBeenCalledTimes(2);
    expect(service.prompt()).toBeNull();
  });

  it('asks for the authenticator code when the account has two-step verification', async () => {
    void service.run(rejecting(required(['authenticator-app', 'password'])));

    await vi.waitFor(() => {
      expect(service.prompt()?.method).toBe('code');
    });
  });

  it('finds the refusal inside a wrapped error', async () => {
    void service.run(rejecting(new Error('Resource failed', { cause: required(['password']) })));

    await vi.waitFor(() => {
      expect(service.prompt()?.method).toBe('password');
    });
  });

  it('keeps the dialog open with the reason of a refused answer', async () => {
    reauthenticate
      .mockRejectedValueOnce(refusal(422, 'auth.password-incorrect', { remainingAttempts: 3 }))
      .mockRejectedValueOnce(refusal(429, 'auth.account-locked'));
    void service.run(rejecting(required(['password'])));
    await vi.waitFor(() => {
      expect(service.prompt()).not.toBeNull();
    });

    await service.answer({ password: 'wrong' });
    expect(service.prompt()).toEqual({
      method: 'password',
      pending: false,
      failure: 'password-incorrect',
      remainingAttempts: 3,
      emailDelivery: null,
      resendAvailableAt: null,
      emailExpired: false,
      deliveryUncertain: false,
      ssoStage: 'start',
    });
    await service.answer({ password: 'wrong again' });
    expect(service.prompt()?.failure).toBe('locked');
  });

  it('switches to the code when the password is refused for a two-step account', async () => {
    reauthenticate.mockRejectedValueOnce(required(['authenticator-app']));
    void service.run(rejecting(required(['password'])));
    await vi.waitFor(() => {
      expect(service.prompt()).not.toBeNull();
    });

    await service.answer({ password: 'secret' });

    expect(service.prompt()).toEqual({
      method: 'code',
      pending: false,
      failure: null,
      remainingAttempts: null,
      emailDelivery: null,
      resendAvailableAt: null,
      emailExpired: false,
      deliveryUncertain: false,
      ssoStage: 'start',
    });
  });

  it('rejects without repeating the operation when the person cancels', async () => {
    const operation: Mock<() => Promise<string>> = vi
      .fn<() => Promise<string>>()
      .mockRejectedValue(required(['password']));
    const result: Promise<string> = service.run(operation);
    await vi.waitFor(() => {
      expect(service.prompt()).not.toBeNull();
    });

    service.cancel();

    await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
    expect(operation).toHaveBeenCalledOnce();
    expect(reauthenticate).not.toHaveBeenCalled();
  });

  it('lets operations refused at the same time wait for one confirmation', async () => {
    const first: Mock<() => Promise<string>> = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(required(['password']))
      .mockResolvedValueOnce('first');
    const second: Mock<() => Promise<string>> = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(required(['password']))
      .mockResolvedValueOnce('second');
    const results: Promise<string[]> = Promise.all([service.run(first), service.run(second)]);
    await vi.waitFor(() => {
      expect(service.prompt()).not.toBeNull();
    });
    await Promise.resolve();

    await service.answer({ password: 'correct horse battery' });

    await expect(results).resolves.toEqual(['first', 'second']);
    expect(reauthenticate).toHaveBeenCalledOnce();
  });

  /**
   * Function opened
   *
   * @description
   * Runs an operation refused once with the given methods and waits for the dialog.
   *
   * @param {readonly string[]} methods - `details.methods` of the refusal.
   * @returns {Promise<{ readonly result: Promise<string> }>} The operation's result, once the dialog
   * is open.
   */
  async function opened(methods: readonly string[]): Promise<{ readonly result: Promise<string> }> {
    const result: Promise<string> = service.run(
      vi
        .fn<() => Promise<string>>()
        .mockRejectedValueOnce(required(methods))
        .mockResolvedValue('ok'),
    );
    await vi.waitFor(() => {
      expect(service.prompt()).not.toBeNull();
    });
    return { result };
  }

  it('cancels every operation waiting for the same confirmation', async () => {
    const first: Promise<string> = service.run(rejecting(required(['password'])));
    const second: Promise<string> = service.run(rejecting(required(['password'])));
    await vi.waitFor(() => {
      expect(service.prompt()).not.toBeNull();
    });
    await Promise.resolve();

    service.cancel();

    await expect(first).rejects.toBeInstanceOf(ReauthenticationCancelledError);
    await expect(second).rejects.toBeInstanceOf(ReauthenticationCancelledError);
    expect(service.prompt()).toBeNull();
  });

  it('switches to the password when the code is refused for an account without an app', async () => {
    reauthenticate.mockRejectedValueOnce(refusal(409, 'auth.two-step-not-enabled'));
    void (await opened(['authenticator-app'])).result.catch(() => undefined);

    await service.answer({ code: '123456' });

    expect(service.prompt()).toEqual({
      method: 'password',
      pending: false,
      failure: null,
      remainingAttempts: null,
      emailDelivery: null,
      resendAvailableAt: null,
      emailExpired: false,
      deliveryUncertain: false,
      ssoStage: 'start',
    });
  });

  it('shows the attempts left after a wrong code, then the two-step lockout', async () => {
    reauthenticate
      .mockRejectedValueOnce(refusal(422, 'auth.two-step-code-invalid', { remainingAttempts: 1 }))
      .mockRejectedValueOnce(refusal(429, 'auth.two-step-locked'));
    void (await opened(['authenticator-app'])).result.catch(() => undefined);

    await service.answer({ code: '000000' });
    expect(service.prompt()).toEqual({
      method: 'code',
      pending: false,
      failure: 'code-incorrect',
      remainingAttempts: 1,
      emailDelivery: null,
      resendAvailableAt: null,
      emailExpired: false,
      deliveryUncertain: false,
      ssoStage: 'start',
    });
    await service.answer({ code: '111111' });
    expect(service.prompt()?.failure).toBe('locked');
  });

  it('ignores a cancel while the answer is being checked', async () => {
    let confirm: () => void = (): void => undefined;
    reauthenticate.mockReturnValueOnce(
      new Promise<void>((resolve: () => void): void => {
        confirm = resolve;
      }),
    );
    const result: Promise<string> = (await opened(['password'])).result;

    const answered: Promise<void> = service.answer({ password: 'correct horse battery' });
    service.cancel();
    expect(service.prompt()?.pending).toBe(true);
    confirm();
    await answered;

    await expect(result).resolves.toBe('ok');
  });

  it('passes a second refusal of the repeated operation through without asking again', async () => {
    const again: HttpErrorResponse = required(['password']);
    const operation: Mock<() => Promise<string>> = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(required(['password']))
      .mockRejectedValueOnce(again);
    const result: Promise<string> = service.run(operation);
    await vi.waitFor(() => {
      expect(service.prompt()).not.toBeNull();
    });

    await service.answer({ password: 'correct horse battery' });

    await expect(result).rejects.toBe(again);
    expect(operation).toHaveBeenCalledTimes(2);
    expect(reauthenticate).toHaveBeenCalledOnce();
    expect(service.prompt()).toBeNull();
  });

  it('sends an ended session to sign-in and cancels the waiting operation', async () => {
    reauthenticate.mockRejectedValueOnce(refusal(401, 'auth.session-expired'));
    const result: Promise<string> = (await opened(['password'])).result;

    await service.answer({ password: 'correct horse battery' });

    await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
    expect(service.prompt()).toBeNull();
    expect(navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { next: '/atelier-nord/account/api-tokens' },
    });
  });

  it('lets a passwordless account request an email code before confirming', async () => {
    const result: Promise<string> = (await opened(['email-code'])).result;
    expect(service.prompt()?.method).toBe('email-code');
    expect(requestEmailCode).not.toHaveBeenCalled();

    await service.requestEmailCode();

    expect(requestEmailCode).toHaveBeenCalledOnce();
    expect(service.prompt()?.emailDelivery).toEqual(delivery);
    expect(service.prompt()?.resendAvailableAt).toBe(delivery.resendAvailableAt);
    expect(reauthenticate).not.toHaveBeenCalled();

    await service.answer({ emailCode: '182638' });

    await expect(result).resolves.toBe('ok');
    expect(reauthenticate).toHaveBeenCalledExactlyOnceWith({ emailCode: '182638' });
  });

  it('sends both codes for a passwordless account with two-step verification', async () => {
    const result: Promise<string> = (await opened(['email-code-and-authenticator-app'])).result;
    expect(service.prompt()?.method).toBe('email-code-and-authenticator-app');

    await service.requestEmailCode();
    const answer: ReauthenticationAnswer = { emailCode: '182638', code: '675265' };
    await service.answer(answer);

    await expect(result).resolves.toBe('ok');
    expect(reauthenticate).toHaveBeenCalledExactlyOnceWith(answer);
  });

  it('keeps the receipt after an expired code and clears the error after resending', async () => {
    const result: Promise<string> = (await opened(['email-code'])).result;
    reauthenticate.mockRejectedValueOnce(refusal(422, 'auth.code-expired'));
    const replacement: ReauthenticationEmailDelivery = {
      ...delivery,
      expiresAt: Date.parse('2026-11-09T13:32:00Z'),
      resendAvailableAt: Date.parse('2026-11-09T13:23:00Z'),
    };
    requestEmailCode.mockResolvedValueOnce(delivery).mockResolvedValueOnce(replacement);
    await service.requestEmailCode();

    await service.answer({ emailCode: '182638' });

    expect(service.prompt()?.failure).toBe('email-code-expired');
    expect(service.prompt()?.emailDelivery).toEqual(delivery);

    await service.requestEmailCode();

    expect(service.prompt()?.failure).toBeNull();
    expect(service.prompt()?.emailDelivery).toEqual(replacement);
    service.cancel();
    await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
  });

  it('keeps the challenge open when Identity throttles an email code request', async () => {
    const result: Promise<string> = (await opened(['email-code'])).result;
    requestEmailCode.mockRejectedValueOnce(refusal(429, 'auth.code-throttled'));

    await service.requestEmailCode();

    expect(service.prompt()?.failure).toBe('email-code-throttled');
    expect(service.prompt()?.emailDelivery).toBeNull();
    expect(reauthenticate).not.toHaveBeenCalled();
    service.cancel();
    await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
  });

  it.each([
    ['no answer', new HttpErrorResponse({ status: 0 })],
    ['a timeout', refusal(408, 'request.timeout')],
    ['a server failure', refusal(503, 'service.unavailable')],
    ['an error that is no HTTP answer', new Error('lost')],
  ])(
    'tells that a code may have been sent when the request ends with %s',
    async (_label: string, error: unknown) => {
      const result: Promise<string> = (await opened(['email-code'])).result;
      await service.requestEmailCode();
      requestEmailCode.mockRejectedValueOnce(error);

      await service.requestEmailCode();

      expect(service.prompt()?.failure).toBe('email-code-unconfirmed');
      expect(service.prompt()?.pending).toBe(false);
      expect(service.prompt()?.emailDelivery).toEqual(delivery);
      service.cancel();
      await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
    },
  );

  it('lets a possibly delivered code be submitted when the first request got no answer', async () => {
    const result: Promise<string> = (await opened(['email-code'])).result;
    requestEmailCode.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));

    await service.requestEmailCode();

    expect(service.prompt()?.failure).toBe('email-code-unconfirmed');
    expect(service.prompt()?.emailDelivery).toBeNull();
    expect(service.prompt()?.deliveryUncertain).toBe(true);

    requestEmailCode.mockRejectedValueOnce(refusal(429, 'auth.code-throttled'));
    await service.requestEmailCode();
    expect(service.prompt()?.failure).toBe('email-code-throttled');
    expect(service.prompt()?.deliveryUncertain).toBe(true);

    await service.answer({ emailCode: '182638' });

    await expect(result).resolves.toBe('ok');
    expect(reauthenticate).toHaveBeenCalledExactlyOnceWith({ emailCode: '182638' });
  });

  it('forgets the expiry of the previous code when a resend got no answer, until a receipt arrives', async () => {
    const result: Promise<string> = (await opened(['email-code'])).result;
    await service.requestEmailCode();
    reauthenticate.mockRejectedValueOnce(refusal(422, 'auth.code-expired'));
    await service.answer({ emailCode: '182638' });
    expect(service.prompt()?.emailExpired).toBe(true);
    requestEmailCode.mockRejectedValueOnce(refusal(503, 'service.unavailable'));

    await service.requestEmailCode();

    expect(service.prompt()?.failure).toBe('email-code-unconfirmed');
    expect(service.prompt()?.emailExpired).toBe(false);
    expect(service.prompt()?.deliveryUncertain).toBe(true);

    await service.requestEmailCode();

    expect(service.prompt()?.failure).toBeNull();
    expect(service.prompt()?.deliveryUncertain).toBe(false);
    service.cancel();
    await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
  });

  it('keeps the plain failure when Identity answered a refusal that sent no code', async () => {
    const result: Promise<string> = (await opened(['email-code'])).result;
    requestEmailCode.mockRejectedValueOnce(refusal(403, 'organization.access-denied'));

    await service.requestEmailCode();

    expect(service.prompt()?.failure).toBe('unavailable');
    service.cancel();
    await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
  });

  it('takes the wait of a throttled email code request from the problem', async () => {
    const result: Promise<string> = (await opened(['email-code'])).result;
    requestEmailCode.mockRejectedValueOnce(
      refusal(429, 'auth.code-throttled', { resendAvailableAt: '2026-11-09T13:07:30Z' }),
    );

    await service.requestEmailCode();

    expect(service.prompt()?.failure).toBe('email-code-throttled');
    expect(service.prompt()?.resendAvailableAt).toBe(Date.parse('2026-11-09T13:07:30Z'));
    service.cancel();
    await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
  });

  it('shows a throttling of unknown wait when the receipt wait elapsed and none is given', async () => {
    const result: Promise<string> = (await opened(['email-code'])).result;
    await service.requestEmailCode();
    expect(service.prompt()?.resendAvailableAt).toBe(delivery.resendAvailableAt);
    expect(delivery.resendAvailableAt).toBeLessThan(Date.now());
    requestEmailCode.mockRejectedValueOnce(refusal(429, 'auth.code-throttled'));

    await service.requestEmailCode();

    expect(service.prompt()?.failure).toBe('email-code-throttled');
    expect(service.prompt()?.resendAvailableAt).toBeNull();
    expect(service.prompt()?.emailDelivery).toEqual(delivery);
    service.cancel();
    await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
  });

  it('keeps a known wait that still lies ahead when a throttled request gives none', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-09T13:00:00Z'));
    try {
      const result: Promise<string> = (await opened(['email-code'])).result;
      await service.requestEmailCode();
      requestEmailCode.mockRejectedValueOnce(refusal(429, 'auth.code-throttled'));

      await service.requestEmailCode();

      expect(service.prompt()?.failure).toBe('email-code-throttled');
      expect(service.prompt()?.resendAvailableAt).toBe(delivery.resendAvailableAt);
      service.cancel();
      await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
    } finally {
      vi.useRealTimers();
    }
  });

  it('remembers that the code expired through a throttled resend, until a new receipt', async () => {
    const result: Promise<string> = (await opened(['email-code'])).result;
    await service.requestEmailCode();
    expect(service.prompt()?.emailExpired).toBe(false);
    reauthenticate.mockRejectedValueOnce(refusal(422, 'auth.code-expired'));

    await service.answer({ emailCode: '182638' });
    expect(service.prompt()?.emailExpired).toBe(true);
    requestEmailCode.mockRejectedValueOnce(
      refusal(429, 'auth.code-throttled', { resendAvailableAt: '2026-11-09T13:07:30Z' }),
    );
    await service.requestEmailCode();

    expect(service.prompt()?.failure).toBe('email-code-throttled');
    expect(service.prompt()?.emailExpired).toBe(true);

    await service.requestEmailCode();

    expect(service.prompt()?.failure).toBeNull();
    expect(service.prompt()?.emailExpired).toBe(false);
    service.cancel();
    await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
  });
  it('forgets the wait when Identity changes the method', async () => {
    const result: Promise<string> = (await opened(['email-code'])).result;
    await service.requestEmailCode();
    reauthenticate.mockRejectedValueOnce(required(['password']));

    await service.answer({ emailCode: '182638' });

    expect(service.prompt()?.method).toBe('password');
    expect(service.prompt()?.resendAvailableAt).toBeNull();
    expect(service.prompt()?.emailExpired).toBe(false);
    service.cancel();
    await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
  });

  it('waits for the first email code request when another click arrives', async () => {
    const result: Promise<string> = (await opened(['email-code'])).result;
    let respond: (receipt: ReauthenticationEmailDelivery) => void = (): void => undefined;
    requestEmailCode.mockReturnValueOnce(
      new Promise<ReauthenticationEmailDelivery>(
        (resolve: (receipt: ReauthenticationEmailDelivery) => void): void => {
          respond = resolve;
        },
      ),
    );

    const request: Promise<void> = service.requestEmailCode();
    await service.requestEmailCode();

    expect(service.prompt()?.pending).toBe(true);
    expect(requestEmailCode).toHaveBeenCalledOnce();
    respond(delivery);
    await request;
    service.cancel();
    await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
  });

  describe('with the company SSO', () => {
    /**
     * Function askedFor
     *
     * @description
     * Runs an operation refused once for the company SSO, then answering `saved`, and waits for
     * the dialog.
     *
     * @param {string} method - `sso` or `sso-and-authenticator-app`.
     * @returns {Promise<Asked>}
     * The operation and its result, once the dialog is open.
     */
    async function askedFor(method: string): Promise<Asked> {
      const operation: Mock<() => Promise<string>> = vi
        .fn<() => Promise<string>>()
        .mockRejectedValueOnce(required([method]))
        .mockResolvedValue('saved');
      const result: Promise<string> = service.run(operation);
      void result.catch(() => undefined);
      await vi.waitFor(() => {
        expect(service.prompt()?.method).toBe(method);
      });
      return { result, operation };
    }

    it.each([['sso'], ['sso-and-authenticator-app']])(
      'asks for the confirmation at the company SSO for %s',
      async (method: string) => {
        await askedFor(method);

        expect(service.prompt()?.ssoStage).toBe('start');
      },
    );

    it('opens the window within the click, starts the flow, then waits with cancel allowed', async () => {
      await askedFor('sso');

      const started: Promise<void> = service.continueWithSso();
      expect(open).toHaveBeenCalledOnce();
      expect(service.prompt()?.pending).toBe(true);
      await started;

      expect(open.mock.invocationCallOrder[0]).toBeLessThan(
        startSso.mock.invocationCallOrder[0] ?? 0,
      );
      expect(popup.navigate).toHaveBeenCalledExactlyOnceWith(
        'https://sso.ateliernord.example/saml/sso',
      );
      expect(popup.begin).toHaveBeenCalledOnce();
      expect(popup.begin.mock.invocationCallOrder[0]).toBeLessThan(
        startSso.mock.invocationCallOrder[0] ?? 0,
      );
      expect(service.prompt()).toMatchObject({
        pending: false,
        ssoStage: 'waiting',
        failure: null,
      });
      expect(finishSso).not.toHaveBeenCalled();
    });

    it('asks to allow pop-ups when the browser blocks the window, and lets the person retry', async () => {
      open.mockReturnValueOnce(null);
      await askedFor('sso');

      await service.continueWithSso();

      expect(startSso).not.toHaveBeenCalled();
      expect(service.prompt()).toMatchObject({
        pending: false,
        failure: 'sso-popup-blocked',
        ssoStage: 'start',
      });

      await service.continueWithSso();

      expect(startSso).toHaveBeenCalledOnce();
      expect(service.prompt()).toMatchObject({ ssoStage: 'waiting', failure: null });
    });

    it('keeps waiting for the return whatever the window looks like, then finishes', async () => {
      vi.useFakeTimers();
      try {
        const { result }: Asked = await askedFor('sso');
        await service.continueWithSso();

        vi.advanceTimersByTime(9 * 60 * 1000);
        expect(service.prompt()).toMatchObject({
          pending: false,
          ssoStage: 'waiting',
          failure: null,
        });

        popup.returned();

        await expect(result).resolves.toBe('saved');
        expect(finishSso).toHaveBeenCalledExactlyOnceWith(null);
      } finally {
        vi.useRealTimers();
      }
    });

    it('gives up the wait after the 10-minute flow lifetime as expired, then lets the person start again', async () => {
      vi.useFakeTimers();
      try {
        const { operation }: Asked = await askedFor('sso');
        await service.continueWithSso();

        vi.advanceTimersByTime(10 * 60 * 1000 - 1);
        expect(service.prompt()?.ssoStage).toBe('waiting');
        vi.advanceTimersByTime(1);

        expect(service.prompt()).toMatchObject({
          pending: false,
          failure: 'sso-expired',
          ssoStage: 'start',
        });
        expect(popup.close).toHaveBeenCalledOnce();
        expect(operation).toHaveBeenCalledOnce();
        popup.returned();
        expect(finishSso).not.toHaveBeenCalled();

        popup = fakePopup();
        await service.continueWithSso();
        expect(startSso).toHaveBeenCalledTimes(2);
        expect(service.prompt()?.ssoStage).toBe('waiting');
      } finally {
        vi.useRealTimers();
      }
    });
    it('closes the window when the person cancels while it is open', async () => {
      const { result }: Asked = await askedFor('sso');
      await service.continueWithSso();

      service.cancel();

      expect(popup.close).toHaveBeenCalledOnce();
      await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
      expect(service.prompt()).toBeNull();
    });

    it('finishes sso once the provider returned, then repeats the operation once', async () => {
      const { result, operation }: Asked = await askedFor('sso');
      await service.continueWithSso();

      popup.returned();

      await expect(result).resolves.toBe('saved');
      expect(popup.close).toHaveBeenCalledOnce();
      expect(finishSso).toHaveBeenCalledExactlyOnceWith(null);
      expect(operation).toHaveBeenCalledTimes(2);
      expect(service.prompt()).toBeNull();
    });

    it('opens the window again only on request, as a new attempt that drops the earlier one', async () => {
      const { result }: Asked = await askedFor('sso');
      await service.continueWithSso();
      const first: FakePopup = popup;
      popup = fakePopup();

      await service.reopenSso();

      expect(first.close).toHaveBeenCalledOnce();
      expect(open).toHaveBeenCalledTimes(2);
      expect(startSso).toHaveBeenCalledTimes(2);
      expect(popup.navigate).toHaveBeenCalledOnce();
      expect(service.prompt()).toMatchObject({ ssoStage: 'waiting', failure: null });

      first.returned();
      expect(finishSso).not.toHaveBeenCalled();

      popup.returned();
      await expect(result).resolves.toBe('saved');
      expect(finishSso).toHaveBeenCalledOnce();
    });

    it('steps aside when another window starts an attempt, never finishing, then starts again here', async () => {
      const { result }: Asked = await askedFor('sso');
      await service.continueWithSso();
      const first: FakePopup = popup;

      first.superseded();

      expect(first.close).toHaveBeenCalledOnce();
      expect(service.prompt()).toMatchObject({
        pending: false,
        failure: null,
        ssoStage: 'superseded',
      });
      first.returned();
      expect(finishSso).not.toHaveBeenCalled();

      popup = fakePopup();
      await service.continueWithSso();
      expect(startSso).toHaveBeenCalledTimes(2);
      expect(service.prompt()?.ssoStage).toBe('waiting');

      popup.returned();
      await expect(result).resolves.toBe('saved');
      expect(finishSso).toHaveBeenCalledOnce();
    });

    it('steps aside while its start is still running, and ignores the late answer', async () => {
      let answer: (url: string) => void = (): void => undefined;
      startSso.mockReturnValueOnce(
        new Promise<string>((resolve: (url: string) => void): void => {
          answer = resolve;
        }),
      );
      await askedFor('sso');
      const started: Promise<void> = service.continueWithSso();
      await begun(popup);

      popup.superseded();
      answer('https://sso.ateliernord.example/saml/sso');
      await started;

      expect(popup.navigate).not.toHaveBeenCalled();
      expect(service.prompt()).toMatchObject({ pending: false, ssoStage: 'superseded' });
    });

    describe('when an earlier start answers late', () => {
      let fail: (error: unknown) => void;

      beforeEach(() => {
        fail = (): void => undefined;
        startSso.mockReturnValueOnce(
          new Promise<string>(
            (_resolve: (url: string) => void, reject: (error: unknown) => void) => {
              fail = reject;
            },
          ),
        );
      });

      it('drops a failure that arrives after the attempt was superseded', async () => {
        await askedFor('sso');
        const started: Promise<void> = service.continueWithSso();
        const first: FakePopup = popup;
        await begun(first);
        first.superseded();

        fail(refusal(422, 'auth.sso-reauthentication-failed'));
        await started;

        expect(first.close).toHaveBeenCalledOnce();
        expect(service.prompt()).toMatchObject({
          pending: false,
          failure: null,
          ssoStage: 'superseded',
        });
      });

      it('drops a failure that arrives after a retry, which starts once it settled', async () => {
        await askedFor('sso');
        const started: Promise<void> = service.continueWithSso();
        await begun(popup);
        popup.superseded();
        popup = fakePopup();
        const retried: Promise<void> = service.continueWithSso();
        await Promise.resolve();
        expect(popup.begin).not.toHaveBeenCalled();

        fail(refusal(503, 'upstream.unavailable'));
        await Promise.all([started, retried]);

        expect(popup.close).not.toHaveBeenCalled();
        expect(service.prompt()).toMatchObject({
          pending: false,
          failure: null,
          ssoStage: 'waiting',
        });
      });

      it('drops a failure that arrives after the person cancelled', async () => {
        const { result }: Asked = await askedFor('sso');
        const started: Promise<void> = service.continueWithSso();
        await begun(popup);
        popup.superseded();
        service.cancel();
        await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);

        fail(refusal(422, 'auth.sso-reauthentication-failed'));
        await started;

        expect(service.prompt()).toBeNull();
      });

      it('drops a late 401 after a retry, without sending the person to sign-in', async () => {
        const { result }: Asked = await askedFor('sso');
        const started: Promise<void> = service.continueWithSso();
        await begun(popup);
        popup.superseded();
        popup = fakePopup();
        const retried: Promise<void> = service.continueWithSso();

        fail(refusal(401, 'auth.session-expired'));
        await Promise.all([started, retried]);

        expect(navigate).not.toHaveBeenCalled();
        expect(popup.close).not.toHaveBeenCalled();
        expect(service.prompt()?.ssoStage).toBe('waiting');
        popup.returned();
        await expect(result).resolves.toBe('saved');
      });
    });

    it('lets the person cancel once another window took over the confirmation', async () => {
      const { result }: Asked = await askedFor('sso-and-authenticator-app');
      await service.continueWithSso();
      popup.superseded();

      service.cancel();

      await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
      expect(service.prompt()).toBeNull();
      expect(finishSso).not.toHaveBeenCalled();
    });

    it('steps aside when another attempt starts while the code is asked, its receipt being cleared', async () => {
      await askedFor('sso-and-authenticator-app');
      await service.continueWithSso();
      popup.returned();

      popup.superseded();

      expect(popup.close).toHaveBeenCalledOnce();
      expect(service.prompt()?.ssoStage).toBe('superseded');
      await service.confirmSsoCode('675265');
      expect(finishSso).not.toHaveBeenCalled();
    });

    it('ignores another attempt once its own is over', async () => {
      await askedFor('sso');
      await service.continueWithSso();
      service.cancel();

      popup.superseded();

      expect(service.prompt()).toBeNull();
    });

    it('opens nothing again unless a confirmation waits', async () => {
      await askedFor('sso');

      await service.reopenSso();

      expect(open).not.toHaveBeenCalled();
    });

    it('ignores a return when no confirmation waits for it', async () => {
      vi.useFakeTimers();
      finishSso.mockRejectedValueOnce(refusal(422, 'auth.sso-reauthentication-expired'));
      await askedFor('sso-and-authenticator-app');
      await service.continueWithSso();

      popup.returned();
      popup.returned();
      expect(service.prompt()?.ssoStage).toBe('returned');

      vi.advanceTimersByTime(2 * 60 * 1000);
      await service.confirmSsoCode('675265');
      popup.returned();

      expect(finishSso).toHaveBeenCalledOnce();
      expect(service.prompt()).toMatchObject({ ssoStage: 'start', failure: 'sso-expired' });
    });

    it('finishes once when the return is signalled twice', async () => {
      const { result }: Asked = await askedFor('sso');
      await service.continueWithSso();

      popup.returned();
      popup.returned();

      await expect(result).resolves.toBe('saved');
      expect(finishSso).toHaveBeenCalledOnce();
    });
    describe('when two tabs start within the same moment', () => {
      /**
       * Function otherTab
       *
       * @description
       * The service of another tab of this browser, sharing its lock manager, whose dialog asks
       * for the company SSO.
       *
       * @returns {Promise<ReauthenticationService>} The service, once its dialog is open.
       */
      async function otherTab(): Promise<ReauthenticationService> {
        const tab: ReauthenticationService = createEnvironmentInjector(
          [ReauthenticationService],
          TestBed.inject(EnvironmentInjector),
        ).get(ReauthenticationService);
        void tab.run(rejecting(required(['sso']))).catch(() => undefined);
        await vi.waitFor(() => {
          expect(tab.prompt()?.method).toBe('sso');
        });
        return tab;
      }

      it('announces and sends the second start only once the first one settled', async () => {
        let answerFirst: (url: string) => void = (): void => undefined;
        startSso.mockReturnValueOnce(
          new Promise<string>((resolve: (url: string) => void): void => {
            answerFirst = resolve;
          }),
        );
        await askedFor('sso');
        const first: FakePopup = popup;
        const firstStarted: Promise<void> = service.continueWithSso();
        await begun(first);
        const tab: ReauthenticationService = await otherTab();
        popup = fakePopup();
        const second: FakePopup = popup;

        const secondStarted: Promise<void> = tab.continueWithSso();
        await vi.waitFor(() => {
          expect(lockRequest).toHaveBeenCalledTimes(2);
        });
        await Promise.resolve();

        expect(tab.prompt()?.pending).toBe(true);
        expect(second.begin).not.toHaveBeenCalled();
        expect(startSso).toHaveBeenCalledOnce();

        answerFirst('https://sso.ateliernord.example/saml/sso?first');
        await Promise.all([firstStarted, secondStarted]);

        expect(startSso).toHaveBeenCalledTimes(2);
        expect(first.navigate.mock.invocationCallOrder[0]).toBeLessThan(
          second.begin.mock.invocationCallOrder[0] ?? 0,
        );
        expect(second.begin.mock.invocationCallOrder[0]).toBeLessThan(
          startSso.mock.invocationCallOrder[1] ?? 0,
        );
        expect(tab.prompt()?.ssoStage).toBe('waiting');
        expect(lockRequest.mock.calls.map((call) => call[1].mode)).toEqual([
          'exclusive',
          'exclusive',
        ]);
      });

      it('lets the second tab start once the first start was refused', async () => {
        let failFirst: (error: unknown) => void = (): void => undefined;
        startSso.mockReturnValueOnce(
          new Promise<string>(
            (_resolve: (url: string) => void, reject: (error: unknown) => void): void => {
              failFirst = reject;
            },
          ),
        );
        await askedFor('sso');
        const firstStarted: Promise<void> = service.continueWithSso();
        await begun(popup);
        const tab: ReauthenticationService = await otherTab();
        popup = fakePopup();

        const secondStarted: Promise<void> = tab.continueWithSso();
        failFirst(refusal(503, 'upstream.unavailable'));
        await Promise.all([firstStarted, secondStarted]);

        expect(service.prompt()).toMatchObject({ failure: 'unavailable', ssoStage: 'start' });
        expect(popup.begin).toHaveBeenCalledOnce();
        expect(tab.prompt()).toMatchObject({ failure: null, ssoStage: 'waiting' });
      });
    });

    describe('when a finish succeeds once its attempt is no longer current', () => {
      let succeed: () => void;

      beforeEach(() => {
        succeed = (): void => undefined;
        finishSso.mockReturnValueOnce(
          new Promise<void>((resolve: () => void): void => {
            succeed = resolve;
          }),
        );
      });

      it('drops it after a supersede, leaving the dialog superseded', async () => {
        const { result, operation }: Asked = await askedFor('sso');
        await service.continueWithSso();
        popup.returned();
        popup.superseded();

        succeed();
        await Promise.resolve();
        await Promise.resolve();

        expect(service.prompt()).toMatchObject({ pending: false, ssoStage: 'superseded' });
        expect(operation).toHaveBeenCalledOnce();
        service.cancel();
        await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
      });

      it('drops it after a cancel, leaving a new confirmation untouched', async () => {
        const first: Asked = await askedFor('sso');
        await service.continueWithSso();
        popup.returned();
        popup.superseded();
        service.cancel();
        await expect(first.result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
        const second: Asked = await askedFor('sso');
        popup = fakePopup();
        await service.continueWithSso();

        succeed();
        await Promise.resolve();
        await Promise.resolve();

        expect(popup.close).not.toHaveBeenCalled();
        expect(service.prompt()).toMatchObject({ pending: false, ssoStage: 'waiting' });
        expect(second.operation).toHaveBeenCalledOnce();

        popup.returned();
        await expect(second.result).resolves.toBe('saved');
        expect(second.operation).toHaveBeenCalledTimes(2);
      });

      it('drops it after a new attempt started, leaving its window open and waiting', async () => {
        const { result, operation }: Asked = await askedFor('sso');
        await service.continueWithSso();
        popup.returned();
        popup.superseded();
        popup = fakePopup();
        await service.continueWithSso();

        succeed();
        await Promise.resolve();
        await Promise.resolve();

        expect(popup.close).not.toHaveBeenCalled();
        expect(service.prompt()).toMatchObject({ pending: false, ssoStage: 'waiting' });
        expect(operation).toHaveBeenCalledOnce();

        popup.returned();
        await expect(result).resolves.toBe('saved');
        expect(finishSso).toHaveBeenCalledTimes(2);
      });
    });

    describe('when a start reaches identity-service after a newer one', () => {
      const superseded: HttpErrorResponse = refusal(409, 'auth.sso-reauthentication-superseded');

      it('sends the attempt sequence the attempt took under the lock', async () => {
        await askedFor('sso');

        await service.continueWithSso();

        expect(startSso).toHaveBeenCalledExactlyOnceWith(expect.any(AbortSignal), FIRST_SEQUENCE);
      });

      it('reads the refusal as superseded, closes the window and starts again here', async () => {
        startSso.mockRejectedValueOnce(superseded);
        const { result }: Asked = await askedFor('sso');

        await service.continueWithSso();

        expect(popup.close).toHaveBeenCalledOnce();
        expect(popup.navigate).not.toHaveBeenCalled();
        expect(service.prompt()).toMatchObject({
          pending: false,
          failure: null,
          ssoStage: 'superseded',
        });

        popup = fakePopup(FIRST_SEQUENCE + 1);
        await service.continueWithSso();
        expect(startSso).toHaveBeenLastCalledWith(expect.any(AbortSignal), FIRST_SEQUENCE + 1);
        expect(service.prompt()).toMatchObject({ ssoStage: 'waiting' });
        popup.returned();
        await expect(result).resolves.toBe('saved');
      });
    });

    describe('when the continuation page is opened directly while an attempt waits', () => {
      const noReceipt: HttpErrorResponse = refusal(422, 'auth.sso-reauthentication-expired');

      it('keeps the attempt waiting, since the finish found no receipt, then finishes on the real return', async () => {
        finishSso.mockRejectedValueOnce(noReceipt);
        const { result, operation }: Asked = await askedFor('sso');
        await service.continueWithSso();

        popup.returned();
        await vi.waitFor(() => {
          expect(finishSso).toHaveBeenCalledOnce();
        });
        await vi.waitFor(() => {
          expect(service.prompt()?.pending).toBe(false);
        });

        expect(service.prompt()).toMatchObject({ failure: 'sso-expired', ssoStage: 'waiting' });
        expect(popup.close).not.toHaveBeenCalled();
        expect(operation).toHaveBeenCalledOnce();

        popup.returned();
        expect(service.prompt()).toMatchObject({ failure: null, pending: true });

        await expect(result).resolves.toBe('saved');
        expect(finishSso).toHaveBeenCalledTimes(2);
        expect(popup.close).toHaveBeenCalledOnce();
      });

      it('offers a new attempt at once when the receipt expired while a page was suspended', async () => {
        finishSso.mockRejectedValueOnce(noReceipt);
        const { result, operation }: Asked = await askedFor('sso');
        await service.continueWithSso();
        const first: FakePopup = popup;

        popup.returned();
        await vi.waitFor(() => {
          expect(service.prompt()).toMatchObject({
            pending: false,
            failure: 'sso-expired',
            ssoStage: 'waiting',
          });
        });
        popup = fakePopup(FIRST_SEQUENCE + 1);
        await service.reopenSso();

        expect(first.close).toHaveBeenCalledOnce();
        expect(startSso).toHaveBeenLastCalledWith(expect.any(AbortSignal), FIRST_SEQUENCE + 1);
        expect(service.prompt()).toMatchObject({ failure: null, ssoStage: 'waiting' });
        popup.returned();
        await expect(result).resolves.toBe('saved');
        expect(operation).toHaveBeenCalledTimes(2);
      });

      it('finishes again when the real return arrives while the finish of the direct visit runs', async () => {
        let refuse: (error: unknown) => void = (): void => undefined;
        finishSso.mockReturnValueOnce(
          new Promise<void>((_resolve: () => void, reject: (error: unknown) => void): void => {
            refuse = reject;
          }),
        );
        const { result }: Asked = await askedFor('sso');
        await service.continueWithSso();

        popup.returned();
        popup.returned();
        refuse(noReceipt);

        await expect(result).resolves.toBe('saved');
        expect(finishSso).toHaveBeenCalledTimes(2);
      });

      it('asks for the code, then waits again when its finish found no receipt', async () => {
        finishSso.mockRejectedValueOnce(noReceipt);
        const { result }: Asked = await askedFor('sso-and-authenticator-app');
        await service.continueWithSso();
        popup.returned();

        await service.confirmSsoCode('675265');

        expect(service.prompt()).toMatchObject({
          pending: false,
          failure: 'sso-expired',
          ssoStage: 'waiting',
        });
        expect(popup.close).not.toHaveBeenCalled();

        popup.returned();
        expect(service.prompt()).toMatchObject({ failure: null, ssoStage: 'returned' });
        await service.confirmSsoCode('675265');
        await expect(result).resolves.toBe('saved');
      });

      it('finishes again with the same code when the real return came while the code was asked', async () => {
        finishSso.mockRejectedValueOnce(noReceipt);
        const { result }: Asked = await askedFor('sso-and-authenticator-app');
        await service.continueWithSso();
        popup.returned();
        expect(service.prompt()?.ssoStage).toBe('returned');

        popup.returned();
        await service.confirmSsoCode('675265');

        await expect(result).resolves.toBe('saved');
        expect(finishSso.mock.calls).toEqual([['675265'], ['675265']]);
      });

      it('finishes again with the same code when the real return came during its finish', async () => {
        let refuse: (error: unknown) => void = (): void => undefined;
        finishSso.mockReturnValueOnce(
          new Promise<void>((_resolve: () => void, reject: (error: unknown) => void): void => {
            refuse = reject;
          }),
        );
        const { result }: Asked = await askedFor('sso-and-authenticator-app');
        await service.continueWithSso();
        popup.returned();

        const confirmed: Promise<void> = service.confirmSsoCode('675265');
        expect(service.prompt()?.pending).toBe(true);
        popup.returned();
        refuse(noReceipt);
        await confirmed;

        await expect(result).resolves.toBe('saved');
        expect(finishSso.mock.calls).toEqual([['675265'], ['675265']]);
      });

      it('still ends the attempt as expired once the flow lifetime is over', async () => {
        vi.useFakeTimers();
        finishSso.mockRejectedValueOnce(noReceipt);
        await askedFor('sso-and-authenticator-app');
        await service.continueWithSso();
        vi.advanceTimersByTime(9 * 60 * 1000);
        popup.returned();
        vi.advanceTimersByTime(60 * 1000);

        await service.confirmSsoCode('675265');

        expect(service.prompt()).toMatchObject({ failure: 'sso-expired', ssoStage: 'start' });
        expect(popup.close).toHaveBeenCalledOnce();
      });
    });

    it('asks for the authenticator code after the return, then finishes with it', async () => {
      const { result, operation }: Asked = await askedFor('sso-and-authenticator-app');
      await service.continueWithSso();

      popup.returned();

      expect(service.prompt()).toMatchObject({ pending: false, ssoStage: 'returned' });
      expect(finishSso).not.toHaveBeenCalled();

      await service.confirmSsoCode('675265');

      await expect(result).resolves.toBe('saved');
      expect(finishSso).toHaveBeenCalledExactlyOnceWith('675265');
      expect(operation).toHaveBeenCalledTimes(2);
    });

    it('takes no code before the provider returned', async () => {
      await askedFor('sso-and-authenticator-app');
      await service.continueWithSso();

      await service.confirmSsoCode('675265');

      expect(finishSso).not.toHaveBeenCalled();
    });

    it.each<[string, HttpErrorResponse | Error, ReauthenticationFailure]>([
      ['an expired receipt', refusal(422, 'auth.sso-reauthentication-expired'), 'sso-expired'],
      ['a failed confirmation', refusal(422, 'auth.sso-reauthentication-failed'), 'sso-failed'],
      [
        'a wrong code',
        refusal(422, 'auth.two-step-code-invalid', { remainingAttempts: 2 }),
        'sso-code-incorrect',
      ],
      ['a lockout', refusal(429, 'auth.two-step-locked'), 'locked'],
      ['the same method again', required(['sso-and-authenticator-app']), 'sso-expired'],
      ['an account without two-step', refusal(409, 'auth.two-step-not-enabled'), 'sso-expired'],
      ['an unavailable gateway', refusal(503, 'upstream.unavailable'), 'unavailable'],
      ['no answer', new Error('offline'), 'unavailable'],
    ])(
      'asks to start again after a refused finish (%s), the receipt being spent',
      async (_case: string, error: HttpErrorResponse | Error, failure: ReauthenticationFailure) => {
        vi.useFakeTimers();
        finishSso.mockRejectedValueOnce(error);
        const { operation }: Asked = await askedFor('sso-and-authenticator-app');
        await service.continueWithSso();
        popup.returned();

        vi.advanceTimersByTime(2 * 60 * 1000);
        await service.confirmSsoCode('675265');

        expect(service.prompt()).toMatchObject({
          method: 'sso-and-authenticator-app',
          pending: false,
          failure,
          ssoStage: 'start',
        });
        expect(operation).toHaveBeenCalledOnce();
        expect(popup.close).toHaveBeenCalledOnce();

        popup = fakePopup();
        await service.continueWithSso();
        expect(startSso).toHaveBeenCalledTimes(2);
      },
    );

    it('cancels the waiting operation and opens sign-in when the finish finds the session ended', async () => {
      finishSso.mockRejectedValueOnce(refusal(401, 'auth.session-expired'));
      const { result }: Asked = await askedFor('sso');
      await service.continueWithSso();

      popup.returned();

      await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
      expect(navigate).toHaveBeenCalledWith(['/login'], {
        queryParams: { next: '/atelier-nord/account/api-tokens' },
      });
    });

    it('starts nothing for another method', async () => {
      await askedFor('password');

      await service.continueWithSso();

      expect(open).not.toHaveBeenCalled();
      expect(startSso).not.toHaveBeenCalled();
    });

    it('closes the window and keeps the dialog open with the reason when Identity refuses the start', async () => {
      startSso.mockRejectedValueOnce(refusal(422, 'auth.sso-reauthentication-failed'));
      await askedFor('sso');

      await service.continueWithSso();

      expect(popup.close).toHaveBeenCalledOnce();
      expect(popup.navigate).not.toHaveBeenCalled();
      expect(service.prompt()).toMatchObject({
        method: 'sso',
        pending: false,
        failure: 'sso-failed',
        ssoStage: 'start',
      });
    });

    it('asks for the new method when the account no longer confirms at the company SSO', async () => {
      startSso.mockRejectedValueOnce(required(['password']));
      await askedFor('sso');

      await service.continueWithSso();

      expect(service.prompt()).toMatchObject({ method: 'password', failure: null });
    });

    it('cancels the waiting operation and opens sign-in when the start finds the session ended', async () => {
      startSso.mockRejectedValueOnce(refusal(401, 'auth.session-expired'));
      const { result }: Asked = await askedFor('sso');

      await service.continueWithSso();

      await expect(result).rejects.toBeInstanceOf(ReauthenticationCancelledError);
      expect(popup.close).toHaveBeenCalledOnce();
    });
  });
});
