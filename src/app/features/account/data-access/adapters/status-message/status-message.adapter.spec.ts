import type {
  CurrentStatusMessage as CurrentStatusMessageDto,
  StatusMessageInput as StatusMessageInputDto,
} from '@cadenway/api-client';
import { describe, expect, it } from 'vitest';

import type { StatusMessageSnapshot } from '../../../models/status-message/status-message.interface';
import {
  ifMatch,
  toStatusMessageInputDto,
  toStatusMessageSnapshot,
  versionOfEtag,
} from './status-message.adapter';

/**
 * Constant IN_A_MEETING
 *
 * @description
 * Camille Martin in a meeting for 1 hour, as the contract's example answers it.
 *
 * @type {CurrentStatusMessageDto}
 */
const IN_A_MEETING: CurrentStatusMessageDto = {
  statusMessage: {
    icon: 'users',
    text: 'In a meeting',
    clearAfter: '1-hour',
    clearsAt: '2026-11-24T10:00:00Z',
  },
  version: 4,
};

describe('status message adapter', () => {
  it('maps a read message and its version', () => {
    expect(toStatusMessageSnapshot(IN_A_MEETING)).toEqual({
      message: {
        icon: 'users',
        text: 'In a meeting',
        clearAfter: '1-hour',
        clearsAt: Date.parse('2026-11-24T10:00:00Z'),
      },
      version: 4,
    });
  });

  it('maps no message and a message never cleared', () => {
    expect(toStatusMessageSnapshot({ statusMessage: null, version: 5 })).toEqual({
      message: null,
      version: 5,
    });
    expect(
      toStatusMessageSnapshot({
        statusMessage: {
          icon: 'headphones',
          text: 'Focusing',
          clearAfter: 'never',
          clearsAt: null,
        },
        version: 6,
      }).message?.clearsAt,
    ).toBeNull();
  });

  it('shows an unknown pictogram as chat and keeps clearsAt for an unknown choice', () => {
    const snapshot: StatusMessageSnapshot = toStatusMessageSnapshot({
      statusMessage: {
        icon: 'rocket',
        text: 'Launch day',
        clearAfter: '2-days',
        clearsAt: '2026-11-26T08:00:00Z',
      },
      version: 7,
    });

    expect(snapshot.message?.icon).toBe('chat');
    expect(snapshot.message?.clearAfter).toBeNull();
    expect(snapshot.message?.clearsAt).toBe(Date.parse('2026-11-26T08:00:00Z'));
  });

  it('preserves the celebration icon when saving and reading a message', () => {
    const body: StatusMessageInputDto = toStatusMessageInputDto({
      icon: 'trophy',
      text: 'Sprint completed',
      clearAfter: 'never',
    });

    expect(body).toEqual({ icon: 'trophy', text: 'Sprint completed', clearAfter: 'never' });
    expect(
      toStatusMessageSnapshot({ statusMessage: { ...body, clearsAt: null }, version: 5 }).message
        ?.icon,
    ).toBe('trophy');
  });

  it('reads the version of a strong or weak ETag and nothing else', () => {
    expect(versionOfEtag('"4"')).toBe(4);
    expect(versionOfEtag('W/"12"')).toBe(12);
    expect(versionOfEtag(null)).toBeNull();
    expect(versionOfEtag('abc')).toBeNull();
  });

  it('sends If-Match only for a known version', () => {
    expect(ifMatch(4)).toEqual({ 'If-Match': '"4"' });
    expect(ifMatch(null)).toEqual({});
  });
});
