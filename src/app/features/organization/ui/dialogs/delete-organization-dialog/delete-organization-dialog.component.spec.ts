import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import type { OrganizationDeletionImpact } from '../../../models/organization-deletion/organization-deletion.interface';
import { DeleteOrganizationDialog } from './delete-organization-dialog.component';

/**
 * Constant IMPACT
 *
 * @description
 * What deleting Atelier Nord removes, as the mockup counts it.
 *
 * @type {OrganizationDeletionImpact}
 */
const IMPACT: OrganizationDeletionImpact = {
  members: 16,
  guests: 2,
  spaces: 6,
  tasks: 1284,
  storageBytes: 1_240_000_000,
};

/**
 * Function render
 *
 * @description
 * Opens the confirmation for Atelier Nord.
 *
 * @param {OrganizationDeletionImpact | null} impact - What the deletion removes.
 * @param {boolean} [mismatch] - Whether the gateway refused the name.
 * @returns {Promise<ComponentFixture<DeleteOrganizationDialog>>} The fixture.
 */
async function render(
  impact: OrganizationDeletionImpact | null,
  mismatch: boolean = false,
): Promise<ComponentFixture<DeleteOrganizationDialog>> {
  TestBed.configureTestingModule({ providers: [provideCadenwayIcons()] });
  const fixture: ComponentFixture<DeleteOrganizationDialog> =
    TestBed.createComponent(DeleteOrganizationDialog);
  fixture.componentRef.setInput('organizationName', 'Atelier Nord');
  fixture.componentRef.setInput('impact', impact);
  fixture.componentRef.setInput('mismatch', mismatch);
  fixture.componentRef.setInput('open', true);
  await fixture.whenStable();
  return fixture;
}

/**
 * Function text
 *
 * @description
 * The text of an element of the confirmation by its test id.
 *
 * @param {string} id - Test id.
 * @returns {string | undefined} Its trimmed text.
 */
function text(id: string): string | undefined {
  return document.querySelector(`[data-testid="${id}"]`)?.textContent.trim();
}

describe('DeleteOrganizationDialog', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('names the organization and counts who loses access to what', async () => {
    await render(IMPACT);

    expect(document.querySelector('[role="alertdialog"] h2')?.textContent.trim()).toBe(
      'Delete Atelier Nord?',
    );
    expect(text('organization-deletion-impact')).toBe(
      '16 members and 2 guests will lose access to 6 spaces and 1,284 tasks. Restoration possible for 30 days, then permanent deletion.',
    );
    expect(document.querySelector('label')?.textContent.replace(/\s+/gu, ' ').trim()).toBe(
      'Type “Atelier Nord” to confirm',
    );
    expect(document.activeElement?.textContent.trim()).toBe('Cancel');
  });

  it('counts one member and one guest in the singular', async () => {
    await render({ ...IMPACT, members: 1, guests: 1, spaces: 1, tasks: 1 });

    expect(text('organization-deletion-impact')).toBe(
      '1 member and 1 guest will lose access to 1 space and 1 task. Restoration possible for 30 days, then permanent deletion.',
    );
  });

  it('leaves out the spaces and tasks the gateway could not count', async () => {
    await render({ ...IMPACT, spaces: null, tasks: null });

    expect(text('organization-deletion-impact')).toBe(
      '16 members and 2 guests will lose access. Restoration possible for 30 days, then permanent deletion.',
    );
  });

  it('keeps the restoration delay without an impact', async () => {
    await render(null);

    expect(text('organization-deletion-impact')).toBe(
      'Restoration possible for 30 days, then permanent deletion.',
    );
  });

  it('shows why the gateway refused the name', async () => {
    await render(IMPACT, true);

    expect(text('organization-deletion-mismatch')).toBe(
      'Type the exact name of the organization to confirm.',
    );
  });

  it('confirms only once the name is typed, trimmed', async () => {
    const fixture: ComponentFixture<DeleteOrganizationDialog> = await render(IMPACT);
    const confirmed: Mock<() => void> = vi.fn<() => void>();
    fixture.componentInstance.confirmed.subscribe(() => {
      confirmed();
    });
    const field: HTMLInputElement | null = document.querySelector<HTMLInputElement>(
      'input[id^="cw-alert-dialog-confirm-"]',
    );
    const action: HTMLButtonElement | null = document.querySelector<HTMLButtonElement>(
      '[data-testid="organization-deletion-confirm"]',
    );

    action?.click();
    expect(confirmed).not.toHaveBeenCalled();

    if (field !== null) {
      field.value = ' Atelier Nord  ';
      field.dispatchEvent(new Event('input'));
    }
    fixture.detectChanges();
    action?.click();
    await fixture.whenStable();

    expect(confirmed).toHaveBeenCalledOnce();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
  });
});
