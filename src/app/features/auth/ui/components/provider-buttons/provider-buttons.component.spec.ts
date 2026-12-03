import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { describe, expect, it, type Mock, vi } from 'vitest';

import { ProviderButtons } from './provider-buttons.component';

/**
 * Function render
 *
 * @description
 * Renders the buttons of the given providers.
 *
 * @param {readonly string[]} providers - The providers the deployment configures.
 * @returns {Promise<ComponentFixture<ProviderButtons>>} The fixture.
 */
async function render(providers: readonly string[]): Promise<ComponentFixture<ProviderButtons>> {
  TestBed.configureTestingModule({
    imports: [ProviderButtons],
    providers: [provideCadenwayIcons()],
  });
  const fixture: ComponentFixture<ProviderButtons> = TestBed.createComponent(ProviderButtons);
  fixture.componentRef.setInput('providers', providers);
  await fixture.whenStable();
  return fixture;
}

describe('ProviderButtons', () => {
  it('emits the chosen provider and disables the buttons while busy', async () => {
    const fixture: ComponentFixture<ProviderButtons> = await render([
      'gitlab',
      'microsoft',
      'github',
      'google',
    ]);
    const selected: Mock = vi.fn();
    fixture.componentInstance.selected.subscribe(selected);
    const buttons: HTMLButtonElement[] = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    );

    expect(buttons.map((button: HTMLButtonElement) => button.textContent.trim())).toEqual([
      'Google',
      'GitHub',
      'Microsoft',
      'GitLab',
    ]);
    buttons[1]?.click();
    expect(selected).toHaveBeenCalledWith('github');

    fixture.componentRef.setInput('busy', true);
    await fixture.whenStable();
    expect(buttons.every((button: HTMLButtonElement) => button.disabled)).toBe(true);
  });

  it('keeps every button a direct child of the container, whatever the count', async () => {
    const fixture: ComponentFixture<ProviderButtons> = await render(['github']);
    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    const container: HTMLElement | null = host.querySelector('[data-testid="provider-buttons"]');
    expect(container?.children).toHaveLength(1);

    fixture.componentRef.setInput('providers', ['google', 'github', 'microsoft']);
    await fixture.whenStable();
    expect(container?.children).toHaveLength(3);
    expect(
      Array.from(container?.children ?? []).every((child: Element) => child.tagName === 'BUTTON'),
    ).toBe(true);
  });

  it('shows only the configured providers, and nothing for none', async () => {
    const fixture: ComponentFixture<ProviderButtons> = await render(['github']);
    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    expect(
      Array.from(host.querySelectorAll('button')).map((button: HTMLButtonElement) =>
        button.textContent.trim(),
      ),
    ).toEqual(['GitHub']);

    fixture.componentRef.setInput('providers', []);
    await fixture.whenStable();
    expect(host.querySelector('[data-testid="provider-buttons"]')).toBeNull();
  });
});
