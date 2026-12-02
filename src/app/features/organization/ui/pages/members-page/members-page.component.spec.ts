import { HttpErrorResponse } from '@angular/common/http';
import { type DebugElement, signal, type WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideCadenwayIcons } from '@cadenway/icons';
import { CwToastService } from '@cadenway/ui/components/toast';
import { NgIcon } from '@ng-icons/core';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import { StatusMessageLabel } from '@features/account/ui/components/status-message-label';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
  type WorkspaceOrganization,
  type WorkspaceRole,
} from '@features/workspace/ports/workspace-context';

import { BillingApi } from '../../../data-access/services/billing-api/billing-api.service';
import { InvitationLinkApi } from '../../../data-access/services/invitation-link-api/invitation-link-api.service';
import { InvitationsApi } from '../../../data-access/services/invitations-api/invitations-api.service';
import { MembersApi } from '../../../data-access/services/members-api/members-api.service';
import type { InvitationList } from '../../../models/invitation/invitation.interface';
import type { OrganizationInvitationLink } from '../../../models/invitation-link/invitation-link.interface';
import type { MemberPage, OrganizationMember } from '../../../models/member/member.interface';
import { INVITATION_SETTLE_DELAYS_MS } from '../../../state/invitations/invitation-settle-delays.token';
import { SubscriptionStore } from '../../../state/subscription/subscription.store';
import { MembersTable } from '../../components/members-table/members-table.component';
import { InviteDialog } from '../../dialogs/invite-dialog/invite-dialog.component';
import { MembersPage } from './members-page.component';

/**
 * Constant LINK
 *
 * @description
 * Atelier Nord's invitation link of the mockup: @ateliernord.fr addresses, Member, 7 days.
 *
 * @type {OrganizationInvitationLink}
 */
const LINK: OrganizationInvitationLink = {
  id: 'link-1',
  token: 'an-7Kq2fPan-7Kq2fPan-7Kq2fP',
  role: 'member',
  validityDays: 7,
  allowedEmailDomain: 'ateliernord.fr',
  expired: false,
  expiresAt: '2026-11-15T09:00:00Z',
};

/**
 * Function person
 *
 * @description
 * A member of Atelier Nord, as the mockup lists them.
 *
 * @param {string} id - Membership id.
 * @param {string} name - Full name.
 * @param {OrganizationMember['role']} role - Role.
 * @param {boolean | null} twoStep - Two-step flag as the caller may know it.
 * @returns {OrganizationMember} The member.
 */
function person(
  id: string,
  name: string,
  role: OrganizationMember['role'],
  twoStep: boolean | null,
): OrganizationMember {
  return {
    id,
    userId: `u-${id}`,
    name,
    email: `${id}@ateliernord.fr`,
    role,
    twoStepVerification: twoStep,
    version: 1,
  };
}

/**
 * Function members
 *
 * @description
 * The first page of members, with the mockup's counts.
 *
 * @param {boolean} known - Whether the caller knows the two-step flags (owner or administrator).
 * @returns {MemberPage} The page.
 */
function members(known: boolean): MemberPage {
  const flag: (value: boolean) => boolean | null = (value: boolean) => (known ? value : null);
  return {
    items: [
      person('cm', 'Camille Martin', 'owner', flag(true)),
      person('ir', 'Inès Robert', 'admin', flag(true)),
      person('tb', 'Théo Bernard', 'member', flag(false)),
      person('ng', 'Nadia Garnier', 'guest', flag(true)),
    ],
    statuses: [
      { memberId: 'cm', status: { message: null, version: 0 } },
      {
        memberId: 'ir',
        status: { message: { icon: 'users', text: 'In a meeting', clearsAt: null }, version: 3 },
      },
      {
        memberId: 'tb',
        status: { message: { icon: 'rocket', text: 'Focusing', clearsAt: null }, version: 1 },
      },
      { memberId: 'ng', status: null },
    ],
    total: 4,
    counts: { owner: 1, admin: 1, member: 1, guest: 1 },
    nextCursor: null,
    truncated: false,
  };
}

/**
 * Constant INVITATIONS
 *
 * @description
 * The pending invitations the fake API answers.
 *
 * @type {InvitationList}
 */
const INVITATIONS: InvitationList = {
  items: [
    {
      id: 'i1',
      email: 'marc.roux@ateliernord.fr',
      role: 'member',
      invitedBy: 'Inès Robert',
      expired: false,
      expiresAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000 - 60_000).toISOString(),
    },
    {
      id: 'i3',
      email: 'atelier@nordstudio.fr',
      role: 'member',
      invitedBy: 'Hugo Dubois',
      expired: true,
      expiresAt: '2026-11-02T10:00:00Z',
    },
  ],
  total: 2,
};

/**
 * Interface Fakes
 *
 * @description
 * Fakes of the page's data access and toasts.
 */
interface Fakes {
  // #region Properties
  /**
   * Property members
   *
   * @description
   * Fake of `MembersApi`.
   *
   * @type {Record<'page' | 'all' | 'changeRole' | 'remove', Mock>}
   * @readonly
   */
  readonly members: Record<'page' | 'all' | 'changeRole' | 'remove', Mock>;

  /**
   * Property invitations
   *
   * @description
   * Fake of `InvitationsApi`.
   *
   * @type {Record<'list' | 'invite' | 'resend' | 'revoke', Mock>}
   * @readonly
   */
  readonly invitations: Record<'list' | 'invite' | 'resend' | 'revoke', Mock>;

  /**
   * Property toasts
   *
   * @description
   * Fake of the toast service.
   *
   * @type {Record<'success' | 'error' | 'info' | 'warning', Mock>}
   * @readonly
   */
  readonly toasts: Record<'success' | 'error' | 'info' | 'warning', Mock>;

  /**
   * Property links
   *
   * @description
   * Fake of `InvitationLinkApi`.
   *
   * @type {Record<'current' | 'create' | 'regenerate' | 'disable', Mock>}
   * @readonly
   */
  readonly links: Record<'current' | 'create' | 'regenerate' | 'disable', Mock>;

  /**
   * Property organization
   *
   * @description
   * The workspace organization, switchable.
   *
   * @type {WritableSignal<WorkspaceOrganization>}
   * @readonly
   */
  readonly organization: WritableSignal<WorkspaceOrganization>;
  // #endregion
}

/**
 * Function render
 *
 * @description
 * Renders the page for a role and waits for its reads.
 *
 * @param {WorkspaceRole} role - The person's role.
 * @param {Partial<Record<'page' | 'all' | 'changeRole' | 'remove', Mock>>} [overrides] - Fakes.
 * @param {Partial<Record<'current' | 'create' | 'regenerate' | 'disable', Mock>>} [links] - Link
 * fakes.
 * @param {readonly number[]} [delays] - Waits of the settling reads of an uncertain link change.
 * @returns {Promise<[ComponentFixture<MembersPage>, Fakes]>} The page and its fakes.
 */
async function render(
  role: WorkspaceRole,
  overrides: Partial<Record<'page' | 'all' | 'changeRole' | 'remove', Mock>> = {},
  links: Partial<Record<'current' | 'create' | 'regenerate' | 'disable', Mock>> = {},
  delays: readonly number[] = [60_000],
): Promise<[ComponentFixture<MembersPage>, Fakes]> {
  const ranks: readonly WorkspaceRole[] = ['guest', 'member', 'admin', 'owner'];
  const fakes: Fakes = {
    members: {
      page: vi.fn(() => Promise.resolve(members(role !== 'member'))),
      all: vi.fn(() => Promise.resolve(members(role !== 'member'))),
      changeRole: vi.fn(),
      remove: vi.fn(() => Promise.resolve()),
      ...overrides,
    },
    invitations: {
      list: vi.fn(() => Promise.resolve(INVITATIONS)),
      invite: vi.fn(() => Promise.resolve({ invited: 2, skipped: 0, notSent: [], unknown: [] })),
      resend: vi.fn(),
      revoke: vi.fn(),
    },
    toasts: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
    links: {
      current: vi.fn(() => Promise.resolve(LINK)),
      create: vi.fn(() => Promise.resolve(LINK)),
      regenerate: vi.fn(() =>
        Promise.resolve({ ...LINK, id: 'link-2', token: 'NewTokenNewTokenNewToken' }),
      ),
      disable: vi.fn(() => Promise.resolve()),
      ...links,
    },
    organization: signal<WorkspaceOrganization>({
      id: 'o1',
      slug: 'atelier-nord',
      name: 'Atelier Nord',
      initials: 'AN',
      role,
      plan: 'team',
    }),
  };
  const workspace: WorkspaceContextPort = {
    user: signal({
      id: 'u-cm',
      name: 'Camille Martin',
      firstName: 'Camille',
      displayName: null,
      email: 'cm@ateliernord.fr',
      initials: 'CM',
    }),
    organization: fakes.organization,
    role: signal(role),
    can: (least: WorkspaceRole): boolean => ranks.indexOf(role) >= ranks.indexOf(least),
  };
  TestBed.configureTestingModule({
    imports: [MembersPage],
    providers: [
      provideCadenwayIcons(),
      SubscriptionStore,
      { provide: WORKSPACE_CONTEXT, useValue: workspace },
      {
        provide: BillingApi,
        useValue: {
          subscription: () =>
            Promise.resolve({
              plan: 'team',
              seatsUsed: 18,
              seatsLimit: 25,
              storageUsedBytes: 0,
              storageLimitBytes: 100_000_000_000,
            }),
        },
      },
      { provide: MembersApi, useValue: fakes.members },
      { provide: InvitationsApi, useValue: fakes.invitations },
      { provide: CwToastService, useValue: fakes.toasts },
      { provide: InvitationLinkApi, useValue: fakes.links },
      { provide: INVITATION_SETTLE_DELAYS_MS, useValue: delays },
    ],
  });
  const fixture: ComponentFixture<MembersPage> = TestBed.createComponent(MembersPage);
  await fixture.whenStable();
  return [fixture, fakes];
}

/**
 * Function find
 *
 * @description
 * Finds an element by `data-testid` in the page or the overlays.
 *
 * @param {string} id - The test id.
 * @returns {HTMLElement | null} The element.
 */
function find(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
}

/**
 * Function all
 *
 * @description
 * Finds every element of a `data-testid`.
 *
 * @param {string} id - The test id.
 * @returns {HTMLElement[]} The elements.
 */
function all(id: string): HTMLElement[] {
  return [...document.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
}

/**
 * Function text
 *
 * @description
 * The trimmed, single-spaced text of an element.
 *
 * @param {HTMLElement | null} element - The element.
 * @returns {string} Its text.
 */
function text(element: HTMLElement | null): string {
  return (element?.textContent ?? '').replace(/\s+/gu, ' ').trim();
}

describe('MembersPage', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('shows an owner the summary, the editable table, the two-step column and the invitations', async () => {
    const [fixture]: [ComponentFixture<MembersPage>, Fakes] = await render('owner');
    const page: HTMLElement = fixture.nativeElement as HTMLElement;

    expect(text(find('members-summary'))).toBe(
      '3 members and 1 guest · 7 free seats · 2 pending invitations',
    );
    expect(all('member-row')).toHaveLength(4);
    expect(find('member-owner')).not.toBeNull();
    expect(all('member-role')).toHaveLength(3);
    expect(all('member-remove')).toHaveLength(3);
    expect(page.querySelector('th')?.parentElement?.textContent).toContain('Two-step');
    expect(text(find('members-range'))).toBe('1–4 of 4 people');
    expect(text(find('members-online'))).toBe('0 online');
    expect(all('member-status').map(text)).toEqual([
      'Status: Offline',
      'Status: Offline',
      'Status: Offline',
      'Status: Offline',
    ]);
    expect(all('invitation-expiry').map(text)).toEqual(['Expires in 5 days', 'Expired on 2 Nov']);
    expect(find('members-invite')).not.toBeNull();
  });

  describe('the invitation link', () => {
    it('shows the link with its token in the fragment, and copies it', async () => {
      const writeText: Mock = vi.fn(() => Promise.resolve());
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
      const [fixture, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render('admin');
      fixture.detectChanges();

      expect(text(find('invitation-link-hint'))).toBe(
        'Restricted to @ateliernord.fr addresses, Member role, valid for 7 days.',
      );
      const url: string = (find('invitation-link-url') as HTMLInputElement).value;
      expect(url).toMatch(/\/invite\/link#token=an-7Kq2fPan-7Kq2fPan-7Kq2fP$/u);

      find('invitation-link-copy')?.click();
      await vi.waitFor(() => {
        expect(fakes.toasts.success).toHaveBeenCalledWith('Link copied', {
          description: 'Valid for 7 days for @ateliernord.fr addresses.',
        });
      });
      expect(writeText).toHaveBeenCalledWith(url);
    });

    it('turns the link on with the domain proposed and 7 days, and allows no other change while its outcome is unknown', async () => {
      const [fixture, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render(
        'admin',
        {},
        {
          current: vi.fn(() => Promise.resolve(null)),
          create: vi
            .fn()
            .mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }))
            .mockResolvedValue(LINK),
        },
      );
      fixture.detectChanges();
      expect(find('invitation-link-url')).toBeNull();

      find('invitation-link-switch')?.querySelector('button')?.click();
      await vi.waitFor(() => {
        expect(fakes.toasts.warning).toHaveBeenCalledWith(
          'The invitation link may not have changed',
          { description: 'Doing it again is safe.' },
        );
      });
      await fixture.whenStable();
      fixture.detectChanges();
      find('invitation-link-switch')?.querySelector('button')?.click();
      await fixture.whenStable();

      expect(fakes.links.create).toHaveBeenCalledTimes(1);
      expect(fakes.links.create.mock.calls[0][0]).toEqual({
        validityDays: 7,
        allowedEmailDomain: 'ateliernord.fr',
      });
    });

    it('regenerates the link and says the old one no longer works', async () => {
      const [fixture, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render('owner');
      fixture.detectChanges();

      find('invitation-link-regenerate')?.click();
      await vi.waitFor(() => {
        expect(fakes.toasts.success).toHaveBeenCalledWith('New link generated', {
          description: 'The old link no longer works.',
        });
      });
      fixture.detectChanges();
      expect((find('invitation-link-url') as HTMLInputElement).value).toMatch(
        /#token=NewTokenNewTokenNewToken$/u,
      );
    });

    it('disables Copy while the link is regenerated, as its token is about to stop working', async () => {
      let answer: (link: OrganizationInvitationLink) => void = (): void => undefined;
      const [fixture]: [ComponentFixture<MembersPage>, Fakes] = await render(
        'admin',
        {},
        {
          regenerate: vi.fn(
            () =>
              new Promise<OrganizationInvitationLink>(
                (resolve: (link: OrganizationInvitationLink) => void) => {
                  answer = resolve;
                },
              ),
          ),
        },
      );
      fixture.detectChanges();
      expect((find('invitation-link-copy') as HTMLButtonElement).disabled).toBe(false);

      find('invitation-link-regenerate')?.click();
      fixture.detectChanges();

      expect((find('invitation-link-copy') as HTMLButtonElement).disabled).toBe(true);
      answer({ ...LINK, id: 'link-2', token: 'NewTokenNewTokenNewToken' });
      await fixture.whenStable();
      fixture.detectChanges();
      expect((find('invitation-link-copy') as HTMLButtonElement).disabled).toBe(false);
    });
    it('keeps Copy disabled while a regeneration of unknown outcome is not settled', async () => {
      const [fixture, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render(
        'admin',
        {},
        { regenerate: vi.fn().mockRejectedValue(new HttpErrorResponse({ status: 0 })) },
      );
      fixture.detectChanges();

      find('invitation-link-regenerate')?.click();
      await vi.waitFor(() => {
        expect(fakes.toasts.warning).toHaveBeenCalled();
      });
      await fixture.whenStable();
      fixture.detectChanges();

      expect((find('invitation-link-copy') as HTMLButtonElement).disabled).toBe(true);
      expect(text(find('invitation-link-unsettled'))).toBe(
        'The last change of the link is being confirmed: Copy is available once it is.',
      );
    });
    it('says when the last change could not be confirmed, with Reload and Try again', async () => {
      const [fixture, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render(
        'admin',
        {},
        { regenerate: vi.fn().mockRejectedValueOnce(new HttpErrorResponse({ status: 0 })) },
        [0],
      );
      fixture.detectChanges();

      find('invitation-link-regenerate')?.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(find('invitation-link-unconfirmed')).not.toBeNull();
      });
      expect(text(find('invitation-link-unconfirmed'))).toContain(
        'The last change could not be confirmed.',
      );
      expect((find('invitation-link-copy') as HTMLButtonElement).disabled).toBe(true);
      expect((find('invitation-link-regenerate') as HTMLButtonElement).disabled).toBe(true);

      fakes.links.current.mockResolvedValueOnce({ ...LINK, id: 'link-2', token: 'Second' });
      find('invitation-link-reload')?.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(find('invitation-link-unconfirmed')).toBeNull();
      });
      expect((find('invitation-link-copy') as HTMLButtonElement).disabled).toBe(false);
      expect(fakes.links.regenerate).toHaveBeenCalledTimes(1);
    });

    it('offers Try again even with no link shown, and repeats the same creation', async () => {
      const [fixture, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render(
        'admin',
        {},
        {
          current: vi.fn(() => Promise.resolve(null)),
          create: vi
            .fn()
            .mockRejectedValueOnce(new HttpErrorResponse({ status: 504 }))
            .mockResolvedValue(LINK),
        },
        [0],
      );
      fixture.detectChanges();

      find('invitation-link-switch')?.querySelector('button')?.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(find('invitation-link-try-again')).not.toBeNull();
      });
      expect(find('invitation-link-url')).toBeNull();

      find('invitation-link-try-again')?.click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(find('invitation-link-url')).not.toBeNull();
      });
      const [first, second]: unknown[][] = fakes.links.create.mock.calls;
      expect(second).toEqual(first);
    });
    it('shows a failed read inline with Retry', async () => {
      const [fixture]: [ComponentFixture<MembersPage>, Fakes] = await render(
        'admin',
        {},
        {
          current: vi
            .fn()
            .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }))
            .mockResolvedValue(LINK),
        },
      );
      fixture.detectChanges();

      expect(find('invitation-link-failed')).not.toBeNull();
      find('invitation-link-retry')?.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(find('invitation-link-failed')).toBeNull();
      expect(find('invitation-link-url')).not.toBeNull();
    });

    it('is not offered to a member', async () => {
      const [, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render('member');

      expect(find('invitation-link')).toBeNull();
      expect(fakes.links.current).not.toHaveBeenCalled();
    });
  });

  it('shows each colleague status message next to their name, and none when absent', async () => {
    const [fixture]: [ComponentFixture<MembersPage>, Fakes] = await render('member');

    const rows: HTMLElement[] = all('member-row');
    const labelOf: (row: HTMLElement) => HTMLElement | null = (row: HTMLElement) =>
      row.querySelector<HTMLElement>('[data-testid="status-message-label"]');
    expect(rows.map((row: HTMLElement) => text(labelOf(row)))).toEqual([
      '',
      'Status message: In a meeting',
      'Status message: Focusing',
      '',
    ]);
    expect(labelOf(rows[1])?.getAttribute('title')).toBe('In a meeting');
    const icons: string[] = fixture.debugElement
      .queryAll(By.directive(StatusMessageLabel))
      .map((label: DebugElement) =>
        String(label.query(By.directive(NgIcon)).injector.get(NgIcon).name()),
      );
    expect(icons).toEqual(['phosphorUsersThreeBold', 'phosphorChatCircleBold']);
  });

  describe('the activity column', () => {
    /**
     * Constant NOW
     *
     * @description
     * The clock of the specs: Wednesday 2 December 2026, 10:02 local time.
     *
     * @type {Date}
     */
    const NOW: Date = new Date(2026, 11, 2, 10, 2);

    /**
     * Function withActivity
     *
     * @description
     * The first page as an owner or an administrator reads it from contracts 0.58.0: Camille
     * (the reader) recorded 4 minutes ago, Inès 5 minutes before the clock moves past it, Théo
     * never, Nadia 3 days ago.
     *
     * @returns {MemberPage} The page.
     */
    function withActivity(): MemberPage {
      const page: MemberPage = members(true);
      const activity: readonly (number | null)[] = [
        new Date(2026, 11, 2, 9, 58).getTime(),
        new Date(2026, 11, 2, 9, 58).getTime(),
        null,
        new Date(2026, 10, 29, 16, 0).getTime(),
      ];
      return {
        ...page,
        items: page.items.map((item: OrganizationMember, index: number): OrganizationMember => ({
          ...item,
          lastActiveAt: activity[index],
        })),
      };
    }

    /**
     * Function headers
     *
     * @description
     * The names of the members table's column headers.
     *
     * @returns {string[]} Their texts.
     */
    function headers(): string[] {
      const table: HTMLElement | null = document.querySelector<HTMLElement>(
        'table[aria-label="Organization members"]',
      );
      return [...(table?.querySelectorAll<HTMLElement>('th') ?? [])].map(text);
    }

    afterEach(() => {
      vi.useRealTimers();
    });

    it('words each member activity, Never without one and Now on the reader row', async () => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: NOW });
      await render('owner', { page: vi.fn(() => Promise.resolve(withActivity())) });

      expect(headers()).toEqual(['Member', 'Role', 'Two-step', 'Activity', 'Actions']);
      expect(all('member-activity').map(text)).toEqual(['Now', 'Now', 'Never', '3 days ago']);
    });

    it('moves the relative times with the clock, without reading again', async () => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'], now: NOW });
      const [fixture, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render('owner', {
        page: vi.fn(() => Promise.resolve(withActivity())),
      });

      vi.advanceTimersByTime(60_000);
      await fixture.whenStable();

      expect(all('member-activity').map(text)).toEqual(['Now', '5 min ago', 'Never', '3 days ago']);
      expect(fakes.members.page).toHaveBeenCalledTimes(1);
    });

    it('is left out when the answers do not tell it', async () => {
      await render('admin');

      expect(headers()).toEqual(['Member', 'Role', 'Two-step', 'Actions']);
      expect(all('member-activity')).toHaveLength(0);
    });
  });

  it('shows a member a read-only list without invitations', async () => {
    const [fixture, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render('member');
    const page: HTMLElement = fixture.nativeElement as HTMLElement;

    expect(text(find('members-summary'))).toBe('3 members and 1 guest');
    expect(all('member-role')).toHaveLength(0);
    expect(all('member-remove')).toHaveLength(0);
    expect(all('member-role-text').map(text)).toEqual(['Administrator', 'Member', 'Guest']);
    expect(page.textContent).not.toContain('Two-step');
    expect(page.textContent).not.toContain('Activity');
    expect(find('invitations-table')).toBeNull();
    expect(find('members-invite')).toBeNull();
    expect(fakes.invitations.list).not.toHaveBeenCalled();
  });

  it('throws a failed first read to the route error boundary', async () => {
    await expect(
      render('owner', {
        page: vi.fn().mockRejectedValue(new HttpErrorResponse({ status: 503 })),
      }),
    ).rejects.toThrow();
  });

  it('keeps a later failure in place, retries it, then tells an empty result apart', async () => {
    const [fixture, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render('owner');
    fakes.members.page.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));

    find('members-search')?.dispatchEvent(new Event('input'));
    (find('members-search') as HTMLInputElement).value = 'zoé';
    find('members-search')?.dispatchEvent(new Event('input'));
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(find('members-failed')).not.toBeNull();
    });
    expect(find('members-empty')).toBeNull();
    fakes.members.page.mockResolvedValueOnce({ ...members(true), items: [], total: 0 });
    find('members-retry')?.click();
    await fixture.whenStable();

    expect(fakes.members.page).toHaveBeenCalledTimes(3);
    expect(find('members-failed')).toBeNull();
    expect(text(find('members-empty'))).toContain('No member matches');
    expect(text(find('members-range'))).toBe('0 people');
    expect(find('members-clear-filters')).not.toBeNull();
  });

  it('keeps the role select focusable and marks it busy while its change is sent', async () => {
    const [fixture, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render('owner', {
      changeRole: vi.fn(() => new Promise<never>(() => undefined)),
    });
    const table: MembersTable = fixture.debugElement.query(By.directive(MembersTable))
      .componentInstance as MembersTable;

    table.roleChanged.emit({ member: table.rows()[2], role: 'admin' });
    await fixture.whenStable();

    const select: HTMLElement = all('member-role')[1];
    expect(fakes.members.changeRole).toHaveBeenCalledWith('tb', 'admin', 1);
    expect(select.getAttribute('aria-busy')).toBe('true');
    expect(select.querySelector('[disabled]')).toBeNull();
  });

  it('removes a member after the confirmation', async () => {
    const [fixture, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render('owner');

    all('member-remove')[1]?.click();
    await fixture.whenStable();
    expect(text(document.querySelector<HTMLElement>('[role="alertdialog"]'))).toContain(
      'Remove Théo Bernard from the organization?',
    );
    const remaining: MemberPage = members(true);
    fakes.members.page.mockResolvedValue({
      ...remaining,
      items: remaining.items.filter((item: OrganizationMember) => item.id !== 'tb'),
      total: 3,
    });
    find('member-remove-confirm')?.click();
    await fixture.whenStable();

    expect(fakes.members.remove).toHaveBeenCalledWith('tb');
    expect(all('member-row')).toHaveLength(3);
    expect(document.activeElement).toBe(all('member-remove')[1]);
    expect(document.activeElement?.getAttribute('aria-label')).toBe(
      'Remove Nadia Garnier from the organization',
    );
    expect(fakes.toasts.success).toHaveBeenCalledWith('Théo Bernard removed', {
      description: 'Their tasks stay assigned; a seat is freed.',
    });
  });

  it('closes and empties the invite dialog when the organization changes', async () => {
    const [fixture, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render('owner');
    find('members-invite')?.click();
    await fixture.whenStable();
    const field: HTMLTextAreaElement = find('invite-emails') as HTMLTextAreaElement;
    field.value = 'marc.roux@ateliernord.fr';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    fakes.organization.set({ ...fakes.organization(), id: 'o2', slug: 'lumen', name: 'Lumen' });
    await fixture.whenStable();
    expect(find('invite-emails')).toBeNull();
    find('members-invite')?.click();
    await fixture.whenStable();

    expect((find('invite-emails') as HTMLTextAreaElement).value).toBe('');
  });

  it('refuses an invite opened for the previous organization', async () => {
    const [fixture, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render('owner');
    find('members-invite')?.click();
    await fixture.whenStable();
    const dialog: InviteDialog = fixture.debugElement.query(By.directive(InviteDialog))
      .componentInstance as InviteDialog;

    fakes.organization.set({ ...fakes.organization(), id: 'o2', slug: 'lumen', name: 'Lumen' });
    dialog.submitted.emit({ emails: ['marc.roux@ateliernord.fr'], role: 'member' });
    await fixture.whenStable();

    expect(fakes.invitations.invite).not.toHaveBeenCalled();
    expect(find('invite-emails')).toBeNull();
  });

  it('drops the removal confirmation when the organization changes', async () => {
    const [fixture, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render('owner');
    all('member-remove')[1]?.click();
    await fixture.whenStable();
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();

    fakes.organization.set({ ...fakes.organization(), id: 'o2', slug: 'lumen', name: 'Lumen' });
    await fixture.whenStable();

    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(fakes.members.remove).not.toHaveBeenCalled();
  });

  it('asks for an address, then sends the invitations and closes the dialog', async () => {
    const [fixture, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render('owner');

    find('members-invite')?.click();
    await fixture.whenStable();
    expect(text(find('invite-seats'))).toBe('7 seats available on the Team plan.');
    find('invite-submit')?.click();
    await fixture.whenStable();
    expect(text(find('invite-error'))).toBe('Enter at least one email address.');
    expect(fakes.invitations.invite).not.toHaveBeenCalled();

    const field: HTMLTextAreaElement = find('invite-emails') as HTMLTextAreaElement;
    field.value = 'marc.roux@ateliernord.fr, lucie@example.com';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(text(find('invite-hint'))).toBe('2 valid addresses · 5 seats left afterwards');
    find('invite-submit')?.click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(find('invite-dialog')?.querySelector('form')).toBeFalsy();
    });

    expect(fakes.invitations.invite).toHaveBeenCalledWith(
      ['marc.roux@ateliernord.fr', 'lucie@example.com'],
      'member',
      expect.any(String),
    );
  });

  it('keeps the dialog open with the addresses a batch did not send', async () => {
    const [fixture, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render('admin');
    fakes.invitations.invite
      .mockResolvedValueOnce({
        invited: 1,
        skipped: 0,
        notSent: ['lucie@example.com'],
        unknown: [],
      })
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));

    find('members-invite')?.click();
    await fixture.whenStable();
    const field: HTMLTextAreaElement = find('invite-emails') as HTMLTextAreaElement;
    field.value = 'marc.roux@ateliernord.fr, lucie@example.com';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    find('invite-submit')?.click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect((find('invite-emails') as HTMLTextAreaElement | null)?.value).toBe(
        'lucie@example.com',
      );
    });

    find('invite-submit')?.click();
    await vi.waitFor(() => {
      expect(fakes.toasts.warning).toHaveBeenCalled();
    });
    await fixture.whenStable();

    expect(fakes.invitations.invite).toHaveBeenLastCalledWith(
      ['lucie@example.com'],
      'member',
      expect.any(String),
    );
    expect((find('invite-emails') as HTMLTextAreaElement | null)?.value).toBe('lucie@example.com');
    expect(fakes.toasts.error).toHaveBeenCalledTimes(1);
  });

  describe('an invite still pending when the organization changes', () => {
    /**
     * Function pendingInvite
     *
     * @description
     * Renders the page, submits an invite whose answer waits, then switches to another
     * organization.
     *
     * @returns {Promise<[ComponentFixture<MembersPage>, Fakes, (outcome: unknown) => void]>} The
     * page, its fakes and the answer of the pending invite.
     */
    async function pendingInvite(): Promise<
      [ComponentFixture<MembersPage>, Fakes, (outcome: unknown) => void]
    > {
      const [fixture, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render('admin');
      let answer: (outcome: unknown) => void = () => undefined;
      fakes.invitations.invite.mockReturnValueOnce(
        new Promise<unknown>((resolve: (outcome: unknown) => void) => {
          answer = resolve;
        }),
      );
      find('members-invite')?.click();
      await fixture.whenStable();
      await typeAddresses(fixture, 'marc.roux@ateliernord.fr');
      find('invite-submit')?.click();
      await vi.waitFor(() => {
        expect(fakes.invitations.invite).toHaveBeenCalledTimes(1);
      });
      fakes.organization.set({ ...fakes.organization(), id: 'o2', slug: 'lumen', name: 'Lumen' });
      await fixture.whenStable();
      expect(find('invite-emails')).toBeNull();
      return [fixture, fakes, answer];
    }

    /**
     * Function typeAddresses
     *
     * @description
     * Types addresses in the invite dialog's field.
     *
     * @param {ComponentFixture<MembersPage>} fixture - The page.
     * @param {string} value - What is typed.
     * @returns {Promise<void>} Resolves once rendered.
     */
    async function typeAddresses(
      fixture: ComponentFixture<MembersPage>,
      value: string,
    ): Promise<void> {
      const field: HTMLTextAreaElement = find('invite-emails') as HTMLTextAreaElement;
      field.value = value;
      field.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    }

    /**
     * Function settle
     *
     * @description
     * Answers the pending invite and waits for the page.
     *
     * @param {ComponentFixture<MembersPage>} fixture - The page.
     * @param {(outcome: unknown) => void} answer - The answer of the pending invite.
     * @returns {Promise<void>} Resolves once rendered.
     */
    async function settle(
      fixture: ComponentFixture<MembersPage>,
      answer: (outcome: unknown) => void,
    ): Promise<void> {
      answer({ invited: 1, skipped: 0, notSent: [], unknown: [] });
      await new Promise<void>((done: () => void) => {
        setTimeout(done, 0);
      });
      await fixture.whenStable();
    }

    it('leaves an invite dialog opened since alone when it ends dropped', async () => {
      const [fixture, , answer]: [ComponentFixture<MembersPage>, Fakes, (o: unknown) => void] =
        await pendingInvite();
      find('members-invite')?.click();
      await fixture.whenStable();
      await typeAddresses(fixture, 'lucie@example.com');

      await settle(fixture, answer);

      expect((find('invite-emails') as HTMLTextAreaElement | null)?.value).toBe(
        'lucie@example.com',
      );
    });

    it('leaves an invite dialog opened since alone when it ends sent', async () => {
      const [fixture, fakes, answer]: [ComponentFixture<MembersPage>, Fakes, (o: unknown) => void] =
        await pendingInvite();
      fakes.organization.set({ ...fakes.organization(), id: 'o1', slug: 'atelier-nord' });
      await fixture.whenStable();
      find('members-invite')?.click();
      await fixture.whenStable();
      await typeAddresses(fixture, 'lucie@example.com');

      await settle(fixture, answer);

      expect((find('invite-emails') as HTMLTextAreaElement | null)?.value).toBe(
        'lucie@example.com',
      );
    });

    it('leaves a removal confirmation opened since alone', async () => {
      const [fixture, fakes, answer]: [ComponentFixture<MembersPage>, Fakes, (o: unknown) => void] =
        await pendingInvite();
      all('member-remove')[1]?.click();
      await fixture.whenStable();
      expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();

      await settle(fixture, answer);

      expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
      find('member-remove-confirm')?.click();
      await fixture.whenStable();
      expect(fakes.members.remove).toHaveBeenCalledTimes(1);
    });
  });

  it('locks the role after a batch of unknown outcome until the dialog closes', async () => {
    const [fixture, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render('admin');
    fakes.invitations.invite.mockRejectedValueOnce(new HttpErrorResponse({ status: 503 }));
    const roleDisabled: () => boolean = (): boolean => {
      const trigger: HTMLElement | null | undefined = find(
        'invite-role',
      )?.querySelector<HTMLElement>('[role="combobox"], button');
      return (
        trigger?.hasAttribute('disabled') === true ||
        trigger?.getAttribute('aria-disabled') === 'true'
      );
    };

    find('members-invite')?.click();
    await fixture.whenStable();
    const field: HTMLTextAreaElement = find('invite-emails') as HTMLTextAreaElement;
    field.value = 'lucie@example.com';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    find('invite-submit')?.click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(find('invite-role-locked')).not.toBeNull();
    });
    expect(roleDisabled()).toBe(true);

    [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')]
      .find((button: HTMLButtonElement) => button.textContent.trim() === 'Cancel')
      ?.click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(find('invite-emails')).toBeNull();
    });
    find('members-invite')?.click();
    await fixture.whenStable();

    expect(find('invite-role-locked')).toBeNull();
    expect(roleDisabled()).toBe(false);
  });

  it('closes the dialog silently when the gateway drops the batch', async () => {
    const [fixture, fakes]: [ComponentFixture<MembersPage>, Fakes] = await render('admin');
    fakes.invitations.invite.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 412, error: { code: 'organization.context-changed' } }),
    );

    find('members-invite')?.click();
    await fixture.whenStable();
    const field: HTMLTextAreaElement = find('invite-emails') as HTMLTextAreaElement;
    field.value = 'lucie@example.com';
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    find('invite-submit')?.click();
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(find('invite-emails')).toBeNull();
    });

    expect(fakes.toasts.error).not.toHaveBeenCalled();
    expect(fakes.toasts.warning).not.toHaveBeenCalled();
  });
});
