import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { Component, type Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { clearTranslations, loadTranslations } from '@angular/localize';
import { CwAlertDialog } from '@cadenway/ui/components/alert-dialog';
import { CwAvatar } from '@cadenway/ui/components/avatar';
import { CwCalendar } from '@cadenway/ui/components/calendar';
import { CwCommandFooter, provideCwCommandLabels } from '@cadenway/ui/components/command';
import { CwDialog } from '@cadenway/ui/components/dialog';
import { injectCwKbdLabels } from '@cadenway/ui/components/kbd';
import { CwNumberField } from '@cadenway/ui/components/number-field';
import { injectCwPriorityLabels } from '@cadenway/ui/components/priority-icon';
import { CwSelect } from '@cadenway/ui/components/select';
import { afterEach, describe, expect, it } from 'vitest';

import { provideCadenwayUiLabels } from './ui-labels.provider';

/**
 * Function frenchTranslations
 *
 * @description
 * Reads the translations of the French catalog, `src/locale/messages.fr.json`.
 *
 * @returns {Readonly<Record<string, string>>} The French messages by `@@` id.
 */
function frenchTranslations(): Readonly<Record<string, string>> {
  const catalog: { readonly translations: Readonly<Record<string, string>> } = JSON.parse(
    readFileSync(resolve(process.cwd(), 'src/locale/messages.fr.json'), 'utf8'),
  ) as { readonly translations: Readonly<Record<string, string>> };

  return catalog.translations;
}

/**
 * Function brick
 *
 * @description
 * Creates a brick under `provideCadenwayUiLabels()` and returns its instance, whose label inputs
 * default to the provided texts.
 *
 * @param {Type<T>} type - The brick component.
 * @returns {T} The brick instance.
 */
function brick<T>(type: Type<T>): T {
  TestBed.configureTestingModule({ providers: [provideCadenwayUiLabels()] });

  return TestBed.createComponent(type).componentInstance;
}

/**
 * Component UnknownAvatarHost
 *
 * @description
 * Renders an avatar without a name, so its accessible name is the unknown user label.
 */
@Component({
  selector: 'cw-unknown-avatar-host',
  imports: [CwAvatar],
  template: '<cw-avatar name="" />',
})
class UnknownAvatarHost {}

/**
 * Component FooterHost
 *
 * @description
 * Renders the command palette footer, whose key names come from the kbd labels.
 */
@Component({
  selector: 'cw-footer-host',
  imports: [CwCommandFooter],
  providers: [
    provideCwCommandLabels({ navigateLabel: 'navigate', runLabel: 'open', closeLabel: 'close' }),
  ],
  template: '<cw-command-footer />',
})
class FooterHost {}

/**
 * Component NumberFieldHost
 *
 * @description
 * Renders a number field without labels of its own, so the provided ones name its buttons.
 */
@Component({
  selector: 'cw-number-field-host',
  imports: [CwNumberField],
  template: '<cw-number-field ariaLabel="Seats" [value]="25" [min]="1" />',
})
class NumberFieldHost {}

describe('provideCadenwayUiLabels', () => {
  afterEach((): void => {
    clearTranslations();
  });

  it('names the keys in English', () => {
    TestBed.configureTestingModule({ providers: [provideCadenwayUiLabels()] });

    const labels: ReturnType<typeof injectCwKbdLabels> = TestBed.runInInjectionContext(() =>
      injectCwKbdLabels(),
    );

    expect(labels.enter).toBe('Enter');
    expect(labels.escape).toBe('Esc');
    expect(labels.then).toBe('then');
  });

  it('shows English key names in the command palette footer', async () => {
    TestBed.configureTestingModule({ providers: [provideCadenwayUiLabels()] });
    const fixture: ReturnType<typeof TestBed.createComponent<FooterHost>> =
      TestBed.createComponent(FooterHost);
    await fixture.whenStable();

    const keys: string[] = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('kbd'),
      (key: Element): string => key.textContent.trim(),
    );

    expect(keys).toContain('Enter');
    expect(keys).toContain('Esc');
  });

  it('gives the priority words in English', () => {
    TestBed.configureTestingModule({ providers: [provideCadenwayUiLabels()] });

    const labels: ReturnType<typeof injectCwPriorityLabels> = TestBed.runInInjectionContext(() =>
      injectCwPriorityLabels(),
    );

    expect(labels.urgente).toBe('Urgent');
    expect(labels.basse).toBe('Low');
  });

  it('names the step buttons of a number field in English', async () => {
    TestBed.configureTestingModule({ providers: [provideCadenwayUiLabels()] });
    const fixture: ReturnType<typeof TestBed.createComponent<NumberFieldHost>> =
      TestBed.createComponent(NumberFieldHost);
    await fixture.whenStable();

    const names: (string | null)[] = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
      (button: HTMLButtonElement): string | null => button.getAttribute('aria-label'),
    );

    expect(names).toEqual(['Decrease', 'Increase']);
  });

  it('gives the dialog, alert dialog, select and calendar texts in English', () => {
    expect(brick(CwDialog).closeLabel()).toBe('Close');
    TestBed.resetTestingModule();
    expect(brick(CwAlertDialog).moreLabel()(3)).toBe('+ 3 more');
    TestBed.resetTestingModule();
    const select: CwSelect = brick(CwSelect);
    expect([select.placeholder(), select.emptyText()]).toEqual(['Choose…', 'No options']);
    TestBed.resetTestingModule();
    const calendar: CwCalendar = brick(CwCalendar);
    expect([calendar.previousMonthLabel(), calendar.nextMonthLabel()]).toEqual([
      'Previous month',
      'Next month',
    ]);
  });

  it('gives the French catalog’s words to the dialog, alert dialog, select and calendar', () => {
    const french: Readonly<Record<string, string>> = frenchTranslations();
    loadTranslations(french);

    expect(brick(CwDialog).closeLabel()).toBe(french['core.ui-labels.dialog.close']);
    TestBed.resetTestingModule();
    expect(brick(CwAlertDialog).moreLabel()(3)).toBe(
      french['core.ui-labels.alert-dialog.more'].replace('{$count}', '3'),
    );
    TestBed.resetTestingModule();
    const select: CwSelect = brick(CwSelect);
    expect([select.placeholder(), select.emptyText()]).toEqual([
      french['core.ui-labels.select.placeholder'],
      french['core.ui-labels.select.empty'],
    ]);
    TestBed.resetTestingModule();
    const calendar: CwCalendar = brick(CwCalendar);
    expect([calendar.previousMonthLabel(), calendar.nextMonthLabel()]).toEqual([
      french['core.ui-labels.calendar.previous-month'],
      french['core.ui-labels.calendar.next-month'],
    ]);
    expect(calendar.previousMonthLabel()).not.toBe('Previous month');
  });

  it('names an avatar without a name with the French catalog’s unknown user', async () => {
    const french: Readonly<Record<string, string>> = frenchTranslations();
    loadTranslations(french);
    TestBed.configureTestingModule({ providers: [provideCadenwayUiLabels()] });
    const fixture: ReturnType<typeof TestBed.createComponent<UnknownAvatarHost>> =
      TestBed.createComponent(UnknownAvatarHost);
    await fixture.whenStable();

    const unknown: string = french['core.ui-labels.avatar.unknown'];

    expect(unknown).toBeTruthy();
    expect((fixture.nativeElement as HTMLElement).innerHTML).toContain(unknown);
  });
});
