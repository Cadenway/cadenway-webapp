import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  type TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type {
  OrganizationDeletionImpact,
  ScheduledOrganizationDeletion,
} from '../../../models/organization-deletion/organization-deletion.interface';
import { OrganizationDeletionApi } from './organization-deletion-api.service';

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
  await new Promise<void>((resolve: () => void) => {
    setTimeout(resolve, 0);
  });
}

describe('OrganizationDeletionApi', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });

  afterEach(() => {
    http().verify();
  });

  it('reads the impact of the mockup', async () => {
    const impact: Promise<OrganizationDeletionImpact> =
      TestBed.inject(OrganizationDeletionApi).impact();
    http().expectOne('/v1/organization/deletion-impact').flush({
      members: 16,
      guests: 2,
      spaces: 6,
      tasks: 1284,
      storageBytes: 1_240_000_000,
      partial: [],
    });

    expect(await impact).toEqual({
      members: 16,
      guests: 2,
      spaces: 6,
      tasks: 1284,
      storageBytes: 1_240_000_000,
    });
  });

  it('leaves out every part the gateway names partial, and ignores a later part', async () => {
    const impact: Promise<OrganizationDeletionImpact> =
      TestBed.inject(OrganizationDeletionApi).impact();
    http()
      .expectOne('/v1/organization/deletion-impact')
      .flush({
        members: 16,
        guests: 2,
        spaces: 6,
        tasks: null,
        storageBytes: 1_240_000_000,
        partial: ['content', 'storage', 'documents'],
      });

    expect(await impact).toEqual({
      members: 16,
      guests: 2,
      spaces: null,
      tasks: null,
      storageBytes: null,
    });
  });

  it('schedules with the name, its key and the version shown', async () => {
    const scheduled: Promise<string> = TestBed.inject(OrganizationDeletionApi).schedule(
      'Atelier Nord',
      3,
      'key-1',
    );
    const request: TestRequest = http().expectOne('/v1/organization/deletion');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ confirmationName: 'Atelier Nord' });
    expect(request.request.headers.get('Idempotency-Key')).toBe('key-1');
    expect(request.request.headers.get('If-Match')).toBe('"3"');
    request.flush(
      { id: 'deletion-nord', deleteAt: '2027-01-01T10:00:00Z' },
      { status: 202, statusText: 'Accepted' },
    );

    expect(await scheduled).toBe('2027-01-01T10:00:00Z');
  });

  it('follows the pages of the pending deletions', async () => {
    const listed: Promise<readonly ScheduledOrganizationDeletion[]> =
      TestBed.inject(OrganizationDeletionApi).pending();
    const deletion: Record<string, unknown> = {
      id: 'deletion-nord',
      organizationId: 'org-nord',
      name: 'Atelier Nord',
      slug: 'atelier-nord',
      deleteAt: '2027-01-01T10:00:00Z',
    };
    http()
      .expectOne(
        (request) =>
          request.url === '/v1/me/organization-deletions' && !request.params.has('cursor'),
      )
      .flush({ items: [deletion], nextCursor: 'page-2' });
    await settle();
    http()
      .expectOne((request) => request.params.get('cursor') === 'page-2')
      .flush({ items: [{ ...deletion, id: 'deletion-pivot' }], nextCursor: null });

    expect((await listed).map((item: ScheduledOrganizationDeletion) => item.id)).toEqual([
      'deletion-nord',
      'deletion-pivot',
    ]);
  });
});
