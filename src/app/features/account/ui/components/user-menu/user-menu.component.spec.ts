import { getDebugNode, signal, type WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { provideCadenwayIcons } from '@cadenway/icons';
import { CwAvatar } from '@cadenway/ui/components/avatar';
import { CwMenu } from '@cadenway/ui/components/menu';
import { CwToastService } from '@cadenway/ui/components/toast';
import { CwTooltip } from '@cadenway/ui/components/tooltip';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import type { PresenceStatus } from '@core/realtime';
import { ThemeService } from '@core/theme';
import { SignOut } from '@features/auth';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import type {
  StatusMessage,
  StatusMessageInput,
  StatusMessageWriteOutcome,
} from '../../../models/status-message/status-message.interface';
import { PRESENCE } from '../../../ports/presence/presence.token';
import { StatusMessageStore } from '../../../state/status-message/status-message.store';
import { UserMenu } from './user-menu.component';

/**
 * Constant MEETING
 *
 * @description
 * Camille's message of the mockup, `In a meeting` for 1 hour.
 *
 * @type {StatusMessage}
 */
const MEETING: StatusMessage = {
  icon: 'users',
  text: 'In a meeting',
  clearAfter: '1-hour',
  clearsAt: Date.parse('2026-11-24T10:00:00Z'),
};

/**
 * Interface FakeStatusMessageStore
 *
 * @description
 * The signals and methods of `StatusMessageStore` the menu uses.
 */
interface FakeStatusMessageStore {
  // #region Properties
  /**
   * Property message
   *
   * @description
   * The message shown.
   *
   * @type {WritableSignal<StatusMessage | null>}
   * @readonly
   */
  readonly message: WritableSignal<StatusMessage | null>;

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
   * Property reading
   *
   * @description
   * Whether a read runs.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  readonly reading: WritableSignal<boolean>;

  /**
   * Property version
   *
   * @description
   * The confirmed version, or null before a read.
   *
   * @type {WritableSignal<number | null>}
   * @readonly
   */
  readonly version: WritableSignal<number | null>;

  /**
   * Property writing
   *
   * @description
   * The write on its way.
   *
   * @type {WritableSignal<'save' | 'clear' | null>}
   * @readonly
   */
  readonly writing: WritableSignal<'save' | 'clear' | null>;

  /**
   * Property load
   *
   * @description
   * Reads the message again.
   *
   * @type {Mock<() => Promise<void>>}
   * @readonly
   */
  readonly load: Mock<() => Promise<void>>;

  /**
   * Property save
   *
   * @description
   * Saves a message.
   *
   * @type {Mock<(input: StatusMessageInput, version: number) => Promise<StatusMessageWriteOutcome>>}
   * @readonly
   */
  readonly save: Mock<
    (input: StatusMessageInput, version: number) => Promise<StatusMessageWriteOutcome>
  >;

  /**
   * Property clear
   *
   * @description
   * Clears the message.
   *
   * @type {Mock<(version: number) => Promise<StatusMessageWriteOutcome>>}
   * @readonly
   */
  readonly clear: Mock<(version: number) => Promise<StatusMessageWriteOutcome>>;
  // #endregion
}

/**
 * Constant workspace
 *
 * @description
 * Camille Martin in Atelier Nord, as the workspace port shows them.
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
 * Function item
 *
 * @description
 * Finds a menu item of an open menu by its text.
 *
 * @param {string} text - Text the item contains.
 * @returns {HTMLButtonElement} The item.
 */
function item(text: string): HTMLButtonElement {
  const found: HTMLButtonElement | undefined = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]'),
  ).find((candidate: HTMLButtonElement) => candidate.textContent.includes(text));
  if (!found) throw new Error(`No menu item "${text}"`);
  return found;
}

describe('UserMenu', () => {
  let run: Mock<() => Promise<boolean>>;
  let navigate: Mock<(commands: readonly unknown[]) => Promise<boolean>>;
  let toasts: { show: Mock; error: Mock };
  let theme: { set: Mock; resolved: () => 'light' | 'dark' };
  let status: WritableSignal<PresenceStatus | null>;
  let setPresence: Mock<(next: PresenceStatus) => void>;
  let connection: WritableSignal<'disabled' | 'connecting' | 'connected' | 'reconnecting'>;
  let fixture: ComponentFixture<UserMenu>;
  let statusMessage: FakeStatusMessageStore;

  beforeEach(async () => {
    status = signal<PresenceStatus | null>(null);
    connection = signal<'disabled' | 'connecting' | 'connected' | 'reconnecting'>('connected');
    setPresence = vi.fn((next: PresenceStatus) => {
      status.set(next);
    });
    run = vi.fn(() => Promise.resolve(true));
    navigate = vi.fn(() => Promise.resolve(true));
    toasts = { show: vi.fn(), error: vi.fn() };
    theme = { set: vi.fn(), resolved: () => 'light' };
    statusMessage = {
      message: signal<StatusMessage | null>(null),
      readFailed: signal(false),
      reading: signal(false),
      version: signal<number | null>(4),
      writing: signal<'save' | 'clear' | null>(null),
      load: vi.fn(() => Promise.resolve()),
      save: vi.fn(() => Promise.resolve<StatusMessageWriteOutcome>('saved')),
      clear: vi.fn(() => Promise.resolve<StatusMessageWriteOutcome>('cleared')),
    };
    TestBed.configureTestingModule({
      imports: [UserMenu],
      providers: [
        provideCadenwayIcons(),
        { provide: PRESENCE, useValue: { ownStatus: status, status: connection, setPresence } },
        { provide: WORKSPACE_CONTEXT, useValue: workspace },
        { provide: SignOut, useValue: { run } },
        { provide: Router, useValue: { navigate } },
        { provide: CwToastService, useValue: toasts },
        { provide: ThemeService, useValue: theme },
        { provide: StatusMessageStore, useValue: statusMessage },
      ],
    });
    fixture = TestBed.createComponent(UserMenu);
    await fixture.whenStable();
  });

  /**
   * Function openMenu
   *
   * @description
   * Opens the account menu from the rail button.
   *
   * @returns {Promise<HTMLButtonElement>} The rail button.
   */
  async function openMenu(): Promise<HTMLButtonElement> {
    const trigger: HTMLButtonElement | null = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="user-menu-trigger"]',
    );
    if (!trigger) throw new Error('No account button');
    trigger.click();
    await fixture.whenStable();
    return trigger;
  }

  it('names the person without a presence until one is chosen in this tab', async () => {
    const trigger: HTMLButtonElement = await openMenu();

    expect(trigger.textContent).toContain('Account of Camille Martin');
    expect(trigger.textContent).not.toContain('status');
    expect(trigger.hasAttribute('aria-describedby')).toBe(false);
    const tooltip: CwTooltip = fixture.debugElement
      .query(By.css('[data-testid="user-menu-trigger"]'))
      .query(By.directive(CwTooltip))
      .injector.get(CwTooltip);
    expect(tooltip.cwTooltip()).toBe('');
    expect(trigger.querySelector('cw-presence-dot')).toBeNull();
    expect(document.body.textContent).toContain('camille.martin@ateliernord.fr');
    item('Status').click();
    await fixture.whenStable();
    expect(document.querySelector('[role="menuitemradio"][aria-checked="true"]')).toBeNull();
  });

  it('names the chosen presence and draws its dot', async () => {
    status.set('away');
    const trigger: HTMLButtonElement = await openMenu();

    expect(trigger.textContent).toContain('Account of Camille Martin, status: Away');
    expect(trigger.querySelector('cw-avatar')?.getAttribute('title')).toBe('Camille Martin (away)');
  });

  it.each([
    ['online', 'online'],
    ['away', 'away'],
    ['do-not-disturb', 'do not disturb'],
    ['invisible', 'invisible'],
  ] as const)(
    'shows %s on both avatars without repeating it in the button name',
    async (presence, label) => {
      status.set(presence);
      const trigger: HTMLButtonElement = await openMenu();
      const avatars: NodeListOf<HTMLElement> = document.querySelectorAll('cw-avatar');
      expect(avatars).toHaveLength(2);
      for (const avatar of avatars) {
        expect(avatar.getAttribute('title')).toBe(`Camille Martin (${label})`);
        expect(avatar.getAttribute('aria-hidden')).toBe('true');
        expect(avatar.querySelector('span[aria-hidden="true"]')).not.toBeNull();
      }
      expect(trigger.querySelector('cw-presence-dot')).toBeNull();
    },
  );

  it('rings the rail avatar with the canvas and the menu avatar with the popover', async () => {
    status.set('online');
    await openMenu();

    const rings: string[] = [...document.querySelectorAll('cw-avatar')].map((avatar: Element) =>
      (getDebugNode(avatar)?.componentInstance as CwAvatar).ring(),
    );
    expect(rings).toEqual(['canvas', 'popover']);
  });

  it('opens the account menu 4 px beside the rail, at least 240 px wide', async () => {
    await openMenu();

    const menu: CwMenu = fixture.debugElement.query(By.directive(CwMenu))
      .componentInstance as CwMenu;
    expect(menu.sideOffset()).toBe(14);
    expect(menu.minWidth()).toBe('60');
    expect(document.querySelector('[role="menu"][aria-label="Account"]')?.className).toContain(
      'min-w-[min(15rem,calc(100vw-1rem))]',
    );
  });

  it('shows the current status and theme as values of their submenu items', async () => {
    status.set('away');
    await openMenu();

    for (const [name, value] of [
      ['Status', 'Away'],
      ['Theme', 'Light'],
    ] as const) {
      const values: NodeListOf<Element> = item(name).querySelectorAll('cw-menu-item-value');
      expect(values).toHaveLength(1);
      expect(values[0].textContent.trim()).toBe(value);
    }
  });

  it('disables `Status` without realtime, and never confirms anything', async () => {
    connection.set('disabled');
    await fixture.whenStable();
    await openMenu();

    const status: HTMLButtonElement = item('Status');
    expect(status.getAttribute('aria-disabled')).toBe('true');
    expect(status.textContent).toContain('Unavailable');
    status.click();
    await fixture.whenStable();

    expect(document.querySelector('[role="menuitemradio"]')).toBeNull();
    expect(setPresence).not.toHaveBeenCalled();
    expect(toasts.show).not.toHaveBeenCalled();
  });

  it('reports a presence the server refused', async () => {
    await openMenu();
    item('Status').click();
    await fixture.whenStable();
    item('Away').click();
    await fixture.whenStable();

    status.set(null);
    await fixture.whenStable();

    expect(toasts.error).toHaveBeenCalledWith('The status could not be changed', expect.anything());
  });

  it('sets the presence from `Status` and confirms it', async () => {
    await openMenu();
    item('Status').click();
    await fixture.whenStable();

    item('Do not disturb').click();
    await fixture.whenStable();

    expect(setPresence).toHaveBeenCalledExactlyOnceWith('do-not-disturb');
    expect(toasts.show).toHaveBeenCalledWith('Status: Do not disturb', {
      icon: 'phosphorArrowsLeftRightBold',
      description: 'Notifications paused.',
    });
  });

  it('names each status by its label and describes it with its hint', async () => {
    await openMenu();
    item('Status').click();
    await fixture.whenStable();

    const radios: HTMLElement[] = Array.from(
      document.querySelectorAll<HTMLElement>('[role="menuitemradio"]'),
    );
    const described: string[] = radios.map((radio: HTMLElement): string => {
      const id: string | null = radio.getAttribute('aria-describedby');
      return id === null ? '' : (document.getElementById(id)?.textContent.trim() ?? '');
    });
    expect(radios.map((radio: HTMLElement) => radio.hasAttribute('title'))).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect(described).toEqual([
      'You appear online',
      'Notifications paused',
      'You appear away',
      'Signed in, but shown offline',
    ]);
  });

  it('opens the account sections of the current organization', async () => {
    await openMenu();

    item('Security and sign-ins').click();

    expect(navigate).toHaveBeenCalledWith(['/', 'atelier-nord', 'account', 'security']);
  });

  it('switches the theme from `Theme`', async () => {
    await openMenu();
    item('Theme').click();
    await fixture.whenStable();

    item('Dark').click();

    expect(theme.set).toHaveBeenCalledOnce();
    expect(theme.set.mock.calls[0]?.[0]).toBe('dark');
  });

  it('signs out, and reports a refusal', async () => {
    await openMenu();
    item('Sign out').click();
    await vi.waitFor(() => {
      expect(run).toHaveBeenCalledOnce();
    });
    expect(toasts.error).not.toHaveBeenCalled();

    run.mockResolvedValueOnce(false);
    await openMenu();
    item('Sign out').click();
    await vi.waitFor(() => {
      expect(toasts.error).toHaveBeenCalledWith('Sign-out failed', expect.anything());
    });
  });

  it('reads the status message when the menu opens and shows it in the header', async () => {
    statusMessage.message.set(MEETING);
    status.set('online');
    const trigger: HTMLButtonElement = await openMenu();

    expect(statusMessage.load).toHaveBeenCalledOnce();
    expect(trigger.textContent).toContain(
      'Account of Camille Martin, status: Active — In a meeting',
    );
    expect(document.querySelector('[data-testid="user-menu-message"]')?.textContent).toContain(
      'In a meeting',
    );
  });

  it('names the person and the message before any presence', async () => {
    statusMessage.message.set(MEETING);
    const trigger: HTMLButtonElement = await openMenu();

    expect(trigger.textContent).toContain('Account of Camille Martin — In a meeting');
  });

  it('shows no message row without a message', async () => {
    await openMenu();

    expect(document.querySelector('[data-testid="user-menu-message"]')).toBeNull();
    expect(item('Set a status message')).toBeTruthy();
  });

  it('clears the message from the header', async () => {
    statusMessage.message.set(MEETING);
    await openMenu();

    const clear: HTMLButtonElement | null = document.querySelector(
      '[data-testid="user-menu-message-clear"]',
    );
    expect(clear?.getAttribute('aria-label')).toBe('Clear the status message');
    clear?.click();

    expect(statusMessage.clear).toHaveBeenCalledExactlyOnceWith(4);
  });

  it('opens the status dialog and saves a message for 1 hour', async () => {
    await openMenu();
    item('Set a status message').click();
    await fixture.whenStable();

    const dialog: HTMLElement | null = document.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain('Status message');
    expect(statusMessage.load).toHaveBeenCalledTimes(2);
    const field: HTMLInputElement | null | undefined =
      dialog?.querySelector<HTMLInputElement>('[role="combobox"]');
    if (!field) throw new Error('No message combobox');
    field.value = 'MEET';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(field.getAttribute('aria-expanded')).toBe('true');
    expect(optionNames()).toEqual(['In a meeting']);
    document.querySelector<HTMLElement>('[role="option"]')?.click();
    await fixture.whenStable();
    expect(field.value).toBe('In a meeting');
    expect(field.getAttribute('aria-expanded')).toBe('false');
    expect(
      dialog
        ?.querySelector('[data-testid="status-message-icon"] button[aria-haspopup="listbox"]')
        ?.getAttribute('aria-label'),
    ).toBe('Message icon: Meeting. Change');
    const hour: HTMLButtonElement | undefined = Array.from(
      dialog?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? [],
    ).find((button: HTMLButtonElement) => button.textContent.trim() === '1 h');
    hour?.click();
    await fixture.whenStable();
    expect(dialog?.querySelector('[data-testid="status-message-count"]')?.textContent).toContain(
      '12 / 80',
    );
    dialog?.querySelector<HTMLButtonElement>('[data-testid="status-message-save"]')?.click();
    await fixture.whenStable();

    expect(statusMessage.save).toHaveBeenCalledExactlyOnceWith(
      { icon: 'users', text: 'In a meeting', clearAfter: '1-hour' },
      4,
    );
    await vi.waitFor(() => {
      expect(
        document.querySelector('[data-testid="status-message-dialog"] [role="dialog"]'),
      ).toBeNull();
    });
  });

  it('starts the draft over from the message found when the save was outdated', async () => {
    statusMessage.save.mockImplementationOnce(() => {
      statusMessage.message.set(MEETING);
      statusMessage.version.set(7);
      return Promise.resolve<StatusMessageWriteOutcome>('outdated');
    });
    await openMenu();
    item('Set a status message').click();
    await fixture.whenStable();
    const input: HTMLInputElement | null = document.querySelector(
      '[data-testid="status-message-text"]',
    );
    if (!input) throw new Error('No text field');
    input.value = 'Back at 2';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    document.querySelector<HTMLButtonElement>('[data-testid="status-message-save"]')?.click();
    await vi.waitFor(() => {
      expect(input.value).toBe('In a meeting');
    });
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it('keeps the dialog open with the error of an invisible text', async () => {
    await openMenu();
    item('Set a status message').click();
    await fixture.whenStable();
    const input: HTMLInputElement | null = document.querySelector(
      '[data-testid="status-message-text"]',
    );
    if (!input) throw new Error('No text field');
    input.value = '\u200b\u200b';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    document.querySelector<HTMLButtonElement>('[data-testid="status-message-save"]')?.click();
    await fixture.whenStable();

    expect(statusMessage.save).not.toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"] [role="alert"]')?.textContent).toContain(
      'Enter a visible text.',
    );
    expect(document.activeElement).toBe(input);
  });

  /**
   * Function openDialog
   *
   * @description
   * Opens the status dialog from the account menu.
   *
   * @returns {Promise<HTMLInputElement>} The dialog's text field.
   */
  async function openDialog(): Promise<HTMLInputElement> {
    await openMenu();
    item('Set a status message').click();
    await fixture.whenStable();
    const input: HTMLInputElement | null = document.querySelector(
      '[data-testid="status-message-text"]',
    );
    if (!input) throw new Error('No text field');
    return input;
  }

  /**
   * Function optionNames
   *
   * @description
   * The texts of the suggestions shown under the message field.
   *
   * @returns {string[]} The options' texts, in display order.
   */
  function optionNames(): string[] {
    return Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).map(
      (option: HTMLElement) => option.textContent.trim(),
    );
  }

  /**
   * Function pressEnter
   *
   * @description
   * Presses Enter in a text field as a browser does: a cancelable keydown and, unless a listener
   * cancels it, the implicit submission of the field's form, which the test environment does not
   * perform on its own.
   *
   * @param {HTMLInputElement} field - The focused text field.
   * @returns {boolean} True when the key went through and submitted the form.
   */
  function pressEnter(field: HTMLInputElement): boolean {
    const passed: boolean = field.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    if (passed) field.form?.requestSubmit();
    return passed;
  }

  it('saves a draft with the version it started from after a newer read', async () => {
    const input: HTMLInputElement = await openDialog();
    input.value = 'Back at 2';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    statusMessage.message.set(MEETING);
    statusMessage.version.set(7);
    await fixture.whenStable();
    expect(input.value).toBe('Back at 2');
    document.querySelector<HTMLButtonElement>('[data-testid="status-message-save"]')?.click();
    await fixture.whenStable();

    expect(statusMessage.save).toHaveBeenCalledExactlyOnceWith(
      { icon: 'chat', text: 'Back at 2', clearAfter: 'never' },
      4,
    );
  });

  it('keeps the dialog read-only and unable to save or clear before a read', async () => {
    statusMessage.version.set(null);
    const input: HTMLInputElement = await openDialog();
    const save: HTMLButtonElement | null = document.querySelector(
      '[data-testid="status-message-save"]',
    );

    expect(input.disabled).toBe(true);
    expect(save?.disabled).toBe(true);
    save?.click();
    await fixture.whenStable();
    expect(statusMessage.save).not.toHaveBeenCalled();
    expect(statusMessage.clear).not.toHaveBeenCalled();

    statusMessage.version.set(4);
    await fixture.whenStable();
    expect(input.disabled).toBe(false);
    expect(save?.disabled).toBe(false);
  });

  it('keeps the draft read-only while its write is on its way', async () => {
    const input: HTMLInputElement = await openDialog();

    statusMessage.writing.set('save');
    await fixture.whenStable();

    expect(input.disabled).toBe(true);
    expect(input.getAttribute('role')).toBe('combobox');
    expect(input.getAttribute('aria-expanded')).toBe('false');
  });

  it('suggests every preset on the empty field and picks one from the keyboard', async () => {
    const input: HTMLInputElement = await openDialog();
    input.blur();
    await fixture.whenStable();
    expect(input.getAttribute('aria-expanded')).toBe('false');

    input.focus();
    await fixture.whenStable();
    expect(input.getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelector('[role="listbox"]')?.getAttribute('aria-label')).toBe(
      'Suggestions',
    );
    expect(optionNames()).toEqual(['In a meeting', 'Traveling', 'Focusing', 'Sick', 'On vacation']);

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await fixture.whenStable();
    const traveling: HTMLElement | undefined = Array.from(
      document.querySelectorAll<HTMLElement>('[role="option"]'),
    ).at(1);
    expect(input.getAttribute('aria-activedescendant')).toBe(traveling?.id);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();

    expect(input.value).toBe('Traveling');
    expect(input.getAttribute('aria-expanded')).toBe('false');
    document.querySelector<HTMLButtonElement>('[data-testid="status-message-save"]')?.click();
    await fixture.whenStable();
    expect(statusMessage.save).toHaveBeenCalledExactlyOnceWith(
      { icon: 'airplane', text: 'Traveling', clearAfter: 'never' },
      4,
    );
  });

  it('closes the suggestions on a first Enter without a highlighted one and submits on the second', async () => {
    const input: HTMLInputElement = await openDialog();
    input.focus();
    input.value = 'Back at 2';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(input.getAttribute('aria-expanded')).toBe('true');
    expect(optionNames()).toEqual([]);
    expect(document.body.textContent).toContain('No suggestion: Enter keeps “Back at 2”.');

    expect(pressEnter(input)).toBe(false);
    await fixture.whenStable();

    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(input.value).toBe('Back at 2');
    expect(statusMessage.save).not.toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();

    expect(pressEnter(input)).toBe(true);
    await fixture.whenStable();

    expect(statusMessage.save).toHaveBeenCalledExactlyOnceWith(
      { icon: 'chat', text: 'Back at 2', clearAfter: 'never' },
      4,
    );
  });

  it('keeps a free text when Escape closes the suggestions', async () => {
    const input: HTMLInputElement = await openDialog();
    input.focus();
    input.value = 'in';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(optionNames()).toEqual(['In a meeting', 'Traveling', 'Focusing']);

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();

    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(input.value).toBe('in');
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });

  it('keeps the dialog and its draft when the outcome stays unknown', async () => {
    statusMessage.save.mockImplementationOnce(() => {
      statusMessage.message.set(MEETING);
      statusMessage.version.set(7);
      return Promise.resolve<StatusMessageWriteOutcome>('unknown');
    });
    const input: HTMLInputElement = await openDialog();
    input.value = 'Back at 2';
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    document.querySelector<HTMLButtonElement>('[data-testid="status-message-save"]')?.click();
    await fixture.whenStable();

    expect(statusMessage.save).toHaveBeenCalledOnce();
    expect(input.value).toBe('Back at 2');
    expect(document.querySelector('[data-testid="status-message-dialog"]')).not.toBeNull();
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  });
});
