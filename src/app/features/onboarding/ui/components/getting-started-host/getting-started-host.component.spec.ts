import { BreakpointObserver, type BreakpointState } from '@angular/cdk/layout';
import { signal, type WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideCadenwayIcons } from '@cadenway/icons';
import { ShellBottomInset } from '@shared/layout-slot';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import type { GettingStartedItem } from '../../../models/getting-started/getting-started-item.interface';
import { GettingStartedStore } from '../../../state/getting-started/getting-started.store';
import { GettingStartedPanel } from '../getting-started-panel/getting-started-panel.component';
import { GettingStartedHost } from './getting-started-host.component';

/**
 * Interface FakeGettingStartedStore
 *
 * @description
 * The store's public API, as signals the test sets and spies.
 */
interface FakeGettingStartedStore {
  // #region Properties
  /**
   * Property visible
   *
   * @description
   * Whether the panel shows.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  readonly visible: WritableSignal<boolean>;

  /**
   * Property expanded
   *
   * @description
   * Whether the list shows.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  readonly expanded: WritableSignal<boolean>;

  /**
   * Property items
   *
   * @description
   * The items.
   *
   * @type {WritableSignal<readonly GettingStartedItem[]>}
   * @readonly
   */
  readonly items: WritableSignal<readonly GettingStartedItem[]>;

  /**
   * Property inviteOpen
   *
   * @description
   * Whether the invite dialog is open.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  readonly inviteOpen: WritableSignal<boolean>;

  /**
   * Property inviting
   *
   * @description
   * Whether the invitations are being sent.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  readonly inviting: WritableSignal<boolean>;

  /**
   * Property inviteKept
   *
   * @description
   * The addresses the dialog keeps after a send left some unsent.
   *
   * @type {WritableSignal<readonly string[]>}
   * @readonly
   */
  readonly inviteKept: WritableSignal<readonly string[]>;

  /**
   * Property toggle
   *
   * @description
   * Collapse toggle.
   *
   * @type {Mock}
   * @readonly
   */
  readonly toggle: Mock;

  /**
   * Property dismiss
   *
   * @description
   * Dismissal.
   *
   * @type {Mock}
   * @readonly
   */
  readonly dismiss: Mock;

  /**
   * Property start
   *
   * @description
   * Item action.
   *
   * @type {Mock}
   * @readonly
   */
  readonly start: Mock;

  /**
   * Property setInviteOpen
   *
   * @description
   * Invite dialog opening and closing.
   *
   * @type {Mock}
   * @readonly
   */
  readonly setInviteOpen: Mock;

  /**
   * Property invite
   *
   * @description
   * Invitation sending.
   *
   * @type {Mock}
   * @readonly
   */
  readonly invite: Mock;
  // #endregion
}

/**
 * Function find
 *
 * @description
 * Finds an element of the document by `data-testid`.
 *
 * @param {string} id - The test id.
 * @returns {HTMLElement | null} The element.
 */
function find(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
}

describe('GettingStartedHost', () => {
  let store: FakeGettingStartedStore;

  /**
   * Function render
   *
   * @description
   * Renders the host over the fake store, on a phone-wide viewport when asked.
   *
   * @param {boolean} phone - Whether the viewport is narrower than 768 px.
   * @returns {Promise<ComponentFixture<GettingStartedHost>>} The host.
   */
  async function render(phone: boolean = false): Promise<ComponentFixture<GettingStartedHost>> {
    const state: BreakpointState = { matches: phone, breakpoints: {} };
    store = {
      visible: signal(false),
      expanded: signal(true),
      items: signal<readonly GettingStartedItem[]>([
        { key: 'task', done: false },
        { key: 'invite', done: false },
        { key: 'board', done: false },
      ]),
      inviteOpen: signal(false),
      inviting: signal(false),
      inviteKept: signal<readonly string[]>([]),
      toggle: vi.fn(),
      dismiss: vi.fn(),
      start: vi.fn(),
      setInviteOpen: vi.fn(),
      invite: vi.fn(),
    };
    TestBed.configureTestingModule({
      imports: [GettingStartedHost],
      providers: [
        provideCadenwayIcons(),
        {
          provide: BreakpointObserver,
          useValue: { observe: () => of(state) },
        },
      ],
    });
    TestBed.overrideComponent(GettingStartedHost, {
      set: { providers: [{ provide: GettingStartedStore, useValue: store }] },
    });
    await TestBed.compileComponents();
    const fixture: ComponentFixture<GettingStartedHost> =
      TestBed.createComponent(GettingStartedHost);
    await fixture.whenStable();
    return fixture;
  }

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders nothing while the checklist does not show', async () => {
    await render();

    expect(find('getting-started-panel')).toBeNull();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('renders the panel and hands its events to the store', async () => {
    const fixture: ComponentFixture<GettingStartedHost> = await render();

    store.visible.set(true);
    await fixture.whenStable();
    await fixture.whenStable();
    expect(find('getting-started-panel')).not.toBeNull();
    find('getting-started-toggle')?.click();
    find('getting-started-item-invite')?.click();
    find('getting-started-dismiss')?.click();

    expect(store.toggle).toHaveBeenCalledTimes(1);
    expect(store.start).toHaveBeenCalledWith('invite');
    expect(store.dismiss).toHaveBeenCalledTimes(1);
  });

  it('moves the focus to the main landmark once the panel is hidden', async () => {
    const main: HTMLElement = document.createElement('main');
    document.body.append(main);
    const fixture: ComponentFixture<GettingStartedHost> = await render();
    store.visible.set(true);
    await fixture.whenStable();
    await fixture.whenStable();
    find('getting-started-dismiss')?.focus();
    store.dismiss.mockImplementation((): Promise<void> => {
      store.visible.set(false);
      return Promise.resolve();
    });

    find('getting-started-dismiss')?.click();
    await fixture.whenStable();

    expect(find('getting-started-panel')).toBeNull();
    expect(document.activeElement).toBe(main);
    expect(main.getAttribute('tabindex')).toBe('-1');
    main.remove();
  });

  it('removes the panel once it no longer shows', async () => {
    const fixture: ComponentFixture<GettingStartedHost> = await render();
    store.visible.set(true);
    await fixture.whenStable();
    await fixture.whenStable();
    expect(find('getting-started-panel')).not.toBeNull();

    store.visible.set(false);
    await fixture.whenStable();

    expect(find('getting-started-panel')).toBeNull();
  });

  it('shows the header alone on a phone and opens the list for the visit without saving it', async () => {
    const fixture: ComponentFixture<GettingStartedHost> = await render(true);
    store.visible.set(true);
    await fixture.whenStable();
    await fixture.whenStable();

    expect(find('getting-started-item-task')).toBeNull();
    expect(find('getting-started-toggle')?.getAttribute('aria-expanded')).toBe('false');
    find('getting-started-toggle')?.click();
    await fixture.whenStable();

    expect(find('getting-started-item-task')).not.toBeNull();
    expect(store.toggle).not.toHaveBeenCalled();
  });

  it('claims the corner the panel holds for the toasts and releases it once the panel is gone', async () => {
    const fixture: ComponentFixture<GettingStartedHost> = await render();
    const inset: ShellBottomInset = TestBed.inject(ShellBottomInset);
    store.visible.set(true);
    await fixture.whenStable();
    await fixture.whenStable();

    const panel: GettingStartedPanel = fixture.debugElement.query(By.directive(GettingStartedPanel))
      .componentInstance as GettingStartedPanel;
    panel.insetChanged.emit(216);
    expect(inset.occupied()).toBe(216);

    store.visible.set(false);
    await fixture.whenStable();
    expect(inset.occupied()).toBe(0);
  });

  it('opens the invite dialog and sends its addresses through the store', async () => {
    const fixture: ComponentFixture<GettingStartedHost> = await render();

    store.inviteOpen.set(true);
    await fixture.whenStable();
    await fixture.whenStable();
    const field: HTMLInputElement = find('onboarding-invite-email') as HTMLInputElement;
    field.value = 'ines.robert@ateliernord.fr';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    find('onboarding-invite-add')?.click();
    await fixture.whenStable();
    find('onboarding-invite-submit')?.click();

    expect(store.invite).toHaveBeenCalledWith(['ines.robert@ateliernord.fr']);

    store.inviteKept.set(['ines.robert@ateliernord.fr']);
    await fixture.whenStable();

    expect(find('onboarding-invite-pill')?.textContent).toContain('ines.robert@ateliernord.fr');
  });
});
