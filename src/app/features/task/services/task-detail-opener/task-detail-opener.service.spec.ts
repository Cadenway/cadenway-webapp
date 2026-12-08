import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TaskVersionConflict } from '../../models/task-write-error/task-write-error.model';
import { TaskDetailOpener } from './task-detail-opener.service';

/**
 * Component ListViewStub
 *
 * @description
 * Stands for the page under the detail.
 */
@Component({ selector: 'cw-list-view-stub', template: '' })
class ListViewStub {}

describe('TaskDetailOpener', () => {
  let opener: TaskDetailOpener;
  let router: Router;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'atelier-nord/l/:listId/list', component: ListViewStub }]),
      ],
    });
    router = TestBed.inject(Router);
    opener = TestBed.inject(TaskDetailOpener);
    await router.navigateByUrl('/atelier-nord/l/sprint-14/list?group=status');
  });

  it('merges the task into the address and keeps the requested tab out of it', async () => {
    await opener.open('CAD-482', undefined, { tab: 'subtasks' });

    expect(router.url).toBe('/atelier-nord/l/sprint-14/list?group=status&task=CAD-482');
    expect(opener.taskKey()).toBe('CAD-482');
  });

  it('hands the requested tab to the column once, for that task only', async () => {
    await opener.open('CAD-482', undefined, { tab: 'subtasks' });

    expect(opener.takeTab('CAD-470')).toBeNull();
    expect(opener.takeTab('CAD-482')).toBe('subtasks');
    expect(opener.takeTab('CAD-482')).toBeNull();
  });

  it('forgets the tab when another task opens without one or the detail closes', async () => {
    await opener.open('CAD-482', undefined, { tab: 'subtasks' });
    await opener.open('CAD-482');
    expect(opener.takeTab('CAD-482')).toBeNull();

    await opener.open('CAD-482', undefined, { tab: 'comments' });
    await opener.close();
    expect(opener.takeTab('CAD-482')).toBeNull();
    expect(router.url).toBe('/atelier-nord/l/sprint-14/list?group=status');
  });

  it('hands off the time tracking request once, even when the task is already open', async () => {
    await opener.open('CAD-482');
    await opener.open('CAD-482', undefined, { openTime: true });

    expect(router.url).toBe('/atelier-nord/l/sprint-14/list?group=status&task=CAD-482');
    expect(opener.takeTime('CAD-470')).toBe(false);
    expect(opener.hasTimeRequest('CAD-470')).toBe(false);
    expect(opener.hasTimeRequest('CAD-482')).toBe(true);
    expect(opener.hasTimeRequest('CAD-482')).toBe(true);
    expect(opener.takeTime('CAD-482')).toBe(true);
    expect(opener.hasTimeRequest('CAD-482')).toBe(false);
    expect(opener.takeTime('CAD-482')).toBe(false);
  });

  it('forgets an unhandled time tracking request when the detail is replaced or closed', async () => {
    await opener.open('CAD-482', undefined, { openTime: true });
    await opener.open('CAD-470');
    await router.navigateByUrl('/atelier-nord/l/sprint-14/list?group=status&task=CAD-482');
    expect(opener.takeTime('CAD-482')).toBe(false);

    await opener.open('CAD-482', undefined, { openTime: true });
    await opener.close();
    await router.navigateByUrl('/atelier-nord/l/sprint-14/list?group=status&task=CAD-482');
    expect(opener.takeTime('CAD-482')).toBe(false);

    await opener.open('CAD-482', undefined, { openTime: true });
    await router.navigateByUrl('/atelier-nord/l/sprint-14/list?group=status');
    await router.navigateByUrl('/atelier-nord/l/sprint-14/list?group=status&task=CAD-482');
    expect(opener.takeTime('CAD-482')).toBe(false);
  });

  it('forgets the time tracking request if the detail could not open', async () => {
    vi.spyOn(router, 'navigate').mockResolvedValueOnce(false);

    await opener.open('CAD-482', undefined, { openTime: true });
    await router.navigateByUrl('/atelier-nord/l/sprint-14/list?group=status&task=CAD-482');

    expect(opener.takeTime('CAD-482')).toBe(false);
  });

  it('opens nothing for a value that is not a task key, and removes it on close', async () => {
    for (const value of ['cad-482', 'CAD-0', 'C-1', 'CAD-482/../x', '%3Cscript%3E', ' ']) {
      await router.navigateByUrl(`/atelier-nord/l/sprint-14/list?task=${value}`);
      expect(opener.taskKey()).toBeNull();
    }

    await opener.close();
    expect(router.url).toBe('/atelier-nord/l/sprint-14/list');

    await router.navigateByUrl('/atelier-nord/l/sprint-14/list?task=OPS-12');
    expect(opener.taskKey()).toBe('OPS-12');
  });

  it('names the task whose detail closed or gave way to another', async () => {
    const closed: string[] = [];
    opener.closed.subscribe((key: string) => closed.push(key));

    await opener.open('CAD-482');
    await opener.open('CAD-470');
    await opener.close();
    await router.navigateByUrl('/atelier-nord/l/sprint-14/list?group=status&task=CAD-482');
    await router.navigateByUrl('/atelier-nord/l/sprint-14/list?group=status');

    expect(closed).toEqual(['CAD-482', 'CAD-470', 'CAD-482']);
  });

  it('reports a task an Undo of the detail restored', () => {
    const changed: string[] = [];
    opener.changed.subscribe((key: string) => changed.push(key));

    opener.notifyChanged('CAD-482');

    expect(changed).toEqual(['CAD-482']);
  });

  it('reports a write at once when no detail is open for the task, apart from `changed`', () => {
    const written: string[] = [];
    const changed: string[] = [];
    opener.dependenciesChanged.subscribe((key: string) => written.push(key));
    opener.changed.subscribe((key: string) => changed.push(key));

    opener.notifyDependenciesChanged('CAD-482');

    expect(written).toEqual(['CAD-482']);
    expect(changed).toEqual([]);
  });

  it('keeps the writes of an open detail for its closing and reports them once', async () => {
    const written: string[] = [];
    opener.dependenciesChanged.subscribe((key: string) => written.push(key));
    await opener.open('CAD-482');

    opener.notifyDependenciesChanged('CAD-482');
    opener.notifyDependenciesChanged('CAD-482');
    opener.notifyDependenciesChanged('CAD-482');
    expect(written).toEqual([]);

    await opener.close();
    expect(written).toEqual(['CAD-482']);

    await opener.open('CAD-482');
    await opener.close();
    expect(written).toEqual(['CAD-482']);
  });

  it('reports nothing when a detail closes or gives way without such a write', async () => {
    const written: string[] = [];
    opener.dependenciesChanged.subscribe((key: string) => written.push(key));

    await opener.open('CAD-482');
    await opener.open('CAD-470');
    await opener.close();

    expect(written).toEqual([]);
  });

  it('reports a write of another task at once and the open one when it gives way', async () => {
    const written: string[] = [];
    opener.dependenciesChanged.subscribe((key: string) => written.push(key));
    await opener.open('CAD-482');

    opener.notifyDependenciesChanged('CAD-470');
    opener.notifyDependenciesChanged('CAD-482');
    expect(written).toEqual(['CAD-470']);

    await opener.open('CAD-470');
    expect(written).toEqual(['CAD-470', 'CAD-482']);
  });

  it('reports a failed write only when it may have been applied', () => {
    const written: string[] = [];
    opener.dependenciesChanged.subscribe((key: string) => written.push(key));

    opener.notifyDependenciesWriteFailed('CAD-1', new HttpErrorResponse({ status: 0 }));
    opener.notifyDependenciesWriteFailed('CAD-2', new HttpErrorResponse({ status: 408 }));
    opener.notifyDependenciesWriteFailed('CAD-3', new HttpErrorResponse({ status: 503 }));
    opener.notifyDependenciesWriteFailed('CAD-4', new Error('aborted'));
    expect(written).toEqual(['CAD-1', 'CAD-2', 'CAD-3', 'CAD-4']);

    opener.notifyDependenciesWriteFailed('CAD-5', new HttpErrorResponse({ status: 422 }));
    opener.notifyDependenciesWriteFailed('CAD-6', new HttpErrorResponse({ status: 409 }));
    opener.notifyDependenciesWriteFailed('CAD-7', new HttpErrorResponse({ status: 412 }));
    opener.notifyDependenciesWriteFailed('CAD-8', new TaskVersionConflict('CAD-8'));
    expect(written).toEqual(['CAD-1', 'CAD-2', 'CAD-3', 'CAD-4']);
  });

  it('marks a write of unknown outcome as uncertain, at once or when its detail gives way', async () => {
    const reports: string[] = [];
    opener.dependenciesChanged.subscribe((key: string) => reports.push(`changed ${key}`));
    opener.dependenciesUncertain.subscribe((key: string) => reports.push(`uncertain ${key}`));
    await opener.open('CAD-482');

    opener.notifyDependenciesChanged('CAD-470');
    opener.notifyDependenciesWriteFailed('CAD-471', new HttpErrorResponse({ status: 503 }));
    opener.notifyDependenciesWriteFailed('CAD-472', new HttpErrorResponse({ status: 422 }));
    opener.notifyDependenciesWriteFailed('CAD-482', new HttpErrorResponse({ status: 0 }));
    opener.notifyDependenciesChanged('CAD-482');
    expect(reports).toEqual(['changed CAD-470', 'changed CAD-471', 'uncertain CAD-471']);

    await opener.close();
    expect(reports.slice(3)).toEqual(['changed CAD-482', 'uncertain CAD-482']);

    await opener.open('CAD-482');
    opener.notifyDependenciesChanged('CAD-482');
    await opener.close();
    expect(reports.slice(5)).toEqual(['changed CAD-482']);
  });
});
