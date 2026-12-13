import { describe, expect, it } from 'vitest';

import type { InboxNotification } from '../../models/inbox-notification/inbox-notification.interface';
import { inboxDesktopNotification } from './inbox-desktop.util';

/**
 * Constant ITEM
 *
 * @description
 * A comment with a task and a two-line excerpt.
 *
 * @type {InboxNotification}
 */
const ITEM: InboxNotification = {
  id: 'n1',
  kind: 'comment',
  actorName: 'Inès Robert',
  actorInitials: 'IR',
  taskKey: 'CAD-482',
  taskName: 'Review of the SSO flow',
  excerpt: 'Looks good\r\nto me',
  status: null,
  createdAt: '2026-11-09T11:00:00Z',
  read: false,
};

describe('inboxDesktopNotification', () => {
  it('uses the row words and opens the task over the organization home', () => {
    expect(inboxDesktopNotification(ITEM, 'atelier-nord')).toEqual({
      title: 'Inès Robert commented',
      body: 'CAD-482 Review of the SSO flow\nLooks good to me',
      path: '/atelier-nord?task=CAD-482',
    });
  });

  it('opens the home without a task and names no actor without one', () => {
    expect(
      inboxDesktopNotification(
        { ...ITEM, kind: 'other', actorName: null, taskKey: null, taskName: null, excerpt: null },
        'atelier nord',
      ),
    ).toEqual({ title: 'sent you a notification', body: '', path: '/atelier%20nord' });
  });

  it('cuts a long title and body to what the shell accepts', () => {
    const long: { title: string; body: string } = inboxDesktopNotification(
      { ...ITEM, actorName: 'a'.repeat(400), excerpt: 'b'.repeat(2_000) },
      'atelier-nord',
    );

    expect(long.title).toHaveLength(256);
    expect(long.title.endsWith('…')).toBe(true);
    expect(long.body).toHaveLength(1_024);
  });
});
