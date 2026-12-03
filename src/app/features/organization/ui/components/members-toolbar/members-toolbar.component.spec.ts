import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { afterEach, describe, expect, it } from 'vitest';

import type {
  MemberPresenceFilter,
  MemberRoleFilter,
} from '../../../models/member/member.interface';
import { MembersToolbar } from './members-toolbar.component';

/**
 * Function render
 *
 * @description
 * Renders the toolbar of an organization with one owner, one administrator, three members and
 * one guest, two of them online.
 *
 * @param {MemberRoleFilter} [role] - Active role choice.
 * @param {MemberPresenceFilter} [presence] - Active presence choice.
 * @returns {ComponentFixture<MembersToolbar>} The rendered toolbar.
 */
function render(
  role: MemberRoleFilter = 'all',
  presence: MemberPresenceFilter = 'all',
): ComponentFixture<MembersToolbar> {
  TestBed.configureTestingModule({ providers: [provideCadenwayIcons()] });
  const fixture: ComponentFixture<MembersToolbar> = TestBed.createComponent(MembersToolbar);
  fixture.componentRef.setInput('counts', { owner: 1, admin: 1, member: 3, guest: 1 });
  fixture.componentRef.setInput('onlineCount', 2);
  fixture.componentRef.setInput('role', role);
  fixture.componentRef.setInput('presence', presence);
  fixture.detectChanges();
  document.body.append(fixture.nativeElement as HTMLElement);
  return fixture;
}

/**
 * Function find
 *
 * @description
 * Finds an element of the document by its test id.
 *
 * @param {string} id - The `data-testid`.
 * @returns {HTMLElement | null} The element, or null.
 */
function find(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
}

/**
 * Function text
 *
 * @description
 * Visible text of an element, its spaces collapsed.
 *
 * @param {HTMLElement | null} element - The element.
 * @returns {string} Its text.
 */
function text(element: HTMLElement | null): string {
  return (element?.textContent ?? '').replace(/\s+/gu, ' ').trim();
}

/**
 * Function radios
 *
 * @description
 * The radio choices of the open menu.
 *
 * @returns {HTMLElement[]} The choices.
 */
function radios(): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
}

describe('MembersToolbar', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('shows the filters as two buttons instead of tab bars', () => {
    render();

    expect(document.querySelector('[role="tablist"]')).toBeNull();
    expect(text(find('members-role-trigger'))).toBe('Role');
    expect(text(find('members-presence-trigger'))).toBe('Presence');
    expect(find('members-role-clear')).toBeNull();
    expect(find('members-presence-clear')).toBeNull();
    expect(text(find('members-online'))).toBe('2 online');
  });

  it('lists the role choices with their spoken counts and emits the one picked', async () => {
    const fixture: ComponentFixture<MembersToolbar> = render();
    const picked: MemberRoleFilter[] = [];
    fixture.componentInstance.roleChanged.subscribe((role: MemberRoleFilter): void => {
      picked.push(role);
    });

    find('members-role-trigger')?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(
      radios().map((radio: HTMLElement): string | null => radio.getAttribute('aria-label')),
    ).toEqual([
      'All, 6 members',
      'Administrators, 2 members',
      'Members, 3 members',
      'Guests, 1 member',
    ]);
    expect(radios()[0].getAttribute('aria-checked')).toBe('true');

    radios()[1].click();
    fixture.detectChanges();

    expect(picked).toEqual(['admin']);
  });

  it('closes either menu when its chosen option is picked again', async () => {
    const fixture: ComponentFixture<MembersToolbar> = render('all', 'offline');
    const roles: MemberRoleFilter[] = [];
    const presences: MemberPresenceFilter[] = [];
    fixture.componentInstance.roleChanged.subscribe((role: MemberRoleFilter): void => {
      roles.push(role);
    });
    fixture.componentInstance.presenceChanged.subscribe((presence: MemberPresenceFilter): void => {
      presences.push(presence);
    });

    for (const [trigger, option] of [
      ['members-role-trigger', 'members-role-all'],
      ['members-presence-trigger', 'members-presence-offline'],
    ] as const) {
      find(trigger)?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(find(trigger)?.getAttribute('aria-expanded')).toBe('true');

      find(option)?.click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(find(trigger)?.getAttribute('aria-expanded')).toBe('false');
    }
    expect(roles).toEqual([]);
    expect(presences).toEqual([]);
  });

  it('counts the presence choices', async () => {
    const fixture: ComponentFixture<MembersToolbar> = render();

    find('members-presence-trigger')?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(
      radios().map((radio: HTMLElement): string | null => radio.getAttribute('aria-label')),
    ).toEqual(['All, 6 members', 'Online, 2 members', 'Offline, 4 members']);
  });

  it('names an active filter on its button and clears it back to all', () => {
    const fixture: ComponentFixture<MembersToolbar> = render('guest', 'online');
    const roles: MemberRoleFilter[] = [];
    const presences: MemberPresenceFilter[] = [];
    fixture.componentInstance.roleChanged.subscribe((role: MemberRoleFilter): void => {
      roles.push(role);
    });
    fixture.componentInstance.presenceChanged.subscribe((presence: MemberPresenceFilter): void => {
      presences.push(presence);
    });

    expect(text(find('members-role-trigger'))).toBe('Role: Guests');
    expect(text(find('members-presence-trigger'))).toBe('Presence: Online');
    expect(find('members-role-clear')?.getAttribute('aria-label')).toBe('Clear the role filter');

    find('members-role-clear')?.click();
    find('members-presence-clear')?.click();

    expect(roles).toEqual(['all']);
    expect(presences).toEqual(['all']);
    expect(document.activeElement).toBe(find('members-presence-trigger'));
  });
});
