import { Component, type Signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type CountdownClock,
  createCountdownClock,
  formatCountdown,
  secondsUntil,
} from './resend-countdown.util';

/**
 * Component ClockHost
 *
 * @description
 * Owns a clock the way a dialog does, so that it is created in an injection context.
 */
@Component({ selector: 'cw-clock-host', template: '' })
class ClockHost {
  // #region Properties
  /**
   * Property clock
   *
   * @description
   * The clock under test.
   *
   * @type {CountdownClock}
   * @readonly
   */
  public readonly clock: CountdownClock = createCountdownClock();
  // #endregion
}

describe('resend countdown helpers', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-08T13:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('writes a wait as m:ss', () => {
    expect(formatCountdown(0)).toBe('0:00');
    expect(formatCountdown(27)).toBe('0:27');
    expect(formatCountdown(65)).toBe('1:05');
    expect(formatCountdown(3600)).toBe('60:00');
  });

  it('counts whole seconds up to a target and never goes below zero', () => {
    const now: number = Date.now();

    expect(secondsUntil(now + 27_001, now)).toBe(28);
    expect(secondsUntil(now + 27_000, now)).toBe(27);
    expect(secondsUntil(now - 5_000, now)).toBe(0);
    expect(secondsUntil(null, now)).toBe(0);
    expect(secondsUntil(Number.NaN, now)).toBe(0);
  });

  it('ticks every second between start and stop', () => {
    const host: ClockHost = TestBed.createComponent(ClockHost).componentInstance;
    const now: Signal<number> = host.clock.now;
    host.clock.start();

    vi.advanceTimersByTime(3000);
    expect(now()).toBe(Date.now());

    host.clock.stop();
    const stopped: number = now();
    vi.advanceTimersByTime(5000);
    expect(now()).toBe(stopped);
  });

  it('stops itself at its deadline', () => {
    const host: ClockHost = TestBed.createComponent(ClockHost).componentInstance;
    host.clock.start(Date.now() + 2000);

    vi.advanceTimersByTime(10_000);

    expect(host.clock.now()).toBe(Date.parse('2026-11-08T13:00:02Z'));
  });

  it('does not tick for a deadline that already passed', () => {
    const host: ClockHost = TestBed.createComponent(ClockHost).componentInstance;
    const timers: number = vi.getTimerCount();
    host.clock.start(Date.now() - 1);

    expect(vi.getTimerCount()).toBe(timers);
  });

  it('stops ticking with its component', () => {
    const fixture: ComponentFixture<ClockHost> = TestBed.createComponent(ClockHost);
    const timers: number = vi.getTimerCount();
    fixture.componentInstance.clock.start();
    expect(vi.getTimerCount()).toBe(timers + 1);

    fixture.destroy();

    expect(vi.getTimerCount()).toBe(timers);
  });
});
