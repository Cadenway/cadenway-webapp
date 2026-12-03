import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { TestBed } from '@angular/core/testing';
import { clearTranslations, loadTranslations } from '@angular/localize';
import { type CwToast, CwToastService } from '@cadenway/ui/components/toast';
import { afterEach, describe, expect, it } from 'vitest';

import { provideCadenwayToastLabels } from './toast-labels.provider';

/**
 * Function undoLabel
 *
 * @description
 * Shows a toast with Undo through the root `CwToastService` and reads the label of its action.
 *
 * @returns {string | undefined} The label of the Undo action.
 */
function undoLabel(): string | undefined {
  const toasts: CwToastService = TestBed.inject(CwToastService);
  const id: string = toasts.show('Task moved', { undo: (): void => undefined });

  return toasts.toasts().find((toast: CwToast): boolean => toast.id === id)?.action?.label;
}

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

describe('provideCadenwayToastLabels', () => {
  afterEach((): void => {
    clearTranslations();
  });

  it('labels the Undo action of the root toast service in English', () => {
    TestBed.configureTestingModule({ providers: [provideCadenwayToastLabels()] });

    expect(undoLabel()).toBe('Undo');
  });

  it('labels the Undo action with the French catalog in the French build', () => {
    const french: Readonly<Record<string, string>> = frenchTranslations();
    loadTranslations(french);
    TestBed.configureTestingModule({ providers: [provideCadenwayToastLabels()] });

    expect(french['core.ui-labels.toast.undo']).toBeTruthy();
    expect(undoLabel()).toBe(french['core.ui-labels.toast.undo']);
    expect(undoLabel()).not.toBe('Undo');
  });
});
