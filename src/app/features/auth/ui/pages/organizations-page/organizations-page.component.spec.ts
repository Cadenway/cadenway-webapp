import { Location } from '@angular/common';
import { signal, type WritableSignal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { type Navigation, provideRouter, Router } from '@angular/router';
import { provideCadenwayIcons } from '@cadenway/icons';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { OrganizationApi } from '../../../data-access/services/organization-api/organization-api.service';
import type { AuthProblem } from '../../../models/auth-problem/auth-problem.interface';
import type {
  OrganizationChoice,
  OwnedOrganizationDeletion,
  ReceivedInvitation,
  ReceivedOwnershipTransfer,
} from '../../../models/organization/organization.interface';
import { AuthStorageService } from '../../../services/auth-storage/auth-storage.service';
import { AuthFlowStore, type StepResult } from '../../../state/auth-flow/auth-flow.store';
import { OrganizationChoiceStore } from '../../../state/organization-choice/organization-choice.store';
import {
  type DeletionCancellation,
  OwnedDeletionsStore,
} from '../../../state/owned-deletions/owned-deletions.store';
import { ReceivedTransfersStore } from '../../../state/received-transfers/received-transfers.store';
import {
  CREATED_ORGANIZATION_LIFETIME_MS,
  type CreatedOrganizationRecovery,
  creationOutcomeState,
  type LostLogo,
  storedCreatedOrganization,
  creationOutcomesText,
  storedLostLogo,
  type UnresolvedCreation,
} from '../../../utils/created-organization/created-organization.util';
import { OrganizationsPage } from './organizations-page.component';

/**
 * Constant CREATED_KEY
 *
 * @description
 * The tab storage key of a created organization the session could not move to, for the signed-in
 * account `user-camille`.
 *
 * @type {string}
 */
const CREATED_KEY: string = 'cadenway-created-organization:user-camille';

/**
 * Constant LOGO_KEY
 *
 * @description
 * The tab storage key of a created organization whose chosen logo was lost, for `user-camille`.
 *
 * @type {string}
 */
const LOGO_KEY: string = 'cadenway-created-logo-lost:user-camille';

/**
 * Constant OUTCOME_KEY
 *
 * @description
 * The tab storage key of the unresolved creation outcomes, every account together.
 *
 * @type {string}
 */
const OUTCOME_KEY: string = 'cadenway-creation-outcomes';

/**
 * Constant atelierNord
 *
 * @description
 * Atelier Nord on the chooser.
 *
 * @type {OrganizationChoice}
 */
const atelierNord: OrganizationChoice = {
  id: 'org-atelier-nord',
  name: 'Atelier Nord',
  slug: 'atelier-nord',
  role: 'owner',
  memberCount: 18,
  plan: 'team',
  deletion: null,
};

/**
 * Constant invitation
 *
 * @description
 * Inès Robert's invitation to Lumen Cooperative.
 *
 * @type {ReceivedInvitation}
 */
const invitation: ReceivedInvitation = {
  id: 'invitation-lumen',
  organizationName: 'Lumen Cooperative',
  role: 'member',
  inviterName: 'Inès Robert',
  expiresAt: '2026-11-15T10:00:00Z',
};

/**
 * Interface FakeChooser
 *
 * @description
 * The faked chooser store and its writable signals.
 */
interface FakeChooser {
  // #region Properties
  /**
   * Property store
   *
   * @description
   * The value provided in place of the store.
   *
   * @type {Record<string, unknown>}
   * @readonly
   */
  readonly store: Record<string, unknown>;

  /**
   * Property loading
   *
   * @description
   * Whether the list loads.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  readonly loading: WritableSignal<boolean>;

  /**
   * Property loadProblem
   *
   * @description
   * Problem of the list.
   *
   * @type {WritableSignal<AuthProblem | null>}
   * @readonly
   */
  readonly loadProblem: WritableSignal<AuthProblem | null>;
  // #endregion
}

/**
 * Function chooser
 *
 * @description
 * Builds a faked chooser store listing Atelier Nord and Lumen's invitation.
 *
 * @returns {FakeChooser} The fake.
 */
function chooser(): FakeChooser {
  const loading: WritableSignal<boolean> = signal(false);
  const loadProblem: WritableSignal<AuthProblem | null> = signal(null);
  return {
    loading,
    loadProblem,
    store: {
      organizations: {
        isLoading: loading,
        hasValue: (): boolean => !loading() && loadProblem() === null,
      },
      invitations: { hasValue: (): boolean => true },
      loadProblem,
      invitationsProblem: signal(null),
      reloadInvitations: vi.fn(),
      choices: signal([atelierNord]),
      pendingInvitations: signal([invitation]),
      joined: signal([]),
      refused: signal(null),
      failure: signal(null),
      pendingId: signal(null),
      reload: vi.fn(),
      choose: vi.fn(() => Promise.resolve('/atelier-nord')),
      accept: vi.fn(),
      refuse: vi.fn(),
      undoRefuse: vi.fn(),
      recovery: signal(null),
      lostLogos: signal([]),
      creationOutcomes: signal([]),
      restoreCreated: vi.fn(),
      dismissLostLogo: vi.fn(),
      dismissCreationOutcome: vi.fn(),
    },
  };
}

/**
 * Function receivedTransfers
 *
 * @description
 * Builds a faked store of the transfers of ownership proposed to the person.
 *
 * @param {readonly ReceivedOwnershipTransfer[]} pending - The transfers to answer.
 * @returns {Record<string, unknown>} The fake.
 */
function receivedTransfers(pending: readonly ReceivedOwnershipTransfer[]): Record<string, unknown> {
  return {
    transfers: { hasValue: (): boolean => true },
    pending: signal(pending),
    failed: signal(false),
    unavailable: signal(false),
    pendingId: signal(null),
    reload: vi.fn(),
    accept: vi.fn(() => Promise.resolve('accepted')),
    decline: vi.fn(() => Promise.resolve('declined')),
  };
}

/**
 * Function ownedDeletions
 *
 * @description
 * Builds a faked store of the pending deletions of the organizations the person owns.
 *
 * @param {readonly OwnedOrganizationDeletion[]} listed - The pending deletions listed.
 * @param {DeletionCancellation} outcome - How a cancellation ends.
 * @returns {Record<string, unknown>} The fake.
 */
function ownedDeletions(
  listed: readonly OwnedOrganizationDeletion[] = [],
  outcome: DeletionCancellation = 'cancelled',
): Record<string, unknown> {
  return {
    deletions: { hasValue: (): boolean => true },
    listed: signal(listed),
    failed: signal(false),
    unavailable: signal(false),
    pendingId: signal(null),
    reload: vi.fn(),
    cancel: vi.fn(() => Promise.resolve(outcome)),
  };
}

/**
 * Function render
 *
 * @description
 * Renders the chooser page with fakes.
 *
 * @param {FakeChooser} fake - The faked chooser store.
 * @param {Mock} signOut - The faked sign-out.
 * @param {Record<string, unknown>} [transfers] - The faked store of the transfers proposed.
 * @param {Record<string, unknown>} [deletions] - The faked store of the pending deletions.
 * @param {Record<string, unknown>} [navigationState] - State of the navigation that opens the page.
 * @returns {Promise<{ host: HTMLElement; fixture: ComponentFixture<OrganizationsPage>; navigate: Mock }>}
 * The page and its fakes.
 */
async function render(
  fake: FakeChooser,
  signOut: Mock = vi.fn(() => Promise.resolve({ ok: true, value: undefined })),
  transfers: Record<string, unknown> = receivedTransfers([]),
  deletions: Record<string, unknown> = ownedDeletions(),
  navigationState?: Record<string, unknown>,
): Promise<{ host: HTMLElement; fixture: ComponentFixture<OrganizationsPage>; navigate: Mock }> {
  TestBed.configureTestingModule({
    imports: [OrganizationsPage],
    providers: [
      provideRouter([]),
      provideCadenwayIcons(),
      {
        provide: AuthFlowStore,
        useValue: {
          account: signal({
            id: 'user-camille',
            name: 'Camille Martin',
            email: 'camille.martin@ateliernord.fr',
          }),
          signOut,
        },
      },
    ],
  });
  TestBed.overrideComponent(OrganizationsPage, {
    set: {
      providers: [
        { provide: OrganizationChoiceStore, useValue: fake.store },
        { provide: ReceivedTransfersStore, useValue: transfers },
        { provide: OwnedDeletionsStore, useValue: deletions },
      ],
    },
  });
  if (navigationState !== undefined) {
    TestBed.inject(Location).replaceState('/organizations', '', {
      navigationId: 2,
      ...navigationState,
    });
    vi.spyOn(TestBed.inject(Router), 'currentNavigation').mockReturnValue({
      extras: { state: navigationState },
    } as unknown as Navigation);
  }
  const navigate: Mock = vi
    .spyOn(TestBed.inject(Router), 'navigateByUrl')
    .mockResolvedValue(true) as Mock;
  const fixture: ComponentFixture<OrganizationsPage> = TestBed.createComponent(OrganizationsPage);
  await fixture.whenStable();
  return { host: fixture.nativeElement as HTMLElement, fixture, navigate };
}

describe('OrganizationsPage', () => {
  it('says above the organizations that a creation may have created one, or two, and hands the dismissal to the store', async () => {
    for (const [outcome, message] of [
      [
        'key-reused',
        'An earlier attempt may already have created this organization. Check your organizations below before creating it again.',
      ],
      [
        'unknown',
        'The organization may or may not have been created. Check your organizations below before creating it again.',
      ],
      [
        'duplicate',
        'Atelier Nord was created, but an earlier attempt may have created it too. Check your organizations below for a duplicate.',
      ],
    ] as const) {
      TestBed.resetTestingModule();
      const fake: FakeChooser = chooser();
      const shown: WritableSignal<readonly UnresolvedCreation[]> = signal([]);
      fake.store['creationOutcomes'] = shown;
      fake.store['restoreCreated'] = vi.fn(
        (
          _accountId: string | null,
          _handedOver: CreatedOrganizationRecovery | null,
          handedOutcome: UnresolvedCreation | null,
        ): void => {
          shown.set(handedOutcome === null ? [] : [handedOutcome]);
        },
      );
      const unresolved: UnresolvedCreation = {
        key: 'key-atelier',
        accountId: 'user-camille',
        name: 'Atelier Nord',
        outcome,
      };
      const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
        fake,
        undefined,
        undefined,
        undefined,
        creationOutcomeState(unresolved),
      );

      expect(fake.store['restoreCreated']).toHaveBeenCalledWith('user-camille', null, unresolved);
      expect(host.querySelector('[data-testid="creation-outcome"]')?.textContent).toContain(
        message,
      );
      expect(TestBed.inject(Location).getState()).toEqual({ navigationId: 2 });
      host.querySelector<HTMLButtonElement>('[data-testid="creation-outcome"] button')?.click();
      await fixture.whenStable();
      expect(fake.store['dismissCreationOutcome']).toHaveBeenCalledExactlyOnceWith('key-atelier');
    }
  });

  it('says nothing of a creation outcome the navigation does not carry', async () => {
    const { host }: Awaited<ReturnType<typeof render>> = await render(chooser());

    expect(host.querySelector('[data-testid="creation-outcome"]')).toBeNull();
  });

  it('says there is no organization yet after an empty read, with Create, and never opens creation itself', async () => {
    const fake: FakeChooser = chooser();
    fake.store['choices'] = signal([]);
    fake.store['pendingInvitations'] = signal([]);
    fake.loading.set(true);
    const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(fake);
    expect(host.querySelector('[data-testid="no-organization"]')).toBeNull();

    fake.loading.set(false);
    fake.loadProblem.set({ status: 503, code: 'upstream.unavailable', remainingAttempts: null });
    await fixture.whenStable();
    expect(host.querySelector('[data-testid="no-organization"]')).toBeNull();
    expect(host.textContent).toContain('This page could not be loaded');

    fake.loadProblem.set(null);
    await fixture.whenStable();

    const empty: Element | null = host.querySelector('[data-testid="no-organization"]');
    expect(empty?.textContent).toContain('No organization yet');
    expect(empty?.textContent).toContain(
      'Create your organization to get started, or accept an invitation to join one.',
    );
    expect(
      host.querySelector<HTMLAnchorElement>('a[href="/organizations/new"]')?.textContent,
    ).toContain('Create an organization');
    expect(navigate).not.toHaveBeenCalled();
  });

  it('keeps actionable invitations available for an account without organizations', async () => {
    const fake: FakeChooser = chooser();
    fake.store['choices'] = signal([]);
    const { host, navigate }: Awaited<ReturnType<typeof render>> = await render(fake);

    expect(host.querySelector('[data-testid="invitation-invitation-lumen"]')).not.toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('lists the account, the invitation and the organizations, and opens the chosen one', async () => {
    const fake: FakeChooser = chooser();
    const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(fake);

    expect(host.textContent).toContain('Signed in as camille.martin@ateliernord.fr.');
    expect(
      host.querySelector('[data-testid="invitation-invitation-lumen"]')?.textContent,
    ).toContain('Inès Robert invites you as Member');
    expect(host.textContent).toContain('Owner · 18 members · Team plan');

    Array.from(host.querySelectorAll('button'))
      .find((button: HTMLButtonElement) => button.textContent.includes('Atelier Nord'))
      ?.click();
    await fixture.whenStable();
    expect(fake.store['choose']).toHaveBeenCalledWith(atelierNord);
    expect(navigate).toHaveBeenCalledWith('/atelier-nord', { replaceUrl: true });
  });

  it('tells a failed list from an empty one and retries it', async () => {
    const fake: FakeChooser = chooser();
    fake.loadProblem.set({ status: 503, code: 'upstream.unavailable', remainingAttempts: null });
    const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(fake);

    expect(host.textContent).toContain('This page could not be loaded');
    expect(host.textContent).not.toContain('Atelier Nord');
    Array.from(host.querySelectorAll('button'))
      .find((button: HTMLButtonElement) => button.textContent.trim() === 'Retry')
      ?.click();
    await fixture.whenStable();
    expect(fake.store['reload']).toHaveBeenCalledOnce();
  });

  it('shows a failed invitation list inline with `Retry` instead of an empty list', async () => {
    const fake: FakeChooser = chooser();
    (fake.store['invitationsProblem'] as WritableSignal<AuthProblem | null>).set({
      status: 503,
      code: 'upstream.unavailable',
      remainingAttempts: null,
    });
    const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(fake);

    const error: Element | null = host.querySelector('[data-testid="invitations-error"]');
    expect(error?.textContent).toContain('This section could not be loaded');
    expect(host.querySelector('[data-testid="invitation-invitation-lumen"]')).toBeNull();
    expect(host.textContent).toContain('Atelier Nord');
    error?.querySelector('button')?.click();
    await fixture.whenStable();
    expect(fake.store['reloadInvitations']).toHaveBeenCalledOnce();
  });

  it('returns to /login when the session is gone', async () => {
    const fake: FakeChooser = chooser();
    fake.loadProblem.set({ status: 401, code: 'auth.session-expired', remainingAttempts: null });
    const { navigate }: Awaited<ReturnType<typeof render>> = await render(fake);

    expect(navigate).toHaveBeenCalledWith('/login', { replaceUrl: true });
  });

  it('signs out to the signed-out screen', async () => {
    const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(chooser());

    Array.from(host.querySelectorAll('button'))
      .find((button: HTMLButtonElement) => button.textContent.includes('Sign out'))
      ?.click();
    await fixture.whenStable();

    expect(navigate).toHaveBeenCalledWith('/logged-out?reason=signed-out', { replaceUrl: true });
  });

  describe('an organization just created whose session switch failed', () => {
    const studioNord: OrganizationChoice = {
      id: 'org-studio-nord',
      name: 'Studio Nord',
      slug: 'studio-nord',
      role: 'owner',
      memberCount: 1,
      plan: 'free',
      deletion: null,
    };

    /**
     * Function recovering
     *
     * @description
     * Builds a faked chooser whose `restoreCreated` offers the handed-over organization as its
     * `recovery` and its lost logo in `lostLogos`, with no organization listed and nothing to
     * answer.
     *
     * @returns {FakeChooser} The fake.
     */
    function recovering(): FakeChooser {
      const fake: FakeChooser = chooser();
      const recovery: WritableSignal<OrganizationChoice | null> = signal(null);
      const lostLogos: WritableSignal<readonly LostLogo[]> = signal([]);
      fake.store['choices'] = signal([]);
      fake.store['pendingInvitations'] = signal([]);
      fake.store['recovery'] = recovery;
      fake.store['lostLogos'] = lostLogos;
      fake.store['restoreCreated'] = vi.fn(
        (_accountId: string | null, handedOver: CreatedOrganizationRecovery | null): void => {
          recovery.set(handedOver?.organization ?? null);
          lostLogos.set(
            handedOver?.logoLost === true
              ? [{ organizationId: handedOver.organization.id, name: handedOver.organization.name }]
              : [],
          );
        },
      );
      return fake;
    }

    /**
     * Function renderWithStore
     *
     * @description
     * Renders the chooser with its real store and the tab's real storage, for the signed-in
     * account `user-camille`: the organizations read answers when the spec resolves it, the
     * invitations, transfers and deletions are empty.
     *
     * @param {Record<string, unknown>} [deletions] - The faked store of the pending deletions.
     * @param {Record<string, unknown>} [navigationState] - State of the navigation that opens it.
     * @returns {{ host: HTMLElement; fixture: ComponentFixture<OrganizationsPage>; navigate: Mock; answer: (listed: readonly OrganizationChoice[]) => Promise<void> }}
     * The page, the navigation spy and the answer of the organizations read.
     */
    function renderWithStore(
      deletions: Record<string, unknown> = ownedDeletions(),
      navigationState?: Record<string, unknown>,
    ): {
      host: HTMLElement;
      fixture: ComponentFixture<OrganizationsPage>;
      navigate: Mock;
      answer: (listed: readonly OrganizationChoice[]) => Promise<void>;
    } {
      let resolve!: (listed: readonly OrganizationChoice[]) => void;
      TestBed.configureTestingModule({
        imports: [OrganizationsPage],
        providers: [
          provideRouter([]),
          provideCadenwayIcons(),
          {
            provide: AuthFlowStore,
            useValue: {
              account: signal({
                id: 'user-camille',
                name: 'Camille Martin',
                email: 'camille@a.fr',
              }),
              signOut: vi.fn(),
            },
          },
          {
            provide: OrganizationApi,
            useValue: {
              listMine: vi.fn(
                () =>
                  new Promise<readonly OrganizationChoice[]>(
                    (settle: (listed: readonly OrganizationChoice[]) => void) => {
                      resolve = settle;
                    },
                  ),
              ),
              listReceivedInvitations: vi.fn(() => Promise.resolve([])),
            },
          },
        ],
      });
      TestBed.overrideComponent(OrganizationsPage, {
        set: {
          providers: [
            OrganizationChoiceStore,
            { provide: ReceivedTransfersStore, useValue: receivedTransfers([]) },
            { provide: OwnedDeletionsStore, useValue: deletions },
          ],
        },
      });
      if (navigationState !== undefined) {
        vi.spyOn(TestBed.inject(Router), 'currentNavigation').mockReturnValue({
          extras: { state: navigationState },
        } as unknown as Navigation);
      }
      const navigate: Mock = vi
        .spyOn(TestBed.inject(Router), 'navigateByUrl')
        .mockResolvedValue(true) as Mock;
      const fixture: ComponentFixture<OrganizationsPage> =
        TestBed.createComponent(OrganizationsPage);
      fixture.detectChanges();
      return {
        host: fixture.nativeElement as HTMLElement,
        fixture,
        navigate,
        answer: async (listed: readonly OrganizationChoice[]): Promise<void> => {
          await new Promise<void>((done: () => void) => setTimeout(done));
          resolve(listed);
          await new Promise<void>((done: () => void) => setTimeout(done));
          await fixture.whenStable();
        },
      };
    }

    /**
     * Function keep
     *
     * @description
     * Stores Studio Nord in the tab as created by an account some time ago, its logo lost.
     *
     * @param {string} accountId - The account that created it.
     * @param {number} age - How long ago, in milliseconds.
     * @param {boolean} [recovering] - Whether its recovery is kept too, not only its lost logo.
     */
    function keep(accountId: string, age: number, recovering: boolean = true): void {
      if (recovering) {
        sessionStorage.setItem(
          `cadenway-created-organization:${accountId}`,
          storedCreatedOrganization(studioNord, accountId, Date.now() - age),
        );
      }
      sessionStorage.setItem(
        `cadenway-created-logo-lost:${accountId}`,
        storedLostLogo(studioNord, accountId, Date.now() - age),
      );
    }

    /**
     * Function keepOutcome
     *
     * @description
     * Stores, for an account, a creation of Studio Nord whose outcome stays unknown.
     *
     * @param {string} accountId - The account that submitted it.
     */
    function keepOutcome(accountId: string): void {
      sessionStorage.setItem(
        OUTCOME_KEY,
        creationOutcomesText([
          {
            key: `key-${accountId}`,
            accountId,
            name: 'Studio Nord',
            outcome: 'unknown',
            createdAt: Date.now() - 60_000,
          },
        ]) ?? '',
      );
    }

    beforeEach(() => {
      sessionStorage.clear();
    });

    afterEach(() => {
      sessionStorage.clear();
    });

    /**
     * Function recoveryButton
     *
     * @description
     * The button of the recovery card.
     *
     * @param {HTMLElement} host - The page.
     * @returns {HTMLButtonElement | null} The button, or null without a recovery card.
     */
    function recoveryButton(host: HTMLElement): HTMLButtonElement | null {
      return host.querySelector<HTMLButtonElement>('[data-testid="created-recovery"] button');
    }

    it('offers it after an empty list instead of sending back to creation, and retries opening it', async () => {
      const fake: FakeChooser = recovering();
      fake.store['choose'] = vi
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce('/studio-nord');
      fake.loading.set(true);
      const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(
        fake,
        undefined,
        undefined,
        undefined,
        {
          createdOrganization: studioNord,
          createdAccountId: 'user-camille',
          createdLogoLost: false,
        },
      );
      fake.loading.set(false);
      await fixture.whenStable();

      expect(fake.store['restoreCreated']).toHaveBeenCalledWith(
        'user-camille',
        { organization: studioNord, accountId: 'user-camille', logoLost: false },
        null,
      );
      expect(TestBed.inject(Location).getState()).toEqual({ navigationId: 2 });
      expect(navigate).not.toHaveBeenCalled();
      const notice: string | undefined = host.querySelector(
        '[data-testid="created-not-opened"]',
      )?.textContent;
      expect(notice).toContain(
        'Studio Nord was created but could not be opened yet. Open it below to continue.',
      );
      expect(host.querySelector('[data-testid="created-logo-lost"]')).toBeNull();
      expect(recoveryButton(host)?.textContent).toContain('Studio Nord');
      recoveryButton(host)?.click();
      await fixture.whenStable();
      expect(navigate).not.toHaveBeenCalled();

      recoveryButton(host)?.click();
      await fixture.whenStable();
      expect(fake.store['choose']).toHaveBeenNthCalledWith(2, studioNord);
      expect(navigate).toHaveBeenCalledExactlyOnceWith('/studio-nord', { replaceUrl: true });
    });

    it('shows a recovered organization whose deletion is scheduled as the scheduled row only, once', async () => {
      const deletions: Record<string, unknown> = ownedDeletions([
        {
          id: 'deletion-studio',
          deleteAt: '2027-01-09T10:00:00Z',
          organizationId: studioNord.id,
          organizationName: 'Studio Nord',
        },
      ]);
      const { host }: Awaited<ReturnType<typeof render>> = await render(
        recovering(),
        undefined,
        undefined,
        deletions,
        { createdOrganization: studioNord, createdAccountId: 'user-camille' },
      );

      const card: Element | null = host.querySelector('[data-testid="created-recovery"]');
      expect(
        card?.querySelector('[data-testid="scheduled-deletion-deletion-studio"]')?.textContent,
      ).toContain('Deletion scheduled for');
      expect(
        Array.from(card?.querySelectorAll('button') ?? [], (button: HTMLButtonElement) =>
          button.textContent.trim(),
        ),
      ).toEqual(['Cancel deletion']);
      expect(
        host.querySelectorAll('[data-testid="scheduled-deletion-deletion-studio"]'),
      ).toHaveLength(1);
    });

    it('keeps the recovery card above a failed list and its Retry', async () => {
      const fake: FakeChooser = recovering();
      fake.loadProblem.set({ status: 503, code: 'upstream.unavailable', remainingAttempts: null });
      const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
        fake,
        undefined,
        undefined,
        undefined,
        { createdOrganization: studioNord, createdAccountId: 'user-camille' },
      );

      const card: HTMLButtonElement | null = recoveryButton(host);
      expect(card?.textContent).toContain('Studio Nord');
      expect(host.textContent).toContain('This page could not be loaded');
      const retry: HTMLButtonElement | undefined = Array.from(host.querySelectorAll('button')).find(
        (button: HTMLButtonElement) => button.textContent.trim() === 'Retry',
      );
      expect(
        card !== null &&
          retry !== undefined &&
          (card.compareDocumentPosition(retry) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      ).toBe(true);
      retry?.click();
      await fixture.whenStable();
      expect(fake.store['reload']).toHaveBeenCalledOnce();
    });

    it('says the chosen logo was not saved and can be added from the settings, then marks it seen', async () => {
      const fake: FakeChooser = recovering();
      const { host }: Awaited<ReturnType<typeof render>> = await render(
        fake,
        undefined,
        undefined,
        undefined,
        {
          createdOrganization: studioNord,
          createdAccountId: 'user-camille',
          createdLogoLost: true,
        },
      );

      expect(host.querySelector('[data-testid="created-logo-lost"]')?.textContent).toContain(
        'The logo of Studio Nord was not saved: you can add it later from the organization settings.',
      );
      host.querySelector<HTMLButtonElement>('[data-testid="created-logo-lost"] button')?.click();
      expect(fake.store['dismissLostLogo']).toHaveBeenCalledExactlyOnceWith(studioNord.id);
    });

    it('says, per creation, which logos were not saved, and dismisses one notice only', async () => {
      const storage: AuthStorageService = TestBed.inject(AuthStorageService);
      const pivot: OrganizationChoice = { ...studioNord, id: 'org-pivot', name: 'Studio Pivot' };
      storage.keepLostLogo(
        'user-camille',
        studioNord.id,
        storedLostLogo(studioNord, 'user-camille', Date.now() - 120_000),
      );
      storage.keepLostLogo(
        'user-camille',
        pivot.id,
        storedLostLogo(pivot, 'user-camille', Date.now() - 60_000),
      );
      TestBed.resetTestingModule();
      const { host, fixture, answer }: ReturnType<typeof renderWithStore> = renderWithStore();
      await answer([studioNord]);

      const notices: HTMLElement[] = [
        ...host.querySelectorAll<HTMLElement>('[data-testid="created-logo-lost"]'),
      ];
      expect(notices.map((notice: HTMLElement) => notice.textContent.trim())).toEqual([
        'The logo of Studio Nord was not saved: you can add it later from the organization settings.',
        'The logo of Studio Pivot was not saved: you can add it later from the organization settings.',
      ]);
      notices.at(1)?.querySelector('button')?.click();
      await fixture.whenStable();
      expect(host.querySelectorAll('[data-testid="created-logo-lost"]')).toHaveLength(1);
      expect(TestBed.inject(AuthStorageService).lostLogos('user-camille')).toEqual([
        { organizationId: studioNord.id, name: 'Studio Nord' },
      ]);
    });

    it('still says the logo was lost when the list already holds the organization, across reloads, until dismissed', async () => {
      keep('user-camille', CREATED_ORGANIZATION_LIFETIME_MS + 60_000);
      const first: ReturnType<typeof renderWithStore> = renderWithStore();

      await first.answer([studioNord]);

      expect(recoveryButton(first.host)).toBeNull();
      expect(first.host.querySelector('[data-testid="created-not-opened"]')).toBeNull();
      expect(first.host.querySelector('[data-testid="created-logo-lost"]')?.textContent).toContain(
        'The logo of Studio Nord was not saved',
      );
      expect(sessionStorage.getItem(LOGO_KEY)).not.toBeNull();
      expect(sessionStorage.getItem(CREATED_KEY)).toBeNull();
      first.fixture.destroy();

      TestBed.resetTestingModule();
      const again: ReturnType<typeof renderWithStore> = renderWithStore();
      await again.answer([studioNord]);
      const notice: HTMLElement | null = again.host.querySelector(
        '[data-testid="created-logo-lost"]',
      );
      expect(notice?.textContent).toContain('The logo of Studio Nord was not saved');

      notice?.querySelector('button')?.click();
      await again.fixture.whenStable();
      expect(again.host.querySelector('[data-testid="created-logo-lost"]')).toBeNull();
      expect(sessionStorage.getItem(LOGO_KEY)).toBeNull();
    });

    it('shows the listed record with its scheduled deletion once read, and forgets the recovery', async () => {
      const scheduledStudio: OrganizationChoice = {
        ...studioNord,
        deletion: { id: 'deletion-studio', deleteAt: '2027-01-09T10:00:00Z' },
      };
      const deletions: Record<string, unknown> = ownedDeletions();
      deletions['deletions'] = { hasValue: (): boolean => false };
      deletions['failed'] = signal(true);
      keep('user-camille', 60_000);
      const { host, fixture, navigate, answer }: ReturnType<typeof renderWithStore> =
        renderWithStore(deletions, {
          createdOrganization: studioNord,
          createdAccountId: 'user-camille',
        });
      await new Promise<void>((resolve: () => void) => setTimeout(resolve));
      fixture.detectChanges();
      expect(recoveryButton(host)?.textContent).toContain('Studio Nord');

      await answer([scheduledStudio]);

      expect(recoveryButton(host)).toBeNull();
      expect(host.querySelector('[data-testid="created-not-opened"]')).toBeNull();
      expect(sessionStorage.getItem(CREATED_KEY)).toBeNull();
      expect(host.querySelector('[data-testid="deletions-error"]')).not.toBeNull();
      expect(
        host.querySelector('[data-testid="scheduled-deletion-deletion-studio"]')?.textContent,
      ).toContain('Studio Nord');
      expect(host.querySelector('[data-testid="cancel-deletion-deletion-studio"]')).not.toBeNull();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('does not show a handover of another account to the signed-in one', async () => {
      const { host, fixture, answer }: ReturnType<typeof renderWithStore> = renderWithStore(
        ownedDeletions(),
        { createdOrganization: studioNord, createdAccountId: 'user-noah', createdLogoLost: true },
      );
      await answer([]);
      fixture.detectChanges();

      expect(recoveryButton(host)).toBeNull();
      expect(host.querySelector('[data-testid="created-not-opened"]')).toBeNull();
      expect(host.querySelector('[data-testid="created-logo-lost"]')).toBeNull();
      expect(host.textContent).not.toContain('Studio Nord');
    });

    it('still offers it after a reload before it is listed, instead of the empty chooser', async () => {
      keep('user-camille', 60_000);
      const { host, navigate, answer }: ReturnType<typeof renderWithStore> = renderWithStore();

      await answer([]);

      expect(recoveryButton(host)?.textContent).toContain('Studio Nord');
      expect(host.querySelector('[data-testid="created-not-opened"]')).not.toBeNull();
      expect(host.querySelector('[data-testid="no-organization"]')).toBeNull();
      expect(navigate).not.toHaveBeenCalled();
      expect(sessionStorage.getItem(CREATED_KEY)).not.toBeNull();
    });

    it('ignores what another account created in this tab', async () => {
      keep('user-noah', 60_000);
      const { host, navigate, answer }: ReturnType<typeof renderWithStore> = renderWithStore();

      await answer([]);

      expect(recoveryButton(host)).toBeNull();
      expect(host.querySelector('[data-testid="created-logo-lost"]')).toBeNull();
      expect(host.querySelector('[data-testid="no-organization"]')).not.toBeNull();
      expect(navigate).not.toHaveBeenCalled();
    });

    it('still says, after a reload, that a creation may or may not exist, until dismissed', async () => {
      keepOutcome('user-camille');
      const first: ReturnType<typeof renderWithStore> = renderWithStore();
      await first.answer([]);

      expect(first.host.querySelector('[data-testid="creation-outcome"]')?.textContent).toContain(
        'The organization may or may not have been created.',
      );
      expect(sessionStorage.getItem(OUTCOME_KEY)).not.toBeNull();
      first.fixture.destroy();

      TestBed.resetTestingModule();
      const again: ReturnType<typeof renderWithStore> = renderWithStore();
      await again.answer([]);
      const notice: HTMLElement | null = again.host.querySelector(
        '[data-testid="creation-outcome"]',
      );
      expect(notice?.textContent).toContain('The organization may or may not have been created.');

      notice?.querySelector('button')?.click();
      await again.fixture.whenStable();
      expect(again.host.querySelector('[data-testid="creation-outcome"]')).toBeNull();
      expect(sessionStorage.getItem(OUTCOME_KEY)).toBeNull();
    });

    it('tells the account that signed out during a sent creation, once signed in again, before it creates again', async () => {
      const storage: AuthStorageService = TestBed.inject(AuthStorageService);
      storage.keepPendingCreation({
        key: '019afb2c-4d1e-7a3b-8c5d-6e7f8a9b0c1d',
        body: { name: 'Studio Nord', teamSize: '6-20', primaryUse: 'other' },
        submittedAt: Date.now() - 60_000,
        accountId: 'user-camille',
        sendings: 1,
        protectedByReplay: true,
        notBefore: 0,
        fallbackPauseMs: null,
        withLogo: false,
        renewed: false,
      });
      storage.settleSignedOutCreations('user-camille');
      TestBed.resetTestingModule();

      const { host, answer }: ReturnType<typeof renderWithStore> = renderWithStore();
      await answer([]);

      expect(host.querySelector('[data-testid="creation-outcome"]')?.textContent).toContain(
        'The organization may or may not have been created.',
      );
      expect(storage.pendingCreations()).toEqual([]);
    });

    it('does not tell the signed-in account about the unresolved creation of another one', async () => {
      keepOutcome('user-noah');
      const { host, answer }: ReturnType<typeof renderWithStore> = renderWithStore();
      await answer([]);

      expect(host.querySelector('[data-testid="creation-outcome"]')).toBeNull();
      expect(sessionStorage.getItem(OUTCOME_KEY)).toContain('user-noah');
    });

    it('keeps warning about an unresolved creation, across reloads, when the list shows an organization of its name', async () => {
      keepOutcome('user-camille');
      const first: ReturnType<typeof renderWithStore> = renderWithStore();
      await first.answer([studioNord]);

      expect(first.host.querySelector('[data-testid="creation-outcome"]')).not.toBeNull();
      expect(sessionStorage.getItem(OUTCOME_KEY)).not.toBeNull();
      first.fixture.destroy();

      TestBed.resetTestingModule();
      const again: ReturnType<typeof renderWithStore> = renderWithStore();
      await again.answer([studioNord]);
      expect(again.host.querySelector('[data-testid="creation-outcome"]')).not.toBeNull();
    });

    it('warns about a creation sent but never proven honoured that the tab still keeps, and forgets it once dismissed', async () => {
      const storage: AuthStorageService = TestBed.inject(AuthStorageService);
      storage.keepPendingCreation({
        key: '019afb2c-4d1e-7a3b-8c5d-6e7f8a9b0c1d',
        body: { name: 'Studio Nord', teamSize: '6-20', primaryUse: 'other' },
        submittedAt: Date.now() - 60_000,
        accountId: 'user-camille',
        sendings: 2,
        protectedByReplay: false,
        notBefore: 0,
        fallbackPauseMs: null,
        withLogo: false,
        renewed: false,
      });
      TestBed.resetTestingModule();

      const { host, fixture, answer }: ReturnType<typeof renderWithStore> = renderWithStore();
      await answer([studioNord]);
      const notice: HTMLElement | null = host.querySelector('[data-testid="creation-outcome"]');

      expect(notice?.textContent).toContain('The organization may or may not have been created.');
      expect(storage.pendingCreations()).toEqual([]);
      expect(storage.creationOutcomes('user-camille')).toHaveLength(1);
      notice?.querySelector('button')?.click();
      await fixture.whenStable();
      expect(storage.creationOutcomes('user-camille')).toEqual([]);
    });

    it('ignores and forgets an expired recovery', async () => {
      keep('user-camille', CREATED_ORGANIZATION_LIFETIME_MS + 60_000);
      sessionStorage.removeItem(LOGO_KEY);
      const { host, navigate, answer }: ReturnType<typeof renderWithStore> = renderWithStore();

      await answer([]);

      expect(recoveryButton(host)).toBeNull();
      expect(sessionStorage.getItem(CREATED_KEY)).toBeNull();
      expect(host.querySelector('[data-testid="no-organization"]')).not.toBeNull();
      expect(navigate).not.toHaveBeenCalled();
    });
  });
  it('refuses an invitation with its Undo, staying on the chooser', async () => {
    const fake: FakeChooser = chooser();
    fake.store['choices'] = signal([]);
    const pendingInvitations: WritableSignal<readonly ReceivedInvitation[]> = signal([invitation]);
    const refused: WritableSignal<ReceivedInvitation | null> = signal(null);
    fake.store['pendingInvitations'] = pendingInvitations;
    fake.store['refused'] = refused;
    fake.store['refuse'] = vi.fn((item: ReceivedInvitation): void => {
      pendingInvitations.set([]);
      refused.set(item);
    });
    const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(fake);

    Array.from(host.querySelectorAll('button'))
      .find((button: HTMLButtonElement) => button.textContent.trim() === 'Refuse')
      ?.click();
    await fixture.whenStable();

    expect(fake.store['refuse']).toHaveBeenCalledWith(invitation);
    expect(navigate).not.toHaveBeenCalled();
    const undo: HTMLButtonElement | undefined = Array.from(host.querySelectorAll('button')).find(
      (button: HTMLButtonElement) => button.textContent.trim() === 'Undo',
    );
    expect(undo).toBeDefined();
    undo?.click();
    expect(fake.store['undoRefuse']).toHaveBeenCalledOnce();
  });

  describe('a sign-out held while the empty lists arrive', () => {
    /**
     * Function pendingSignOut
     *
     * @description
     * Renders an account without organizations whose lists are still loading, clicks `Sign out`
     * and lets the empty lists arrive while the faked sign-out is held.
     *
     * @returns {Promise<{ page: Awaited<ReturnType<typeof render>>; finish: (ok: boolean) => Promise<void> }>}
     * The page and a function settling the sign-out.
     */
    async function pendingSignOut(): Promise<{
      page: Awaited<ReturnType<typeof render>>;
      finish: (ok: boolean) => Promise<void>;
    }> {
      const fake: FakeChooser = chooser();
      fake.store['choices'] = signal([]);
      fake.store['pendingInvitations'] = signal([]);
      fake.loading.set(true);
      let settle!: (result: StepResult) => void;
      const signOut: Mock = vi.fn(
        () =>
          new Promise<StepResult>((resolve: (result: StepResult) => void) => {
            settle = resolve;
          }),
      );
      const page: Awaited<ReturnType<typeof render>> = await render(fake, signOut);
      Array.from(page.host.querySelectorAll('button'))
        .find((button: HTMLButtonElement) => button.textContent.includes('Sign out'))
        ?.click();
      fake.loading.set(false);
      await page.fixture.whenStable();
      expect(signOut).toHaveBeenCalledOnce();
      expect(page.navigate).not.toHaveBeenCalled();
      return {
        page,
        finish: async (ok: boolean): Promise<void> => {
          settle(
            ok
              ? { ok: true, value: undefined }
              : {
                  ok: false,
                  problem: { status: 503, code: 'upstream.unavailable', remainingAttempts: null },
                },
          );
          await new Promise<void>((resolve: () => void) => setTimeout(resolve));
          await page.fixture.whenStable();
        },
      };
    }

    it('lands on the signed-out screen once the session closes', async () => {
      const { page, finish }: Awaited<ReturnType<typeof pendingSignOut>> = await pendingSignOut();

      await finish(true);

      expect(page.navigate).toHaveBeenCalledExactlyOnceWith('/logged-out?reason=signed-out', {
        replaceUrl: true,
      });
    });

    it('stays on the chooser with the failure alert when the sign-out fails', async () => {
      const { page, finish }: Awaited<ReturnType<typeof pendingSignOut>> = await pendingSignOut();

      await finish(false);

      expect(page.navigate).not.toHaveBeenCalled();
      expect(page.host.textContent).toContain('The session could not be closed. Try again.');
    });

    it('still opens the signed-out screen when the chooser closed before the session did', async () => {
      const { page, finish }: Awaited<ReturnType<typeof pendingSignOut>> = await pendingSignOut();
      page.fixture.destroy();

      await finish(true);

      expect(page.navigate).toHaveBeenCalledWith('/logged-out?reason=signed-out', {
        replaceUrl: true,
      });
    });
  });

  describe('the transfers of ownership proposed', () => {
    /**
     * Constant TRANSFER
     *
     * @description
     * Camille Martin offers Ines Robert to become the owner of Atelier Nord.
     *
     * @type {ReceivedOwnershipTransfer}
     */
    const TRANSFER: ReceivedOwnershipTransfer = {
      id: 'transfer-1',
      organizationId: 'org-atelier-nord',
      organizationName: 'Atelier Nord',
      organizationSlug: 'atelier-nord',
      requesterName: 'Camille Martin',
      expiresAt: '2026-11-15T09:00:00Z',
    };

    it('lists a transfer with Accept and Decline, and reads the organizations again once accepted', async () => {
      const fake: FakeChooser = chooser();
      const transfers: Record<string, unknown> = receivedTransfers([TRANSFER]);
      const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
        fake,
        undefined,
        transfers,
      );

      expect(host.querySelector('[data-testid="transfer-transfer-1"]')?.textContent).toContain(
        'Camille Martin offers you to become the owner of Atelier Nord',
      );
      host.querySelector<HTMLButtonElement>('[data-testid="transfer-accept-transfer-1"]')?.click();
      await fixture.whenStable();

      expect(transfers['accept']).toHaveBeenCalledWith(TRANSFER);
      expect(fake.store['reload']).toHaveBeenCalledOnce();
      expect(host.querySelector('[data-testid="transfer-notice"]')?.textContent.trim()).toBe(
        'You are now the owner of Atelier Nord.',
      );
    });

    it('says when a transfer no longer stands', async () => {
      const transfers: Record<string, unknown> = receivedTransfers([TRANSFER]);
      transfers['decline'] = vi.fn(() => Promise.resolve('gone'));
      const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
        chooser(),
        undefined,
        transfers,
      );

      host.querySelector<HTMLButtonElement>('[data-testid="transfer-decline-transfer-1"]')?.click();
      await fixture.whenStable();

      expect(host.querySelector('[data-testid="transfer-notice"]')?.textContent.trim()).toBe(
        'This transfer of Atelier Nord is no longer pending.',
      );
    });

    it('shows a failed list inline with Retry', async () => {
      const transfers: Record<string, unknown> = receivedTransfers([]);
      transfers['failed'] = signal(true);
      const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
        chooser(),
        undefined,
        transfers,
      );

      const error: Element | null = host.querySelector('[data-testid="transfers-error"]');
      expect(error?.textContent).toContain('The transfers of ownership could not be loaded');
      error?.querySelector('button')?.click();
      await fixture.whenStable();
      expect(transfers['reload']).toHaveBeenCalledOnce();
    });

    it('tells the role the organizations show once an acceptance of unknown outcome left the transfer', async () => {
      const fake: FakeChooser = chooser();
      const transfers: Record<string, unknown> = receivedTransfers([TRANSFER]);
      transfers['accept'] = vi.fn(() => Promise.resolve('unsettled-gone'));
      const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
        fake,
        undefined,
        transfers,
      );

      host.querySelector<HTMLButtonElement>('[data-testid="transfer-accept-transfer-1"]')?.click();
      await fixture.whenStable();

      expect(fake.store['reload']).toHaveBeenCalledOnce();
      expect(host.querySelector('[data-testid="transfer-notice"]')?.textContent.trim()).toBe(
        'This transfer of Atelier Nord is no longer pending. Your role in Atelier Nord: Owner.',
      );
    });

    it('does not read a failed reload of the organizations as no membership', async () => {
      const fake: FakeChooser = chooser();
      const transfers: Record<string, unknown> = receivedTransfers([TRANSFER]);
      transfers['accept'] = vi.fn(() => Promise.resolve('unsettled-gone'));
      const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
        fake,
        undefined,
        transfers,
      );

      host.querySelector<HTMLButtonElement>('[data-testid="transfer-accept-transfer-1"]')?.click();
      await fixture.whenStable();
      fake.loadProblem.set({ status: 503, code: 'upstream.unavailable', remainingAttempts: null });
      (fake.store['choices'] as WritableSignal<readonly OrganizationChoice[]>).set([]);
      await fixture.whenStable();

      const notice: string | undefined = host
        .querySelector('[data-testid="transfer-notice"]')
        ?.textContent.trim();
      expect(notice).toBe(
        'This transfer of Atelier Nord is no longer pending. Your role in Atelier Nord could not be confirmed: the organizations could not be loaded.',
      );
      expect(notice).not.toContain('not a member');
      host.querySelector<HTMLButtonElement>('[data-testid="transfer-role-retry"]')?.click();
      expect(fake.store['reload']).toHaveBeenCalledTimes(2);
    });
    it('never calls an answer of unknown outcome a failure while the transfer still shows', async () => {
      const transfers: Record<string, unknown> = receivedTransfers([TRANSFER]);
      transfers['accept'] = vi.fn(() => Promise.resolve('unsettled-pending'));
      const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
        chooser(),
        undefined,
        transfers,
      );

      host.querySelector<HTMLButtonElement>('[data-testid="transfer-accept-transfer-1"]')?.click();
      await fixture.whenStable();

      const notice: string | undefined = host
        .querySelector('[data-testid="transfer-notice"]')
        ?.textContent.trim();
      expect(notice).toBe(
        'Your answer about Atelier Nord may not be recorded yet: the transfer still shows as pending.',
      );
      expect(notice).not.toContain('Try again');
    });

    it('says discreetly that the transfers could not be checked on an outage, and Retry recovers a pending one', async () => {
      const transfers: Record<string, unknown> = receivedTransfers([]);
      transfers['failed'] = signal(true);
      transfers['unavailable'] = signal(true);
      const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
        chooser(),
        undefined,
        transfers,
      );

      expect(host.querySelector('[data-testid="transfers-error"]')).toBeNull();
      expect(host.querySelector('[role="alert"]')).toBeNull();
      const line: Element | null = host.querySelector('[data-testid="transfers-unchecked"]');
      expect(line?.getAttribute('role')).toBe('status');
      expect(line?.textContent).toContain('Pending ownership transfers could not be checked.');
      const retry: HTMLButtonElement | null | undefined = line?.querySelector('button');
      expect(retry?.textContent.trim()).toBe('Retry');

      retry?.click();
      await fixture.whenStable();
      expect(transfers['reload']).toHaveBeenCalledTimes(1);
      (transfers['failed'] as WritableSignal<boolean>).set(false);
      (transfers['unavailable'] as WritableSignal<boolean>).set(false);
      (transfers['pending'] as WritableSignal<readonly ReceivedOwnershipTransfer[]>).set([
        TRANSFER,
      ]);
      await fixture.whenStable();

      expect(host.querySelector('[data-testid="transfers-unchecked"]')).toBeNull();
      expect(host.querySelector('[aria-labelledby="org-transfers"]')?.textContent).toContain(
        'Camille Martin offers you to become the owner of Atelier Nord',
      );
    });

    it('says another failed read of the transfers could not load them, with Retry', async () => {
      const transfers: Record<string, unknown> = receivedTransfers([]);
      transfers['failed'] = signal(true);
      const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
        chooser(),
        undefined,
        transfers,
      );

      const error: Element | null = host.querySelector('[data-testid="transfers-error"]');
      expect(error?.textContent).toContain('The transfers of ownership could not be loaded');
      error?.querySelector('button')?.click();
      await fixture.whenStable();
      expect(transfers['reload']).toHaveBeenCalledTimes(1);
    });
  });

  describe('the deletions scheduled by the owner', () => {
    /**
     * Constant scheduledNord
     *
     * @description
     * Atelier Nord, whose deletion its owner scheduled.
     *
     * @type {OrganizationChoice}
     */
    const scheduledNord: OrganizationChoice = {
      ...atelierNord,
      deletion: { id: 'deletion-nord', deleteAt: '2027-01-09T10:00:00Z' },
    };

    it('shows a pending deletion with its date and Cancel deletion, and never opens it', async () => {
      const fake: FakeChooser = chooser();
      (fake.store['choices'] as WritableSignal<readonly OrganizationChoice[]>).set([scheduledNord]);
      const { host }: Awaited<ReturnType<typeof render>> = await render(fake);

      const row: Element | null = host.querySelector(
        '[data-testid="scheduled-deletion-deletion-nord"]',
      );
      expect(row?.textContent).toContain('Atelier Nord');
      expect(row?.textContent).toContain('Deletion scheduled for 9 January');
      expect(host.textContent).not.toContain('Owner · 18 members');
      const opener: HTMLButtonElement | undefined = Array.from(
        host.querySelectorAll('button'),
      ).find((button: HTMLButtonElement) => button.textContent.includes('Atelier Nord'));
      expect(opener).toBeUndefined();
      expect(fake.store['choose']).not.toHaveBeenCalled();
    });

    it('shows a deletion the owner list holds for an organization without its own', async () => {
      const deletions: Record<string, unknown> = ownedDeletions([
        {
          id: 'deletion-nord',
          organizationId: atelierNord.id,
          organizationName: 'Atelier Nord',
          deleteAt: '2027-01-09T10:00:00Z',
        },
        {
          id: 'deletion-lumen',
          organizationId: 'org-lumen',
          organizationName: 'Lumen Cooperative',
          deleteAt: '2027-01-12T10:00:00Z',
        },
      ]);
      const { host }: Awaited<ReturnType<typeof render>> = await render(
        chooser(),
        undefined,
        undefined,
        deletions,
      );

      expect(host.querySelector('[data-testid="scheduled-deletion-deletion-nord"]')).not.toBeNull();
      expect(
        host.querySelector('[data-testid="scheduled-deletion-deletion-lumen"]')?.textContent,
      ).toContain('Lumen Cooperative');
    });

    it('shows a failed read of the deletions with Retry, and still the deletions the organizations know', async () => {
      const fake: FakeChooser = chooser();
      (fake.store['choices'] as WritableSignal<readonly OrganizationChoice[]>).set([scheduledNord]);
      const deletions: Record<string, unknown> = ownedDeletions();
      deletions['failed'] = signal(true);
      const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
        fake,
        undefined,
        undefined,
        deletions,
      );

      const error: Element | null = host.querySelector('[data-testid="deletions-error"]');
      expect(error?.textContent).toContain('The scheduled deletions could not be loaded');
      expect(host.querySelector('[data-testid="scheduled-deletion-deletion-nord"]')).not.toBeNull();
      error?.querySelector('button')?.click();
      await fixture.whenStable();
      expect(deletions['reload']).toHaveBeenCalledOnce();
    });

    it('shows a discreet line with Retry instead of the alert on a 503 upstream.unavailable, with the deletions the organizations know', async () => {
      const fake: FakeChooser = chooser();
      (fake.store['choices'] as WritableSignal<readonly OrganizationChoice[]>).set([scheduledNord]);
      const deletions: Record<string, unknown> = ownedDeletions();
      deletions['failed'] = signal(true);
      deletions['unavailable'] = signal(true);
      const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
        fake,
        undefined,
        undefined,
        deletions,
      );

      expect(host.querySelector('[data-testid="deletions-error"]')).toBeNull();
      expect(host.querySelector('[role="alert"]')).toBeNull();
      expect(host.querySelector('[data-testid="scheduled-deletion-deletion-nord"]')).not.toBeNull();
      const line: Element | null = host.querySelector('[data-testid="deletions-unchecked"]');
      expect(line?.textContent).toContain('Scheduled deletions could not be checked.');
      line?.querySelector('button')?.click();
      await fixture.whenStable();
      expect(deletions['reload']).toHaveBeenCalledOnce();
    });

    it('shows no error while the deletions read is fine', async () => {
      const { host }: Awaited<ReturnType<typeof render>> = await render(chooser());

      expect(host.querySelector('[data-testid="deletions-error"]')).toBeNull();
    });

    it('cancels the deletion and reads the organizations again', async () => {
      const fake: FakeChooser = chooser();
      (fake.store['choices'] as WritableSignal<readonly OrganizationChoice[]>).set([scheduledNord]);
      const deletions: Record<string, unknown> = ownedDeletions();
      const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
        fake,
        undefined,
        undefined,
        deletions,
      );

      host
        .querySelector<HTMLButtonElement>('[data-testid="cancel-deletion-deletion-nord"]')
        ?.click();
      await fixture.whenStable();

      expect(deletions['cancel']).toHaveBeenCalledWith('deletion-nord', 'org-atelier-nord');
      expect(fake.store['reload']).toHaveBeenCalledOnce();
      expect(host.querySelector('[data-testid="deletion-notice"]')?.textContent.trim()).toBe(
        'Deletion of Atelier Nord cancelled.',
      );
    });

    it.each([
      ['gone', 'The deletion of Atelier Nord can no longer be cancelled.', 1],
      [
        'deleted',
        'Atelier Nord was deleted for good: its deletion could no longer be cancelled.',
        1,
      ],
      ['unavailable', 'Cancelling a deletion is unavailable right now. Try again in a moment.', 0],
      [
        'uncertain',
        'The cancellation of Atelier Nord may not be recorded yet. Check the list again in a moment.',
        0,
      ],
      ['failed', 'The deletion could not be cancelled. Try again.', 0],
    ])(
      'says how a cancellation that did not apply ended (%s)',
      async (outcome: string, text: string, reloads: number) => {
        const fake: FakeChooser = chooser();
        (fake.store['choices'] as WritableSignal<readonly OrganizationChoice[]>).set([
          scheduledNord,
        ]);
        const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
          fake,
          undefined,
          undefined,
          ownedDeletions([], outcome as DeletionCancellation),
        );

        host
          .querySelector<HTMLButtonElement>('[data-testid="cancel-deletion-deletion-nord"]')
          ?.click();
        await fixture.whenStable();

        expect(host.querySelector('[data-testid="deletion-notice"]')?.textContent.trim()).toBe(
          text,
        );
        expect(fake.store['reload']).toHaveBeenCalledTimes(reloads);
      },
    );
  });
});
