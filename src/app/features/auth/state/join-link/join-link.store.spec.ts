import { HttpErrorResponse } from '@angular/common/http';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { AuthApi } from '../../data-access/services/auth-api/auth-api.service';
import { OrganizationApi } from '../../data-access/services/organization-api/organization-api.service';
import type {
  InvitationLinkPreview,
  OrganizationChoice,
} from '../../models/organization/organization.interface';
import { JoinLinkStore, type JoinLinkStoreInstance } from './join-link.store';

/**
 * Constant PREVIEW
 *
 * @description
 * Atelier Nord's link, kept to @ateliernord.fr addresses.
 *
 * @type {InvitationLinkPreview}
 */
const PREVIEW: InvitationLinkPreview = {
  organizationId: 'org-nord',
  organizationName: 'Atelier Nord',
  description: 'Design studio in Lille.',
  memberCount: 18,
  role: 'member',
  allowedEmailDomain: 'ateliernord.fr',
  expiresAt: '2026-11-15T09:00:00Z',
};

/**
 * Constant JOINED
 *
 * @description
 * Atelier Nord as the picker lists it after the join.
 *
 * @type {OrganizationChoice}
 */
const JOINED: OrganizationChoice = {
  id: 'org-nord',
  name: 'Atelier Nord',
  slug: 'atelier-nord',
  role: 'member',
  memberCount: 19,
  plan: 'team',
  deletion: null,
};

/**
 * Function problem
 *
 * @description
 * A problem answer of the gateway.
 *
 * @param {number} status - HTTP status.
 * @param {string} code - Problem code.
 * @param {Record<string, unknown>} [details] - Problem details.
 * @returns {HttpErrorResponse} The error.
 */
function problem(
  status: number,
  code: string,
  details: Record<string, unknown> = {},
): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { code, details } });
}

describe('JoinLinkStore', () => {
  let organizations: Record<'inspectLink' | 'acceptLink' | 'choose', Mock>;
  let auth: { currentAccount: Mock };

  /**
   * Function create
   *
   * @description
   * Creates the store, starts it with a fragment and waits for its reads.
   *
   * @param {string | null} fragment - The URL fragment.
   * @returns {Promise<JoinLinkStoreInstance>} The store.
   */
  async function create(fragment: string | null): Promise<JoinLinkStoreInstance> {
    TestBed.configureTestingModule({
      providers: [
        JoinLinkStore,
        { provide: OrganizationApi, useValue: organizations },
        { provide: AuthApi, useValue: auth },
      ],
    });
    const store: JoinLinkStoreInstance = TestBed.inject(JoinLinkStore);
    store.start(fragment);
    await TestBed.inject(ApplicationRef).whenStable();
    return store;
  }

  beforeEach(() => {
    organizations = {
      inspectLink: vi.fn(() => Promise.resolve(PREVIEW)),
      acceptLink: vi.fn(() => Promise.resolve(JOINED)),
      choose: vi.fn(() => Promise.resolve()),
    };
    auth = {
      currentAccount: vi.fn(() =>
        Promise.resolve({ name: 'Marc Roux', email: 'marc.roux@ateliernord.fr' }),
      ),
    };
  });

  afterEach(() => {
    sessionStorage.clear();
  });

  it('reads the token from the fragment, keeps it for the tab and inspects the link with it', async () => {
    const store: JoinLinkStoreInstance = await create('token=an-7Kq2fPan-7Kq2fPan-7Kq2fP');

    expect(organizations.inspectLink).toHaveBeenCalledWith('an-7Kq2fPan-7Kq2fPan-7Kq2fP');
    expect(sessionStorage.getItem('cadenway-invitation-link-token')).toBe(
      'an-7Kq2fPan-7Kq2fPan-7Kq2fP',
    );
    expect(store.preview.value()).toEqual(PREVIEW);
    expect(store.previewFailure()).toBeNull();
    expect(store.domainMismatch()).toBe(false);
  });

  it('finds the token kept for the tab after a sign-in opened the page without it', async () => {
    sessionStorage.setItem('cadenway-invitation-link-token', 'kept-token-kept-token-kept');
    await create(null);

    expect(organizations.inspectLink).toHaveBeenCalledWith('kept-token-kept-token-kept');
  });

  it('says a page without token does not work, without reading anything', async () => {
    const store: JoinLinkStoreInstance = await create(null);

    expect(store.previewFailure()).toBe('not-found');
    expect(organizations.inspectLink).not.toHaveBeenCalled();
  });

  it.each([
    [problem(404, 'invitation-link.not-found'), 'not-found'],
    [problem(409, 'invitation-link.expired', { expiresAt: '2026-11-08T09:00:00Z' }), 'expired'],
    [problem(429, 'rate-limit.exceeded'), 'limited'],
    [new HttpErrorResponse({ status: 503 }), 'unavailable'],
  ])('tells why a link cannot be shown', async (error: HttpErrorResponse, failure: string) => {
    organizations.inspectLink.mockRejectedValueOnce(error);
    const store: JoinLinkStoreInstance = await create('token=t');

    expect(store.previewFailure()).toBe(failure);
  });

  it('keeps the expiry an expired link answers', async () => {
    organizations.inspectLink.mockRejectedValueOnce(
      problem(409, 'invitation-link.expired', { expiresAt: '2026-11-08T09:00:00Z' }),
    );
    const store: JoinLinkStoreInstance = await create('token=t');

    expect(store.expiredAt()).toBe('2026-11-08T09:00:00Z');
  });

  it('reads a signed-out visitor as no account', async () => {
    auth.currentAccount.mockRejectedValueOnce(new HttpErrorResponse({ status: 401 }));
    const store: JoinLinkStoreInstance = await create('token=t');

    expect(store.account.value()).toBeNull();
    expect(store.previewFailure()).toBeNull();
  });

  it('tells an address outside the link domain before trying', async () => {
    auth.currentAccount.mockResolvedValueOnce({ name: 'Lucie', email: 'lucie@example.com' });
    const store: JoinLinkStoreInstance = await create('token=t');

    expect(store.domainMismatch()).toBe(true);
  });

  it('joins with the token, moves the session and opens the organization', async () => {
    const store: JoinLinkStoreInstance = await create('token=t');

    expect(await store.join()).toBe('/atelier-nord');
    expect(organizations.acceptLink).toHaveBeenCalledWith('t');
    expect(organizations.choose).toHaveBeenCalledWith('org-nord', true, expect.any(AbortSignal));
    expect(sessionStorage.getItem('cadenway-invitation-link-token')).toBeNull();
  });

  it('opens the chooser when the session cannot move to the organization joined', async () => {
    organizations.choose.mockRejectedValueOnce(new HttpErrorResponse({ status: 404 }));
    const store: JoinLinkStoreInstance = await create('token=t');

    expect(await store.join()).toBe('/organizations');
  });

  it.each([
    [
      problem(403, 'invitation-link.email-domain-mismatch', {
        allowedEmailDomain: 'ateliernord.fr',
      }),
      'domain',
    ],
    [problem(409, 'organization.seat-quota-exceeded'), 'seats'],
    [problem(409, 'invitation-link.expired'), 'expired'],
    [problem(404, 'invitation-link.not-found'), 'not-found'],
  ])(
    'keeps the page with why the join was refused',
    async (error: HttpErrorResponse, failure: string) => {
      organizations.acceptLink.mockRejectedValueOnce(error);
      const store: JoinLinkStoreInstance = await create('token=t');

      expect(await store.join()).toBeNull();
      expect(store.joinFailure()).toBe(failure);
      expect(store.joining()).toBe(false);
    },
  );

  it('names the domain a refused join answered', async () => {
    organizations.acceptLink.mockRejectedValueOnce(
      problem(403, 'invitation-link.email-domain-mismatch', {
        allowedEmailDomain: 'ateliernord.fr',
      }),
    );
    const store: JoinLinkStoreInstance = await create('token=t');

    await store.join();

    expect(store.refusedDomain()).toBe('ateliernord.fr');
    expect(sessionStorage.getItem('cadenway-invitation-link-token')).toBe('t');
  });

  it('asks the sign-in screens to come back to the join page', async () => {
    const store: JoinLinkStoreInstance = await create('token=t');

    store.keepForSignIn();

    expect(sessionStorage.getItem('cadenway-sign-in-return')).toBe('/invite/link');
  });

  it('neither switches the session nor opens anything when the page is left before the acceptance answers', async () => {
    let answer: (joined: OrganizationChoice) => void = (): void => undefined;
    organizations.acceptLink.mockReturnValueOnce(
      new Promise<OrganizationChoice>((resolve: (joined: OrganizationChoice) => void) => {
        answer = resolve;
      }),
    );
    const store: JoinLinkStoreInstance = await create('token=t');

    const joining: Promise<string | null> = store.join();
    TestBed.resetTestingModule();
    answer(JOINED);

    expect(await joining).toBeNull();
    expect(organizations.choose).not.toHaveBeenCalled();
  });

  it('opens nothing when the page is left while the session moves', async () => {
    let moved: () => void = (): void => undefined;
    organizations.choose.mockReturnValueOnce(
      new Promise<void>((resolve: () => void) => {
        moved = resolve;
      }),
    );
    const store: JoinLinkStoreInstance = await create('token=t');

    const joining: Promise<string | null> = store.join();
    await vi.waitFor(() => {
      expect(organizations.choose).toHaveBeenCalled();
    });
    TestBed.resetTestingModule();
    moved();

    expect(await joining).toBeNull();
  });

  it('asks the session switch with a signal aborted once the page is left', async () => {
    organizations.choose.mockReturnValueOnce(new Promise<void>(() => undefined));
    const store: JoinLinkStoreInstance = await create('token=t');

    const joining: Promise<string | null> = store.join();
    await vi.waitFor(() => {
      expect(organizations.choose).toHaveBeenCalled();
    });
    const signal: AbortSignal = organizations.choose.mock.calls[0][2] as AbortSignal;
    expect(signal.aborted).toBe(false);
    TestBed.resetTestingModule();

    expect(signal.aborted).toBe(true);
    void joining;
  });

  it('keeps the token of a link opened since when an older join ends', async () => {
    let answer: (joined: OrganizationChoice) => void = (): void => undefined;
    organizations.acceptLink.mockReturnValueOnce(
      new Promise<OrganizationChoice>((resolve: (joined: OrganizationChoice) => void) => {
        answer = resolve;
      }),
    );
    const store: JoinLinkStoreInstance = await create('token=link-a');

    const joining: Promise<string | null> = store.join();
    TestBed.resetTestingModule();
    sessionStorage.setItem('cadenway-invitation-link-token', 'link-b');
    answer(JOINED);
    await joining;

    expect(sessionStorage.getItem('cadenway-invitation-link-token')).toBe('link-b');
  });

  it('keeps the token of a link opened since when an older join finds its link gone', async () => {
    let refuse: (error: unknown) => void = (): void => undefined;
    organizations.acceptLink.mockReturnValueOnce(
      new Promise<OrganizationChoice>(
        (_resolve: (joined: OrganizationChoice) => void, reject: (error: unknown) => void) => {
          refuse = reject;
        },
      ),
    );
    const store: JoinLinkStoreInstance = await create('token=link-a');

    const joining: Promise<string | null> = store.join();
    sessionStorage.setItem('cadenway-invitation-link-token', 'link-b');
    refuse(problem(404, 'invitation-link.not-found'));
    await joining;

    expect(sessionStorage.getItem('cadenway-invitation-link-token')).toBe('link-b');
  });
});
