import { HttpErrorResponse } from '@angular/common/http';
import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '@cadenway/api-client';
import { CwToastService } from '@cadenway/ui/components/toast';
import { NEVER, of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { RealtimeConnection } from '@core/realtime';

import { WriteOutcomeUnknownError } from '@features/auth';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
  type WorkspaceUser,
} from '@features/workspace/ports/workspace-context';

import { AccountChangedError } from '../../data-access/services/notification-preferences-api/account-changed.error';
import { WriteNotSentError } from '../../data-access/services/notification-preferences-api/write-not-sent.error';
import { StatusMessageApi } from '../../data-access/services/status-message-api/status-message-api.service';
import type {
  StatusMessage,
  StatusMessageSnapshot,
  StatusMessageWriteOutcome,
} from '../../models/status-message/status-message.interface';
import { STATUS_MESSAGE_SETTLE_DELAYS_MS } from './status-message-settle-delays.token';
import { StatusMessageStore } from './status-message.store';

/**
 * Constant CAMILLE
 *
 * @description
 * Camille Martin, signed in to Atelier Nord.
 *
 * @type {WorkspaceUser}
 */
const CAMILLE: WorkspaceUser = {
  id: 'u-camille',
  name: 'Camille Martin',
  firstName: 'Camille',
  displayName: null,
  email: 'camille.martin@ateliernord.fr',
  initials: 'CM',
};

/**
 * Constant NORA
 *
 * @description
 * Nora Robert, who signs in after Camille in some specs.
 *
 * @type {WorkspaceUser}
 */
const NORA: WorkspaceUser = {
  ...CAMILLE,
  id: 'u-nora',
  name: 'Nora Robert',
  firstName: 'Nora',
  email: 'nora.robert@ateliernord.fr',
  initials: 'NR',
};

/**
 * Constant NOW
 *
 * @description
 * The instant the specs run at.
 *
 * @type {number}
 */
const NOW: number = Date.parse('2026-11-24T09:00:00Z');

/**
 * Constant MEETING
 *
 * @description
 * `In a meeting` for 1 hour.
 *
 * @type {StatusMessage}
 */
const MEETING: StatusMessage = {
  icon: 'users',
  text: 'In a meeting',
  clearAfter: '1-hour',
  clearsAt: NOW + 3_600_000,
};

/**
 * Constant FOCUS
 *
 * @description
 * `Focusing` until cleared.
 *
 * @type {StatusMessage}
 */
const FOCUS: StatusMessage = {
  icon: 'headphones',
  text: 'Focusing',
  clearAfter: 'never',
  clearsAt: null,
};

/**
 * Function problem
 *
 * @description
 * A refusal of the gateway.
 *
 * @param {number} status - Its status.
 * @param {string} code - Its code.
 * @returns {HttpErrorResponse} The refusal.
 */
function problem(status: number, code: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { status, code } });
}

describe('StatusMessageStore', () => {
  let user: WritableSignal<WorkspaceUser>;
  let api: { read: Mock; save: Mock; clear: Mock };
  let toasts: { success: Mock; error: Mock; warning: Mock; show: Mock };
  let store: InstanceType<typeof StatusMessageStore>;

  /**
   * Function start
   *
   * @description
   * Creates the store and lets its first read land.
   *
   * @returns {Promise<void>} Resolves once bound and read.
   */
  async function start(): Promise<void> {
    store = TestBed.inject(StatusMessageStore);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
  }

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    user = signal(CAMILLE);
    api = {
      read: vi.fn((): Promise<StatusMessageSnapshot> =>
        Promise.resolve({ message: MEETING, version: 4 }),
      ),
      save: vi.fn((): Promise<StatusMessageSnapshot> =>
        Promise.resolve({ message: FOCUS, version: 5 }),
      ),
      clear: vi.fn((): Promise<StatusMessageSnapshot> =>
        Promise.resolve({ message: null, version: 5 }),
      ),
    };
    toasts = { success: vi.fn(), error: vi.fn(), warning: vi.fn(), show: vi.fn() };
    const workspace: WorkspaceContextPort = {
      user,
      organization: signal({
        id: 'o1',
        slug: 'atelier-nord',
        name: 'Atelier Nord',
        initials: 'AN',
        role: 'owner',
        plan: 'team',
      }),
      role: signal('owner'),
      can: () => true,
    };
    TestBed.configureTestingModule({
      providers: [
        StatusMessageStore,
        { provide: STATUS_MESSAGE_SETTLE_DELAYS_MS, useValue: [10, 20, 30] },
        { provide: StatusMessageApi, useValue: api },
        { provide: WORKSPACE_CONTEXT, useValue: workspace },
        { provide: CwToastService, useValue: toasts },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('reads the message of the workspace account once bound', async () => {
    await start();

    expect(api.read).toHaveBeenCalledWith('u-camille');
    expect(store.message()).toEqual(MEETING);
    expect(store.loaded()).toBe(true);
  });

  it('keeps a failed read apart from no message, and reads again on load', async () => {
    api.read.mockRejectedValueOnce(problem(503, 'service.unavailable'));
    await start();

    expect(store.readFailed()).toBe(true);
    expect(store.message()).toBeNull();

    await store.load();

    expect(store.readFailed()).toBe(false);
    expect(store.message()).toEqual(MEETING);
  });

  it('saves with the version read and toasts the message', async () => {
    await start();

    const outcome: StatusMessageWriteOutcome = await store.save(
      {
        icon: 'headphones',
        text: '  Focusing ',
        clearAfter: 'never',
      },
      4,
    );

    expect(outcome).toBe('saved');
    expect(api.save).toHaveBeenCalledWith(
      { icon: 'headphones', text: 'Focusing', clearAfter: 'never' },
      4,
      'u-camille',
    );
    expect(store.message()).toEqual(FOCUS);
    expect(toasts.success).toHaveBeenCalledWith('Status message set', {
      description: 'Focusing',
    });
  });

  it('says in the toast when the saved message is cleared', async () => {
    api.save.mockResolvedValueOnce({ message: MEETING, version: 5 });
    await start();

    await store.save({ icon: 'users', text: 'In a meeting', clearAfter: '1-hour' }, 4);

    expect(toasts.success).toHaveBeenCalledWith('Status message set', {
      description: 'In a meeting · cleared after 1 h',
    });
  });

  it('clears instead of saving an empty text', async () => {
    await start();

    const outcome: StatusMessageWriteOutcome = await store.save(
      {
        icon: 'chat',
        text: '   ',
        clearAfter: 'never',
      },
      4,
    );

    expect(outcome).toBe('cleared');
    expect(api.save).not.toHaveBeenCalled();
    expect(api.clear).toHaveBeenCalledWith(4, 'u-camille');
    expect(store.message()).toBeNull();
    expect(toasts.success).toHaveBeenCalledWith('Status message cleared', {
      description: 'Your colleagues no longer see a message next to your name.',
    });
  });

  it('reads again after a clear whose answer tells no version', async () => {
    api.clear.mockResolvedValueOnce({ message: null, version: null });
    await start();
    api.read.mockResolvedValueOnce({ message: null, version: 6 });

    await store.clear(4);
    await vi.advanceTimersByTimeAsync(0);

    expect(api.read).toHaveBeenCalledTimes(2);
    expect(store.version()).toBe(6);
  });

  it('shows the current message and a notice when the message changed elsewhere', async () => {
    api.save.mockRejectedValueOnce(problem(412, 'request.version-mismatch'));
    await start();
    api.read.mockResolvedValueOnce({ message: FOCUS, version: 7 });

    const outcome: StatusMessageWriteOutcome = await store.save(
      {
        icon: 'car',
        text: 'Commuting',
        clearAfter: '30-minutes',
      },
      4,
    );

    expect(outcome).toBe('outdated');
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(store.message()).toEqual(FOCUS);
    expect(toasts.warning).toHaveBeenCalledWith(
      'Your status message changed in the meantime',
      expect.anything(),
    );
  });

  it('reads rather than resends a save whose answer is lost, and counts it once shown', async () => {
    api.save.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    await start();
    api.read.mockResolvedValueOnce({ message: FOCUS, version: 5 });

    const outcome: StatusMessageWriteOutcome = await store.save(
      {
        icon: 'headphones',
        text: 'Focusing',
        clearAfter: 'never',
      },
      4,
    );

    expect(outcome).toBe('saved');
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(toasts.success).toHaveBeenCalledWith('Status message set', expect.anything());
  });

  it('reads rather than resends a save the session lock bound cut short', async () => {
    api.save.mockRejectedValueOnce(new WriteOutcomeUnknownError(20_000));
    await start();
    api.read.mockResolvedValueOnce({ message: FOCUS, version: 5 });

    const outcome: StatusMessageWriteOutcome = await store.save(
      {
        icon: 'headphones',
        text: 'Focusing',
        clearAfter: 'never',
      },
      4,
    );

    expect(outcome).toBe('saved');
    expect(api.save).toHaveBeenCalledTimes(1);
  });

  it('never takes a read showing another message for a failed save', async () => {
    api.save.mockRejectedValueOnce(problem(503, 'service.unavailable'));
    await start();

    const saving: Promise<StatusMessageWriteOutcome> = store.save(
      { icon: 'headphones', text: 'Focusing', clearAfter: 'never' },
      4,
    );
    await vi.advanceTimersByTimeAsync(60);

    expect(await saving).toBe('unknown');
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(api.read).toHaveBeenCalledTimes(5);
    expect(store.message()).toEqual(MEETING);
    expect(toasts.warning).toHaveBeenCalledWith('Your status message could not be confirmed', {
      description: 'It may still be applied: check it again in a moment.',
    });
    expect(toasts.error).not.toHaveBeenCalled();
  });

  it('confirms a save that lands after the first read again', async () => {
    api.save.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    await start();
    api.read
      .mockResolvedValueOnce({ message: MEETING, version: 4 })
      .mockResolvedValueOnce({ message: FOCUS, version: 5 });

    const saving: Promise<StatusMessageWriteOutcome> = store.save(
      { icon: 'headphones', text: 'Focusing', clearAfter: 'never' },
      4,
    );
    expect(store.writing()).toBe('save');
    await vi.advanceTimersByTimeAsync(10);

    expect(await saving).toBe('saved');
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(api.read).toHaveBeenCalledTimes(3);
    expect(store.message()).toEqual(FOCUS);
    expect(store.writing()).toBeNull();
    expect(toasts.success).toHaveBeenCalledWith('Status message set', expect.anything());
    expect(toasts.warning).not.toHaveBeenCalled();
  });

  it('keeps the outcome unknown when the reads after a lost answer fail too', async () => {
    api.clear.mockRejectedValueOnce(new Error('timeout'));
    await start();
    api.read.mockRejectedValue(new HttpErrorResponse({ status: 0 }));

    const clearing: Promise<StatusMessageWriteOutcome> = store.clear(4);
    await vi.advanceTimersByTimeAsync(60);

    expect(await clearing).toBe('unknown');
    expect(api.clear).toHaveBeenCalledTimes(1);
    expect(store.message()).toEqual(MEETING);
    expect(toasts.warning).toHaveBeenCalledWith('Your status message could not be confirmed', {
      description: 'It may still be applied: check it again in a moment.',
    });
  });

  it('toasts a refusal and keeps the confirmed message', async () => {
    api.save.mockRejectedValueOnce(problem(400, 'request.invalid'));
    await start();

    const outcome: StatusMessageWriteOutcome = await store.save(
      {
        icon: 'chat',
        text: 'Back at 2',
        clearAfter: 'never',
      },
      4,
    );

    expect(outcome).toBe('failed');
    expect(api.read).toHaveBeenCalledTimes(1);
    expect(store.message()).toEqual(MEETING);
    expect(toasts.error).toHaveBeenCalledWith(
      'The status message could not be saved',
      expect.anything(),
    );
  });

  it('counts a write that was never sent as a failure, with no read again', async () => {
    api.clear.mockRejectedValueOnce(new WriteNotSentError(new Error('locks')));
    await start();

    expect(await store.clear(4)).toBe('failed');
    expect(api.read).toHaveBeenCalledTimes(1);
    expect(toasts.error).toHaveBeenCalledWith(
      'The status message could not be cleared',
      expect.anything(),
    );
  });

  it('stops silently when the session holds another account', async () => {
    api.save.mockRejectedValueOnce(new AccountChangedError());
    await start();

    expect(await store.save({ icon: 'chat', text: 'Back at 2', clearAfter: 'never' }, 4)).toBe(
      'cancelled',
    );
    expect(toasts.error).not.toHaveBeenCalled();
    expect(toasts.warning).not.toHaveBeenCalled();
  });

  it('runs one write at a time', async () => {
    let finish: (snapshot: StatusMessageSnapshot) => void = () => undefined;
    api.save.mockReturnValueOnce(
      new Promise<StatusMessageSnapshot>((resolve) => {
        finish = resolve;
      }),
    );
    await start();

    const first: Promise<StatusMessageWriteOutcome> = store.save(
      {
        icon: 'headphones',
        text: 'Focusing',
        clearAfter: 'never',
      },
      4,
    );
    expect(store.writing()).toBe('save');
    expect(await store.clear(4)).toBe('skipped');
    finish({ message: FOCUS, version: 5 });

    expect(await first).toBe('saved');
    expect(store.writing()).toBeNull();
  });

  it('hides the message at clearsAt without a request', async () => {
    await start();

    await vi.advanceTimersByTimeAsync(3_599_000);
    expect(store.message()).toEqual(MEETING);
    await vi.advanceTimersByTimeAsync(1_000);

    expect(store.message()).toBeNull();
    expect(api.read).toHaveBeenCalledTimes(1);
  });

  it('never replaces a newer version with an older read', async () => {
    let answer: (snapshot: StatusMessageSnapshot) => void = () => undefined;
    await start();
    api.read.mockReturnValueOnce(
      new Promise<StatusMessageSnapshot>((resolve) => {
        answer = resolve;
      }),
    );

    const reading: Promise<void> = store.load();
    await store.save({ icon: 'headphones', text: 'Focusing', clearAfter: 'never' }, 4);
    answer({ message: MEETING, version: 4 });
    await reading;

    expect(store.message()).toEqual(FOCUS);
  });

  it('drops the message of another account and reads the new one', async () => {
    let late: (snapshot: StatusMessageSnapshot) => void = () => undefined;
    await start();
    api.read.mockReturnValueOnce(
      new Promise<StatusMessageSnapshot>((resolve) => {
        late = resolve;
      }),
    );
    const stale: Promise<void> = store.load();
    api.read.mockResolvedValueOnce({ message: null, version: 2 });

    user.set(NORA);
    expect(store.message()).toBeNull();
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
    late({ message: MEETING, version: 9 });
    await stale;

    expect(api.read).toHaveBeenLastCalledWith('u-nora');
    expect(store.message()).toBeNull();
    expect(store.loaded()).toBe(true);
  });

  it('tells the version the message was read at', async () => {
    await start();

    expect(store.version()).toBe(4);
  });

  it('sends the version the draft started from, not a newer one read meanwhile', async () => {
    api.save.mockRejectedValueOnce(problem(412, 'request.version-mismatch'));
    await start();
    api.read.mockResolvedValue({ message: FOCUS, version: 7 });
    await store.load();
    expect(store.version()).toBe(7);

    const outcome: StatusMessageWriteOutcome = await store.save(
      { icon: 'car', text: 'Commuting', clearAfter: '30-minutes' },
      4,
    );

    expect(api.save).toHaveBeenCalledWith(
      { icon: 'car', text: 'Commuting', clearAfter: '30-minutes' },
      4,
      'u-camille',
    );
    expect(outcome).toBe('outdated');
    expect(store.message()).toEqual(FOCUS);
  });

  it('writes nothing before a read confirmed a version', async () => {
    api.read.mockRejectedValueOnce(problem(503, 'service.unavailable'));
    await start();

    expect(store.version()).toBeNull();
    expect(await store.save({ icon: 'chat', text: 'Back at 2', clearAfter: 'never' }, 0)).toBe(
      'skipped',
    );
    expect(await store.clear(0)).toBe('skipped');
    expect(api.save).not.toHaveBeenCalled();
    expect(api.clear).not.toHaveBeenCalled();
  });

  it('drops a read started before a clear whose answer tells no version', async () => {
    let stale: (snapshot: StatusMessageSnapshot) => void = () => undefined;
    let fresh: (snapshot: StatusMessageSnapshot) => void = () => undefined;
    api.clear.mockResolvedValueOnce({ message: null, version: null });
    await start();
    api.read
      .mockReturnValueOnce(
        new Promise<StatusMessageSnapshot>((resolve) => {
          stale = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise<StatusMessageSnapshot>((resolve) => {
          fresh = resolve;
        }),
      );
    const reading: Promise<void> = store.load();

    expect(await store.clear(4)).toBe('cleared');
    stale({ message: MEETING, version: 4 });
    await reading;

    expect(store.message()).toBeNull();
    expect(store.version()).toBeNull();
    fresh({ message: null, version: 5 });
    await vi.advanceTimersByTimeAsync(0);
    expect(store.version()).toBe(5);
  });

  it('waits for the write on its way, the reads settling it included', async () => {
    api.save.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    await start();
    let settled: boolean = false;

    void store.save({ icon: 'headphones', text: 'Focusing', clearAfter: 'never' }, 4);
    const waiting: Promise<void> = store.settled().then(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(20);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(40);
    await waiting;

    expect(settled).toBe(true);
  });

  it('keeps a renewal unknown when the read again shows the same message at the same version', async () => {
    api.save.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    await start();

    const saving: Promise<StatusMessageWriteOutcome> = store.save(
      { icon: 'users', text: 'In a meeting', clearAfter: '1-hour' },
      4,
    );
    await vi.advanceTimersByTimeAsync(60);

    expect(await saving).toBe('unknown');
    expect(api.read).toHaveBeenCalledTimes(5);
    expect(toasts.success).not.toHaveBeenCalled();
  });

  it('confirms a renewal once a read shows the same message at a newer version', async () => {
    api.save.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    await start();
    api.read
      .mockResolvedValueOnce({ message: MEETING, version: 4 })
      .mockResolvedValueOnce({ message: { ...MEETING, clearsAt: NOW + 7_200_000 }, version: 5 });

    const saving: Promise<StatusMessageWriteOutcome> = store.save(
      { icon: 'users', text: 'In a meeting', clearAfter: '1-hour' },
      4,
    );
    await vi.advanceTimersByTimeAsync(10);

    expect(await saving).toBe('saved');
    expect(store.version()).toBe(5);
  });

  it('keeps a clear unknown while no read shows a newer version', async () => {
    api.clear.mockRejectedValueOnce(new HttpErrorResponse({ status: 504 }));
    await start();
    api.read.mockResolvedValue({ message: null, version: 4 });

    const clearing: Promise<StatusMessageWriteOutcome> = store.clear(4);
    await vi.advanceTimersByTimeAsync(60);

    expect(await clearing).toBe('unknown');
  });

  it('ends a write whose account check never answers as not sent, without holding the lock', async () => {
    const getCurrentUser: Mock = vi.fn(() => of({ id: 'u-camille' }));
    const setStatusMessage: Mock = vi.fn();
    const lock: Mock = vi.fn(
      (_name: string, _options: LockOptions, run: () => Promise<void>): Promise<void> => run(),
    );
    vi.stubGlobal('navigator', { locks: { request: lock } });
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        StatusMessageStore,
        StatusMessageApi,
        { provide: STATUS_MESSAGE_SETTLE_DELAYS_MS, useValue: [10, 20, 30] },
        {
          provide: AuthService,
          useValue: {
            getCurrentUser,
            getStatusMessage: vi.fn(() =>
              of({
                statusMessage: {
                  icon: 'users',
                  text: 'In a meeting',
                  clearAfter: '1-hour',
                  clearsAt: new Date(NOW + 3_600_000).toISOString(),
                },
                version: 4,
              }),
            ),
            setStatusMessage,
          },
        },
        {
          provide: WORKSPACE_CONTEXT,
          useValue: {
            user,
            organization: signal({
              id: 'o1',
              slug: 'atelier-nord',
              name: 'Atelier Nord',
              initials: 'AN',
              role: 'owner',
              plan: 'team',
            }),
            role: signal('owner'),
            can: () => true,
          },
        },
        { provide: CwToastService, useValue: toasts },
      ],
    });
    await start();
    expect(store.version()).toBe(4);
    getCurrentUser.mockReturnValue(NEVER);

    const saving: Promise<StatusMessageWriteOutcome> = store.save(
      { icon: 'chat', text: 'Back at 2', clearAfter: 'never' },
      4,
    );
    expect(store.writing()).toBe('save');
    await vi.advanceTimersByTimeAsync(8_000);

    expect(await saving).toBe('failed');
    expect(store.writing()).toBeNull();
    expect(setStatusMessage).not.toHaveBeenCalled();
    expect(lock.mock.calls.at(-1)?.[1]).toMatchObject({ mode: 'exclusive' });
    await expect(lock.mock.results.at(-1)?.value).rejects.toThrow();
    expect(toasts.error).toHaveBeenCalledWith(
      'The status message could not be saved',
      expect.anything(),
    );
  });

  it('ignores the failure of a read a newer read has superseded', async () => {
    let fail: (error: unknown) => void = () => undefined;
    await start();
    api.read
      .mockReturnValueOnce(
        new Promise<StatusMessageSnapshot>((_resolve, reject) => {
          fail = reject;
        }),
      )
      .mockResolvedValueOnce({ message: FOCUS, version: 5 });

    const older: Promise<void> = store.load();
    await store.load();
    fail(problem(503, 'service.unavailable'));
    await older;

    expect(store.readFailed()).toBe(false);
    expect(store.message()).toEqual(FOCUS);
  });

  it('ignores the failure of a read a write has superseded', async () => {
    let fail: (error: unknown) => void = () => undefined;
    await start();
    api.read.mockReturnValueOnce(
      new Promise<StatusMessageSnapshot>((_resolve, reject) => {
        fail = reject;
      }),
    );

    const older: Promise<void> = store.load();
    expect(await store.save({ icon: 'headphones', text: 'Focusing', clearAfter: 'never' }, 4)).toBe(
      'saved',
    );
    fail(problem(503, 'service.unavailable'));
    await older;

    expect(store.readFailed()).toBe(false);
    expect(store.message()).toEqual(FOCUS);
  });

  it('still reports the failure of the latest read', async () => {
    let fail: (error: unknown) => void = () => undefined;
    await start();
    api.read.mockReturnValueOnce(
      new Promise<StatusMessageSnapshot>((_resolve, reject) => {
        fail = reject;
      }),
    );

    const latest: Promise<void> = store.load();
    fail(problem(503, 'service.unavailable'));
    await latest;

    expect(store.readFailed()).toBe(true);
  });

  it('reports a read failure when the write started after it fails too', async () => {
    let fail: (error: unknown) => void = () => undefined;
    api.save.mockRejectedValueOnce(problem(400, 'request.invalid'));
    await start();
    api.read.mockReturnValueOnce(
      new Promise<StatusMessageSnapshot>((_resolve, reject) => {
        fail = reject;
      }),
    );

    const refreshing: Promise<void> = store.load();
    expect(await store.save({ icon: 'chat', text: 'Back at 2', clearAfter: 'never' }, 4)).toBe(
      'failed',
    );
    fail(problem(503, 'service.unavailable'));
    await refreshing;

    expect(store.readFailed()).toBe(true);
    expect(store.message()).toEqual(MEETING);
  });

  it('reports the failure of a read when only an older read answered after it started', async () => {
    let answerOlder: (snapshot: StatusMessageSnapshot) => void = () => undefined;
    let failNewer: (error: unknown) => void = () => undefined;
    await start();
    api.read
      .mockReturnValueOnce(
        new Promise<StatusMessageSnapshot>((resolve) => {
          answerOlder = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise<StatusMessageSnapshot>((_resolve, reject) => {
          failNewer = reject;
        }),
      );

    const older: Promise<void> = store.load();
    const newer: Promise<void> = store.load();
    answerOlder({ message: MEETING, version: 4 });
    await older;
    failNewer(problem(503, 'service.unavailable'));
    await newer;

    expect(store.readFailed()).toBe(true);
  });

  it('keeps the failure of a newer read when an older read answers after it', async () => {
    let answerOlder: (snapshot: StatusMessageSnapshot) => void = () => undefined;
    let failNewer: (error: unknown) => void = () => undefined;
    await start();
    api.read
      .mockReturnValueOnce(
        new Promise<StatusMessageSnapshot>((resolve) => {
          answerOlder = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise<StatusMessageSnapshot>((_resolve, reject) => {
          failNewer = reject;
        }),
      );

    const older: Promise<void> = store.load();
    const newer: Promise<void> = store.load();
    failNewer(problem(503, 'service.unavailable'));
    await newer;
    expect(store.readFailed()).toBe(true);
    answerOlder({ message: FOCUS, version: 5 });
    await older;

    expect(store.readFailed()).toBe(true);
    expect(store.message()).toEqual(FOCUS);
    api.read.mockResolvedValueOnce({ message: FOCUS, version: 5 });
    await store.load();
    expect(store.readFailed()).toBe(false);
  });

  describe('with realtime', () => {
    let notices: Subject<number>;
    let reconnects: Subject<void>;

    beforeEach(() => {
      notices = new Subject<number>();
      reconnects = new Subject<void>();
      TestBed.configureTestingModule({
        providers: [
          {
            provide: RealtimeConnection,
            useValue: { ownStatusMessageChanges: notices, reconnected: reconnects },
          },
        ],
      });
    });

    it('reads the message again for a newer notice and ignores a repeated or older one', async () => {
      await start();
      api.read.mockResolvedValueOnce({ message: FOCUS, version: 5 });

      notices.next(4);
      notices.next(5);
      await vi.advanceTimersByTimeAsync(0);
      notices.next(5);
      notices.next(3);
      await vi.advanceTimersByTimeAsync(0);

      expect(api.read).toHaveBeenCalledTimes(2);
      expect(store.message()).toEqual(FOCUS);
      expect(store.version()).toBe(5);
    });

    it('reads once more for a notice that arrives during a read answered behind it', async () => {
      let first: (snapshot: StatusMessageSnapshot) => void = () => undefined;
      await start();
      api.read
        .mockReturnValueOnce(
          new Promise<StatusMessageSnapshot>((resolve) => {
            first = resolve;
          }),
        )
        .mockResolvedValueOnce({ message: null, version: 6 });

      notices.next(5);
      notices.next(6);
      first({ message: FOCUS, version: 5 });
      await vi.advanceTimersByTimeAsync(0);

      expect(api.read).toHaveBeenCalledTimes(3);
      expect(store.message()).toBeNull();
      expect(store.version()).toBe(6);
    });

    it('tries a read behind the notice again after each wait, then stops at the bound', async () => {
      await start();

      notices.next(9);
      await vi.advanceTimersByTimeAsync(0);
      expect(api.read).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(10);
      expect(api.read).toHaveBeenCalledTimes(3);
      await vi.advanceTimersByTimeAsync(20);
      expect(api.read).toHaveBeenCalledTimes(4);
      await vi.advanceTimersByTimeAsync(30);
      expect(api.read).toHaveBeenCalledTimes(5);
      await vi.advanceTimersByTimeAsync(60_000);

      expect(api.read).toHaveBeenCalledTimes(5);
      expect(store.version()).toBe(4);
    });

    it('tries a failed read for a notice again and shows what the retry answers', async () => {
      await start();
      api.read
        .mockRejectedValueOnce(problem(503, 'service.unavailable'))
        .mockResolvedValueOnce({ message: FOCUS, version: 5 });

      notices.next(5);
      await vi.advanceTimersByTimeAsync(0);
      expect(store.message()).toEqual(MEETING);
      await vi.advanceTimersByTimeAsync(10);
      await vi.advanceTimersByTimeAsync(60_000);

      expect(api.read).toHaveBeenCalledTimes(3);
      expect(store.message()).toEqual(FOCUS);
      expect(store.version()).toBe(5);
    });

    it('tries again a notice read dropped by an overlapping save, never undoing the save', async () => {
      let answer: (snapshot: StatusMessageSnapshot) => void = () => undefined;
      await start();
      api.read
        .mockReturnValueOnce(
          new Promise<StatusMessageSnapshot>((resolve) => {
            answer = resolve;
          }),
        )
        .mockResolvedValue({ message: null, version: 6 });

      notices.next(6);
      await vi.advanceTimersByTimeAsync(0);
      await store.save({ icon: 'headphones', text: 'Focusing', clearAfter: 'never' }, 4);
      answer({ message: MEETING, version: 6 });
      await vi.advanceTimersByTimeAsync(0);
      expect(store.message()).toEqual(FOCUS);
      expect(store.version()).toBe(5);
      await vi.advanceTimersByTimeAsync(10);
      await vi.advanceTimersByTimeAsync(60_000);

      expect(api.read).toHaveBeenCalledTimes(3);
      expect(store.message()).toBeNull();
      expect(store.version()).toBe(6);
    });

    it('stops trying again once a save reaches the noticed version', async () => {
      let answer: (snapshot: StatusMessageSnapshot) => void = () => undefined;
      await start();
      api.read.mockReturnValueOnce(
        new Promise<StatusMessageSnapshot>((resolve) => {
          answer = resolve;
        }),
      );

      notices.next(5);
      await vi.advanceTimersByTimeAsync(0);
      await store.save({ icon: 'headphones', text: 'Focusing', clearAfter: 'never' }, 4);
      answer({ message: MEETING, version: 4 });
      await vi.advanceTimersByTimeAsync(60_000);

      expect(api.read).toHaveBeenCalledTimes(2);
      expect(store.message()).toEqual(FOCUS);
      expect(store.version()).toBe(5);
    });

    it('reads the message again after a reconnect', async () => {
      await start();
      api.read.mockResolvedValueOnce({ message: FOCUS, version: 5 });

      reconnects.next();
      await vi.advanceTimersByTimeAsync(0);

      expect(api.read).toHaveBeenCalledTimes(2);
      expect(store.message()).toEqual(FOCUS);
    });

    it('follows a notice of a new account while a read of the previous one is pending', async () => {
      let late: (snapshot: StatusMessageSnapshot) => void = () => undefined;
      await start();
      api.read.mockReturnValueOnce(
        new Promise<StatusMessageSnapshot>((resolve) => {
          late = resolve;
        }),
      );
      notices.next(5);
      await vi.advanceTimersByTimeAsync(0);
      api.read
        .mockResolvedValueOnce({ message: null, version: 2 })
        .mockResolvedValueOnce({ message: FOCUS, version: 3 });

      user.set(NORA);
      TestBed.tick();
      notices.next(3);
      await vi.advanceTimersByTimeAsync(0);
      late({ message: MEETING, version: 5 });
      await vi.advanceTimersByTimeAsync(60_000);

      expect(api.read).toHaveBeenCalledTimes(4);
      expect(api.read).toHaveBeenLastCalledWith('u-nora');
      expect(store.message()).toEqual(FOCUS);
      expect(store.version()).toBe(3);
    });

    it('follows a notice of a new account while the previous one waits to read again', async () => {
      await start();
      notices.next(9);
      await vi.advanceTimersByTimeAsync(0);
      expect(api.read).toHaveBeenCalledTimes(2);
      api.read
        .mockResolvedValueOnce({ message: null, version: 2 })
        .mockResolvedValueOnce({ message: FOCUS, version: 3 });

      user.set(NORA);
      TestBed.tick();
      notices.next(3);
      await vi.advanceTimersByTimeAsync(60_000);

      expect(api.read).toHaveBeenCalledTimes(4);
      expect(api.read).toHaveBeenLastCalledWith('u-nora');
      expect(store.message()).toEqual(FOCUS);
      expect(store.version()).toBe(3);
    });
  });
});
