import { HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideCadenwayIcons } from '@cadenway/icons';
import { describe, expect, it, type Mock, vi } from 'vitest';

import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import { BillingApi } from '../../../data-access/services/billing-api/billing-api.service';
import type { MonthlyUsage } from '../../../models/billing-usage/billing-usage.interface';
import { ApiUsageStrip } from './api-usage-strip.component';

/**
 * Function monthly
 *
 * @description
 * November 2026 counters with the given API calls, the mockup's 412,000 of 500,000 by default
 * (`Compte.dc.html` line 537).
 *
 * @param {MonthlyUsage['apiCalls']['allowance']} [allowance] - Allowance of the API calls.
 * @param {number} [used] - API calls counted.
 * @returns {MonthlyUsage} The counters.
 */
function monthly(
  allowance: MonthlyUsage['apiCalls']['allowance'] = { kind: 'limited', limit: 500_000 },
  used: number = 412_000,
): MonthlyUsage {
  const start: number = Date.parse('2026-11-01T00:00:00Z');
  return {
    periodStart: start,
    periodEnd: Date.parse('2026-12-01T00:00:00Z'),
    apiCalls: { used, allowance, measuredSince: start },
    automationRuns: {
      used: 8214,
      allowance: { kind: 'limited', limit: 10_000 },
      measuredSince: start,
    },
  };
}

/**
 * Function render
 *
 * @description
 * Renders the strip for Atelier Nord with a faked Billing read.
 *
 * @param {Mock} usage - Fake of `BillingApi.usage`.
 * @param {string} [role] - Role of the person.
 * @returns {Promise<HTMLElement>} The strip's host once the read settled.
 */
async function render(usage: Mock, role: string = 'owner'): Promise<HTMLElement> {
  TestBed.configureTestingModule({
    providers: [
      provideCadenwayIcons(),
      provideRouter([]),
      { provide: BillingApi, useValue: { usage } },
      {
        provide: WORKSPACE_CONTEXT,
        useValue: {
          organization: signal({ id: 'o1', slug: 'atelier-nord', name: 'Atelier Nord' }),
          role: signal(role),
        } as unknown as WorkspaceContextPort,
      },
    ],
  });
  const fixture: ComponentFixture<ApiUsageStrip> = TestBed.createComponent(ApiUsageStrip);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

/**
 * Function unavailable
 *
 * @description
 * Billing's `503` with a `Retry-After` of 30 seconds, as the generated client rejects it.
 *
 * @returns {HttpErrorResponse} The refusal.
 */
function unavailable(): HttpErrorResponse {
  return new HttpErrorResponse({
    status: 503,
    url: '/v1/billing/usage',
    headers: new HttpHeaders({ 'Retry-After': '30' }),
    error: { status: 503, code: 'upstream.unavailable' },
  });
}

describe('ApiUsageStrip', () => {
  it('shows the mockup strip with its gauge and the quotas link to an owner', async () => {
    const host: HTMLElement = await render(vi.fn(() => Promise.resolve(monthly())));

    const strip: HTMLElement | null = host.querySelector('[data-testid="api-usage-strip"]');
    expect(strip?.querySelector('p')?.textContent.replace(/\s+/g, ' ').trim()).toBe(
      'API calls for Atelier Nord this month: 412,000 / 500,000',
    );
    const meter: Element | null = strip?.querySelector('[role="meter"]') ?? null;
    expect(meter?.getAttribute('aria-label')).toBe('API calls for Atelier Nord this month');
    expect(meter?.getAttribute('aria-valuetext')).toBe('412,000 of 500,000, 82%');
    expect(strip?.querySelector('cw-meter')?.getAttribute('data-zone')).toBe('high');
    const link: HTMLAnchorElement | null = host.querySelector('[data-testid="api-usage-quotas"]');
    expect(link?.textContent.trim()).toBe('See quotas');
    expect(link?.getAttribute('href')).toBe('/atelier-nord/organization/quotas');
  });

  it('shows a count set by the contract without a gauge', async () => {
    const host: HTMLElement = await render(
      vi.fn(() => Promise.resolve(monthly({ kind: 'contract' }, 912_400))),
    );

    const strip: HTMLElement | null = host.querySelector('[data-testid="api-usage-strip"]');
    expect(strip?.textContent).toContain('912,400');
    expect(strip?.textContent).toContain('Set by your contract.');
    expect(strip?.querySelector('[role="meter"]')).toBeNull();
  });

  it('says when counting started after the start of the month', async () => {
    const usage: MonthlyUsage = monthly();
    const host: HTMLElement = await render(
      vi.fn(() =>
        Promise.resolve({
          ...usage,
          apiCalls: { ...usage.apiCalls, measuredSince: Date.parse('2026-11-14T09:30:00Z') },
        }),
      ),
    );

    const strip: HTMLElement | null = host.querySelector('[data-testid="api-usage-strip"]');
    expect(strip?.querySelector('p')?.textContent.replace(/\s+/g, ' ').trim()).toBe(
      'API calls for Atelier Nord this month: 412,000 / 500,000 Counted since November 14.',
    );
  });

  it('shows and sends nothing for anyone but an owner', async () => {
    const usage: Mock = vi.fn(() => Promise.resolve(monthly()));
    const host: HTMLElement = await render(usage, 'administrator');

    expect(usage).not.toHaveBeenCalled();
    expect(host.textContent.trim()).toBe('');
  });

  it('shows Billing unavailable with its Retry-After, and reads again on Retry', async () => {
    const usage: Mock = vi.fn().mockRejectedValueOnce(unavailable()).mockResolvedValue(monthly());
    const host: HTMLElement = await render(usage);

    const failure: HTMLElement | null = host.querySelector('[data-testid="api-usage-failed"]');
    expect(failure?.getAttribute('role')).toBe('alert');
    expect(failure?.textContent).toContain('The API usage is unavailable right now.');
    expect(failure?.textContent).toContain('Try again in 30 seconds.');

    host.querySelector<HTMLButtonElement>('[data-testid="api-usage-retry"]')?.click();
    await vi.waitFor(() => {
      TestBed.tick();
      expect(host.querySelector('[data-testid="api-usage-strip"]')).not.toBeNull();
    });
    expect(usage).toHaveBeenCalledTimes(2);
  });
});
