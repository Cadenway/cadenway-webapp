import { HttpErrorResponse, HttpHeaders, provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  type MockInstance,
  vi,
} from 'vitest';

import { RuntimeConfigStore } from '@core/config';

import { DesktopHandoffApi } from '../../data-access/services/desktop-handoff-api/desktop-handoff-api.service';
import { ssoReturnRecord } from '../../utils/desktop-handoff/desktop-handoff.util';
import { type DesktopHandoffExit, DesktopHandoffStore } from './desktop-handoff.store';

/**
 * Constant CHALLENGE
 *
 * @description
 * The `S256` challenge of RFC 7636, appendix B.
 *
 * @type {string}
 */
const CHALLENGE: string = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

/**
 * Constant STATE
 *
 * @description
 * The state the desktop window gave.
 *
 * @type {string}
 */
const STATE: string = 'r4nd0m-St4te_0123456789';

/**
 * Constant HANDOFF_CODE
 *
 * @description
 * A handoff code the gateway issues; it must only ever reach the callback address.
 *
 * @type {string}
 */
const HANDOFF_CODE: string = 'SPLxlOBeZQQYbYS6WxSbIA7xTd2RPa8mW0bCoQ-VbA0';

/**
 * Function refusal
 *
 * @description
 * A gateway refusal as the generated client rejects it.
 *
 * @param {number} status - HTTP status.
 * @param {string} code - Problem code.
 * @param {Record<string, unknown>} [details] - Problem details.
 * @returns {HttpErrorResponse} The failure.
 */
function refusal(
  status: number,
  code: string,
  details?: Record<string, unknown>,
): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    error: details === undefined ? { code } : { code, details },
    headers: new HttpHeaders(),
  });
}

/**
 * Function approval
 *
 * @description
 * An approval ending some time from now.
 *
 * @param {string} id - The approval id.
 * @param {number} [lifetime] - Milliseconds left.
 * @returns {{ approvalId: string; expiresAt: number }} The approval.
 */
function approval(
  id: string,
  lifetime: number = 300_000,
): { approvalId: string; expiresAt: number } {
  return { approvalId: id, expiresAt: Date.now() + lifetime };
}

describe('DesktopHandoffStore', () => {
  let issue: Mock;
  let approve: Mock;
  let requestEmailCode: Mock;
  let startSso: Mock;
  let finishSso: Mock;
  let consoleSpies: Mock[];

  beforeEach(() => {
    issue = vi.fn();
    approve = vi.fn();
    requestEmailCode = vi.fn();
    startSso = vi.fn();
    finishSso = vi.fn();
    consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(
      (level: 'log' | 'info' | 'warn' | 'error' | 'debug') =>
        vi.spyOn(console, level).mockImplementation(() => undefined) as unknown as Mock,
    );
    TestBed.configureTestingModule({
      providers: [
        {
          provide: RuntimeConfigStore,
          useValue: { config: () => ({ apiUrl: 'https://api.cadenway.test' }) },
        },
        provideHttpClient(),
        DesktopHandoffStore,
        {
          provide: DesktopHandoffApi,
          useFactory: (): DesktopHandoffApi =>
            Object.assign(new DesktopHandoffApi(), {
              issue,
              approve,
              requestEmailCode,
              startSso,
              finishSso,
            }),
        },
      ],
    });
  });

  afterEach(() => {
    for (const spy of consoleSpies) {
      for (const call of spy.mock.calls) expect(JSON.stringify(call)).not.toContain(HANDOFF_CODE);
    }
    TestBed.resetTestingModule();
    sessionStorage.clear();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  /**
   * Function opened
   *
   * @description
   * A store at the identity step of a password confirmation.
   *
   * @param {readonly string[]} [methods] - The methods the probe lists.
   * @returns {Promise<DesktopHandoffStore>} The store.
   */
  async function opened(methods: readonly string[] = ['password']): Promise<DesktopHandoffStore> {
    const store: DesktopHandoffStore = TestBed.inject(DesktopHandoffStore);
    await store.open(CHALLENGE, STATE);
    issue.mockRejectedValueOnce(refusal(403, 'auth.reauthentication-required', { methods }));
    await store.confirmCode();
    return store;
  }

  it('shows a malformed link as invalid and sends nothing', async () => {
    const store: DesktopHandoffStore = TestBed.inject(DesktopHandoffStore);

    await store.open('not-a-challenge', STATE);
    expect(store.step()).toBe('invalid');
    await store.open(CHALLENGE, 'short');
    expect(store.step()).toBe('invalid');
    await expect(store.confirmCode()).resolves.toBeNull();
    expect(issue).not.toHaveBeenCalled();
  });

  it('shows the confirmation code and sends nothing when the person refuses it', async () => {
    const store: DesktopHandoffStore = TestBed.inject(DesktopHandoffStore);

    await store.open(CHALLENGE, STATE);
    expect(store.step()).toBe('code');
    expect(store.confirmationCode()).toBe('BUUZWH');

    store.refuse();
    expect(store.step()).toBe('refused');
    await expect(store.confirmCode()).resolves.toBeNull();
    expect(issue).not.toHaveBeenCalled();
    expect(approve).not.toHaveBeenCalled();
  });

  it('reads the methods, confirms with the proof and hands the code to the desktop window only', async () => {
    const store: DesktopHandoffStore = await opened(['password', 'sso']);

    expect(issue).toHaveBeenCalledExactlyOnceWith(CHALLENGE, null);
    expect(store.step()).toBe('identity');
    expect(store.method()).toBe('password');

    approve.mockResolvedValueOnce(approval('approval-1'));
    issue.mockResolvedValueOnce(HANDOFF_CODE);
    const exit: DesktopHandoffExit | null = await store.approve({ password: 'secret' });

    expect(approve).toHaveBeenCalledExactlyOnceWith(CHALLENGE, { password: 'secret' });
    expect(issue).toHaveBeenLastCalledWith(CHALLENGE, 'approval-1');
    expect(exit).toEqual({
      kind: 'callback',
      url: `cadenway://auth/callback?code=${HANDOFF_CODE}&state=${STATE}`,
    });
    expect(store.step()).toBe('done');
    expect(JSON.stringify(sessionStorage)).not.toContain(HANDOFF_CODE);
    expect(JSON.stringify(sessionStorage)).not.toContain('approval-1');
    expect(JSON.stringify(localStorage)).not.toContain(HANDOFF_CODE);
  });

  it('hands the code to the desktop build of this environment', async () => {
    TestBed.overrideProvider(RuntimeConfigStore, {
      useValue: {
        config: () => ({ apiUrl: 'https://api.cadenway.test', desktopScheme: 'cadenway-staging' }),
      },
    });
    const store: DesktopHandoffStore = await opened();
    approve.mockResolvedValueOnce(approval('approval-1'));
    issue.mockResolvedValueOnce(HANDOFF_CODE);

    await expect(store.approve({ password: 'secret' })).resolves.toEqual({
      kind: 'callback',
      url: `cadenway-staging://auth/callback?code=${HANDOFF_CODE}&state=${STATE}`,
    });
  });

  it('shows a refused proof with the attempts left and issues nothing', async () => {
    const store: DesktopHandoffStore = await opened();
    approve.mockRejectedValueOnce(
      refusal(422, 'auth.password-incorrect', { remainingAttempts: 2 }),
    );

    await expect(store.approve({ password: 'wrong' })).resolves.toBeNull();

    expect(store.step()).toBe('identity');
    expect(store.failure()).toBe('password-incorrect');
    expect(store.remainingAttempts()).toBe(2);
    expect(issue).toHaveBeenCalledTimes(1);
  });

  it('maps the lockout, e-mail code and unavailable refusals of a proof', async () => {
    const store: DesktopHandoffStore = await opened(['email-code']);
    approve.mockRejectedValueOnce(
      refusal(429, 'auth.account-locked', { lockedUntil: '2099-01-01T00:00:00Z' }),
    );
    await store.approve({ emailCode: '123456' });
    expect(store.failure()).toBe('locked');
    expect(store.retryAt()).toBe(Date.parse('2099-01-01T00:00:00Z'));

    approve.mockRejectedValueOnce(refusal(422, 'auth.code-expired'));
    await store.approve({ emailCode: '123456' });
    expect(store.failure()).toBe('email-code-expired');

    approve.mockRejectedValueOnce(refusal(503, 'upstream.unavailable'));
    await store.approve({ emailCode: '123456' });
    expect(store.failure()).toBe('unavailable');
  });

  it('switches method when the gateway asks for another one', async () => {
    const store: DesktopHandoffStore = await opened(['password']);
    approve.mockRejectedValueOnce(
      refusal(403, 'auth.reauthentication-required', { methods: ['authenticator-app'] }),
    );

    await store.approve({ password: 'secret' });

    expect(store.method()).toBe('code');
    expect(store.failure()).toBeNull();
  });

  it('requests an e-mail code and shows where it went', async () => {
    const store: DesktopHandoffStore = await opened(['email-code']);
    requestEmailCode.mockResolvedValueOnce({ email: 'camille.martin@ateliernord.fr' });

    await store.requestEmailCode();

    expect(store.emailRequested()).toBe(true);
    expect(store.emailDelivery()).toEqual({ email: 'camille.martin@ateliernord.fr' });

    requestEmailCode.mockRejectedValueOnce(refusal(429, 'auth.code-throttled'));
    await store.requestEmailCode();
    expect(store.failure()).toBe('email-code-throttled');
  });

  it('retries an issue that issued nothing with the same approval, once asked', async () => {
    const store: DesktopHandoffStore = await opened();
    approve.mockResolvedValueOnce(approval('approval-1'));
    issue.mockRejectedValueOnce(refusal(503, 'upstream.circuit-open'));

    await expect(store.approve({ password: 'secret' })).resolves.toBeNull();
    expect(store.step()).toBe('unavailable');
    expect(issue).toHaveBeenCalledTimes(2);

    issue.mockResolvedValueOnce(HANDOFF_CODE);
    const exit: DesktopHandoffExit | null = await store.retry();

    expect(issue).toHaveBeenCalledTimes(3);
    expect(issue).toHaveBeenLastCalledWith(CHALLENGE, 'approval-1');
    expect(exit?.kind).toBe('callback');
  });

  it('asks to confirm again once the unused approval has expired', async () => {
    const store: DesktopHandoffStore = await opened();
    approve.mockResolvedValueOnce(approval('approval-1', 1_000));
    issue.mockRejectedValueOnce(refusal(503, 'organization.unavailable'));
    await store.approve({ password: 'secret' });
    vi.useFakeTimers({ now: Date.now() + 2_000, toFake: ['Date'] });

    await expect(store.retry()).resolves.toBeNull();

    expect(store.step()).toBe('identity');
    expect(store.failure()).toBe('approval-expired');
    expect(issue).toHaveBeenCalledTimes(2);
  });

  it('never builds the callback for an issued value that is not a handoff code', async () => {
    const store: DesktopHandoffStore = await opened();
    approve.mockResolvedValueOnce(approval('approval-1'));
    issue.mockResolvedValueOnce('not a code&state=forged');

    await expect(store.approve({ password: 'secret' })).resolves.toBeNull();

    expect(store.step()).toBe('identity');
    expect(store.failure()).toBe('confirm-again');
  });

  it('never sends an issue again on its own after an unknown outcome', async () => {
    const store: DesktopHandoffStore = await opened();
    approve.mockResolvedValueOnce(approval('approval-1'));
    issue.mockRejectedValueOnce(refusal(504, 'upstream.timeout'));

    await expect(store.approve({ password: 'secret' })).resolves.toBeNull();

    expect(issue).toHaveBeenCalledTimes(2);
    expect(store.step()).toBe('identity');
    expect(store.failure()).toBe('confirm-again');
    await expect(store.retry()).resolves.toBeNull();
    expect(issue).toHaveBeenCalledTimes(2);
  });

  it('asks to confirm again when the gateway no longer takes the approval', async () => {
    const store: DesktopHandoffStore = await opened();
    approve.mockResolvedValueOnce(approval('approval-1'));
    issue.mockRejectedValueOnce(
      refusal(403, 'auth.reauthentication-required', { methods: ['password'] }),
    );

    await store.approve({ password: 'secret' });

    expect(store.step()).toBe('identity');
    expect(store.failure()).toBe('approval-expired');
  });

  it('sends the person to sign in when the session ended', async () => {
    const store: DesktopHandoffStore = await opened();
    approve.mockRejectedValueOnce(refusal(401, 'auth.unauthenticated'));

    await expect(store.approve({ password: 'secret' })).resolves.toEqual({ kind: 'sign-in' });
  });

  it('discards a code issued without a confirmation', async () => {
    const store: DesktopHandoffStore = TestBed.inject(DesktopHandoffStore);
    await store.open(CHALLENGE, STATE);
    issue.mockResolvedValueOnce(HANDOFF_CODE);

    await expect(store.confirmCode()).resolves.toBeNull();

    expect(store.step()).toBe('unavailable');
  });

  it('starts the company SSO with a rising sequence and keeps no secret in the tab', async () => {
    const now: number = 1_796_900_000_000;
    vi.useFakeTimers({ now, toFake: ['Date'] });
    const store: DesktopHandoffStore = await opened(['sso']);
    startSso.mockResolvedValue('https://sso.ateliernord.example/saml?SAMLRequest=abc');

    await expect(store.startSso()).resolves.toEqual({
      kind: 'provider',
      url: 'https://sso.ateliernord.example/saml?SAMLRequest=abc',
    });
    expect(startSso).toHaveBeenLastCalledWith(CHALLENGE, now);
    expect(JSON.parse(sessionStorage.getItem('cadenway-desktop-sso-return') ?? '{}')).toEqual({
      challenge: CHALLENGE,
      state: STATE,
      methods: ['sso'],
      startedAt: now,
    });

    await store.startSso();
    expect(startSso).toHaveBeenLastCalledWith(CHALLENGE, now + 1);
  });

  it('shows a superseded or failed SSO start', async () => {
    const store: DesktopHandoffStore = await opened(['sso']);
    startSso.mockRejectedValueOnce(refusal(409, 'auth.sso-reauthentication-superseded'));

    await expect(store.startSso()).resolves.toBeNull();

    expect(store.failure()).toBe('sso-superseded');
    expect(sessionStorage.getItem('cadenway-desktop-sso-return')).toBeNull();
  });

  describe('after the company SSO', () => {
    /**
     * Function keep
     *
     * @description
     * Keeps the record the sign-in page leaves before the company SSO.
     *
     * @param {'sso' | 'sso-and-authenticator-app'} method - The method.
     * @param {number} [age] - How long ago the SSO started.
     */
    function keep(method: 'sso' | 'sso-and-authenticator-app', age: number = 1_000): void {
      sessionStorage.setItem(
        'cadenway-desktop-sso-return',
        ssoReturnRecord({
          challenge: CHALLENGE,
          state: STATE,
          methods: [method],
          startedAt: Date.now() - age,
        }),
      );
    }

    it('shows an absent or stale record as expired and clears it', async () => {
      const store: DesktopHandoffStore = TestBed.inject(DesktopHandoffStore);
      await store.resume();
      expect(store.step()).toBe('expired');

      keep('sso', 11 * 60_000);
      const stale: DesktopHandoffStore = TestBed.inject(DesktopHandoffStore);
      await stale.resume();
      expect(stale.step()).toBe('expired');
      expect(sessionStorage.getItem('cadenway-desktop-sso-return')).toBeNull();
      expect(finishSso).not.toHaveBeenCalled();
    });

    it('finishes once, issues and hands the code over', async () => {
      keep('sso');
      finishSso.mockResolvedValueOnce(approval('approval-2'));
      issue.mockResolvedValueOnce(HANDOFF_CODE);
      const store: DesktopHandoffStore = TestBed.inject(DesktopHandoffStore);

      const exit: DesktopHandoffExit | null = await store.resume();

      expect(finishSso).toHaveBeenCalledExactlyOnceWith(null);
      expect(issue).toHaveBeenCalledExactlyOnceWith(CHALLENGE, 'approval-2');
      expect(exit).toEqual({
        kind: 'callback',
        url: `cadenway://auth/callback?code=${HANDOFF_CODE}&state=${STATE}`,
      });
      expect(sessionStorage.getItem('cadenway-desktop-sso-return')).toBeNull();
      await expect(store.finishSso(null)).resolves.toBeNull();
      expect(finishSso).toHaveBeenCalledTimes(1);
    });

    it('asks the authenticator code first, and never finishes twice', async () => {
      keep('sso-and-authenticator-app');
      const store: DesktopHandoffStore = TestBed.inject(DesktopHandoffStore);

      await store.resume();
      expect(store.step()).toBe('sso-code');
      expect(finishSso).not.toHaveBeenCalled();

      finishSso.mockRejectedValueOnce(
        refusal(422, 'auth.two-step-code-invalid', { remainingAttempts: 4 }),
      );
      await store.finishSso('000000');

      expect(store.step()).toBe('sso-refused');
      expect(store.failure()).toBe('sso-code-incorrect');
      expect(store.restartPath()).toBe(
        `/auth/desktop/sign-in?challenge=${CHALLENGE}&state=${STATE}`,
      );
      expect(sessionStorage.getItem('cadenway-desktop-sso-return')).toBeNull();
      await store.finishSso('123456');
      expect(finishSso).toHaveBeenCalledTimes(1);
    });

    it('never builds the callback for an issued value that is not a handoff code', async () => {
      keep('sso');
      finishSso.mockResolvedValueOnce(approval('approval-2'));
      issue.mockResolvedValueOnce('short');
      const store: DesktopHandoffStore = TestBed.inject(DesktopHandoffStore);

      await expect(store.resume()).resolves.toBeNull();

      expect(store.step()).toBe('sso-refused');
      expect(store.failure()).toBe('confirm-again');
    });

    it('sends no finish while the record cannot be removed, and may try again', async () => {
      keep('sso');
      const removeItem: MockInstance<Storage['removeItem']> = vi
        .spyOn(Storage.prototype, 'removeItem')
        .mockImplementation((): void => {
          throw new DOMException('Storage is blocked.', 'SecurityError');
        });
      const store: DesktopHandoffStore = TestBed.inject(DesktopHandoffStore);

      await expect(store.resume()).resolves.toBeNull();

      expect(finishSso).not.toHaveBeenCalled();
      expect(store.step()).toBe('sso-refused');
      expect(store.failure()).toBe('storage-unavailable');
      expect(sessionStorage.getItem('cadenway-desktop-sso-return')).not.toBeNull();

      removeItem.mockRestore();
      finishSso.mockResolvedValueOnce(approval('approval-2'));
      issue.mockResolvedValueOnce(HANDOFF_CODE);
      await expect(store.resume()).resolves.toMatchObject({ kind: 'callback' });
      expect(finishSso).toHaveBeenCalledOnce();
    });

    it('maps an expired confirmation', async () => {
      keep('sso');
      finishSso.mockRejectedValueOnce(refusal(422, 'auth.sso-reauthentication-expired'));
      const store: DesktopHandoffStore = TestBed.inject(DesktopHandoffStore);

      await store.resume();

      expect(store.failure()).toBe('sso-expired');
    });
  });
});
