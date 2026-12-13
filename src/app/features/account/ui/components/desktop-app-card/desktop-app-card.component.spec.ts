import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import type { DesktopPreferences } from '@core/desktop';

import {
  DesktopAppCard,
  type DesktopSettingChange,
  type DesktopUpdateState,
} from './desktop-app-card.component';

/**
 * Interface CardInputs
 *
 * @description
 * The inputs a test gives the card.
 */
interface CardInputs {
  // #region Properties
  /**
   * Property preferences
   *
   * @description
   * The shell's settings.
   *
   * @type {DesktopPreferences | null | undefined}
   */
  preferences?: DesktopPreferences | null;

  /**
   * Property loading
   *
   * @description
   * Whether they are being read.
   *
   * @type {boolean | undefined}
   */
  loading?: boolean;

  /**
   * Property failed
   *
   * @description
   * Whether the read failed.
   *
   * @type {boolean | undefined}
   */
  failed?: boolean;

  /**
   * Property writable
   *
   * @description
   * Whether the switches may change them.
   *
   * @type {boolean | undefined}
   */
  writable?: boolean;

  /**
   * Property checkable
   *
   * @description
   * Whether the shell looks for updates.
   *
   * @type {boolean | undefined}
   */
  checkable?: boolean;

  /**
   * Property update
   *
   * @description
   * Where the check stands.
   *
   * @type {DesktopUpdateState | undefined}
   */
  update?: DesktopUpdateState;
  // #endregion
}

/**
 * Interface Rendered
 *
 * @description
 * The card and the spies on its outputs.
 */
interface Rendered {
  // #region Properties
  /**
   * Property fixture
   *
   * @description
   * The rendered card.
   *
   * @type {ComponentFixture<DesktopAppCard>}
   */
  fixture: ComponentFixture<DesktopAppCard>;

  /**
   * Property host
   *
   * @description
   * The card's element.
   *
   * @type {HTMLElement}
   */
  host: HTMLElement;

  /**
   * Property changed
   *
   * @description
   * The switches turned.
   *
   * @type {Mock}
   */
  changed: Mock;

  /**
   * Property retried
   *
   * @description
   * The Retry clicks.
   *
   * @type {Mock}
   */
  retried: Mock;

  /**
   * Property checked
   *
   * @description
   * The checks asked for.
   *
   * @type {Mock}
   */
  checked: Mock;
  // #endregion
}

/**
 * Constant ALL
 *
 * @description
 * Settings of a shell that offers every optional one.
 *
 * @type {DesktopPreferences}
 */
const ALL: DesktopPreferences = {
  notifications: true,
  badge: false,
  closeToTray: true,
  launchAtLogin: false,
  globalShortcut: true,
};

/**
 * Function render
 *
 * @description
 * Renders the card with the given inputs.
 *
 * @param {CardInputs} inputs - The inputs.
 * @returns {Promise<Rendered>} The card and its spies.
 */
async function render(inputs: CardInputs = {}): Promise<Rendered> {
  TestBed.configureTestingModule({ providers: [provideCadenwayIcons()] });
  const fixture: ComponentFixture<DesktopAppCard> = TestBed.createComponent(DesktopAppCard);
  fixture.componentRef.setInput('preferences', inputs.preferences ?? null);
  fixture.componentRef.setInput('loading', inputs.loading ?? false);
  fixture.componentRef.setInput('failed', inputs.failed ?? false);
  fixture.componentRef.setInput('writable', inputs.writable ?? true);
  fixture.componentRef.setInput('version', '1.2.0');
  fixture.componentRef.setInput('checkable', inputs.checkable ?? true);
  fixture.componentRef.setInput('update', inputs.update ?? 'idle');
  const changed: Mock = vi.fn();
  const retried: Mock = vi.fn();
  const checked: Mock = vi.fn();
  fixture.componentInstance.changed.subscribe((change: DesktopSettingChange) => {
    changed(change);
  });
  fixture.componentInstance.retried.subscribe(() => {
    retried();
  });
  fixture.componentInstance.checked.subscribe(() => {
    checked();
  });
  await fixture.whenStable();
  return { fixture, host: fixture.nativeElement as HTMLElement, changed, retried, checked };
}

/**
 * Function switchOf
 *
 * @description
 * A switch, found by its test id.
 *
 * @param {HTMLElement} host - The card.
 * @param {string} name - The end of its test id.
 * @returns {HTMLElement | null} The switch, or null when hidden.
 */
function switchOf(host: HTMLElement, name: string): HTMLElement | null {
  return host.querySelector<HTMLElement>(
    `[data-testid="account-desktop-${name}"] [role="switch"], [data-testid="account-desktop-${name}"][role="switch"]`,
  );
}

describe('DesktopAppCard', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('shows every setting the shell offers, in the mockup order, with their values', async () => {
    const { host }: Rendered = await render({ preferences: ALL });

    expect(
      Array.from(host.querySelectorAll('label')).map((label: HTMLLabelElement) =>
        label.textContent.trim(),
      ),
    ).toEqual([
      'System notifications',
      'Badge on the icon',
      'Launch when the computer starts',
      'Close to the system tray',
      'Global shortcut',
    ]);
    expect(switchOf(host, 'notifications')?.getAttribute('aria-checked')).toBe('true');
    expect(switchOf(host, 'badge')?.getAttribute('aria-checked')).toBe('false');
    expect(host.textContent).toContain('Ctrl');
    expect(host.textContent).toContain('shows Cadenway from any application.');
  });

  it('hides the optional settings the shell leaves out', async () => {
    const { host }: Rendered = await render({
      preferences: { notifications: true, badge: true, closeToTray: false },
    });

    expect(switchOf(host, 'launch')).toBeNull();
    expect(switchOf(host, 'shortcut')).toBeNull();
    expect(switchOf(host, 'tray')).not.toBeNull();
  });

  it('emits each switch the person turns, and only those', async () => {
    const { fixture, host, changed }: Rendered = await render({ preferences: ALL });

    switchOf(host, 'badge')?.click();
    await fixture.whenStable();

    expect(changed).toHaveBeenCalledExactlyOnceWith({ key: 'badge', value: true });
  });

  it('disables the switches when the shell cannot change its settings', async () => {
    const { fixture, host, changed }: Rendered = await render({
      preferences: ALL,
      writable: false,
    });

    switchOf(host, 'notifications')?.click();
    await fixture.whenStable();

    expect(switchOf(host, 'notifications')?.hasAttribute('disabled')).toBe(true);
    expect(changed).not.toHaveBeenCalled();
  });

  it('shows skeleton rows while reading and an alert with Retry after a failure', async () => {
    const loading: Rendered = await render({ loading: true });
    expect(loading.host.querySelector('[aria-busy="true"]')).not.toBeNull();
    TestBed.resetTestingModule();

    const failed: Rendered = await render({ failed: true });
    const alert: HTMLElement | null = failed.host.querySelector(
      '[data-testid="account-desktop-read-failed"]',
    );
    expect(alert?.textContent).toContain('The desktop app settings could not be read.');
    alert?.querySelector('button')?.click();
    expect(failed.retried).toHaveBeenCalledOnce();
  });

  it('shows a failed refresh with Retry above the settings read earlier', async () => {
    const { host, retried }: Rendered = await render({ preferences: ALL, failed: true });

    const alert: HTMLElement | null = host.querySelector(
      '[data-testid="account-desktop-read-failed"]',
    );
    expect(alert?.textContent).toContain('The desktop app settings could not be read.');
    expect(switchOf(host, 'notifications')).not.toBeNull();
    alert?.querySelector('button')?.click();
    expect(retried).toHaveBeenCalledOnce();
  });

  it.each([
    ['idle', 'Cadenway Desktop 1.2.0'],
    ['checking', 'Cadenway Desktop 1.2.0 · checking for updates…'],
    ['up-to-date', 'Cadenway Desktop 1.2.0 · you have the latest version.'],
    ['downloading', 'Cadenway Desktop 1.2.0 · a new version is downloading.'],
    ['ready', 'Cadenway Desktop 1.2.0 · a new version will be installed at the next restart.'],
    ['unavailable', 'Cadenway Desktop 1.2.0 · updates could not be checked.'],
  ] as const)('reads the version line %s', async (update: DesktopUpdateState, line: string) => {
    const { host }: Rendered = await render({ preferences: ALL, update });

    expect(host.querySelector('[data-testid="account-desktop-version"]')?.textContent).toBe(line);
  });

  it('asks for a check, and offers none while one runs or without the capability', async () => {
    const idle: Rendered = await render({ preferences: ALL });
    idle.host.querySelector<HTMLButtonElement>('[data-testid="account-desktop-check"]')?.click();
    expect(idle.checked).toHaveBeenCalledOnce();
    TestBed.resetTestingModule();

    const running: Rendered = await render({ preferences: ALL, update: 'checking' });
    expect(
      running.host.querySelector<HTMLButtonElement>('[data-testid="account-desktop-check"]')
        ?.disabled,
    ).toBe(true);
    TestBed.resetTestingModule();

    const none: Rendered = await render({ preferences: ALL, checkable: false });
    expect(none.host.querySelector('[data-testid="account-desktop-check"]')).toBeNull();
  });
});
