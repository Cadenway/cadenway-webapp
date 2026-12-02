import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import type { SignInProvidersOverview } from '../../../models/sign-in-provider/sign-in-provider.interface';
import { SignInProvidersCard } from './sign-in-providers-card.component';

/**
 * Constant CARD
 *
 * @description
 * The mockup's card (`Compte.dc.html` lines 1469-1474) with GitHub linked, Google linked without
 * an account name, Microsoft not linked and a GitLab link the deployment no longer configures.
 *
 * @type {SignInProvidersOverview}
 */
const CARD: SignInProvidersOverview = {
  rows: [
    {
      provider: 'google',
      name: 'Google',
      icon: 'svglGoogle',
      linked: true,
      accountLabel: null,
      enabled: true,
    },
    {
      provider: 'github',
      name: 'GitHub',
      icon: 'svglGithubLight',
      linked: true,
      accountLabel: '@cmartin',
      enabled: true,
    },
    {
      provider: 'microsoft',
      name: 'Microsoft',
      icon: 'svglMicrosoft',
      linked: false,
      accountLabel: null,
      enabled: true,
    },
    {
      provider: 'gitlab',
      name: 'GitLab',
      icon: 'svglGitlab',
      linked: true,
      accountLabel: '@cmartin',
      enabled: false,
    },
  ],
  hasPassword: true,
};

/**
 * Function render
 *
 * @description
 * Renders the card with its inputs.
 *
 * @param {Record<string, unknown>} inputs - The inputs to set.
 * @returns {Promise<ComponentFixture<SignInProvidersCard>>} The fixture.
 */
async function render(
  inputs: Record<string, unknown>,
): Promise<ComponentFixture<SignInProvidersCard>> {
  TestBed.configureTestingModule({
    imports: [SignInProvidersCard],
    providers: [provideCadenwayIcons()],
  });
  const fixture: ComponentFixture<SignInProvidersCard> =
    TestBed.createComponent(SignInProvidersCard);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  await fixture.whenStable();
  return fixture;
}

/**
 * Function rows
 *
 * @description
 * The text of each row: its text nodes, trimmed and joined by a space.
 *
 * @param {HTMLElement} host - The card.
 * @returns {string[]} The texts.
 */
function rows(host: HTMLElement): string[] {
  return Array.from(host.querySelectorAll('[data-testid="provider-row"]')).map(
    (element: Element) => {
      const parts: string[] = [];
      const walker: TreeWalker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      for (let node: Node | null = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const value: string = (node.textContent ?? '').trim();
        if (value !== '') parts.push(value);
      }
      return parts.join(' ').replace(/\s+/gu, ' ');
    },
  );
}

describe('SignInProvidersCard', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('draws each provider as linked, not linked or no longer available', async () => {
    const fixture: ComponentFixture<SignInProvidersCard> = await render({ overview: CARD });
    const host: HTMLElement = fixture.nativeElement as HTMLElement;

    expect(host.textContent).toContain('Keep at least one method: password or linked provider.');
    expect(rows(host)).toEqual([
      'Google Linked Unlink',
      'GitHub Linked · @cmartin Unlink',
      'Microsoft Not linked Link',
      'GitLab No longer available Linked · @cmartin Unlink',
    ]);
    expect(
      Array.from(host.querySelectorAll('button')).map((button: Element) =>
        button.getAttribute('aria-label'),
      ),
    ).toEqual(['Unlink Google', 'Unlink GitHub', 'Link Microsoft', 'Unlink GitLab']);
  });

  it('emits the provider of the chosen action', async () => {
    const fixture: ComponentFixture<SignInProvidersCard> = await render({ overview: CARD });
    const linked: Mock = vi.fn();
    const unlinked: Mock = vi.fn();
    fixture.componentInstance.linkRequested.subscribe(linked);
    fixture.componentInstance.unlinkRequested.subscribe(unlinked);
    const host: HTMLElement = fixture.nativeElement as HTMLElement;

    host.querySelector<HTMLButtonElement>('[aria-label="Link Microsoft"]')?.click();
    host.querySelector<HTMLButtonElement>('[aria-label="Unlink GitLab"]')?.click();

    expect(linked).toHaveBeenCalledWith('microsoft');
    expect(unlinked).toHaveBeenCalledWith('gitlab');
  });

  it('disables the other rows while one runs', async () => {
    const fixture: ComponentFixture<SignInProvidersCard> = await render({
      overview: CARD,
      busy: 'unlink',
      busyProvider: 'github',
    });
    const buttons: HTMLButtonElement[] = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    );
    expect(buttons.map((button: HTMLButtonElement) => button.disabled)).toEqual([
      true,
      false,
      true,
      true,
    ]);
  });

  it('tells a failed read from an empty card, and Retry asks for another read', async () => {
    const fixture: ComponentFixture<SignInProvidersCard> = await render({ failed: true });
    const host: HTMLElement = fixture.nativeElement as HTMLElement;
    const retried: Mock = vi.fn();
    fixture.componentInstance.retryRequested.subscribe(retried);

    expect(host.textContent).toContain('The sign-in providers could not be loaded.');
    host.querySelector<HTMLButtonElement>('[data-testid="providers-retry"]')?.click();
    expect(retried).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('overview', { rows: [], hasPassword: true });
    await fixture.whenStable();
    expect(host.textContent).toContain('No sign-in provider is available.');
    expect(host.querySelector('[data-testid="providers-failed"]')).toBeNull();
  });

  it('shows a notice above the rows', async () => {
    const fixture: ComponentFixture<SignInProvidersCard> = await render({
      overview: CARD,
      notice: {
        variant: 'destructive',
        title: 'GitHub could not be linked',
        description: 'This GitHub account is already linked to another Cadenway account.',
      },
    });
    const notice: Element | null = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="providers-notice"]',
    );
    expect(notice?.textContent).toContain('GitHub could not be linked');
    expect(notice?.textContent).toContain(
      'This GitHub account is already linked to another Cadenway account.',
    );
  });
});
