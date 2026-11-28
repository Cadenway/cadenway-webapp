import { HttpErrorResponse, HttpHeaders, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@cadenway/api-client';
import { NEVER, of, throwError, TimeoutError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import type { StatusMessageSnapshot } from '../../../models/status-message/status-message.interface';
import { AccountChangedError } from '../notification-preferences-api/account-changed.error';
import { WriteNotSentError } from '../notification-preferences-api/write-not-sent.error';
import { StatusMessageApi } from './status-message-api.service';

/**
 * Constant IN_A_MEETING
 *
 * @description
 * Camille Martin in a meeting for 1 hour, at version 4.
 *
 * @type {Record<string, unknown>}
 */
const IN_A_MEETING: Record<string, unknown> = {
  statusMessage: {
    icon: 'users',
    text: 'In a meeting',
    clearAfter: '1-hour',
    clearsAt: '2026-11-24T10:00:00Z',
  },
  version: 4,
};

describe('StatusMessageApi', () => {
  let auth: {
    getCurrentUser: Mock;
    getStatusMessage: Mock;
    setStatusMessage: Mock;
    clearStatusMessage: Mock;
  };
  let request: Mock;
  let api: StatusMessageApi;

  beforeEach(() => {
    auth = {
      getCurrentUser: vi.fn(() => of({ id: 'u-camille' })),
      getStatusMessage: vi.fn(() => of(IN_A_MEETING)),
      setStatusMessage: vi.fn(() => of(IN_A_MEETING)),
      clearStatusMessage: vi.fn(() =>
        of(new HttpResponse({ status: 204, headers: new HttpHeaders({ ETag: '"5"' }) })),
      ),
    };
    request = vi.fn(
      (_name: string, _options: LockOptions, run: () => Promise<void>): Promise<void> => run(),
    );
    vi.stubGlobal('navigator', { locks: { request } });
    TestBed.configureTestingModule({ providers: [{ provide: AuthService, useValue: auth }] });
    api = TestBed.inject(StatusMessageApi);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('reads the message under the shared session lock once the account is checked', async () => {
    const snapshot: StatusMessageSnapshot = await api.read('u-camille');

    expect(snapshot.version).toBe(4);
    expect(snapshot.message?.text).toBe('In a meeting');
    expect(request.mock.calls[0]?.[1]).toMatchObject({ mode: 'shared' });
  });

  it('refuses a read for another account', async () => {
    auth.getCurrentUser.mockReturnValue(of({ id: 'u-nora' }));

    await expect(api.read('u-camille')).rejects.toBeInstanceOf(AccountChangedError);
    expect(auth.getStatusMessage).not.toHaveBeenCalled();
  });

  it('saves with If-Match on the version it was made from', async () => {
    await api.save({ icon: 'users', text: 'In a meeting', clearAfter: '1-hour' }, 3, 'u-camille');

    expect(auth.setStatusMessage).toHaveBeenCalledWith(
      { icon: 'users', text: 'In a meeting', clearAfter: '1-hour' },
      { headers: { 'If-Match': '"3"' } },
    );
    expect(request.mock.calls[0]?.[1]).toMatchObject({ mode: 'exclusive' });
  });

  it('saves without If-Match when no version is known', async () => {
    await api.save({ icon: 'chat', text: 'Back at 2', clearAfter: 'never' }, null, 'u-camille');

    expect(auth.setStatusMessage).toHaveBeenCalledWith(expect.anything(), { headers: {} });
  });

  it('clears with If-Match and reads the new version from the ETag', async () => {
    const snapshot: StatusMessageSnapshot = await api.clear(4, 'u-camille');

    expect(auth.clearStatusMessage).toHaveBeenCalledWith({
      headers: { 'If-Match': '"4"' },
      observe: 'response',
    });
    expect(snapshot).toEqual({ message: null, version: 5 });
  });

  it('tells no version when the clear answer exposes no ETag', async () => {
    auth.clearStatusMessage.mockReturnValue(of(new HttpResponse({ status: 204 })));

    await expect(api.clear(4, 'u-camille')).resolves.toEqual({ message: null, version: null });
  });

  it('reports a write that could not be sent', async () => {
    auth.getCurrentUser.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 0 })));

    await expect(
      api.save({ icon: 'chat', text: 'Back at 2', clearAfter: 'never' }, 4, 'u-camille'),
    ).rejects.toBeInstanceOf(WriteNotSentError);
    expect(auth.setStatusMessage).not.toHaveBeenCalled();
  });

  it('reports a session held by none as an account change', async () => {
    auth.getCurrentUser.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 401 })));

    await expect(api.clear(4, 'u-camille')).rejects.toBeInstanceOf(AccountChangedError);
  });

  it('gives up waiting for a write after 10 seconds', async () => {
    vi.useFakeTimers();
    auth.setStatusMessage.mockReturnValue(NEVER);

    const saving: Promise<StatusMessageSnapshot> = api.save(
      { icon: 'chat', text: 'Back at 2', clearAfter: 'never' },
      4,
      'u-camille',
    );
    const outcome: Promise<void> = expect(saving).rejects.toBeInstanceOf(TimeoutError);
    await vi.advanceTimersByTimeAsync(10_000);

    await outcome;
  });

  it('releases the session lock and sends nothing when the account check never answers', async () => {
    vi.useFakeTimers();
    auth.getCurrentUser.mockReturnValue(NEVER);

    const saving: Promise<StatusMessageSnapshot> = api.save(
      { icon: 'chat', text: 'Back at 2', clearAfter: 'never' },
      4,
      'u-camille',
    );
    const outcome: Promise<void> = expect(saving).rejects.toBeInstanceOf(WriteNotSentError);
    await vi.advanceTimersByTimeAsync(8_000);

    await outcome;
    expect(request.mock.calls[0]?.[1]).toMatchObject({ mode: 'exclusive' });
    await expect(request.mock.results[0]?.value).rejects.toBeInstanceOf(TimeoutError);
    expect(auth.setStatusMessage).not.toHaveBeenCalled();
  });
});
