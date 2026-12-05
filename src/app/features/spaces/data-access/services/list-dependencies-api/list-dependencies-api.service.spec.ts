import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import {
  type ListDependencyEdge,
  type ListDependencyPage,
  ListsService,
} from '@cadenway/api-client';
import { of, Subject, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { UnavailableRouteError } from '@shared/route-errors';

import type { GanttDependencies } from '../../../models/gantt-timeline/gantt-timeline.interface';
import { ListDependenciesApi } from './list-dependencies-api.service';

describe('ListDependenciesApi', () => {
  let listListDependencies: Mock;
  let api: ListDependenciesApi;

  beforeEach(() => {
    listListDependencies = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        ListDependenciesApi,
        { provide: ListsService, useValue: { listListDependencies } },
      ],
    });
    api = TestBed.inject(ListDependenciesApi);
  });

  it('uses the list cursor to collect directed edges without asking for individual tasks', async () => {
    const first: ListDependencyEdge = {
      id: 'edge-1',
      blockerKey: 'CAD-482',
      blockedKey: 'CAD-483',
    };
    const second: ListDependencyEdge = {
      id: 'edge-2',
      blockerKey: 'CAD-483',
      blockedKey: 'CAD-490',
    };
    listListDependencies
      .mockReturnValueOnce(of({ items: [first], nextCursor: 'page-2' }))
      .mockReturnValueOnce(of({ items: [first, second], nextCursor: null }));

    await expect(api.read('sprint-14', new AbortController().signal)).resolves.toEqual({
      edges: [
        { from: 'CAD-482', to: 'CAD-483' },
        { from: 'CAD-483', to: 'CAD-490' },
      ],
      truncated: false,
    });
    expect(listListDependencies).toHaveBeenNthCalledWith(
      1,
      'sprint-14',
      { limit: 100 },
      {
        cache: 'no-store',
      },
    );
    expect(listListDependencies).toHaveBeenNthCalledWith(
      2,
      'sprint-14',
      { limit: 100, cursor: 'page-2' },
      { cache: 'no-store' },
    );
    expect(listListDependencies).toHaveBeenCalledTimes(2);
  });

  it('reports an incomplete read when the page budget is reached', async () => {
    listListDependencies.mockImplementation((_listId: string, params: { cursor?: string }) =>
      of({ items: [], nextCursor: String(Number(params.cursor ?? 0) + 1) }),
    );

    await expect(api.read('sprint-14', new AbortController().signal)).resolves.toEqual({
      edges: [],
      truncated: true,
    });
    expect(listListDependencies).toHaveBeenCalledTimes(50);
  });

  it('cancels the current list read and does not request another page', async () => {
    const controller: AbortController = new AbortController();
    const answer: Subject<ListDependencyPage> = new Subject<ListDependencyPage>();
    listListDependencies.mockReturnValue(answer);

    const read: Promise<GanttDependencies> = api.read('sprint-14', controller.signal);
    controller.abort();
    await expect(read).rejects.toThrow();
    expect(answer.observed).toBe(false);
    expect(listListDependencies).toHaveBeenCalledTimes(1);
  });

  it('rejects a failed page rather than treating it as an empty collection', async () => {
    listListDependencies.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 503 })));

    await expect(api.read('sprint-14', new AbortController().signal)).rejects.toBeInstanceOf(
      UnavailableRouteError,
    );
  });
});
