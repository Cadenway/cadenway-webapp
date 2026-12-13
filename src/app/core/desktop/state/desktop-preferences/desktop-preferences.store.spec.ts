import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import type { DesktopBridge } from '../../models/desktop-bridge/desktop-bridge.interface';
import type { DesktopCapability } from '../../models/desktop-bridge/desktop-capability.type';
import type { DesktopPreferences } from '../../models/desktop-preferences/desktop-preferences.interface';
import { DESKTOP_BRIDGE } from '../../tokens/desktop-bridge/desktop-bridge.token';
import { browserBridge } from '../../utils/desktop-bridge/desktop-bridge.util';
import { DesktopPreferencesStore } from './desktop-preferences.store';

/**
 * Constant SETTINGS
 *
 * @description
 * The settings the faked shell holds.
 *
 * @type {DesktopPreferences}
 */
const SETTINGS: DesktopPreferences = { notifications: true, badge: true, closeToTray: false };

/**
 * Interface Fakes
 *
 * @description
 * The store and the faked shell commands.
 */
interface Fakes {
  // #region Properties
  /**
   * Property store
   *
   * @description
   * The store under test.
   *
   * @type {InstanceType<typeof DesktopPreferencesStore>}
   */
  store: InstanceType<typeof DesktopPreferencesStore>;

  /**
   * Property getPreferences
   *
   * @description
   * The faked read.
   *
   * @type {Mock}
   */
  getPreferences: Mock;

  /**
   * Property setPreferences
   *
   * @description
   * The faked write.
   *
   * @type {Mock}
   */
  setPreferences: Mock;
  // #endregion
}

/**
 * Function setUp
 *
 * @description
 * The store over a faked shell offering the given capabilities.
 *
 * @param {readonly DesktopCapability[]} capabilities - What the shell offers.
 * @returns {Fakes} The store and its fakes.
 */
function setUp(
  capabilities: readonly DesktopCapability[] = ['preferences.read', 'preferences.write'],
): Fakes {
  let held: DesktopPreferences = SETTINGS;
  const getPreferences: Mock = vi.fn(() => Promise.resolve(held));
  const setPreferences: Mock = vi.fn((patch: Partial<DesktopPreferences>) => {
    held = { ...held, ...patch };
    return Promise.resolve(held);
  });
  const bridge: Partial<DesktopBridge> = {
    isDesktop: true,
    supports: (capability: DesktopCapability): boolean => capabilities.includes(capability),
    getPreferences,
    setPreferences,
  };
  TestBed.configureTestingModule({ providers: [{ provide: DESKTOP_BRIDGE, useValue: bridge }] });
  return { store: TestBed.inject(DesktopPreferencesStore), getPreferences, setPreferences };
}

/**
 * Interface Deferred
 *
 * @description
 * A promise the spec settles by hand.
 *
 * @template T
 */
interface Deferred<T> {
  // #region Properties
  /**
   * Property promise
   *
   * @description
   * The promise.
   *
   * @type {Promise<T>}
   */
  promise: Promise<T>;

  /**
   * Property resolve
   *
   * @description
   * Fulfils it.
   *
   * @type {(value: T) => void}
   */
  resolve: (value: T) => void;
  // #endregion
}

/**
 * Function deferred
 *
 * @description
 * Creates a promise the spec settles by hand.
 *
 * @template T
 * @returns {Deferred<T>} The promise and its resolver.
 */
function deferred<T>(): Deferred<T> {
  let resolve: (value: T) => void = (): void => undefined;
  const promise: Promise<T> = new Promise<T>((done: (value: T) => void): void => {
    resolve = done;
  });
  return { promise, resolve };
}

describe('DesktopPreferencesStore', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('reads nothing in a browser and counts the settings it does not keep as on', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: DESKTOP_BRIDGE, useValue: browserBridge(null) }],
    });
    const store: InstanceType<typeof DesktopPreferencesStore> =
      TestBed.inject(DesktopPreferencesStore);

    await store.load();

    expect(store.readable()).toBe(false);
    expect(store.preferences()).toBeNull();
    expect(store.notifications()).toBe(true);
    expect(store.badge()).toBe(true);
    await expect(store.change('badge', false)).resolves.toBe(false);
  });

  it('reads the settings once at a time and follows them', async () => {
    const { store, getPreferences }: Fakes = setUp();

    expect(store.notifications()).toBe(false);
    const first: Promise<void> = store.load();
    expect(store.loading()).toBe(true);
    await store.load();
    await first;

    expect(getPreferences).toHaveBeenCalledOnce();
    expect(store.preferences()).toEqual(SETTINGS);
    expect(store.notifications()).toBe(true);
    expect(store.loading()).toBe(false);
  });

  it('keeps a failed read apart and reads again on retry', async () => {
    const { store, getPreferences }: Fakes = setUp();
    getPreferences.mockRejectedValueOnce(new Error('Malformed.'));

    await store.load();
    expect(store.failed()).toBe(true);
    expect(store.badge()).toBe(false);

    await store.load();
    expect(store.failed()).toBe(false);
    expect(store.preferences()).toEqual(SETTINGS);
  });

  it('shows a change at once and keeps what the shell answers', async () => {
    const { store, setPreferences }: Fakes = setUp();
    await store.load();

    const written: Promise<boolean> = store.change('badge', false);
    expect(store.preferences()?.badge).toBe(false);

    await expect(written).resolves.toBe(true);
    expect(setPreferences).toHaveBeenCalledExactlyOnceWith({ badge: false });
    expect(store.badge()).toBe(false);
  });

  it('puts the confirmed value back when the shell refuses a change, then reads again', async () => {
    const { store, getPreferences, setPreferences }: Fakes = setUp();
    await store.load();
    setPreferences.mockRejectedValueOnce(new Error('Refused.'));
    getPreferences.mockResolvedValueOnce({ ...SETTINGS, closeToTray: true });

    await expect(store.change('notifications', false)).resolves.toBe(false);

    expect(store.preferences()?.notifications).toBe(true);
    await expect.poll(() => getPreferences.mock.calls.length).toBe(2);
    await expect.poll(() => store.preferences()?.closeToTray).toBe(true);
  });

  it('writes one setting at a time, so an earlier answer never replaces a later one', async () => {
    const { store, setPreferences }: Fakes = setUp();
    await store.load();
    const first: Deferred<DesktopPreferences> = deferred<DesktopPreferences>();
    const second: Deferred<DesktopPreferences> = deferred<DesktopPreferences>();
    setPreferences.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

    const notifications: Promise<boolean> = store.change('notifications', false);
    const badge: Promise<boolean> = store.change('badge', false);
    await Promise.resolve();
    expect(setPreferences).toHaveBeenCalledExactlyOnceWith({ notifications: false });
    expect(store.preferences()).toMatchObject({ notifications: false, badge: false });

    first.resolve({ ...SETTINGS, notifications: false });
    await expect(notifications).resolves.toBe(true);
    expect(store.preferences()).toMatchObject({ notifications: false, badge: false });
    second.resolve({ ...SETTINGS, notifications: false, badge: false });
    await expect(badge).resolves.toBe(true);

    expect(setPreferences).toHaveBeenLastCalledWith({ badge: false });
    expect(store.preferences()).toEqual({ ...SETTINGS, notifications: false, badge: false });
  });

  it('keeps the latest change of a setting shown until its own answer', async () => {
    const { store, setPreferences }: Fakes = setUp();
    await store.load();
    const first: Deferred<DesktopPreferences> = deferred<DesktopPreferences>();
    setPreferences.mockReturnValueOnce(first.promise);

    const off: Promise<boolean> = store.change('badge', false);
    const on: Promise<boolean> = store.change('badge', true);
    const offAgain: Promise<boolean> = store.change('badge', false);
    first.resolve({ ...SETTINGS, badge: false });
    await off;
    expect(store.preferences()?.badge).toBe(false);
    await on;
    expect(store.preferences()?.badge).toBe(false);
    await offAgain;

    expect(store.preferences()?.badge).toBe(false);
    expect(setPreferences.mock.calls).toEqual([
      [{ badge: false }],
      [{ badge: true }],
      [{ badge: false }],
    ]);
  });

  it('reads on page open only after a write under way, so the read shows the write', async () => {
    const { store, getPreferences, setPreferences }: Fakes = setUp();
    await store.load();
    const write: Deferred<DesktopPreferences> = deferred<DesktopPreferences>();
    setPreferences.mockReturnValueOnce(write.promise);
    getPreferences.mockResolvedValueOnce({ ...SETTINGS, badge: false });

    const written: Promise<boolean> = store.change('badge', false);
    const read: Promise<void> = store.load();
    await Promise.resolve();
    expect(getPreferences).toHaveBeenCalledOnce();

    write.resolve({ ...SETTINGS, badge: false });
    await written;
    await read;

    expect(getPreferences).toHaveBeenCalledTimes(2);
    expect(store.preferences()?.badge).toBe(false);
    expect(store.failed()).toBe(false);
  });

  it('changes nothing without preferences.write or before a read', async () => {
    const readOnly: Fakes = setUp(['preferences.read']);
    await readOnly.store.load();

    await expect(readOnly.store.change('badge', false)).resolves.toBe(false);
    expect(readOnly.store.writable()).toBe(false);
    expect(readOnly.setPreferences).not.toHaveBeenCalled();
    TestBed.resetTestingModule();

    const unread: Fakes = setUp();
    await expect(unread.store.change('badge', false)).resolves.toBe(false);
    expect(unread.setPreferences).not.toHaveBeenCalled();
  });
});
