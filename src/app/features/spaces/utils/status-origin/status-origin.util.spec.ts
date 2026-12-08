import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { StatusKey } from '@cadenway/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { injectStatusOrigin, STATUS_ORIGIN_RETAIN_MS } from './status-origin.util';

describe('status origins when rows are mounted again', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts fresh for an initial read, a different task, a filtered task or another list', () => {
    const list: WritableSignal<string> = signal('list-1');
    const key: WritableSignal<string> = signal('CAD-1');
    const status: WritableSignal<StatusKey> = signal<StatusKey>('todo');
    const visible: WritableSignal<boolean> = signal(true);
    const from: (key: string) => StatusKey | undefined = TestBed.runInInjectionContext(() =>
      injectStatusOrigin(list, () =>
        visible() ? [{ task: { key: key() }, status: status() }] : [],
      ),
    );
    expect(from('CAD-1')).toBeUndefined();
    status.set('progress');
    expect(from('CAD-1')).toBe('todo');
    key.set('CAD-2');
    expect(from('CAD-2')).toBeUndefined();
    expect(from('CAD-1')).toBeUndefined();
    status.set('review');
    expect(from('CAD-2')).toBe('progress');
    visible.set(false);
    expect(from('CAD-2')).toBeUndefined();
    visible.set(true);
    expect(from('CAD-2')).toBeUndefined();
    status.set('testing');
    expect(from('CAD-2')).toBe('review');
    list.set('list-2');
    expect(from('CAD-2')).toBeUndefined();
  });

  it('keeps the most recent origin through fast changes and a rollback until its own deadline', () => {
    vi.useFakeTimers();
    const status: WritableSignal<StatusKey> = signal<StatusKey>('todo');
    const from: (key: string) => StatusKey | undefined = TestBed.runInInjectionContext(() =>
      injectStatusOrigin(signal('list-1'), () => [{ task: { key: 'CAD-1' }, status: status() }]),
    );
    TestBed.tick();
    status.set('progress');
    TestBed.tick();
    vi.advanceTimersByTime(450);
    status.set('review');
    TestBed.tick();
    vi.advanceTimersByTime(451);
    expect(from('CAD-1')).toBe('progress');
    status.set('todo');
    TestBed.tick();
    expect(from('CAD-1')).toBe('review');
    vi.advanceTimersByTime(STATUS_ORIGIN_RETAIN_MS);
    expect(from('CAD-1')).toBeUndefined();
  });

  it('retains an origin for the 900 ms of the mockup exactly', () => {
    vi.useFakeTimers();
    const status: WritableSignal<StatusKey> = signal<StatusKey>('todo');
    const from: (key: string) => StatusKey | undefined = TestBed.runInInjectionContext(() =>
      injectStatusOrigin(signal('list-1'), () => [{ task: { key: 'CAD-1' }, status: status() }]),
    );
    TestBed.tick();
    status.set('done');
    TestBed.tick();

    expect(STATUS_ORIGIN_RETAIN_MS).toBe(900);
    vi.advanceTimersByTime(STATUS_ORIGIN_RETAIN_MS - 1);
    expect(from('CAD-1')).toBe('todo');
    vi.advanceTimersByTime(1);
    expect(from('CAD-1')).toBeUndefined();
  });
});
