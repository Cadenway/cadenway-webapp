import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import type { DesktopRedemption } from '../../../models/desktop-handoff/desktop-handoff.interface';
import type { SignInOutcome } from '../../../models/session/session.interface';
import { SecurityKeyService } from '../../../services/security-key/security-key.service';
import { WriteOutcomeUnknownError } from '../../../services/session-lock/write-outcome-unknown.error';
import { AuthApi } from './auth-api.service';

/**
 * Constant user
 *
 * @description
 * Camille Martin's account as the gateway describes it.
 *
 * @type {Record<string, unknown>}
 */
const user: Record<string, unknown> = {
  id: '019a5f3c-8d2e-7c4a-9b1f-3e5d7a9c1b30',
  name: 'Camille Martin',
  email: 'camille.martin@ateliernord.fr',
  language: 'fr',
  displayName: null,
  jobTitle: null,
  timeZone: 'Europe/Paris',
  version: 2,
};

/**
 * Constant signedIn
 *
 * @description
 * A `200` sign-in body.
 *
 * @type {Record<string, unknown>}
 */
const signedIn: Record<string, unknown> = {
  user,
  session: { id: 'session-1', expiresAt: '2099-12-08T13:07:00Z' },
};

/**
 * Constant challenge
 *
 * @description
 * A `202` two-step challenge body.
 *
 * @type {Record<string, unknown>}
 */
const challenge: Record<string, unknown> = {
  token: 'fixture-challenge-token',
  expiresAt: '2099-12-08T13:07:00Z',
  email: 'camille.martin@ateliernord.fr',
  name: 'Camille Martin',
  primaryMethod: 'authenticator-app',
  methods: ['authenticator-app'],
  securityKeys: [],
  backupCodesRemaining: 7,
  lockedUntil: null,
};

/**
 * Function http
 *
 * @description
 * The HTTP testing controller of the current test bed.
 *
 * @returns {HttpTestingController} The controller.
 */
function http(): HttpTestingController {
  return TestBed.inject(HttpTestingController);
}

/**
 * Function settle
 *
 * @description
 * Lets the session lock run its operation before the request is expected.
 *
 * @returns {Promise<void>} Resolves after pending microtasks.
 */
async function settle(): Promise<void> {
  await new Promise<void>((resolve: () => void) => {
    setTimeout(resolve);
  });
}

/**
 * Function readBefore
 *
 * @description
 * Lets a sign-in step take the session lock, then answers its read of the session before the
 * step, signed out.
 *
 * @returns {Promise<void>} Resolves once the step itself may be expected.
 */
async function readBefore(): Promise<void> {
  await settle();
  http()
    .expectOne('/v1/me')
    .flush({ code: 'auth.unauthenticated' }, { status: 401, statusText: 'Unauthorized' });
  await settle();
}

describe('AuthApi', () => {
  const assert: Mock = vi.fn();

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: SecurityKeyService, useValue: { assert } },
      ],
    });
    vi.stubGlobal('navigator', {
      locks: {
        request: (_name: string, _options: LockOptions, run: () => Promise<void>): Promise<void> =>
          run(),
      },
    });
  });

  afterEach(() => {
    http().verify();
    vi.unstubAllGlobals();
    assert.mockReset();
    localStorage.clear();
  });

  it('reads a 202 password answer as a challenge and a 200 as a session', async () => {
    const api: AuthApi = TestBed.inject(AuthApi);

    const first: Promise<SignInOutcome> = api.signInWithPassword(
      'camille.martin@ateliernord.fr',
      'secret',
      true,
    );
    await readBefore();
    const request: TestRequest = http().expectOne('/v1/auth/sign-in');
    expect(request.request.body).toEqual({
      email: 'camille.martin@ateliernord.fr',
      password: 'secret',
      rememberMe: true,
    });
    request.flush(challenge, { status: 202, statusText: 'Accepted' });
    await expect(first).resolves.toMatchObject({
      kind: 'challenge',
      token: 'fixture-challenge-token',
    });

    const second: Promise<SignInOutcome> = api.signInWithPassword(
      'camille.martin@ateliernord.fr',
      'secret',
      false,
    );
    await readBefore();
    http().expectOne('/v1/auth/sign-in').flush(signedIn);
    await expect(second).resolves.toEqual({
      kind: 'signed-in',
      account: {
        id: '019a5f3c-8d2e-7c4a-9b1f-3e5d7a9c1b30',
        name: 'Camille Martin',
        email: 'camille.martin@ateliernord.fr',
      },
    });
  });

  it('lists the configured providers it knows, once each, in the gateway order', async () => {
    const providers: Promise<readonly string[]> = TestBed.inject(AuthApi).enabledProviders();
    http()
      .expectOne('/v1/auth/sign-in-providers')
      .flush({
        providers: [
          { provider: 'github' },
          { provider: 'okta' },
          { provider: 'google' },
          { provider: 'github' },
        ],
      });
    await expect(providers).resolves.toEqual(['github', 'google']);
  });

  it('cancels the read of the providers when its signal aborts', async () => {
    const controller: AbortController = new AbortController();
    const providers: Promise<readonly string[]> = TestBed.inject(AuthApi).enabledProviders(
      controller.signal,
    );
    const request: TestRequest = http().expectOne('/v1/auth/sign-in-providers');
    controller.abort(new Error('The read took too long.'));

    await expect(providers).rejects.toThrow('The read took too long.');
    expect(request.cancelled).toBe(true);
  });

  it('only offers GitHub when the sign-up discovery advertises it', async () => {
    const api: AuthApi = TestBed.inject(AuthApi);
    const available: Promise<readonly string[]> = api.enabledSignUpProviders();
    http()
      .expectOne('/v1/auth/sign-up/providers')
      .flush({
        providers: [{ provider: 'google' }, { provider: 'github' }, { provider: 'github' }],
      });
    await expect(available).resolves.toEqual(['github']);

    const unavailable: Promise<readonly string[]> = api.enabledSignUpProviders();
    http().expectOne('/v1/auth/sign-up/providers').flush({ providers: [] });
    await expect(unavailable).resolves.toEqual([]);
  });

  it('cancels sign-up discovery and propagates an unavailable response', async () => {
    const api: AuthApi = TestBed.inject(AuthApi);
    const controller: AbortController = new AbortController();
    const aborted: Promise<readonly string[]> = api.enabledSignUpProviders(controller.signal);
    const request: TestRequest = http().expectOne('/v1/auth/sign-up/providers');
    controller.abort(new Error('Cancelled'));
    await expect(aborted).rejects.toThrow('Cancelled');
    expect(request.cancelled).toBe(true);

    const unavailable: Promise<readonly string[]> = api.enabledSignUpProviders();
    http()
      .expectOne('/v1/auth/sign-up/providers')
      .flush({}, { status: 503, statusText: 'Unavailable' });
    await expect(unavailable).rejects.toBeDefined();
  });

  it('starts GitHub sign-up with accepted terms and rejects an unsafe destination', async () => {
    const api: AuthApi = TestBed.inject(AuthApi);
    const started: Promise<string> = api.startFederatedSignUp(true);
    const request: TestRequest = http().expectOne('/v1/auth/sign-up/federated/start');
    expect(request.request.body).toEqual({ provider: 'github', acceptTerms: true, language: 'en' });
    request.flush({ authorizationUrl: 'https://github.com/login/oauth/authorize?state=x' });
    await expect(started).resolves.toBe('https://github.com/login/oauth/authorize?state=x');

    const unsafe: Promise<string> = api.startFederatedSignUp(true);
    http()
      .expectOne('/v1/auth/sign-up/federated/start')
      .flush({ authorizationUrl: 'http://github.example/' });
    await expect(unsafe).rejects.toThrow();
  });

  it('sends the consent the form gave, a refusal included', async () => {
    const signUp: Promise<void> = TestBed.inject(AuthApi).signUp({
      name: 'Camille',
      email: 'c@a.fr',
      password: 'p',
      acceptTerms: false,
    });
    const request: TestRequest = http().expectOne('/v1/auth/sign-up');
    expect(request.request.body).toMatchObject({ acceptTerms: false });
    request.flush(
      { type: 'about:blank', title: 'Unprocessable', status: 422, code: 'auth.terms-not-accepted' },
      { status: 422, statusText: 'Unprocessable Entity' },
    );
    await expect(signUp).rejects.toBeDefined();
  });

  it('redeems the federated continuation with an empty body', async () => {
    const result: Promise<SignInOutcome> = TestBed.inject(AuthApi).finishFederatedSignIn();
    await readBefore();
    const request: TestRequest = http().expectOne('/v1/auth/sign-in/federated/finish');
    expect(request.request.body).toEqual({});
    request.flush(signedIn);
    await expect(result).resolves.toMatchObject({ kind: 'signed-in' });
  });

  it('redeems a desktop handoff code under the session lock and reads how it failed', async () => {
    const api: AuthApi = TestBed.inject(AuthApi);
    const verifier: string = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    const code: string = 'SPLxlOBeZQQYbYS6WxSbIA7xTd2RPa8mW0bCoQ-VbA0';

    const opened: Promise<DesktopRedemption> = api.redeemDesktopHandoff(code, verifier);
    await readBefore();
    const request: TestRequest = http().expectOne('/v1/auth/desktop/handoffs/redemption');
    expect(request.request.body).toEqual({ code, codeVerifier: verifier });
    request.flush(signedIn);
    await expect(opened).resolves.toMatchObject({
      kind: 'signed-in',
      account: { email: 'camille.martin@ateliernord.fr' },
    });

    const refused: Promise<DesktopRedemption> = api.redeemDesktopHandoff(code, verifier);
    await readBefore();
    http()
      .expectOne('/v1/auth/desktop/handoffs/redemption')
      .flush(
        { code: 'auth.desktop-handoff-refused' },
        { status: 422, statusText: 'Unprocessable Entity' },
      );
    await expect(refused).resolves.toEqual({ kind: 'refused' });

    const limited: Promise<DesktopRedemption> = api.redeemDesktopHandoff(code, verifier);
    await readBefore();
    http()
      .expectOne('/v1/auth/desktop/handoffs/redemption')
      .flush(
        { code: 'rate-limit.exceeded' },
        { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '3' } },
      );
    await expect(limited).resolves.toEqual({ kind: 'rate-limited', retryAfterMs: 3_000 });
  });

  it('refuses a provider destination that is not HTTPS', async () => {
    const api: AuthApi = TestBed.inject(AuthApi);

    const unsafe: Promise<string> = api.startFederatedSignIn('github', true);
    const request: TestRequest = http().expectOne('/v1/auth/sign-in/federated/start');
    expect(request.request.body).toEqual({ provider: 'github', rememberMe: true });
    request.flush({ authorizationUrl: 'http://github.example/authorize' });
    await expect(unsafe).rejects.toThrow();

    const saml: Promise<string> = api.startFederatedSignIn(
      { email: 'camille@ateliernord.fr' },
      false,
    );
    const samlRequest: TestRequest = http().expectOne('/v1/auth/sign-in/federated/start');
    expect(samlRequest.request.body).toEqual({
      provider: 'saml',
      email: 'camille@ateliernord.fr',
      rememberMe: false,
    });
    samlRequest.flush({ authorizationUrl: 'https://idp.ateliernord.fr/sso?state=x' });
    await expect(saml).resolves.toBe('https://idp.ateliernord.fr/sso?state=x');
  });

  it('answers a challenge only with a 200 session', async () => {
    const result: Promise<unknown> = TestBed.inject(AuthApi).answerWithAuthenticatorApp(
      'fixture-challenge-token',
      '123456',
      true,
    );
    await readBefore();
    const request: TestRequest = http().expectOne('/v1/auth/sign-in/challenge/authenticator-app');
    expect(request.request.body).toEqual({
      token: 'fixture-challenge-token',
      code: '123456',
      trustDevice: true,
    });
    request.flush(signedIn);
    await expect(result).resolves.toEqual({
      id: '019a5f3c-8d2e-7c4a-9b1f-3e5d7a9c1b30',
      name: 'Camille Martin',
      email: 'camille.martin@ateliernord.fr',
    });
  });

  it('runs the security key ceremony between the options and the answer', async () => {
    assert.mockResolvedValue({ id: 'key', rawId: 'key', type: 'public-key', response: {} });
    const result: Promise<unknown> = TestBed.inject(AuthApi).answerWithSecurityKey('token', false);
    http()
      .expectOne('/v1/auth/sign-in/challenge/security-key/options')
      .flush({ options: { challenge: 'abc' }, expiresAt: '2099-12-08T13:07:00Z' });
    await readBefore();
    expect(assert).toHaveBeenCalledWith({ challenge: 'abc' });
    const answer: TestRequest = http().expectOne('/v1/auth/sign-in/challenge/security-key');
    expect(answer.request.body).toMatchObject({ token: 'token', trustDevice: false });
    answer.flush(signedIn);
    await expect(result).resolves.toMatchObject({ name: 'Camille Martin' });
  });

  it('maps the sign-up, codes, reset and sign-out operations', async () => {
    const api: AuthApi = TestBed.inject(AuthApi);

    const signUp: Promise<void> = api.signUp({
      name: 'Camille',
      email: 'c@a.fr',
      password: 'p',
      acceptTerms: true,
    });
    const signUpRequest: TestRequest = http().expectOne('/v1/auth/sign-up');
    expect(signUpRequest.request.body).toEqual({
      name: 'Camille',
      email: 'c@a.fr',
      password: 'p',
      acceptTerms: true,
      language: 'en',
    });
    signUpRequest.flush({ email: 'c@a.fr', expiresAt: '', resendAvailableAt: '' });
    await expect(signUp).resolves.toBeUndefined();

    const verify: Promise<unknown> = api.verifySignUp('c@a.fr', '123456', 'p');
    await readBefore();
    http().expectOne('/v1/auth/sign-up/verification').flush(signedIn);
    await expect(verify).resolves.toMatchObject({ email: 'camille.martin@ateliernord.fr' });

    const link: Promise<unknown> = api.inspectPasswordReset('reset-token');
    const inspect: TestRequest = http().expectOne('/v1/auth/password-reset/inspection');
    expect(inspect.request.body).toEqual({ token: 'reset-token' });
    inspect.flush({ email: 'c@a.fr', expiresAt: '2099-01-01T00:00:00Z', sessionCount: 3 });
    await expect(link).resolves.toEqual({ email: 'c@a.fr', sessionCount: 3 });

    const methods: Promise<readonly string[]> = api.discoverSignInMethods('c@a.fr');
    http()
      .expectOne('/v1/auth/sign-in-methods')
      .flush({ methods: [{ type: 'password' }, { type: 'saml' }] });
    await expect(methods).resolves.toEqual(['password', 'saml']);

    const signOut: Promise<string | null> = api.signOut();
    await settle();
    http().expectNone('/v1/auth/sign-out');
    http().expectOne('/v1/me').flush(user);
    await settle();
    const out: TestRequest = http().expectOne('/v1/auth/sign-out');
    expect(out.request.body).toEqual({});
    out.flush(null, { status: 204, statusText: 'No Content' });
    await expect(signOut).resolves.toBe('019a5f3c-8d2e-7c4a-9b1f-3e5d7a9c1b30');
  });

  it('signs out without naming an account when the session read before it tells nothing', async () => {
    const api: AuthApi = TestBed.inject(AuthApi);

    const signOut: Promise<string | null> = api.signOut();
    await settle();
    http()
      .expectOne('/v1/me')
      .flush({ code: 'upstream.unavailable' }, { status: 503, statusText: 'Unavailable' });
    await settle();
    http().expectOne('/v1/auth/sign-out').flush(null, { status: 204, statusText: 'No Content' });

    await expect(signOut).resolves.toBeNull();
  });

  describe('in the French build', () => {
    beforeEach(() => {
      $localize.locale = 'fr';
    });

    afterEach(() => {
      $localize.locale = 'en';
    });

    it('signs up in French', async () => {
      const signUp: Promise<void> = TestBed.inject(AuthApi).signUp({
        name: 'Camille',
        email: 'c@a.fr',
        password: 'p',
        acceptTerms: true,
      });
      const request: TestRequest = http().expectOne('/v1/auth/sign-up');
      expect(request.request.body).toMatchObject({ acceptTerms: true, language: 'fr' });
      request.flush({ email: 'c@a.fr', expiresAt: '', resendAvailableAt: '' });
      await expect(signUp).resolves.toBeUndefined();
    });
  });

  describe('when the gateway never answers a sign-out', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('cancels it at the session lock bound and counts it done once the session reads closed', async () => {
      vi.useFakeTimers();
      const api: AuthApi = TestBed.inject(AuthApi);

      const signOut: Promise<string | null> = api.signOut();
      await vi.advanceTimersByTimeAsync(0);
      http().expectOne('/v1/me').flush(user);
      await vi.advanceTimersByTimeAsync(0);
      const out: TestRequest = http().expectOne('/v1/auth/sign-out');
      await vi.advanceTimersByTimeAsync(20_000);

      expect(out.cancelled).toBe(true);
      expect(localStorage.getItem('cadenway-session-uncertain')).not.toBeNull();
      http()
        .expectOne('/v1/me')
        .flush({ code: 'auth.session-expired' }, { status: 401, statusText: 'Unauthorized' });
      await expect(signOut).resolves.toBe('019a5f3c-8d2e-7c4a-9b1f-3e5d7a9c1b30');
      expect(localStorage.getItem('cadenway-session-uncertain')).not.toBeNull();
    });

    it('stays an unknown outcome while the session still reads', async () => {
      vi.useFakeTimers();
      const api: AuthApi = TestBed.inject(AuthApi);

      const signOut: Promise<unknown> = api.signOut().catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(0);
      http().expectOne('/v1/me').flush(user);
      await vi.advanceTimersByTimeAsync(0);
      http().expectOne('/v1/auth/sign-out');
      await vi.advanceTimersByTimeAsync(20_000);
      http().expectOne('/v1/me').flush(user);

      expect(await signOut).toBeInstanceOf(WriteOutcomeUnknownError);
    });

    it('bounds the session read that follows, and keeps the outcome unknown when it stalls', async () => {
      vi.useFakeTimers();
      const api: AuthApi = TestBed.inject(AuthApi);

      const signOut: Promise<unknown> = api.signOut().catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(0);
      http().expectOne('/v1/me').flush(user);
      await vi.advanceTimersByTimeAsync(0);
      http().expectOne('/v1/auth/sign-out');
      await vi.advanceTimersByTimeAsync(20_000);
      const read: TestRequest = http().expectOne('/v1/me');
      await vi.advanceTimersByTimeAsync(8_000);

      expect(read.cancelled).toBe(true);
      expect(await signOut).toBeInstanceOf(WriteOutcomeUnknownError);
      expect(localStorage.getItem('cadenway-session-uncertain')).not.toBeNull();
    });
  });

  describe('when the gateway never answers a sign-in step', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    /**
     * Function stallStep
     *
     * @description
     * Answers the read before the step with `before`, lets the step stall past the session lock's
     * bound, then answers the read after it with `after`.
     *
     * @param {string} path - The step's path.
     * @param {Record<string, unknown> | null} before - The account before, or null for none.
     * @param {Record<string, unknown> | null} after - The account after, or null for none.
     * @returns {Promise<void>} Resolves once both reads are answered.
     */
    async function stallStep(
      path: string,
      before: Record<string, unknown> | null,
      after: Record<string, unknown> | null,
    ): Promise<void> {
      const answer: (request: TestRequest, account: Record<string, unknown> | null) => void = (
        request: TestRequest,
        account: Record<string, unknown> | null,
      ): void => {
        if (account === null) {
          request.flush(
            { code: 'auth.unauthenticated' },
            { status: 401, statusText: 'Unauthorized' },
          );
        } else {
          request.flush(account);
        }
      };
      await vi.advanceTimersByTimeAsync(0);
      answer(http().expectOne('/v1/me'), before);
      await vi.advanceTimersByTimeAsync(0);
      const step: TestRequest = http().expectOne(path);
      await vi.advanceTimersByTimeAsync(20_000);
      expect(step.cancelled).toBe(true);
      answer(http().expectOne('/v1/me'), after);
      await vi.advanceTimersByTimeAsync(0);
    }

    it('opens the session it proves the step opened: none before, the expected account after', async () => {
      vi.useFakeTimers();
      const signIn: Promise<SignInOutcome> = TestBed.inject(AuthApi).signInWithPassword(
        'Camille.Martin@AtelierNord.fr',
        'secret',
        true,
      );

      await stallStep('/v1/auth/sign-in', null, user);

      await expect(signIn).resolves.toEqual({
        kind: 'signed-in',
        account: {
          id: '019a5f3c-8d2e-7c4a-9b1f-3e5d7a9c1b30',
          name: 'Camille Martin',
          email: 'camille.martin@ateliernord.fr',
        },
      });
    });

    it('never takes the session that was already there, nor another account, as proof', async () => {
      vi.useFakeTimers();
      const api: AuthApi = TestBed.inject(AuthApi);

      const again: Promise<unknown> = api
        .signInWithCode('camille.martin@ateliernord.fr', '123456', true)
        .catch((error: unknown) => error);
      await stallStep('/v1/auth/sign-in/code/verification', user, user);
      expect(await again).toBeInstanceOf(WriteOutcomeUnknownError);

      const other: Promise<unknown> = api
        .verifySignUp('lucas@ateliernord.fr', '123456', 'p')
        .catch((error: unknown) => error);
      await stallStep('/v1/auth/sign-up/verification', null, user);
      expect(await other).toBeInstanceOf(WriteOutcomeUnknownError);
    });

    it('takes a federated continuation as opened only when the session changed account', async () => {
      vi.useFakeTimers();
      const api: AuthApi = TestBed.inject(AuthApi);
      const lucas: Record<string, unknown> = { ...user, email: 'lucas@ateliernord.fr' };

      const unchanged: Promise<unknown> = api
        .finishFederatedSignIn()
        .catch((error: unknown) => error);
      await stallStep('/v1/auth/sign-in/federated/finish', user, user);
      expect(await unchanged).toBeInstanceOf(WriteOutcomeUnknownError);

      const changed: Promise<SignInOutcome> = api.finishFederatedSignIn();
      await stallStep('/v1/auth/sign-in/federated/finish', lucas, user);
      await expect(changed).resolves.toMatchObject({
        kind: 'signed-in',
        account: { email: 'camille.martin@ateliernord.fr' },
      });
    });

    it('keeps the outcome unknown when the session could not be read before the step', async () => {
      vi.useFakeTimers();
      const signIn: Promise<unknown> = TestBed.inject(AuthApi)
        .signInWithPassword('camille.martin@ateliernord.fr', 'secret', true)
        .catch((error: unknown) => error);

      await vi.advanceTimersByTimeAsync(0);
      http()
        .expectOne('/v1/me')
        .flush({ code: 'upstream.unavailable' }, { status: 503, statusText: 'Unavailable' });
      await vi.advanceTimersByTimeAsync(0);
      http().expectOne('/v1/auth/sign-in');
      await vi.advanceTimersByTimeAsync(20_000);

      expect(await signIn).toBeInstanceOf(WriteOutcomeUnknownError);
      http().expectNone('/v1/me');
    });
  });

  it('sends no sign-out the uncertainty fence finds already signed out', async () => {
    localStorage.setItem('cadenway-session-uncertain', String(Date.now() + 30_000));
    const api: AuthApi = TestBed.inject(AuthApi);

    const signOut: Promise<string | null> = api.signOut();
    await settle();
    http()
      .expectOne('/v1/me')
      .flush({ code: 'auth.session-expired' }, { status: 401, statusText: 'Unauthorized' });

    await expect(signOut).resolves.toBeNull();
    http().expectNone('/v1/auth/sign-out');
    expect(localStorage.getItem('cadenway-session-uncertain')).not.toBeNull();
  });
});
