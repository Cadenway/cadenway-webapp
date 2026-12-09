import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import {
  creationRefusal,
  creationRequest,
  keyedCreationSupported,
  retryAfterSeconds,
} from './organization-creation.adapter';

describe('organization creation adapter', () => {
  it('finds organization-creation among the trimmed names of Idempotency-Key-Support', () => {
    expect(
      keyedCreationSupported(
        new HttpHeaders({ 'Idempotency-Key-Support': 'task-creation , organization-creation' }),
      ),
    ).toBe(true);
    expect(
      keyedCreationSupported(
        new HttpHeaders({ 'Idempotency-Key-Support': ['task-creation', ' organization-creation'] }),
      ),
    ).toBe(true);
  });

  it('reads no support when the header is absent or only names other operations', () => {
    expect(keyedCreationSupported(new HttpHeaders())).toBe(false);
    expect(
      keyedCreationSupported(
        new HttpHeaders({
          'Idempotency-Key-Support': 'organization-creations, Organization-Creation',
        }),
      ),
    ).toBe(false);
  });

  it('reads Retry-After as whole seconds only', () => {
    expect(retryAfterSeconds('120')).toBe(120);
    expect(retryAfterSeconds(' 0 ')).toBe(0);
    expect(retryAfterSeconds(null)).toBeNull();
    expect(retryAfterSeconds('1.5')).toBeNull();
    expect(retryAfterSeconds('Wed, 09 Dec 2026 10:00:00 GMT')).toBeNull();
  });

  it('sends inviteEmails only when the body has them', () => {
    expect(
      creationRequest({ name: 'Atelier Nord', teamSize: '6-20', primaryUse: 'other' }),
    ).toEqual({ name: 'Atelier Nord', teamSize: '6-20', primaryUse: 'other' });
    expect(
      creationRequest({
        name: 'Atelier Nord',
        teamSize: '6-20',
        primaryUse: 'other',
        inviteEmails: ['ines.robert@ateliernord.fr'],
      }),
    ).toMatchObject({ inviteEmails: ['ines.robert@ateliernord.fr'] });
  });

  it('keeps the status, the code and both headers of a refusal', () => {
    expect(
      creationRefusal(
        new HttpErrorResponse({
          status: 429,
          error: { code: 'organization.keyed-creation-limit-reached' },
          headers: new HttpHeaders({ 'Idempotency-Key-Status': 'refused', 'Retry-After': '60' }),
        }),
      ),
    ).toEqual({
      kind: 'refused',
      problem: {
        status: 429,
        code: 'organization.keyed-creation-limit-reached',
        remainingAttempts: null,
      },
      keyStatus: 'refused',
      retryAfterSeconds: 60,
    });
  });

  it('reads a network failure as no answer', () => {
    expect(creationRefusal(new HttpErrorResponse({ status: 0 }))).toEqual({ kind: 'no-answer' });
  });
});
