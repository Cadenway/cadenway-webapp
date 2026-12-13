import { HttpErrorResponse } from '@angular/common/http';
import { Component, input, type InputSignal, signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withErrorBoundaries, withRouterConfig } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { CwToastService } from '@cadenway/ui/components/toast';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import {
  DESKTOP_BRIDGE,
  type DesktopBridge,
  type DesktopCapability,
  DesktopPreferencesStore,
} from '@core/desktop';
import { type AppLocale, LocaleService } from '@core/locale';
import { type ResolvedTheme, type ThemePreference, ThemeService } from '@core/theme';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import { AccountChangedError } from '../../../data-access/services/notification-preferences-api/account-changed.error';
import type {
  AccountLanguage,
  AccountLanguageSettings,
} from '../../../data-access/services/language-api/account-language.interface';
import { LanguageApi } from '../../../data-access/services/language-api/language-api.service';
import {
  type AccountPreferenceChange,
  type AccountPreferences,
  DEFAULT_ACCOUNT_PREFERENCES,
} from '../../../models/account-preferences/account-preferences.interface';
import { CONFIRMATION_DELAYS } from '../../../services/account-language-sync/confirmation-delays.token';
import { AccountPreferencesStore } from '../../../state/account-preferences/account-preferences.store';
import { PreferencesPage } from './preferences-page.component';

/**
 * Interface FakePreferencesStore
 *
 * @description
 * The signals and methods of `AccountPreferencesStore` the page reads, faked.
 */
interface FakePreferencesStore {
  // #region Properties
  /**
   * Property shown
   *
   * @description
   * What the controls show, or null while not offered.
   *
   * @type {WritableSignal<AccountPreferences | null>}
   * @readonly
   */
  readonly shown: WritableSignal<AccountPreferences | null>;

  /**
   * Property loaded
   *
   * @description
   * Whether the account was read.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  readonly loaded: WritableSignal<boolean>;

  /**
   * Property readFailed
   *
   * @description
   * Whether the read failed.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  readonly readFailed: WritableSignal<boolean>;

  /**
   * Property load
   *
   * @description
   * Reads again.
   *
   * @type {Mock<() => Promise<void>>}
   * @readonly
   */
  readonly load: Mock<() => Promise<void>>;

  /**
   * Property choose
   *
   * @description
   * Saves a pick.
   *
   * @type {Mock<(change: AccountPreferenceChange) => void>}
   * @readonly
   */
  readonly choose: Mock<(change: AccountPreferenceChange) => void>;
  // #endregion
}

/**
 * Component FakeBoundary
 *
 * @description
 * Stands in for the router's error component: it shows that the page failed.
 */
@Component({
  selector: 'cw-fake-boundary',
  template: '<p data-testid="error">failed</p>',
})
class FakeBoundary {
  // #region Properties
  /**
   * Property error
   *
   * @description
   * Failure the router passes.
   *
   * @type {InputSignal<unknown>}
   * @readonly
   */
  public readonly error: InputSignal<unknown> = input<unknown>();
  // #endregion
}

/**
 * Constant workspace
 *
 * @description
 * Camille Martin in Atelier Nord.
 *
 * @type {WorkspaceContextPort}
 */
const workspace: WorkspaceContextPort = {
  user: signal({
    id: 'u1',
    name: 'Camille Martin',
    firstName: 'Camille',
    displayName: null,
    email: 'camille.martin@ateliernord.fr',
    initials: 'CM',
  }),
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

/**
 * Constant versionMismatch
 *
 * @description
 * The gateway's `412 request.version-mismatch`.
 *
 * @type {HttpErrorResponse}
 */
const versionMismatch: HttpErrorResponse = new HttpErrorResponse({
  status: 412,
  error: { type: 'about:blank', status: 412, code: 'request.version-mismatch' },
});

describe('PreferencesPage', () => {
  let recorded: AccountLanguageSettings;
  let read: Mock<LanguageApi['read']>;
  let write: Mock<LanguageApi['write']>;
  let toasts: { success: Mock; error: Mock; dismiss: Mock };
  let locale: { current: AppLocale; use: Mock };
  let theme: {
    preference: WritableSignal<ThemePreference>;
    resolved: WritableSignal<ResolvedTheme>;
    set: Mock;
  };
  let preferences: FakePreferencesStore;

  beforeEach(() => {
    preferences = {
      shown: signal<AccountPreferences | null>(null),
      loaded: signal(false),
      readFailed: signal(false),
      load: vi.fn(() => Promise.resolve()),
      choose: vi.fn(),
    };
    recorded = { language: 'fr', version: 3 };
    read = vi.fn<LanguageApi['read']>(() => Promise.resolve(recorded));
    write = vi.fn<LanguageApi['write']>((language: AccountLanguage, version: number) => {
      recorded = { language, version: version + 1 };
      return Promise.resolve(recorded);
    });
    toasts = {
      success: vi.fn(() => 'toast-1'),
      error: vi.fn(() => 'toast-2'),
      dismiss: vi.fn(),
    };
    locale = { current: 'fr', use: vi.fn() };
    theme = {
      preference: signal<ThemePreference>('system'),
      resolved: signal<ResolvedTheme>('light'),
      set: vi.fn((preference: ThemePreference) => {
        theme.preference.set(preference);
      }),
    };
    TestBed.configureTestingModule({
      providers: [
        provideCadenwayIcons(),
        provideRouter(
          [
            { path: 'preferences', component: PreferencesPage },
            { path: 'elsewhere', component: FakeBoundary },
          ],
          withErrorBoundaries({ defaultErrorComponent: FakeBoundary }),
          withRouterConfig({ onSameUrlNavigation: 'reload' }),
        ),
        { provide: LanguageApi, useValue: { read, write } },
        { provide: CwToastService, useValue: toasts },
        { provide: LocaleService, useValue: locale },
        { provide: ThemeService, useValue: theme },
        { provide: WORKSPACE_CONTEXT, useValue: workspace },
        { provide: CONFIRMATION_DELAYS, useValue: [0, 0, 0] },
        { provide: AccountPreferencesStore, useValue: preferences },
      ],
    });
  });

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach((node: Element) => {
      node.remove();
    });
  });

  /**
   * Function open
   *
   * @description
   * Opens the section and waits until its skeleton is gone.
   *
   * @returns {Promise<RouterTestingHarness>} The harness.
   */
  async function open(): Promise<RouterTestingHarness> {
    const harness: RouterTestingHarness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/preferences');
    await settle(harness);
    return harness;
  }

  /**
   * Function settle
   *
   * @description
   * Waits until the section no longer shows its skeleton.
   *
   * @param {RouterTestingHarness} harness - The harness.
   * @returns {Promise<void>} Resolves once settled.
   */
  async function settle(harness: RouterTestingHarness): Promise<void> {
    await expect
      .poll(() => {
        harness.detectChanges();
        return harness.routeNativeElement?.querySelector('[aria-busy="true"]') ?? null;
      })
      .toBeNull();
  }

  /**
   * Function hostOf
   *
   * @description
   * The element of the routed page.
   *
   * @param {RouterTestingHarness} harness - The harness.
   * @returns {HTMLElement} The page.
   */
  function hostOf(harness: RouterTestingHarness): HTMLElement {
    const host: HTMLElement | null = harness.routeNativeElement;
    if (!host) throw new Error('Expected the routed page.');
    return host;
  }

  /**
   * Function themeRadio
   *
   * @description
   * The radio of a theme card, found by its label's text.
   *
   * @param {HTMLElement} host - The page.
   * @param {string} name - The card's name.
   * @returns {HTMLElement} The radio.
   */
  function themeRadio(host: HTMLElement, name: string): HTMLElement {
    const found: HTMLElement | undefined = Array.from(
      host.querySelectorAll<HTMLElement>('[role="radio"]'),
    ).find(
      (radio: HTMLElement) =>
        host.querySelector(`label[for="${radio.id}"]`)?.textContent.trim() === name,
    );
    if (!found) throw new Error(`No theme "${name}"`);
    return found;
  }

  /**
   * Function shownLanguage
   *
   * @description
   * The text of the language select's trigger.
   *
   * @param {RouterTestingHarness} harness - The harness.
   * @returns {string} The language shown.
   */
  function shownLanguage(harness: RouterTestingHarness): string {
    harness.detectChanges();
    return (
      hostOf(harness)
        .querySelector('[data-testid="account-language"] [role="combobox"]')
        ?.textContent.trim() ?? ''
    );
  }

  /**
   * Function pickLanguage
   *
   * @description
   * Opens the language select and picks an option by its text.
   *
   * @param {RouterTestingHarness} harness - The harness.
   * @param {string} label - The option's text.
   * @returns {Promise<void>} Resolves once picked.
   */
  async function pickLanguage(harness: RouterTestingHarness, label: string): Promise<void> {
    hostOf(harness)
      .querySelector<HTMLButtonElement>('[data-testid="account-language"] [role="combobox"]')
      ?.click();
    await expect
      .poll(() => {
        harness.detectChanges();
        return document.querySelectorAll('[role="option"]').length;
      })
      .toBe(4);
    [...document.querySelectorAll<HTMLElement>('[role="option"]')]
      .find((option: HTMLElement) => option.textContent.trim() === label)
      ?.click();
    harness.detectChanges();
  }

  /**
   * Function switchNamed
   *
   * @description
   * A switch found by the text of its label.
   *
   * @param {HTMLElement} host - The page.
   * @param {string} name - The label's text.
   * @returns {HTMLElement} The switch.
   */
  function switchNamed(host: HTMLElement, name: string): HTMLElement {
    const found: HTMLElement | undefined = Array.from(
      host.querySelectorAll<HTMLElement>('[role="switch"]'),
    ).find(
      (control: HTMLElement) =>
        host.querySelector(`label[for="${control.id}"]`)?.textContent.trim() === name,
    );
    if (!found) throw new Error(`No switch "${name}"`);
    return found;
  }

  /**
   * Function pickOption
   *
   * @description
   * Opens a select found by its test id and picks an option by its text.
   *
   * @param {RouterTestingHarness} harness - The harness.
   * @param {string} testId - The select's test id.
   * @param {string} label - The option's text.
   * @param {number} count - The number of options the select lists.
   * @returns {Promise<void>} Resolves once picked.
   */
  async function pickOption(
    harness: RouterTestingHarness,
    testId: string,
    label: string,
    count: number,
  ): Promise<void> {
    hostOf(harness)
      .querySelector<HTMLButtonElement>(`[data-testid="${testId}"] [role="combobox"]`)
      ?.click();
    await expect
      .poll(() => {
        harness.detectChanges();
        return document.querySelectorAll('[role="option"]').length;
      })
      .toBe(count);
    [...document.querySelectorAll<HTMLElement>('[role="option"]')]
      .find((option: HTMLElement) => option.textContent.trim() === label)
      ?.click();
    harness.detectChanges();
    await expect
      .poll(() => {
        harness.detectChanges();
        return document.querySelectorAll('[role="option"]').length;
      })
      .toBe(0);
  }

  it('shows the section skeleton while the account loads', async () => {
    read.mockReturnValueOnce(new Promise<AccountLanguageSettings>(() => undefined));
    const harness: RouterTestingHarness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/preferences');
    harness.detectChanges();

    const status: Element | null = hostOf(harness).querySelector('[role="status"]');
    expect(status?.getAttribute('aria-label')).toBe('Loading the section');
    expect(hostOf(harness).querySelector('h1')).toBeNull();
  });

  it('shows the device theme and the account language, and hides what is not stored yet', async () => {
    const harness: RouterTestingHarness = await open();
    const host: HTMLElement = hostOf(harness);

    expect(host.querySelector('h1')?.textContent.trim()).toBe('Preferences');
    expect(themeRadio(host, 'System').getAttribute('aria-checked')).toBe('true');
    expect(themeRadio(host, 'Light').getAttribute('aria-checked')).toBe('false');
    expect(shownLanguage(harness)).toBe('Français');
    expect(read).toHaveBeenCalledWith('u1', expect.any(AbortSignal));
    expect(host.textContent).not.toContain('Date format');
    expect(host.textContent).not.toContain('Week start');
    expect(host.textContent).not.toContain('Display and accessibility');
    expect(host.querySelector('[role="switch"]')).toBeNull();
  });

  it('offers the account preferences once the account read carries them', async () => {
    preferences.shown.set({ ...DEFAULT_ACCOUNT_PREFERENCES, reducedMotion: true });
    const harness: RouterTestingHarness = await open();
    const host: HTMLElement = hostOf(harness);

    expect(
      host.querySelector('[data-testid="account-date-format"] [role="combobox"]')?.textContent,
    ).toContain('08/11/2026');
    expect(
      host.querySelector('[data-testid="account-week-start"] [role="combobox"]')?.textContent,
    ).toContain('Monday');
    expect(
      host.querySelector('[role="region"][aria-labelledby="account-preferences-display"] h2')
        ?.textContent,
    ).toContain('Display and accessibility');
    const density: HTMLElement | null = host.querySelector('[data-testid="account-list-density"]');
    expect(density?.getAttribute('role')).toBe('radiogroup');
    expect(density?.getAttribute('aria-labelledby')).toBe('account-preferences-density');
    const checked: HTMLElement | undefined = Array.from(
      density?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [],
    ).find((radio: HTMLElement) => radio.getAttribute('aria-checked') === 'true');
    expect(checked?.textContent.trim()).toBe('Standard');
    expect(switchNamed(host, 'Reduce motion').getAttribute('aria-checked')).toBe('true');
    expect(switchNamed(host, 'Single-key shortcuts').getAttribute('aria-checked')).toBe('true');
    expect(host.textContent).toContain('to create a task,');
  });

  it('saves each preference alone as it is picked', async () => {
    preferences.shown.set(DEFAULT_ACCOUNT_PREFERENCES);
    const harness: RouterTestingHarness = await open();
    const host: HTMLElement = hostOf(harness);

    await pickOption(harness, 'account-date-format', '8 Nov 2026', 3);
    await pickOption(harness, 'account-week-start', 'Sunday', 3);
    Array.from(
      host.querySelectorAll<HTMLElement>('[data-testid="account-list-density"] [role="radio"]'),
    )
      .find((radio: HTMLElement) => radio.textContent.trim() === 'Compact')
      ?.click();
    switchNamed(host, 'Reduce motion').click();
    switchNamed(host, 'Single-key shortcuts').click();
    harness.detectChanges();

    expect(preferences.choose.mock.calls).toEqual([
      [{ key: 'dateFormat', value: 'abbreviated' }],
      [{ key: 'weekStart', value: 'sunday' }],
      [{ key: 'listDensity', value: 'compact' }],
      [{ key: 'reducedMotion', value: true }],
      [{ key: 'singleKeyShortcuts', value: false }],
    ]);
  });

  it('reads the preferences again when it opens over a copy read earlier', async () => {
    preferences.loaded.set(true);
    preferences.shown.set(DEFAULT_ACCOUNT_PREFERENCES);
    await open();

    expect(preferences.load).toHaveBeenCalledTimes(1);
  });

  it('shows a failed read of the preferences inline, and reads again on Retry', async () => {
    preferences.readFailed.set(true);
    const harness: RouterTestingHarness = await open();
    const alert: HTMLElement | null = hostOf(harness).querySelector(
      '[data-testid="account-preferences-read-failed"]',
    );

    expect(alert?.textContent).toContain('Your display settings could not be loaded.');
    expect(shownLanguage(harness)).toBe('Français');
    alert?.querySelector('button')?.click();

    expect(preferences.load).toHaveBeenCalledTimes(2);
  });

  it('applies a theme at once, spreading from its card', async () => {
    const harness: RouterTestingHarness = await open();
    const host: HTMLElement = hostOf(harness);

    themeRadio(host, 'Dark').click();
    harness.detectChanges();

    expect(theme.set).toHaveBeenCalledWith('dark', { x: 0, y: 0 });
    expect(themeRadio(host, 'Dark').getAttribute('aria-checked')).toBe('true');
    expect(write).not.toHaveBeenCalled();
  });

  it('saves a language on the account, then reloads the application in it', async () => {
    const harness: RouterTestingHarness = await open();

    await pickLanguage(harness, 'English');

    expect(shownLanguage(harness)).toBe('English');
    await expect.poll(() => locale.use.mock.calls.length).toBe(1);
    expect(write).toHaveBeenCalledWith('en', 3, 'u1');
    expect(locale.use).toHaveBeenCalledWith('en');
    expect(toasts.success).not.toHaveBeenCalled();
  });

  it('confirms with a toast and remembers the locale when the locale shown does not change', async () => {
    locale.current = 'en';
    const harness: RouterTestingHarness = await open();

    await pickLanguage(harness, 'Deutsch');

    await expect.poll(() => toasts.success.mock.calls.length).toBe(1);
    expect(toasts.success).toHaveBeenCalledWith('Preference saved', {
      description: 'Language: Deutsch.',
    });
    expect(locale.use.mock.calls).toEqual([['en']]);
  });

  it('keeps the previous language with an error toast when the save is refused', async () => {
    write.mockRejectedValueOnce(new HttpErrorResponse({ status: 403 }));
    const harness: RouterTestingHarness = await open();

    await pickLanguage(harness, 'English');

    await expect.poll(() => toasts.error.mock.calls.length).toBe(1);
    expect(toasts.error).toHaveBeenCalledWith('Could not save', {
      description: 'The previous language is back. Try again in a moment.',
    });
    expect(shownLanguage(harness)).toBe('Français');
    expect(locale.use).not.toHaveBeenCalled();
  });

  it('reads the account again on a version mismatch and resends once against it', async () => {
    write.mockRejectedValueOnce(versionMismatch);
    read
      .mockImplementationOnce(() => Promise.resolve(recorded))
      .mockImplementationOnce(() => Promise.resolve({ language: 'fr', version: 5 }));
    const harness: RouterTestingHarness = await open();

    await pickLanguage(harness, 'English');

    await expect.poll(() => locale.use.mock.calls.length).toBe(1);
    expect(
      write.mock.calls.map(([, version]: [AccountLanguage, number, string]) => version),
    ).toEqual([3, 5]);
    expect(toasts.error).not.toHaveBeenCalled();
  });

  it('fences a write without an answer even when the account already shows the pick', async () => {
    write.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    read
      .mockImplementationOnce(() => Promise.resolve(recorded))
      .mockImplementationOnce(() => Promise.resolve({ language: 'en', version: 4 }));
    const harness: RouterTestingHarness = await open();

    await pickLanguage(harness, 'English');

    await expect.poll(() => locale.use.mock.calls.length).toBe(1);
    expect(
      write.mock.calls.map(([, version]: [AccountLanguage, number, string]) => version),
    ).toEqual([3, 4]);
    expect(toasts.error).not.toHaveBeenCalled();
  });

  it('stops silently when another account holds the session', async () => {
    write.mockRejectedValueOnce(new AccountChangedError());
    const harness: RouterTestingHarness = await open();

    await pickLanguage(harness, 'English');

    await expect.poll(() => shownLanguage(harness)).toBe('Français');
    expect(toasts.error).not.toHaveBeenCalled();
    expect(locale.use).not.toHaveBeenCalled();
  });

  it('renders the route boundary on a failed read, and reads again on Retry', async () => {
    read.mockRejectedValueOnce(new Error('503'));

    const harness: RouterTestingHarness = await open();
    await expect
      .poll(() => {
        harness.detectChanges();
        return harness.routeNativeElement?.textContent.trim();
      })
      .toBe('failed');

    await harness.navigateByUrl('/preferences');
    await settle(harness);
    await expect
      .poll(() => {
        harness.detectChanges();
        return harness.routeNativeElement?.querySelector('h1')?.textContent.trim();
      })
      .toBe('Preferences');
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('applies a language saved after the page closed', async () => {
    let finish: (settings: AccountLanguageSettings) => void = (): void => undefined;
    write.mockReturnValueOnce(
      new Promise<AccountLanguageSettings>((resolve: (value: AccountLanguageSettings) => void) => {
        finish = resolve;
      }),
    );
    const harness: RouterTestingHarness = await open();

    await pickLanguage(harness, 'English');
    await expect.poll(() => write.mock.calls.length).toBe(1);
    await harness.navigateByUrl('/elsewhere');
    finish({ language: 'en', version: 4 });

    await expect.poll(() => locale.use.mock.calls).toEqual([['en']]);
  });

  it('shows a neutral note with Retry when a save cannot be confirmed', async () => {
    write.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
    const harness: RouterTestingHarness = await open();
    read.mockRejectedValue(new HttpErrorResponse({ status: 0 }));

    await pickLanguage(harness, 'English');

    const note: () => HTMLElement | null = (): HTMLElement | null => {
      harness.detectChanges();
      return hostOf(harness).querySelector('[data-testid="account-language-unconfirmed"]');
    };
    await expect.poll(() => note()?.textContent).toContain('Could not confirm the language');
    expect(shownLanguage(harness)).toBe('English');
    expect(toasts.error).not.toHaveBeenCalled();

    read.mockResolvedValue({ language: 'en', version: 4 });
    note()?.querySelector('button')?.click();

    await expect.poll(() => locale.use.mock.calls).toEqual([['en']]);
    await expect.poll(() => note()).toBeNull();
  });

  describe('Desktop app', () => {
    let change: Mock;
    let checkForUpdates: Mock;
    let desktopLoad: Mock;

    /**
     * Function asDesktopWindow
     *
     * @description
     * Opens the section in a faked desktop window whose shell offers its settings.
     *
     * @returns {Promise<RouterTestingHarness>} The harness.
     */
    async function asDesktopWindow(): Promise<RouterTestingHarness> {
      change = vi.fn(() => Promise.resolve(false));
      checkForUpdates = vi.fn(() => Promise.resolve('up-to-date'));
      desktopLoad = vi.fn(() => Promise.resolve());
      const bridge: Partial<DesktopBridge> = {
        isDesktop: true,
        version: '1.2.0',
        supports: (capability: DesktopCapability): boolean =>
          ['preferences.read', 'preferences.write', 'update.check'].includes(capability),
        checkForUpdates,
      };
      TestBed.overrideProvider(DESKTOP_BRIDGE, { useValue: bridge });
      TestBed.overrideProvider(DesktopPreferencesStore, {
        useValue: {
          readable: signal(true),
          writable: signal(true),
          preferences: signal({ notifications: true, badge: false, closeToTray: true }),
          loading: signal(false),
          failed: signal(false),
          load: desktopLoad,
          change,
        },
      });
      return open();
    }

    it('shows a refused refresh with Retry over the settings read before', async () => {
      const getPreferences: Mock = vi
        .fn()
        .mockResolvedValueOnce({ notifications: true, badge: true, closeToTray: false })
        .mockRejectedValueOnce(new Error('Malformed.'))
        .mockResolvedValue({ notifications: true, badge: false, closeToTray: false });
      const bridge: Partial<DesktopBridge> = {
        isDesktop: true,
        version: '1.2.0',
        supports: (capability: DesktopCapability): boolean => capability === 'preferences.read',
        getPreferences,
      };
      TestBed.overrideProvider(DESKTOP_BRIDGE, { useValue: bridge });
      await TestBed.inject(DesktopPreferencesStore).load();

      const harness: RouterTestingHarness = await open();
      const host: HTMLElement = hostOf(harness);
      const alert: () => HTMLElement | null = (): HTMLElement | null => {
        harness.detectChanges();
        return host.querySelector('[data-testid="account-desktop-read-failed"]');
      };

      await expect.poll(() => alert()?.textContent).toContain('could not be read');
      expect(switchNamed(host, 'Badge on the icon').getAttribute('aria-checked')).toBe('true');
      alert()?.querySelector('button')?.click();
      await expect.poll(() => alert()).toBeNull();
      expect(getPreferences).toHaveBeenCalledTimes(3);
      expect(switchNamed(host, 'Badge on the icon').getAttribute('aria-checked')).toBe('false');
    });

    it('is absent from a browser', async () => {
      const harness: RouterTestingHarness = await open();

      expect(hostOf(harness).textContent).not.toContain('Desktop app');
    });

    it('reads the shell settings and reports a refused switch', async () => {
      const harness: RouterTestingHarness = await asDesktopWindow();
      const host: HTMLElement = hostOf(harness);

      expect(desktopLoad).toHaveBeenCalledOnce();
      expect(host.textContent).toContain('Desktop app');
      expect(host.textContent).toContain('Cadenway Desktop 1.2.0');
      switchNamed(host, 'System notifications').click();

      await expect.poll(() => change.mock.calls).toEqual([['notifications', false]]);
      await expect.poll(() => toasts.error.mock.calls.length).toBe(1);
      expect(toasts.error).toHaveBeenCalledWith('Could not save', {
        description: 'The previous setting is back. Try again in a moment.',
      });
    });

    it('shows the outcome of the check for updates on the version line', async () => {
      const harness: RouterTestingHarness = await asDesktopWindow();
      const host: HTMLElement = hostOf(harness);

      host.querySelector<HTMLButtonElement>('[data-testid="account-desktop-check"]')?.click();

      await expect
        .poll(() => {
          harness.detectChanges();
          return host.querySelector('[data-testid="account-desktop-version"]')?.textContent;
        })
        .toBe('Cadenway Desktop 1.2.0 · you have the latest version.');
      expect(checkForUpdates).toHaveBeenCalledOnce();

      checkForUpdates.mockRejectedValueOnce(new Error('Gone.'));
      host.querySelector<HTMLButtonElement>('[data-testid="account-desktop-check"]')?.click();
      await expect
        .poll(() => {
          harness.detectChanges();
          return host.querySelector('[data-testid="account-desktop-version"]')?.textContent;
        })
        .toBe('Cadenway Desktop 1.2.0 · updates could not be checked.');
    });
  });
});
