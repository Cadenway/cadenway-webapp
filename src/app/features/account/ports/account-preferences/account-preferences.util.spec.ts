import { Component, type Signal, signal, type WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  type AccountPreferences,
  DEFAULT_ACCOUNT_PREFERENCES,
} from '../../models/account-preferences/account-preferences.interface';
import { AccountDatePipe } from './account-date.pipe';
import { ACCOUNT_PREFERENCES } from './account-preferences.token';
import {
  type CalendarFirstDay,
  calendarFirstDay,
  injectCalendarFirstDay,
  injectListDensity,
  weekFirstDay,
} from './account-preferences.util';
import type { ListDensityPreference } from './index';

/**
 * Component DueHost
 *
 * @description
 * Writes the due date of CAD-482, 8 November 2026, with the pipe and the screen's `d MMM`.
 */
@Component({
  selector: 'cw-due-host',
  imports: [AccountDatePipe],
  template: `<span>{{ '2026-11-08' | cwAccountDate: 'd MMM' }}</span>`,
})
class DueHost {}

describe('account preferences helpers', () => {
  let preferences: WritableSignal<AccountPreferences>;
  let supported: WritableSignal<boolean>;

  beforeEach(() => {
    preferences = signal(DEFAULT_ACCOUNT_PREFERENCES);
    supported = signal(true);
    TestBed.configureTestingModule({
      providers: [{ provide: ACCOUNT_PREFERENCES, useValue: { preferences, supported } }],
    });
  });

  /**
   * Function due
   *
   * @description
   * The text the pipe writes for CAD-482's due date.
   *
   * @returns {Promise<string>} The text.
   */
  async function due(): Promise<string> {
    const fixture: ComponentFixture<DueHost> = TestBed.createComponent(DueHost);
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).textContent.trim();
  }

  it.each([
    ['numeric', '08/11/2026'],
    ['abbreviated', '8 Nov 2026'],
    ['iso', '2026-11-08'],
  ] as const)('writes a date in the %s format', async (dateFormat, text) => {
    preferences.set({ ...DEFAULT_ACCOUNT_PREFERENCES, dateFormat });

    await expect(due()).resolves.toBe(text);
  });

  it('keeps the screen own pattern while the account does not serve its preferences', async () => {
    supported.set(false);
    preferences.set({ ...DEFAULT_ACCOUNT_PREFERENCES, dateFormat: 'iso' });

    await expect(due()).resolves.toBe('8 Nov');
  });

  it('starts the weeks on Sunday or Monday, Saturday on Monday as the bricks allow', () => {
    expect(weekFirstDay('sunday')).toBe(0);
    expect(weekFirstDay('monday')).toBe(1);
    expect(weekFirstDay('saturday')).toBe(6);
    expect(calendarFirstDay('sunday')).toBe(0);
    expect(calendarFirstDay('monday')).toBe(1);
    expect(calendarFirstDay('saturday')).toBe(1);

    preferences.set({ ...DEFAULT_ACCOUNT_PREFERENCES, weekStart: 'sunday' });
    const firstDay: Signal<CalendarFirstDay> =
      TestBed.runInInjectionContext(injectCalendarFirstDay);
    expect(firstDay()).toBe(0);
    supported.set(false);
    expect(firstDay()).toBe(1);
  });

  it('gives the list density, standard until the account serves it', () => {
    preferences.set({ ...DEFAULT_ACCOUNT_PREFERENCES, listDensity: 'compact' });
    const density: Signal<ListDensityPreference> = TestBed.runInInjectionContext(injectListDensity);

    expect(density()).toBe('compact');
    supported.set(false);
    expect(density()).toBe('standard');
  });
});
