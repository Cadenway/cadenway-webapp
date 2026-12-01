import { Component, signal, type WritableSignal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { provideCwLocale } from '@cadenway/ui/core';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  ACCOUNT_PREFERENCES,
  type AccountPreferences,
} from '@features/account/ports/account-preferences';

import type { ListDraft } from '../../../models/task-list/task-list.interface';
import { todayIso } from '../../../utils/calendar-date/calendar-date.util';
import { addDays, ListDialog } from './list-dialog.component';

/**
 * Constant DEFAULT_ACCOUNT_PREFERENCES
 *
 * @description
 * The contract's default preferences, which the specs change one by one.
 *
 * @type {AccountPreferences}
 */
const DEFAULT_ACCOUNT_PREFERENCES: AccountPreferences = {
  dateFormat: 'numeric',
  weekStart: 'monday',
  listDensity: 'standard',
  reducedMotion: false,
  singleKeyShortcuts: true,
};

/**
 * Component ListDialogHost
 *
 * @description
 * Opens the dialog with the values a test sets and records what it submits.
 */
@Component({
  selector: 'cw-list-dialog-host',
  imports: [ListDialog],
  template: `
    <cw-list-dialog
      [(open)]="open"
      [mode]="mode()"
      [initial]="initial()"
      (submitted)="drafts.push($event)"
    />
  `,
})
class ListDialogHost {
  // #region Properties
  /**
   * Property open
   *
   * @description
   * Whether the dialog shows.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  public readonly open: WritableSignal<boolean> = signal(false);

  /**
   * Property mode
   *
   * @description
   * Create or edit.
   *
   * @type {WritableSignal<'create' | 'edit'>}
   * @readonly
   */
  public readonly mode: WritableSignal<'create' | 'edit'> = signal<'create' | 'edit'>('create');

  /**
   * Property initial
   *
   * @description
   * The values the dialog opens with.
   *
   * @type {WritableSignal<ListDraft>}
   * @readonly
   */
  public readonly initial: WritableSignal<ListDraft> = signal<ListDraft>({
    name: '',
    icon: null,
    color: 'gris',
    sprint: null,
  });

  /**
   * Property drafts
   *
   * @description
   * The drafts submitted.
   *
   * @type {ListDraft[]}
   * @readonly
   */
  public readonly drafts: ListDraft[] = [];
  // #endregion
}

describe('ListDialog', () => {
  let fixture: ComponentFixture<ListDialogHost>;
  let preferences: WritableSignal<AccountPreferences>;

  beforeEach(() => {
    preferences = signal(DEFAULT_ACCOUNT_PREFERENCES);
    TestBed.configureTestingModule({
      providers: [
        provideCadenwayIcons(),
        provideCwLocale('en-US'),
        { provide: ACCOUNT_PREFERENCES, useValue: { preferences, supported: () => true } },
      ],
    });
    fixture = TestBed.createComponent(ListDialogHost);
    fixture.detectChanges();
  });

  /**
   * Function weekdayHeaders
   *
   * @description
   * The full names of the weekday columns of the open date picker's calendar, in order.
   *
   * @returns {string[]} The names.
   */
  function weekdayHeaders(): string[] {
    return [...document.querySelectorAll('[role="dialog"] [role="grid"] th[scope="col"]')].map(
      (header: Element): string => header.getAttribute('aria-label') ?? '',
    );
  }

  /**
   * Function element
   *
   * @description
   * An element of the open dialog by test id.
   *
   * @param {string} id - Test id.
   * @returns {HTMLElement} The element.
   */
  function element(id: string): HTMLElement {
    const found: HTMLElement | null = document.querySelector(`[data-testid="${id}"]`);
    if (!found) throw new Error(`No ${id}`);
    return found;
  }

  it('moves a calendar date by whole days', () => {
    expect(addDays('2026-11-17', 1)).toBe('2026-11-18');
    expect(addDays('2026-11-18', 13)).toBe('2026-12-01');
  });

  it('creates a list from its name and look', () => {
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    expect(document.body.textContent).toContain('Create a list');
    const submit: HTMLButtonElement = element('list-dialog-submit') as HTMLButtonElement;
    expect(submit.disabled).toBe(false);

    const name: HTMLInputElement = element('list-dialog-name') as HTMLInputElement;
    name.value = '  Roadmap ';
    name.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    submit.click();

    expect(fixture.componentInstance.drafts).toEqual([
      { name: 'Roadmap', icon: null, color: 'gris', sprint: null },
    ]);
  });

  it('turns a list into a sprint of 14 days from today, with the lightning', () => {
    fixture.componentInstance.initial.set({
      name: 'Sprint 15',
      icon: null,
      color: 'violet',
      sprint: null,
    });
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();

    element('list-dialog-sprint').querySelector<HTMLButtonElement>('button')?.click();
    fixture.detectChanges();
    expect(document.body.textContent).toContain('Create a sprint');
    expect(element('list-dialog-dates').textContent).toContain('14 days · 2 weeks');
    element('list-dialog-submit').click();

    const today: string = todayIso();
    expect(fixture.componentInstance.drafts).toEqual([
      {
        name: 'Sprint 15',
        icon: 'lightning',
        color: 'violet',
        sprint: { startDate: today, endDate: addDays(today, 13), goal: null },
      },
    ]);
  });

  it('starts the date pickers on the account week start, and follows a change', async () => {
    preferences.set({ ...DEFAULT_ACCOUNT_PREFERENCES, weekStart: 'saturday' });
    fixture.componentInstance.initial.set({
      name: 'Sprint 14',
      icon: 'lightning',
      color: 'violet',
      sprint: { startDate: '2026-11-03', endDate: '2026-11-16', goal: null },
    });
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();

    document.querySelector<HTMLButtonElement>('cw-date-picker button')?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(weekdayHeaders()).toEqual([
      'Saturday',
      'Sunday',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
    ]);

    preferences.set({ ...DEFAULT_ACCOUNT_PREFERENCES, weekStart: 'sunday' });
    fixture.detectChanges();
    await fixture.whenStable();
    expect(weekdayHeaders()[0]).toBe('Sunday');
  });

  it('refuses a sprint that ends before it starts', () => {
    fixture.componentInstance.mode.set('edit');
    fixture.componentInstance.initial.set({
      name: 'Sprint 14',
      icon: 'lightning',
      color: 'violet',
      sprint: { startDate: '2026-11-17', endDate: '2026-11-03', goal: 'Ship the SSO sign-in' },
    });
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();

    expect(document.body.textContent).toContain('Edit the sprint');
    expect(element('list-dialog-dates').textContent).toContain('The end must follow the start.');
    expect((element('list-dialog-submit') as HTMLButtonElement).disabled).toBe(false);

    element('list-dialog-submit').click();
    fixture.detectChanges();

    expect(fixture.componentInstance.drafts).toEqual([]);
    const pickers: readonly Element[] = [
      ...element('list-dialog').ownerDocument.querySelectorAll('cw-date-picker'),
    ];
    expect(document.activeElement?.closest('cw-date-picker')).toBe(pickers[1]);
  });

  it('shows the name error and focuses the name for a name of spaces only', () => {
    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    const name: HTMLInputElement = element('list-dialog-name') as HTMLInputElement;
    name.value = '   ';
    name.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    element('list-dialog-submit').click();
    fixture.detectChanges();

    expect(fixture.componentInstance.drafts).toEqual([]);
    expect(document.body.textContent).toContain('Enter a name.');
    expect(document.activeElement).toBe(name);
  });
});
