import type { AuditEntry } from '@cadenway/api-client';
import { describe, expect, it } from 'vitest';

import type { AuditEntryView } from '../../../models/audit-entry/audit-entry.interface';
import { fileNameOf, toAuditEntry, toAuditEntryPage } from './audit-entry.adapter';

/**
 * Constant ROLE_CHANGE
 *
 * @description
 * The mockup's second row: Camille Martin made Ines Robert an administrator.
 *
 * @type {AuditEntry}
 */
const ROLE_CHANGE: AuditEntry = {
  id: '01936b2e-0000-7000-8000-000000000002',
  occurredAt: '2026-11-07T18:03:00Z',
  category: 'members',
  action: 'member.role-changed',
  actor: { type: 'user', id: 'user-camille', name: 'Camille Martin' },
  target: { type: 'member', id: 'member-ines', label: 'Inès Robert' },
  ipAddress: '192.0.2.14',
  details: { role: 'admin', previousRole: 'member' },
};

describe('toAuditEntry', () => {
  it('maps an entry with its details and leaves the others null', () => {
    const view: AuditEntryView = toAuditEntry(ROLE_CHANGE);

    expect(view.kind).toBe('member.role-changed');
    expect(view.actor).toEqual({ kind: 'person', id: 'user-camille', name: 'Camille Martin' });
    expect(view.target).toEqual({ type: 'member', label: 'Inès Robert' });
    expect(view.details.role).toBe('admin');
    expect(view.details.previousRole).toBe('member');
    expect(view.details.thresholdPercent).toBeNull();
  });

  it('keeps the metric and the month of a monthly quota alert', () => {
    const alert: AuditEntry = {
      ...ROLE_CHANGE,
      category: 'billing',
      action: 'quota.threshold-reached',
      actor: { type: 'system', id: 'billing-service', name: null },
      target: { type: 'quota', id: 'api-calls', label: null },
      ipAddress: null,
      details: { metric: 'api-calls', thresholdPercent: 80, periodStart: '2026-11-01T00:00:00Z' },
    };

    expect(toAuditEntry(alert).details).toMatchObject({
      metric: 'api-calls',
      thresholdPercent: 80,
      periodStart: '2026-11-01T00:00:00Z',
    });
    expect(
      toAuditEntry({ ...alert, details: { metric: 'automation-runs', thresholdPercent: 100 } })
        .details,
    ).toMatchObject({ metric: 'automation-runs', periodStart: null });
    expect(
      toAuditEntry({ ...alert, details: { metric: 'api-calls', periodStart: 'last month' } })
        .details.periodStart,
    ).toBeNull();
  });

  it('keeps an action and an actor type a later contract adds', () => {
    const view: AuditEntryView = toAuditEntry({
      ...ROLE_CHANGE,
      action: 'api-token.created',
      actor: { type: 'robot', id: 'robot-1', name: null },
      target: null,
      ipAddress: null,
      details: {},
    });

    expect(view.kind).toBe('unknown');
    expect(view.action).toBe('api-token.created');
    expect(view.actor.kind).toBe('other');
    expect(view.target).toBeNull();
    expect(view.ipAddress).toBeNull();
  });

  it('maps the system, automation and Git actors', () => {
    expect(
      toAuditEntry({ ...ROLE_CHANGE, actor: { type: 'system', id: 'billing-service', name: null } })
        .actor.kind,
    ).toBe('system');
    expect(
      toAuditEntry({ ...ROLE_CHANGE, actor: { type: 'automation', id: 'r', name: null } }).actor
        .kind,
    ).toBe('automation');
    expect(
      toAuditEntry({ ...ROLE_CHANGE, actor: { type: 'git', id: 'g', name: null } }).actor.kind,
    ).toBe('integration');
  });
});

describe('toAuditEntryPage', () => {
  it('keeps the retention and the cursor', () => {
    expect(
      toAuditEntryPage({ items: [ROLE_CHANGE], nextCursor: 'c2', retentionDays: 730 }),
    ).toMatchObject({ nextCursor: 'c2', retentionDays: 730 });
  });
});

describe('fileNameOf', () => {
  it('reads the gateway file name', () => {
    expect(fileNameOf('attachment; filename="atelier-nord-audit-log-2026-11-08.csv"')).toBe(
      'atelier-nord-audit-log-2026-11-08.csv',
    );
    expect(fileNameOf("attachment; filename*=UTF-8''atelier%20nord.csv")).toBe('atelier nord.csv');
    expect(fileNameOf(null)).toBeNull();
  });
});
