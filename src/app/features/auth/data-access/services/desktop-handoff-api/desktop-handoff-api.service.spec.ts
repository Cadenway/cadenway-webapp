import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type {
  DesktopApproval,
  DesktopEmailDelivery,
} from '../../../models/desktop-handoff/desktop-handoff.interface';
import { DesktopHandoffApi } from './desktop-handoff-api.service';

/**
 * Constant CHALLENGE
 *
 * @description
 * A well-formed `S256` challenge.
 *
 * @type {string}
 */
const CHALLENGE: string = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

describe('DesktopHandoffApi', () => {
  let api: DesktopHandoffApi;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(DesktopHandoffApi);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  it('issues a code, naming the approval only when there is one', async () => {
    const probe: Promise<string> = api.issue(CHALLENGE, null);
    const first: TestRequest = http.expectOne('/v1/auth/desktop/handoffs');
    expect(first.request.method).toBe('POST');
    expect(first.request.body).toEqual({ codeChallenge: CHALLENGE, codeChallengeMethod: 'S256' });
    first.flush(
      { code: 'auth.reauthentication-required', details: { methods: ['password'] } },
      { status: 403, statusText: 'Forbidden' },
    );
    const refused: unknown = await probe.catch((error: unknown) => error);
    expect(api.problemOf(refused)).toMatchObject({
      status: 403,
      code: 'auth.reauthentication-required',
      methods: ['password'],
    });

    const issued: Promise<string> = api.issue(CHALLENGE, 'approval-1');
    const second: TestRequest = http.expectOne('/v1/auth/desktop/handoffs');
    expect(second.request.body).toEqual({
      codeChallenge: CHALLENGE,
      codeChallengeMethod: 'S256',
      approvalId: 'approval-1',
    });
    second.flush({ code: 'handoff-code', expiresAt: '2026-12-12T10:02:00Z' });
    await expect(issued).resolves.toBe('handoff-code');
  });

  it('sends the proof with the challenge and returns the approval', async () => {
    const approved: Promise<DesktopApproval> = api.approve(CHALLENGE, {
      emailCode: '182638',
      code: '675265',
    });
    const request: TestRequest = http.expectOne('/v1/auth/desktop/handoffs/approvals');
    expect(request.request.body).toEqual({
      codeChallenge: CHALLENGE,
      codeChallengeMethod: 'S256',
      emailCode: '182638',
      code: '675265',
    });
    request.flush({ approvalId: 'approval-1', expiresAt: '2026-12-12T10:05:00Z' });
    await expect(approved).resolves.toEqual({
      approvalId: 'approval-1',
      expiresAt: Date.parse('2026-12-12T10:05:00Z'),
    });
  });

  it('requests an e-mail code', async () => {
    const sent: Promise<DesktopEmailDelivery> = api.requestEmailCode();
    http.expectOne('/v1/auth/reauthentication/email-code').flush({
      email: 'camille.martin@ateliernord.fr',
      expiresAt: '2026-12-12T10:10:00Z',
      resendAvailableAt: '2026-12-12T10:01:00Z',
    });
    await expect(sent).resolves.toEqual({ email: 'camille.martin@ateliernord.fr' });
  });

  it('starts the company SSO with its attempt sequence and refuses an unsafe destination', async () => {
    const started: Promise<string> = api.startSso(CHALLENGE, 1_796_900_000_000);
    const request: TestRequest = http.expectOne('/v1/auth/desktop/handoffs/approvals/sso');
    expect(request.request.body).toEqual({
      codeChallenge: CHALLENGE,
      codeChallengeMethod: 'S256',
      attemptSequence: 1_796_900_000_000,
    });
    request.flush({ authorizationUrl: 'https://sso.ateliernord.example/saml?SAMLRequest=abc' });
    await expect(started).resolves.toBe('https://sso.ateliernord.example/saml?SAMLRequest=abc');

    const unsafe: Promise<string> = api.startSso(CHALLENGE, 1_796_900_000_001);
    http
      .expectOne('/v1/auth/desktop/handoffs/approvals/sso')
      .flush({ authorizationUrl: 'http://sso.ateliernord.example/saml' });
    await expect(unsafe).rejects.toThrow();
  });

  it('finishes the company SSO with the authenticator code, or an empty body', async () => {
    const plain: Promise<DesktopApproval> = api.finishSso(null);
    const first: TestRequest = http.expectOne('/v1/auth/desktop/handoffs/approvals/sso/finish');
    expect(first.request.body).toEqual({});
    first.flush({ approvalId: 'approval-2', expiresAt: '2026-12-12T10:05:00Z' });
    await expect(plain).resolves.toMatchObject({ approvalId: 'approval-2' });

    const coded: Promise<DesktopApproval> = api.finishSso('675265');
    const second: TestRequest = http.expectOne('/v1/auth/desktop/handoffs/approvals/sso/finish');
    expect(second.request.body).toEqual({ code: '675265' });
    second.flush({ approvalId: 'approval-3', expiresAt: '2026-12-12T10:05:00Z' });
    await expect(coded).resolves.toMatchObject({ approvalId: 'approval-3' });
  });
});
