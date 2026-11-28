import { describe, expect, it } from 'vitest';

import { clearingOf, statusMessageSummary } from './status-message-summary.util';

describe('statusMessageSummary', () => {
  it('writes the text and the delay of a known choice', () => {
    expect(
      statusMessageSummary(
        { icon: 'users', text: 'In a meeting', clearAfter: '1-hour', clearsAt: 1 },
        'en',
      ),
    ).toBe('In a meeting · cleared after 1 h');
    expect(clearingOf('today', 1, 'en')).toBe('cleared after today');
  });

  it('writes the text alone for a message never cleared', () => {
    expect(
      statusMessageSummary(
        { icon: 'headphones', text: 'Focusing', clearAfter: 'never', clearsAt: null },
        'en',
      ),
    ).toBe('Focusing');
  });

  it('writes the expiry date for a choice this version does not know', () => {
    const clearsAt: number = Date.parse('2026-11-26T08:00:00Z');
    const date: string = new Intl.DateTimeFormat('en', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(clearsAt);

    expect(clearingOf(null, clearsAt, 'en')).toBe(`cleared on ${date}`);
    expect(clearingOf(null, null, 'en')).toBeNull();
  });
});
