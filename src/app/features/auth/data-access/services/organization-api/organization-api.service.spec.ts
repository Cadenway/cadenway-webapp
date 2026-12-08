import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  CreationAnswer,
  CreationContext,
  OrganizationCreationBody,
} from '../../../models/organization-creation/organization-creation.interface';
import type {
  OrganizationChoice,
  OwnedOrganizationDeletion,
  ReceivedInvitation,
} from '../../../models/organization/organization.interface';
import { SessionUnconfirmedError } from '../../../services/session-lock/session-unconfirmed.error';
import { WriteOutcomeUnknownError } from '../../../services/session-lock/write-outcome-unknown.error';
import { OrganizationApi } from './organization-api.service';

/**
 * Constant atelierNord
 *
 * @description
 * Atelier Nord as the gateway lists it.
 *
 * @type {Record<string, unknown>}
 */
const atelierNord: Record<string, unknown> = {
  id: 'org-atelier-nord',
  name: 'Atelier Nord',
  slug: 'atelier-nord',
  role: 'owner',
  memberCount: 18,
  plan: 'team',
  joinedAt: '2026-11-01T10:00:00Z',
};

/**
 * Constant currentOrganization
 *
 * @description
 * Atelier Nord as the current organization of the session.
 *
 * @type {Record<string, unknown>}
 */
const currentOrganization: Record<string, unknown> = {
  ...atelierNord,
  description: null,
  website: null,
  defaultLanguage: 'fr',
  createdAt: '',
  version: 1,
};

/**
 * Constant KEY
 *
 * @description
 * A UUIDv7 idempotency key.
 *
 * @type {string}
 */
const KEY: string = '019afb2c-4d1e-7a3b-8c5d-6e7f8a9b0c1d';

/**
 * Function http
 *
 * @description
 * The HTTP testing controller of the current test bed.
 *
 * @returns {HttpTestingController} The controller.
 */
function http(): HttpTestingController {
  return TestBed.inject(HttpTestingController);
}

/**
 * Function settle
 *
 * @description
 * Lets pending promise steps run.
 *
 * @returns {Promise<void>} Resolves after pending microtasks.
 */
async function settle(): Promise<void> {
  await vi.advanceTimersByTimeAsync(0);
}

describe('OrganizationApi', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    vi.stubGlobal('navigator', {
      locks: {
        request: (_name: string, _options: LockOptions, run: () => Promise<void>): Promise<void> =>
          run(),
      },
    });
  });

  afterEach(() => {
    http().verify();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    localStorage.clear();
  });

  it('follows the pages of the organizations and the invitations', async () => {
    const api: OrganizationApi = TestBed.inject(OrganizationApi);

    const organizations: Promise<readonly OrganizationChoice[]> = api.listMine();
    http()
      .expectOne((request) => request.url === '/v1/organizations' && !request.params.has('cursor'))
      .flush({ items: [atelierNord], nextCursor: 'page-2' });
    await settle();
    http()
      .expectOne((request) => request.params.get('cursor') === 'page-2')
      .flush({
        items: [{ ...atelierNord, id: 'org-pivot', name: 'Studio Pivot' }],
        nextCursor: null,
      });
    expect((await organizations).map((item: OrganizationChoice) => item.name)).toEqual([
      'Atelier Nord',
      'Studio Pivot',
    ]);

    const invitations: Promise<readonly ReceivedInvitation[]> = api.listReceivedInvitations();
    http()
      .expectOne((request) => request.url === '/v1/me/invitations')
      .flush({
        items: [
          {
            id: 'invitation-lumen',
            organization: {
              id: 'org-lumen',
              name: 'Lumen Cooperative',
              slug: 'lumen',
              description: null,
              memberCount: 41,
            },
            role: 'member',
            invitedBy: { userId: 'user-ines', name: 'Inès Robert' },
            expiresAt: '2026-11-15T10:00:00Z',
          },
        ],
        nextCursor: null,
      });
    expect(await invitations).toHaveLength(1);
  });

  it('follows the pages of the pending deletions and cancels one with an empty body', async () => {
    const api: OrganizationApi = TestBed.inject(OrganizationApi);
    const deletion: Record<string, unknown> = {
      id: 'deletion-nord',
      organizationId: 'org-atelier-nord',
      name: 'Atelier Nord',
      slug: 'atelier-nord',
      deleteAt: '2027-01-09T10:00:00Z',
    };

    const listed: Promise<readonly OwnedOrganizationDeletion[]> = api.listOwnedDeletions();
    http()
      .expectOne(
        (request) =>
          request.url === '/v1/me/organization-deletions' && !request.params.has('cursor'),
      )
      .flush({ items: [deletion], nextCursor: 'page-2' });
    await settle();
    http()
      .expectOne((request) => request.params.get('cursor') === 'page-2')
      .flush({
        items: [{ ...deletion, id: 'deletion-pivot', name: 'Studio Pivot' }],
        nextCursor: null,
      });
    expect((await listed).map((item: OwnedOrganizationDeletion) => item.organizationName)).toEqual([
      'Atelier Nord',
      'Studio Pivot',
    ]);

    const cancelled: Promise<void> = api.cancelDeletion('deletion-nord');
    const request: TestRequest = http().expectOne(
      '/v1/me/organization-deletions/deletion-nord/cancellation',
    );
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({});
    request.flush(null, { status: 204, statusText: 'No Content' });
    await expect(cancelled).resolves.toBeUndefined();
  });

  it('retries the switch to a just joined organization while it answers 404', async () => {
    const choice: Promise<void> = TestBed.inject(OrganizationApi).choose('org-lumen', true);
    await settle();
    http()
      .expectOne('/v1/session/organization')
      .flush({ code: 'organization.not-found' }, { status: 404, statusText: 'Not Found' });
    await vi.advanceTimersByTimeAsync(1_000);
    const retried: TestRequest = http().expectOne('/v1/session/organization');
    expect(retried.request.body).toEqual({ organizationId: 'org-lumen' });
    retried.flush({ organizationId: 'org-lumen', role: 'member' });
    await expect(choice).resolves.toBeUndefined();
  });

  it('sends no retry of the switch once it is abandoned during the wait', async () => {
    const leaving: AbortController = new AbortController();
    const choice: Promise<void> = TestBed.inject(OrganizationApi).choose(
      'org-lumen',
      true,
      leaving.signal,
    );
    const outcome: Promise<unknown> = choice.catch((error: unknown) => error);
    await settle();
    http()
      .expectOne('/v1/session/organization')
      .flush({ code: 'organization.not-found' }, { status: 404, statusText: 'Not Found' });

    leaving.abort(new Error('left'));
    await vi.advanceTimersByTimeAsync(5_000);

    http().expectNone('/v1/session/organization');
    expect(await outcome).toEqual(new Error('left'));
  });

  it('withdraws a switch still waiting for the session lock once abandoned', async () => {
    let release: () => void = (): void => undefined;
    vi.stubGlobal('navigator', {
      locks: {
        request: (_name: string, options: LockOptions, run: () => Promise<void>): Promise<void> =>
          new Promise<void>((resolve: () => void, reject: (reason: Error) => void) => {
            options.signal?.addEventListener('abort', () => {
              reject(new Error('The lock request was withdrawn.'));
            });
            release = (): void => {
              if (options.signal?.aborted !== true) void run().then(resolve, reject);
            };
          }),
      },
    });
    const leaving: AbortController = new AbortController();
    const choice: Promise<unknown> = TestBed.inject(OrganizationApi)
      .choose('org-lumen', true, leaving.signal)
      .catch((error: unknown) => error);
    await settle();

    leaving.abort(new Error('left'));
    release();
    await settle();

    http().expectNone('/v1/session/organization');
    expect(await choice).toEqual(new Error('left'));
  });
  it('does not retry the switch to a listed organization', async () => {
    const choice: Promise<void> = TestBed.inject(OrganizationApi).choose('org-gone');
    await settle();
    http()
      .expectOne('/v1/session/organization')
      .flush({ code: 'organization.not-found' }, { status: 404, statusText: 'Not Found' });
    await expect(choice).rejects.toBeTruthy();
  });

  it('reads the account and the keyed creation support of GET /v1/me', async () => {
    const api: OrganizationApi = TestBed.inject(OrganizationApi);

    const supported: Promise<CreationContext> = api.creationContext();
    http()
      .expectOne('/v1/me')
      .flush(
        { id: 'user-camille' },
        { headers: { 'Idempotency-Key-Support': 'organization-creation' } },
      );
    await expect(supported).resolves.toEqual({
      accountId: 'user-camille',
      keyedCreationSupported: true,
    });

    const unsupported: Promise<CreationContext> = api.creationContext();
    http().expectOne('/v1/me').flush({ id: 'user-camille' });
    await expect(unsupported).resolves.toEqual({
      accountId: 'user-camille',
      keyedCreationSupported: false,
    });
  });

  it('sends a creation with its key and the stored body, and reads the key status', async () => {
    const sent: Promise<CreationAnswer> = TestBed.inject(OrganizationApi).sendCreation(KEY, {
      name: 'Studio Nord',
      teamSize: '6-20',
      primaryUse: 'other',
      inviteEmails: ['ines@ateliernord.fr'],
    });
    const request: TestRequest = http().expectOne('/v1/organizations');
    expect(request.request.headers.get('Idempotency-Key')).toBe(KEY);
    expect(request.request.body).toEqual({
      name: 'Studio Nord',
      teamSize: '6-20',
      primaryUse: 'other',
      inviteEmails: ['ines@ateliernord.fr'],
    });
    request.flush(
      {
        organization: {
          ...atelierNord,
          id: 'org-studio',
          name: 'Studio Nord',
          slug: 'studio-nord',
        },
        invitations: [],
      },
      { status: 201, statusText: 'Created', headers: { 'Idempotency-Key-Status': 'recorded' } },
    );
    await expect(sent).resolves.toMatchObject({
      kind: 'created',
      keyStatus: 'recorded',
      organization: { slug: 'studio-nord', role: 'owner' },
    });
  });

  it('reports a refusal with its key status and Retry-After, and a dropped request as no answer', async () => {
    const api: OrganizationApi = TestBed.inject(OrganizationApi);
    const body: OrganizationCreationBody = {
      name: 'Studio Nord',
      teamSize: '6-20',
      primaryUse: 'other',
    };

    const refused: Promise<CreationAnswer> = api.sendCreation(KEY, body);
    const request: TestRequest = http().expectOne('/v1/organizations');
    expect(request.request.body).toEqual(body);
    request.flush(
      { code: 'idempotency.request-in-progress' },
      {
        status: 409,
        statusText: 'Conflict',
        headers: { 'Idempotency-Key-Status': 'refused', 'Retry-After': '3' },
      },
    );
    await expect(refused).resolves.toEqual({
      kind: 'refused',
      problem: { status: 409, code: 'idempotency.request-in-progress', remainingAttempts: null },
      keyStatus: 'refused',
      retryAfterSeconds: 3,
    });

    const dropped: Promise<CreationAnswer> = api.sendCreation(KEY, body);
    http().expectOne('/v1/organizations').error(new ProgressEvent('error'));
    await expect(dropped).resolves.toEqual({ kind: 'no-answer' });
  });

  it('counts a creation not answered in 20 seconds as no answer and cancels it', async () => {
    const sent: Promise<CreationAnswer> = TestBed.inject(OrganizationApi).sendCreation(KEY, {
      name: 'Studio Nord',
      teamSize: '6-20',
      primaryUse: 'other',
    });
    const request: TestRequest = http().expectOne('/v1/organizations');
    await vi.advanceTimersByTimeAsync(20_000);
    await expect(sent).resolves.toEqual({ kind: 'no-answer' });
    expect(request.cancelled).toBe(true);
  });

  it('enters the created organization, checks it is current, then uploads its logo', async () => {
    const api: OrganizationApi = TestBed.inject(OrganizationApi);
    const logo: File = new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' });

    const entered: Promise<{ readonly logoFailed: boolean }> = api.enterCreated(
      'org-atelier-nord',
      logo,
    );
    await settle();
    http()
      .expectOne('/v1/session/organization')
      .flush({ organizationId: 'org-atelier-nord', role: 'owner' });
    await settle();
    http().expectOne('/v1/organization').flush(currentOrganization);
    await settle();
    const reserve: TestRequest = http().expectOne('/v1/organization/logo/uploads');
    expect(reserve.request.body).toEqual({ contentType: 'image/svg+xml', sizeBytes: logo.size });
    expect(reserve.request.headers.has('Idempotency-Key')).toBe(true);
    reserve.flush({
      uploadId: 'upload-1',
      method: 'POST',
      url: 'https://storage.example/upload',
      fields: { key: 'k' },
      expiresAt: '',
    });
    await settle();
    const bytes: TestRequest = http().expectOne('https://storage.example/upload');
    expect((bytes.request.body as FormData).get('key')).toBe('k');
    bytes.flush('');
    await settle();
    const publish: TestRequest = http().expectOne('/v1/organization/logo');
    expect(publish.request.body).toEqual({ uploadId: 'upload-1' });
    publish.flush(null, { status: 204, statusText: 'No Content' });
    await expect(entered).resolves.toEqual({ logoFailed: false });
  });

  it('does not upload the logo when another organization became current', async () => {
    const entered: Promise<{ readonly logoFailed: boolean }> = TestBed.inject(
      OrganizationApi,
    ).enterCreated('org-studio', new File(['png'], 'logo.png', { type: 'image/png' }));
    await settle();
    http()
      .expectOne('/v1/session/organization')
      .flush({ organizationId: 'org-studio', role: 'owner' });
    await settle();
    http().expectOne('/v1/organization').flush(currentOrganization);

    await expect(entered).resolves.toEqual({ logoFailed: true });
    http().expectNone('/v1/organization/logo/uploads');
  });

  it('settles a switch the gateway never answers by reading the current organization', async () => {
    const api: OrganizationApi = TestBed.inject(OrganizationApi);

    const moved: Promise<void> = api.choose('org-atelier-nord');
    await settle();
    const lost: TestRequest = http().expectOne('/v1/session/organization');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(lost.cancelled).toBe(true);
    http().expectOne('/v1/organization').flush(currentOrganization);
    await expect(moved).resolves.toBeUndefined();

    expect(localStorage.getItem('cadenway-session-uncertain')).not.toBeNull();
    const stayed: Promise<unknown> = api.choose('org-lumen').catch((error: unknown) => error);
    await settle();
    http()
      .expectOne('/v1/me')
      .flush({ id: 'u-camille', name: 'Camille Martin', email: 'camille.martin@ateliernord.fr' });
    await settle();
    http().expectOne('/v1/session/organization');
    await vi.advanceTimersByTimeAsync(20_000);
    http().expectOne('/v1/organization').flush(currentOrganization);
    expect(await stayed).toBeInstanceOf(WriteOutcomeUnknownError);
  });

  it('bounds the read that settles a switch without an answer, and keeps it unknown when it stalls', async () => {
    const moved: Promise<unknown> = TestBed.inject(OrganizationApi)
      .choose('org-atelier-nord')
      .catch((error: unknown) => error);
    await settle();
    http().expectOne('/v1/session/organization');
    await vi.advanceTimersByTimeAsync(20_000);
    const read: TestRequest = http().expectOne('/v1/organization');
    await vi.advanceTimersByTimeAsync(8_000);

    expect(read.cancelled).toBe(true);
    expect(await moved).toBeInstanceOf(WriteOutcomeUnknownError);
    expect(localStorage.getItem('cadenway-session-uncertain')).not.toBeNull();
  });

  it('refuses a switch, sending nothing, when the fence finds the session signed out', async () => {
    localStorage.setItem('cadenway-session-uncertain', String(Date.now() + 30_000));
    const moved: Promise<unknown> = TestBed.inject(OrganizationApi)
      .choose('org-atelier-nord')
      .catch((error: unknown) => error);
    await settle();
    http()
      .expectOne('/v1/me')
      .flush({ code: 'auth.session-expired' }, { status: 401, statusText: 'Unauthorized' });

    const refused: unknown = await moved;
    expect(refused).toBeInstanceOf(SessionUnconfirmedError);
    expect((refused as SessionUnconfirmedError).state).toBe('signed-out');
    http().expectNone('/v1/session/organization');
  });

  it('stops entering a created organization at the lock bound and uploads nothing after it', async () => {
    const entered: Promise<unknown> = TestBed.inject(OrganizationApi)
      .enterCreated('org-atelier-nord', new File(['png'], 'logo.png', { type: 'image/png' }))
      .catch((error: unknown) => error);
    await settle();
    http()
      .expectOne('/v1/session/organization')
      .flush({ organizationId: 'org-atelier-nord', role: 'owner' });
    await settle();
    const read: TestRequest = http().expectOne('/v1/organization');

    await vi.advanceTimersByTimeAsync(60_000);

    expect(read.cancelled).toBe(true);
    expect(await entered).toBeInstanceOf(WriteOutcomeUnknownError);
    http().expectNone('/v1/organization/logo/uploads');
  });

  it('reads the current organization', async () => {
    const current: Promise<{ readonly id: string; readonly slug: string }> =
      TestBed.inject(OrganizationApi).current();
    http().expectOne('/v1/organization').flush(currentOrganization);
    await expect(current).resolves.toEqual({ id: 'org-atelier-nord', slug: 'atelier-nord' });
  });
});
