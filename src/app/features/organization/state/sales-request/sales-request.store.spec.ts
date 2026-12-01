import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import {
  WORKSPACE_CONTEXT,
  type WorkspaceOrganization,
} from '@features/workspace/ports/workspace-context';

import { BillingApi } from '../../data-access/services/billing-api/billing-api.service';
import type { SalesRequest } from '../../models/subscription-details/subscription-details.interface';
import { SalesRequestStore } from './sales-request.store';

/**
 * Constant REQUEST
 *
 * @description
 * Atelier Nord asks about Enterprise for 200 members.
 *
 * @type {SalesRequest}
 */
const REQUEST: SalesRequest = {
  teamSize: 200,
  contactEmail: 'compta@ateliernord.fr',
  message: '',
};

/**
 * Function problem
 *
 * @description
 * A refused call of the gateway.
 *
 * @param {number} status - HTTP status.
 * @param {string} code - Problem code.
 * @param {Record<string, unknown>} [details] - Problem details.
 * @returns {HttpErrorResponse} The error.
 */
function problem(
  status: number,
  code: string,
  details?: Record<string, unknown>,
): HttpErrorResponse {
  return new HttpErrorResponse({
    status,
    headers: new HttpHeaders(status === 429 ? { 'Retry-After': '12' } : {}),
    error: { type: 'about:blank', title: '', status, code, details },
  });
}

describe('SalesRequestStore', () => {
  let api: { salesRequest: Mock };
  let shown: WritableSignal<WorkspaceOrganization>;

  /**
   * Function store
   *
   * @description
   * Creates the store.
   *
   * @returns {InstanceType<typeof SalesRequestStore>} The store.
   */
  function store(): InstanceType<typeof SalesRequestStore> {
    TestBed.configureTestingModule({
      providers: [
        SalesRequestStore,
        { provide: BillingApi, useValue: api },
        { provide: WORKSPACE_CONTEXT, useValue: { organization: shown } },
      ],
    });
    return TestBed.inject(SalesRequestStore);
  }

  /**
   * Function keys
   *
   * @description
   * The idempotency keys sent, in order.
   *
   * @returns {string[]} The keys.
   */
  function keys(): string[] {
    return api.salesRequest.mock.calls.map((call: unknown[]) => String(call[1]));
  }

  beforeEach(() => {
    api = { salesRequest: vi.fn(() => Promise.resolve('2026-11-24T10:15:00Z')) };
    shown = signal({
      id: 'org-nord',
      slug: 'atelier-nord',
      name: 'Atelier Nord',
      initials: 'AN',
      role: 'owner',
      plan: 'team',
    });
  });

  it('locks a request of unknown outcome to the same request and key until it is settled', async () => {
    const sales: InstanceType<typeof SalesRequestStore> = store();
    api.salesRequest.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));

    await expect(sales.submit(REQUEST)).resolves.toEqual({ kind: 'uncertain' });
    expect(sales.kept()).toEqual(REQUEST);
    await expect(sales.submit({ ...REQUEST, message: 'SSO for 200 people' })).resolves.toEqual({
      kind: 'locked',
    });
    expect(api.salesRequest).toHaveBeenCalledTimes(1);
    await expect(sales.retry()).resolves.toEqual({ kind: 'sent' });
    await sales.submit({ ...REQUEST, message: 'SSO for 200 people' });

    expect(keys()[1]).toBe(keys()[0]);
    expect(api.salesRequest.mock.calls[1][0]).toEqual(REQUEST);
    expect(keys()[2]).not.toBe(keys()[0]);
    expect(sales.kept()).toBeNull();
  });

  it('takes a new key only once the owner discards the request of unknown outcome', async () => {
    const sales: InstanceType<typeof SalesRequestStore> = store();
    api.salesRequest.mockRejectedValueOnce(new HttpErrorResponse({ status: 504 }));
    await sales.submit(REQUEST);

    sales.discard();
    await expect(sales.submit({ ...REQUEST, teamSize: 250 })).resolves.toEqual({ kind: 'sent' });

    expect(sales.kept()).toBeNull();
    expect(keys()[1]).not.toBe(keys()[0]);
  });

  it('maps the refusals to fields and notices', async () => {
    const sales: InstanceType<typeof SalesRequestStore> = store();
    api.salesRequest
      .mockRejectedValueOnce(problem(409, 'billing.contact-email-required'))
      .mockRejectedValueOnce(
        problem(400, 'request.invalid', { issues: [{ path: 'contactEmail', code: 'format' }] }),
      )
      .mockRejectedValueOnce(problem(429, 'rate-limit.exceeded'))
      .mockRejectedValueOnce(problem(403, 'organization.role-forbidden'));

    await expect(sales.submit(REQUEST)).resolves.toEqual({ kind: 'email-required' });
    await expect(sales.submit(REQUEST)).resolves.toEqual({
      kind: 'invalid',
      fields: ['contactEmail'],
    });
    await expect(sales.submit(REQUEST)).resolves.toEqual({ kind: 'rate-limited', retryAfter: 12 });
    await expect(sales.submit(REQUEST)).resolves.toEqual({ kind: 'failed' });
  });

  it('drops a request answered after an organization switch', async () => {
    const sales: InstanceType<typeof SalesRequestStore> = store();
    let answer: (value: string) => void = (): void => undefined;
    api.salesRequest.mockReturnValueOnce(
      new Promise<string>((resolve: (value: string) => void): void => {
        answer = resolve;
      }),
    );

    const sent: Promise<unknown> = sales.submit(REQUEST);
    shown.update((organization: WorkspaceOrganization) => ({ ...organization, id: 'org-sud' }));
    answer('2026-11-24T10:15:00Z');

    await expect(sent).resolves.toEqual({ kind: 'dropped' });
  });
});
