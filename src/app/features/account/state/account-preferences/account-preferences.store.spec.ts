import { HttpErrorResponse } from '@angular/common/http';
import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CwToastService } from '@cadenway/ui/components/toast';
import { firstValueFrom, NEVER, timeout } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { ShortcutsService } from '@core/shortcuts';
import { MotionService, REDUCED_MOTION_ATTRIBUTE } from '@core/theme';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
  type WorkspaceUser,
} from '@features/workspace/ports/workspace-context';

import { AccountPreferencesApi } from '../../data-access/services/account-preferences-api/account-preferences-api.service';
import { AccountChangedError } from '../../data-access/services/notification-preferences-api/account-changed.error';
import { WriteNotSentError } from '../../data-access/services/notification-preferences-api/write-not-sent.error';
import {
  type AccountPreferenceChange,
  type AccountPreferences,
  type AccountPreferencesSettings,
  type AccountPreferencesWrite,
  DEFAULT_ACCOUNT_PREFERENCES,
} from '../../models/account-preferences/account-preferences.interface';
import { ACCOUNT_PREFERENCES_SETTLE_DELAYS_MS } from './account-preferences-settle-delays.token';
import { AccountPreferencesStore } from './account-preferences.store';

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
 * Nora Robert, who signs in after Camille.
 *
 * @type {WorkspaceUser}
 */
const NORA: WorkspaceUser = { ...CAMILLE, id: 'u-nora', name: 'Nora Robert', initials: 'NR' };

/**
 * Constant SAVED
 *
 * @description
 * Camille's preferences as identity-service stores them: the contract's defaults.
 *
 * @type {AccountPreferences}
 */
const SAVED: AccountPreferences = DEFAULT_ACCOUNT_PREFERENCES;

/**
 * Function settings
 *
 * @description
 * An account read or answer.
 *
 * @param {number} version - The account version.
 * @param {Partial<AccountPreferences> | null} changes - Changes over the saved preferences, or null for a server that does not serve them.
 * @returns {AccountPreferencesSettings} The settings.
 */
function settings(
  version: number,
  changes: Partial<AccountPreferences> | null = {},
): AccountPreferencesSettings {
  return { preferences: changes === null ? null : { ...SAVED, ...changes }, version };
}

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

describe('AccountPreferencesStore', () => {
  let user: WritableSignal<WorkspaceUser>;
  let api: {
    read: Mock<(userId: string) => Promise<AccountPreferencesSettings>>;
    write: Mock<
      (
        change: AccountPreferenceChange,
        version: number,
        userId: string,
      ) => Promise<AccountPreferencesWrite>
    >;
  };
  let toasts: { success: Mock; error: Mock; warning: Mock; dismiss: Mock };
  let store: InstanceType<typeof AccountPreferencesStore>;
  let server: Partial<AccountPreferences>;

  /**
   * Function start
   *
   * @description
   * Creates the store and lets its first read land.
   *
   * @returns {Promise<void>} Resolves once bound and read.
   */
  async function start(): Promise<void> {
    store = TestBed.inject(AccountPreferencesStore);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
  }

  /**
   * Function settle
   *
   * @description
   * Lets every pending write, read and wait run.
   *
   * @returns {Promise<void>} Resolves once idle.
   */
  async function settle(): Promise<void> {
    await vi.advanceTimersByTimeAsync(1_000);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    server = {};
    user = signal(CAMILLE);
    api = {
      read: vi.fn(() => Promise.resolve(settings(7))),
      write: vi.fn((change: AccountPreferenceChange, version: number) => {
        server = { ...server, [change.key]: change.value };
        return Promise.resolve({ settings: settings(version + 1, server), saved: true });
      }),
    };
    toasts = {
      success: vi.fn(),
      error: vi.fn(() => 'toast-error'),
      warning: vi.fn(),
      dismiss: vi.fn(),
    };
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
        AccountPreferencesStore,
        { provide: ACCOUNT_PREFERENCES_SETTLE_DELAYS_MS, useValue: [10, 20, 30] },
        { provide: AccountPreferencesApi, useValue: api },
        { provide: WORKSPACE_CONTEXT, useValue: workspace },
        { provide: CwToastService, useValue: toasts },
      ],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reads the preferences of the workspace account once bound and offers them', async () => {
    api.read.mockResolvedValueOnce(settings(7, { singleKeyShortcuts: false }));
    await start();

    expect(api.read).toHaveBeenCalledWith('u-camille');
    expect(store.supported()).toBe(true);
    expect(store.shown()).toEqual({ ...SAVED, singleKeyShortcuts: false });
    expect(TestBed.inject(ShortcutsService).singleKeyShortcutsEnabled()).toBe(false);
  });

  it('offers nothing and applies the defaults when the server does not serve the preferences', async () => {
    api.read.mockResolvedValueOnce(settings(7, null));
    await start();

    store.choose({ key: 'listDensity', value: 'compact' });
    await settle();

    expect(store.loaded()).toBe(true);
    expect(store.supported()).toBe(false);
    expect(store.shown()).toBeNull();
    expect(store.preferences()).toEqual(DEFAULT_ACCOUNT_PREFERENCES);
    expect(api.write).not.toHaveBeenCalled();
  });

  it('shows a pick at once, saves it alone against the version read and confirms it', async () => {
    await start();

    store.choose({ key: 'dateFormat', value: 'abbreviated' });

    expect(store.shown()?.dateFormat).toBe('abbreviated');
    await settle();
    expect(api.write).toHaveBeenCalledExactlyOnceWith(
      { key: 'dateFormat', value: 'abbreviated' },
      7,
      'u-camille',
    );
    expect(store.shown()?.dateFormat).toBe('abbreviated');
    expect(toasts.success).toHaveBeenCalledWith('Preference saved', {
      description: 'Date format: 8 Nov 2026. Applied on all your devices.',
    });
  });

  it('saves picks one at a time, each against the version the previous one answered', async () => {
    await start();

    store.choose({ key: 'listDensity', value: 'compact' });
    store.choose({ key: 'reducedMotion', value: true });
    await settle();

    expect(
      api.write.mock.calls.map(
        ([change, version]: [AccountPreferenceChange, number, string]): [string, number] => [
          change.key,
          version,
        ],
      ),
    ).toEqual([
      ['listDensity', 7],
      ['reducedMotion', 8],
    ]);
    expect(store.shown()).toEqual({ ...SAVED, listDensity: 'compact', reducedMotion: true });
    expect(toasts.success).not.toHaveBeenCalled();
  });

  it('sends nothing for a pick turned back to the saved value before its turn', async () => {
    await start();

    store.choose({ key: 'weekStart', value: 'sunday' });
    store.choose({ key: 'weekStart', value: 'monday' });
    await settle();

    expect(api.write).not.toHaveBeenCalled();
    expect(store.shown()?.weekStart).toBe('monday');
  });

  it('treats an answer without the preferences as not saved: back to the saved value, hidden, toasted', async () => {
    await start();
    api.write.mockResolvedValueOnce({ settings: settings(7, null), saved: false });

    store.choose({ key: 'singleKeyShortcuts', value: false });
    TestBed.tick();
    expect(TestBed.inject(ShortcutsService).singleKeyShortcutsEnabled()).toBe(false);
    await settle();

    expect(store.supported()).toBe(false);
    expect(store.preferences().singleKeyShortcuts).toBe(true);
    TestBed.tick();
    expect(TestBed.inject(ShortcutsService).singleKeyShortcutsEnabled()).toBe(true);
    expect(toasts.error).toHaveBeenCalledWith('Could not save', {
      description: 'The previous setting is back. Try again in a moment.',
    });
  });

  it('treats an answer carrying another value as not saved and shows the answered value', async () => {
    await start();
    api.write.mockResolvedValueOnce({ settings: settings(8), saved: false });

    store.choose({ key: 'listDensity', value: 'comfortable' });
    await settle();

    expect(store.shown()?.listDensity).toBe('standard');
    expect(toasts.error).toHaveBeenCalledTimes(1);
  });

  it('puts the saved value back with an error toast when the save is refused or never sent', async () => {
    await start();
    api.write
      .mockRejectedValueOnce(problem(400, 'request.invalid'))
      .mockRejectedValueOnce(new WriteNotSentError(new Error('lock')));

    store.choose({ key: 'reducedMotion', value: true });
    await settle();
    expect(store.shown()?.reducedMotion).toBe(false);
    store.choose({ key: 'weekStart', value: 'saturday' });
    await settle();

    expect(store.shown()?.weekStart).toBe('monday');
    expect(toasts.error).toHaveBeenCalledTimes(2);
    expect(toasts.dismiss).toHaveBeenCalledWith('toast-error');
    expect(api.read).toHaveBeenCalledTimes(1);
  });

  it('reads again on a version mismatch and sends the pick once more against the version read', async () => {
    await start();
    api.write.mockRejectedValueOnce(problem(412, 'request.version-mismatch'));
    api.read.mockResolvedValueOnce(settings(9, { dateFormat: 'iso' }));
    server = { dateFormat: 'iso' };

    store.choose({ key: 'listDensity', value: 'compact' });
    await settle();

    expect(
      api.write.mock.calls.map(
        ([, version]: [AccountPreferenceChange, number, string]): number => version,
      ),
    ).toEqual([7, 9]);
    expect(store.shown()).toEqual({ ...SAVED, dateFormat: 'iso', listDensity: 'compact' });
    expect(toasts.error).not.toHaveBeenCalled();
  });

  it('settles a version mismatch against a newer load, not against an older reread', async () => {
    let answer: (value: AccountPreferencesSettings) => void = (): void => undefined;
    await start();
    api.write.mockRejectedValueOnce(problem(412, 'request.version-mismatch'));
    api.read.mockReturnValueOnce(
      new Promise<AccountPreferencesSettings>(
        (resolve: (value: AccountPreferencesSettings) => void) => {
          answer = resolve;
        },
      ),
    );

    store.choose({ key: 'listDensity', value: 'compact' });
    await vi.advanceTimersByTimeAsync(0);
    expect(api.read).toHaveBeenCalledTimes(2);
    api.read.mockResolvedValueOnce(settings(9, { listDensity: 'comfortable' }));
    await store.load();
    answer(settings(8, { listDensity: 'compact' }));
    await settle();

    expect(
      api.write.mock.calls.map(
        ([, version]: [AccountPreferenceChange, number, string]): number => version,
      ),
    ).toEqual([7, 9]);
    expect(store.shown()?.listDensity).toBe('compact');
  });

  it('does not confirm a lost answer from an older reread once a newer load disagrees', async () => {
    let answer: (value: AccountPreferencesSettings) => void = (): void => undefined;
    await start();
    api.write.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    api.read.mockReturnValueOnce(
      new Promise<AccountPreferencesSettings>(
        (resolve: (value: AccountPreferencesSettings) => void) => {
          answer = resolve;
        },
      ),
    );

    store.choose({ key: 'weekStart', value: 'sunday' });
    await vi.advanceTimersByTimeAsync(0);
    api.read.mockResolvedValue(settings(9, { weekStart: 'saturday' }));
    await store.load();
    answer(settings(8, { weekStart: 'sunday' }));
    await settle();

    expect(api.write).toHaveBeenCalledTimes(1);
    expect(store.shown()?.weekStart).toBe('saturday');
    expect(toasts.success).not.toHaveBeenCalled();
    expect(toasts.warning).toHaveBeenCalledWith('Could not confirm the preference', {
      description:
        'The server did not answer. Your choice may still be saved: check it again in a moment.',
    });
  });

  it('confirms an unanswered write only by a later read holding it, and never sends it again', async () => {
    await start();
    api.write.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    api.read
      .mockResolvedValueOnce(settings(7))
      .mockResolvedValueOnce(settings(8, { weekStart: 'sunday' }));

    store.choose({ key: 'weekStart', value: 'sunday' });
    await settle();

    expect(api.write).toHaveBeenCalledTimes(1);
    expect(api.read).toHaveBeenCalledTimes(3);
    expect(store.shown()?.weekStart).toBe('sunday');
    expect(toasts.success).toHaveBeenCalledWith('Preference saved', {
      description: 'Week start: Sunday. Applied on all your devices.',
    });
  });

  it('settles a write that timed out by reading the account again, never sending it twice', async () => {
    await start();
    api.write.mockImplementationOnce((): Promise<AccountPreferencesWrite> =>
      firstValueFrom(NEVER.pipe(timeout({ first: 5 }))),
    );
    api.read.mockResolvedValueOnce(settings(8, { listDensity: 'compact' }));

    store.choose({ key: 'listDensity', value: 'compact' });
    await settle();

    expect(api.write).toHaveBeenCalledTimes(1);
    expect(api.read).toHaveBeenCalledTimes(2);
    expect(store.shown()?.listDensity).toBe('compact');
    expect(toasts.error).not.toHaveBeenCalled();
    expect(toasts.warning).not.toHaveBeenCalled();
  });

  it('shows the last read value with a warning when no read confirms an unanswered write', async () => {
    await start();
    api.write.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));

    store.choose({ key: 'reducedMotion', value: true });
    await settle();

    expect(api.write).toHaveBeenCalledTimes(1);
    expect(api.read).toHaveBeenCalledTimes(5);
    expect(store.shown()?.reducedMotion).toBe(false);
    expect(toasts.warning).toHaveBeenCalledWith('Could not confirm the preference', {
      description:
        'The server did not answer. Your choice may still be saved: check it again in a moment.',
    });
    expect(toasts.error).not.toHaveBeenCalled();
  });

  it('never lets a read of an older version replace a newer answer', async () => {
    let answer: (value: AccountPreferencesSettings) => void = (): void => undefined;
    await start();
    store.choose({ key: 'dateFormat', value: 'iso' });
    await settle();
    api.read.mockReturnValueOnce(
      new Promise<AccountPreferencesSettings>(
        (resolve: (value: AccountPreferencesSettings) => void) => {
          answer = resolve;
        },
      ),
    );

    const reading: Promise<void> = store.load();
    answer(settings(7));
    await reading;

    expect(store.shown()?.dateFormat).toBe('iso');
  });

  it('stops silently and shows the saved value when another account holds the session', async () => {
    await start();
    api.write.mockRejectedValueOnce(new AccountChangedError());

    store.choose({ key: 'listDensity', value: 'compact' });
    await settle();

    expect(store.shown()?.listDensity).toBe('standard');
    expect(toasts.error).not.toHaveBeenCalled();
    expect(toasts.warning).not.toHaveBeenCalled();
  });

  it('starts over for another account and drops the late answer of the previous one', async () => {
    let finish: (value: AccountPreferencesWrite) => void = (): void => undefined;
    await start();
    api.write.mockReturnValueOnce(
      new Promise<AccountPreferencesWrite>((resolve: (value: AccountPreferencesWrite) => void) => {
        finish = resolve;
      }),
    );
    store.choose({ key: 'dateFormat', value: 'iso' });
    await vi.advanceTimersByTimeAsync(0);
    api.read.mockResolvedValueOnce(settings(2, { weekStart: 'saturday' }));

    user.set(NORA);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
    finish({ settings: settings(8, { dateFormat: 'iso' }), saved: true });
    await settle();

    expect(api.read).toHaveBeenLastCalledWith('u-nora');
    expect(store.shown()).toEqual({ ...SAVED, weekStart: 'saturday' });
    expect(toasts.success).not.toHaveBeenCalled();
  });

  it('marks a failed first read, and clears it once a read lands', async () => {
    api.read.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    await start();

    expect(store.readFailed()).toBe(true);
    expect(store.supported()).toBe(false);

    await store.load();

    expect(store.readFailed()).toBe(false);
    expect(store.supported()).toBe(true);
  });

  it('reduces motion app-wide while the account asks for it, and follows the device once destroyed', async () => {
    api.read.mockResolvedValueOnce(settings(7, { reducedMotion: true }));
    await start();
    TestBed.tick();
    const motion: MotionService = TestBed.inject(MotionService);

    expect(motion.reduced()).toBe(true);
    expect(document.documentElement.hasAttribute(REDUCED_MOTION_ATTRIBUTE)).toBe(true);

    TestBed.resetTestingModule();

    expect(document.documentElement.hasAttribute(REDUCED_MOTION_ATTRIBUTE)).toBe(false);
  });

  it('turns the single-key shortcuts back on when destroyed', async () => {
    api.read.mockResolvedValueOnce(settings(7, { singleKeyShortcuts: false }));
    await start();
    const shortcuts: ShortcutsService = TestBed.inject(ShortcutsService);
    expect(shortcuts.singleKeyShortcutsEnabled()).toBe(false);

    TestBed.resetTestingModule();

    expect(shortcuts.singleKeyShortcutsEnabled()).toBe(true);
  });
});
