import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { SsoReauthenticationReturn } from '../../models/reauthentication/reauthentication.interface';
import { SsoReauthenticationReturns } from './sso-reauthentication-return.service';

/**
 * Constant STARTED_AT
 *
 * @description
 * When the confirmation of the fixtures started.
 *
 * @type {number}
 */
const STARTED_AT: number = Date.parse('2026-11-09T13:10:00Z');

/**
 * Constant KEPT
 *
 * @description
 * A confirmation started from the API tokens of Atelier Nord.
 *
 * @type {SsoReauthenticationReturn}
 */
const KEPT: SsoReauthenticationReturn = {
  returnUrl: '/atelier-nord/account/api-tokens',
  method: 'sso-and-authenticator-app',
  startedAt: STARTED_AT,
};

describe('SsoReauthenticationReturns', () => {
  let returns: SsoReauthenticationReturns;

  beforeEach(() => {
    sessionStorage.clear();
    returns = TestBed.inject(SsoReauthenticationReturns);
  });

  afterEach(() => {
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  it('gives the kept return back once', () => {
    returns.keep(KEPT);

    expect(returns.take(STARTED_AT + 60_000)).toEqual(KEPT);
    expect(returns.take(STARTED_AT + 60_000)).toBeNull();
  });

  it('drops a return older than a flow and its receipt', () => {
    returns.keep(KEPT);

    expect(returns.take(STARTED_AT + 13 * 60_000)).toBeNull();
  });

  it.each([
    ['another origin', { ...KEPT, returnUrl: '//evil.example/account' }],
    ['a backslash', { ...KEPT, returnUrl: '/\\evil.example' }],
    ['a relative path', { ...KEPT, returnUrl: 'account/security' }],
    ['another method', { ...KEPT, method: 'password' }],
    ['a start in the future', { ...KEPT, startedAt: STARTED_AT + 120_000 }],
  ])('drops a return naming %s', (_case: string, value: unknown) => {
    sessionStorage.setItem('cadenway-sso-reauthentication', JSON.stringify(value));

    expect(returns.take(STARTED_AT + 60_000)).toBeNull();
    expect(sessionStorage.getItem('cadenway-sso-reauthentication')).toBeNull();
  });

  it('drops a malformed return', () => {
    sessionStorage.setItem('cadenway-sso-reauthentication', 'not json');

    expect(returns.take(STARTED_AT)).toBeNull();
  });
});
