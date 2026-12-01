import { describe, expect, it } from 'vitest';

import { activityTime } from './activity-time.util';

describe('activityTime', () => {
  const now: Date = new Date(2026, 10, 26, 10, 30, 0);

  it('says just now within the minute, also slightly ahead of the clock', () => {
    expect(activityTime(new Date(2026, 10, 26, 10, 29, 31), now, 'en-US')).toBe('Just now');
    expect(activityTime(new Date(2026, 10, 26, 10, 30, 5), now, 'en-US')).toBe('Just now');
  });

  it('counts whole minutes within the hour', () => {
    expect(activityTime(new Date(2026, 10, 26, 10, 29, 0), now, 'en-US')).toBe('1 min ago');
    expect(activityTime(new Date(2026, 10, 26, 9, 30, 1), now, 'en-US')).toBe('59 min ago');
  });

  it('writes the time of day after an hour', () => {
    expect(activityTime(new Date(2026, 10, 26, 9, 30, 0), now, 'en-US')).toBe('9:30 AM');
    expect(activityTime(new Date(2026, 10, 25, 16, 5, 0), now, 'fr-FR')).toBe('16:05');
  });
});
