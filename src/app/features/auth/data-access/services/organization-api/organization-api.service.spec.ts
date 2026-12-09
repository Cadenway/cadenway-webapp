import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import type {
  CheckedCreation,
  CreationAdmission,
  CreationContext,
  EnteredCreation,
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

/**
 * Function sendAdmitted
 *
 * @description
 * Starts a checked sending that admits the creation with `KEY` and the body, noting the account
 * the session read.
 *
 * @param {OrganizationApi} api - The service.
 * @param {OrganizationCreationBody} body - The body to send.
 * @returns {Promise<CheckedCreation<string>>} The outcome.
 */
function sendAdmitted(
  api: OrganizationApi,
  body: OrganizationCreationBody,
): Promise<CheckedCreation<string>> {
  return api.sendCreationChecked((read: CreationContext): CreationAdmission<string> => ({
    kind: 'send',
    key: KEY,
    body,
    note: read.accountId,
  }));
}

/**
 * Function signedIn
 *
 * @description
 * Answers the pending `GET /v1/me` of a checked sending for Camille, with keyed creation support.
 *
 * @returns {Promise<void>} Resolves once the answer is handled.
 */
async function signedIn(): Promise<void> {
  await settle();
  http()
    .expectOne('/v1/me')
    .flush(
      { id: 'user-camille' },
      { headers: { 'Idempotency-Key-Support': 'organization-creation' } },
    );
  await settle();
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

  it('reads the account and the keyed creation support of GET /v1/me, and sends nothing held back', async () => {
    const api: OrganizationApi = TestBed.inject(OrganizationApi);
    const contexts: CreationContext[] = [];
    const hold: (read: CreationContext) => CreationAdmission<string> = (
      read: CreationContext,
    ): CreationAdmission<string> => {
      contexts.push(read);
      return { kind: 'hold', note: 'held back' };
    };

    const supported: Promise<CheckedCreation<string>> = api.sendCreationChecked(hold);
    await settle();
    http()
      .expectOne('/v1/me')
      .flush(
        { id: 'user-camille' },
        { headers: { 'Idempotency-Key-Support': 'organization-creation' } },
      );
    await expect(supported).resolves.toEqual({ kind: 'held', note: 'held back' });

    const unsupported: Promise<CheckedCreation<string>> = api.sendCreationChecked(hold);
    await settle();
    http().expectOne('/v1/me').flush({ id: 'user-camille' });
    await expect(unsupported).resolves.toEqual({ kind: 'held', note: 'held back' });

    expect(contexts).toEqual([
      { accountId: 'user-camille', keyedCreationSupported: true },
      { accountId: 'user-camille', keyedCreationSupported: false },
    ]);
    http().expectNone('/v1/organizations');
  });

  it('reports a session that cannot be read without asking to send', async () => {
    const admit: Mock = vi.fn();
    const checked: Promise<CheckedCreation<string>> =
      TestBed.inject(OrganizationApi).sendCreationChecked(admit);
    await settle();
    http()
      .expectOne('/v1/me')
      .flush({ code: 'auth.unauthenticated' }, { status: 401, statusText: 'Unauthorized' });

    await expect(checked).resolves.toMatchObject({ kind: 'unread', error: { status: 401 } });
    expect(admit).not.toHaveBeenCalled();
    http().expectNone('/v1/organizations');
  });

  it('sends an admitted creation with its key and the stored body, and reads the key status', async () => {
    const sent: Promise<CheckedCreation<string>> = sendAdmitted(TestBed.inject(OrganizationApi), {
      name: 'Studio Nord',
      teamSize: '6-20',
      primaryUse: 'other',
      inviteEmails: ['ines@ateliernord.fr'],
    });
    await signedIn();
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
      kind: 'sent',
      note: 'user-camille',
      answer: {
        kind: 'created',
        keyStatus: 'recorded',
        organization: { slug: 'studio-nord', role: 'owner' },
      },
    });
  });

  it('reports a refusal with its key status and Retry-After, and a dropped request as no answer', async () => {
    const api: OrganizationApi = TestBed.inject(OrganizationApi);
    const body: OrganizationCreationBody = {
      name: 'Studio Nord',
      teamSize: '6-20',
      primaryUse: 'other',
    };

    const refused: Promise<CheckedCreation<string>> = sendAdmitted(api, body);
    await signedIn();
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
      kind: 'sent',
      note: 'user-camille',
      answer: {
        kind: 'refused',
        problem: { status: 409, code: 'idempotency.request-in-progress', remainingAttempts: null },
        keyStatus: 'refused',
        retryAfterSeconds: 3,
      },
    });

    const dropped: Promise<CheckedCreation<string>> = sendAdmitted(api, body);
    await signedIn();
    http().expectOne('/v1/organizations').error(new ProgressEvent('error'));
    await expect(dropped).resolves.toMatchObject({ kind: 'sent', answer: { kind: 'no-answer' } });
  });

  it('counts a creation not answered in 20 seconds as no answer and cancels it', async () => {
    const sent: Promise<CheckedCreation<string>> = sendAdmitted(TestBed.inject(OrganizationApi), {
      name: 'Studio Nord',
      teamSize: '6-20',
      primaryUse: 'other',
    });
    await signedIn();
    const request: TestRequest = http().expectOne('/v1/organizations');
    await vi.advanceTimersByTimeAsync(20_000);
    await expect(sent).resolves.toMatchObject({ kind: 'sent', answer: { kind: 'no-answer' } });
    expect(request.cancelled).toBe(true);
  });

  it('holds the exclusive session lock from the session read until the creation settles', async () => {
    let tail: Promise<unknown> = Promise.resolve();
    vi.stubGlobal('navigator', {
      locks: {
        request: (
          _name: string,
          _options: LockOptions,
          run: () => Promise<void>,
        ): Promise<void> => {
          const next: Promise<void> = tail.then(run);
          tail = next.catch(() => undefined);
          return next;
        },
      },
    });
    const api: OrganizationApi = TestBed.inject(OrganizationApi);

    const sent: Promise<CheckedCreation<string>> = sendAdmitted(api, {
      name: 'Studio Nord',
      teamSize: '6-20',
      primaryUse: 'other',
    });
    await signedIn();
    const creation: TestRequest = http().expectOne('/v1/organizations');
    const switched: Promise<void> = api.choose('org-lumen');
    await settle();
    http().expectNone('/v1/session/organization');

    creation.flush(
      { organization: { ...atelierNord, id: 'org-studio', slug: 'studio-nord' }, invitations: [] },
      { status: 201, statusText: 'Created', headers: { 'Idempotency-Key-Status': 'recorded' } },
    );
    await expect(sent).resolves.toMatchObject({ kind: 'sent', answer: { kind: 'created' } });
    await settle();
    http()
      .expectOne('/v1/session/organization')
      .flush({ organizationId: 'org-lumen', role: 'member' });
    await expect(switched).resolves.toBeUndefined();
  });

  it('withdraws a sending still waiting for the session lock once abandoned', async () => {
    vi.stubGlobal('navigator', {
      locks: {
        request: (_name: string, options: LockOptions): Promise<void> =>
          new Promise<void>((_resolve: () => void, reject: (reason: Error) => void) => {
            options.signal?.addEventListener('abort', () => {
              reject(new Error('The lock request was withdrawn.'));
            });
          }),
      },
    });
    const leaving: AbortController = new AbortController();
    const admit: Mock = vi.fn();
    const checked: Promise<CheckedCreation<string>> = TestBed.inject(
      OrganizationApi,
    ).sendCreationChecked(admit, leaving.signal);
    await settle();

    leaving.abort(new Error('left'));
    await expect(checked).resolves.toMatchObject({ kind: 'unread' });
    expect(admit).not.toHaveBeenCalled();
    http().expectNone('/v1/me');
  });

  it('enters the created organization, checks it is current, then uploads its logo', async () => {
    const api: OrganizationApi = TestBed.inject(OrganizationApi);
    const logo: File = new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' });

    const entered: Promise<EnteredCreation> = api.enterCreated(
      'org-atelier-nord',
      'user-camille',
      logo,
    );
    await signedIn();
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
    await expect(entered).resolves.toEqual({ kind: 'entered', logoFailed: false });
  });

  it('withdraws the handover of a created organization when its page is left while it waits for the session lock', async () => {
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
    const entered: Promise<unknown> = TestBed.inject(OrganizationApi)
      .enterCreated('org-atelier-nord', 'user-camille', null, leaving.signal)
      .catch((error: unknown) => error);
    await settle();

    leaving.abort(new Error('left'));
    release();
    await settle();

    http().expectNone('/v1/me');
    http().expectNone('/v1/session/organization');
    expect(await entered).toEqual(new Error('left'));
  });

  it('withdraws the handover when its page is left during the session read, before the switch', async () => {
    const leaving: AbortController = new AbortController();
    const entered: Promise<unknown> = TestBed.inject(OrganizationApi)
      .enterCreated('org-atelier-nord', 'user-camille', null, leaving.signal)
      .catch((error: unknown) => error);
    await settle();
    const read: TestRequest = http().expectOne('/v1/me');

    leaving.abort(new Error('left'));
    await settle();
    if (!read.cancelled) read.flush({ id: 'user-camille' });
    await settle();

    http().expectNone('/v1/session/organization');
    expect(await entered).toEqual(new Error('left'));
  });

  it('completes a switch to the created organization already sent when its page is left', async () => {
    const leaving: AbortController = new AbortController();
    const entered: Promise<EnteredCreation> = TestBed.inject(OrganizationApi).enterCreated(
      'org-atelier-nord',
      'user-camille',
      null,
      leaving.signal,
    );
    await signedIn();
    const switched: TestRequest = http().expectOne('/v1/session/organization');

    leaving.abort(new Error('left'));
    await settle();

    expect(switched.cancelled).toBe(false);
    switched.flush({ organizationId: 'org-atelier-nord', role: 'owner' });
    await expect(entered).resolves.toEqual({ kind: 'entered', logoFailed: false });
  });

  it('does not upload the logo when another organization became current', async () => {
    const entered: Promise<EnteredCreation> = TestBed.inject(OrganizationApi).enterCreated(
      'org-studio',
      'user-camille',
      new File(['png'], 'logo.png', { type: 'image/png' }),
    );
    await signedIn();
    http()
      .expectOne('/v1/session/organization')
      .flush({ organizationId: 'org-studio', role: 'owner' });
    await settle();
    http().expectOne('/v1/organization').flush(currentOrganization);

    await expect(entered).resolves.toEqual({ kind: 'entered', logoFailed: true });
    http().expectNone('/v1/organization/logo/uploads');
  });

  it('leaves the session as it is when another account signed in before the switch to the created organization', async () => {
    const entered: Promise<EnteredCreation> = TestBed.inject(OrganizationApi).enterCreated(
      'org-studio',
      'user-camille',
      new File(['png'], 'logo.png', { type: 'image/png' }),
    );
    await settle();
    http()
      .expectOne('/v1/me')
      .flush({ id: 'user-hugo', name: 'Hugo Dubois', email: 'hugo.dubois@ateliernord.fr' });

    await expect(entered).resolves.toEqual({ kind: 'other-account' });
    http().expectNone('/v1/session/organization');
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
      .enterCreated(
        'org-atelier-nord',
        'user-camille',
        new File(['png'], 'logo.png', { type: 'image/png' }),
      )
      .catch((error: unknown) => error);
    await signedIn();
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
