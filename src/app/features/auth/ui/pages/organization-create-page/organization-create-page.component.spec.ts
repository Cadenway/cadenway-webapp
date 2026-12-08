import { signal, type WritableSignal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideCadenwayIcons } from '@cadenway/icons';
import { describe, expect, it, type Mock, vi } from 'vitest';

import type { OrganizationChoice } from '../../../models/organization/organization.interface';

import { AuthFlowStore } from '../../../state/auth-flow/auth-flow.store';
import { OrganizationCreateStore } from '../../../state/organization-create/organization-create.store';
import { OrganizationCreatePage } from './organization-create-page.component';

/**
 * Function render
 *
 * @description
 * Renders the creation page with a faked creation and types a name.
 *
 * @param {unknown} result - What the creation resolves to.
 * @param {string} name - The typed name.
 * @param {boolean} [signOutFailed] - Whether the header's last sign-out failed.
 * @returns {Promise<{ host: HTMLElement; fixture: ComponentFixture<OrganizationCreatePage>; navigate: Mock; create: Mock }>}
 * The page and its fakes.
 */
async function render(
  result: unknown,
  name: string,
  signOutFailed: boolean = false,
): Promise<{
  host: HTMLElement;
  fixture: ComponentFixture<OrganizationCreatePage>;
  navigate: Mock;
  create: Mock;
}> {
  const create: Mock = vi.fn(() => Promise.resolve(result));
  TestBed.configureTestingModule({
    imports: [OrganizationCreatePage],
    providers: [
      provideRouter([]),
      provideCadenwayIcons(),
      {
        provide: AuthFlowStore,
        useValue: {
          account: signal({
            id: 'user-camille',
            name: 'Camille Martin',
            email: 'camille@atelier-nord.fr',
          }),
        },
      },
      {
        provide: OrganizationCreateStore,
        useValue: {
          creating: signal(false),
          signingOut: signal(false),
          signOutFailed: signal(signOutFailed),
          create,
        },
      },
    ],
  });
  const navigate: Mock = vi
    .spyOn(TestBed.inject(Router), 'navigateByUrl')
    .mockResolvedValue(true) as Mock;
  const fixture: ComponentFixture<OrganizationCreatePage> =
    TestBed.createComponent(OrganizationCreatePage);
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement as HTMLElement;
  const input: HTMLInputElement | null = host.querySelector('#org-name');
  if (input === null) throw new Error('Expected the name.');
  input.value = name;
  input.dispatchEvent(new Event('input'));
  await fixture.whenStable();
  return { host, fixture, navigate, create };
}

/**
 * Function opened
 *
 * @description
 * The address of the last navigation, serialized, and its options.
 *
 * @param {Mock} navigate - The navigation spy.
 * @returns {[string, unknown]} The address and the options.
 */
function opened(navigate: Mock): [string, unknown] {
  const call: unknown[] | undefined = navigate.mock.calls.at(-1);
  return [String(call?.[0]), call?.[1]];
}

/**
 * Function submit
 *
 * @description
 * Submits the current step of the creation form.
 *
 * @param {HTMLElement} host - The page.
 * @param {ComponentFixture<OrganizationCreatePage>} fixture - Its fixture.
 * @returns {Promise<void>} Resolves once settled.
 */
async function submit(
  host: HTMLElement,
  fixture: ComponentFixture<OrganizationCreatePage>,
): Promise<void> {
  host.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
  await fixture.whenStable();
}

/**
 * Function openInvitations
 *
 * @description
 * Advances from the organization step to the invitations step.
 *
 * @param {HTMLElement} host - The page.
 * @param {ComponentFixture<OrganizationCreatePage>} fixture - Its fixture.
 * @returns {Promise<void>} Resolves when the invitation fields are shown.
 */
async function openInvitations(
  host: HTMLElement,
  fixture: ComponentFixture<OrganizationCreatePage>,
): Promise<void> {
  await submit(host, fixture);
  expect(host.querySelector('h2')?.textContent.trim()).toBe('Team');
  await submit(host, fixture);
  expect(host.querySelector('h2')?.textContent.trim()).toBe('Invitations');
}

/**
 * Function typeInvite
 *
 * @description
 * Enters an address in the invitation field.
 *
 * @param {HTMLElement} host - The page.
 * @param {ComponentFixture<OrganizationCreatePage>} fixture - Its fixture.
 * @param {string} address - The typed address.
 * @returns {Promise<HTMLInputElement>} The invitation input after its validation settles.
 */
async function typeInvite(
  host: HTMLElement,
  fixture: ComponentFixture<OrganizationCreatePage>,
  address: string,
): Promise<HTMLInputElement> {
  const input: HTMLInputElement | null = host.querySelector('#org-invite');
  if (input === null) throw new Error('Expected the invitation field.');
  input.value = address;
  input.dispatchEvent(new Event('input'));
  await fixture.whenStable();
  return input;
}

describe('OrganizationCreatePage', () => {
  it('shows a failed sign-out of the header above the steps', async () => {
    const { host }: Awaited<ReturnType<typeof render>> = await render({ ok: true }, '', true);

    expect(host.querySelector('[role="alert"]')?.textContent.trim()).toBe(
      'The session could not be closed. Try again.',
    );
  });

  it('offers the four team sizes of the mockup on the team step', async () => {
    const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
      { ok: true },
      'Studio Nord',
    );

    await submit(host, fixture);

    const group: Element | null = host.querySelector('[role="radiogroup"]');
    expect(group?.querySelectorAll('[role="radio"]')).toHaveLength(4);
    expect(group?.textContent.replace(/\s+/gu, ' ').trim()).toBe(
      '1–5 pplSmall team6–20 pplTeam21–100 pplSeveral teams100+ pplCompany',
    );
  });

  it('previews the address and opens the new workspace', async () => {
    const { host, fixture, navigate, create }: Awaited<ReturnType<typeof render>> = await render(
      { ok: true, destination: '/studio-nord', logoFailed: false },
      'Studio N\u00f6rd',
    );

    expect(host.querySelector<HTMLInputElement>('#org-slug')?.value).toBe('studio-nord');
    await openInvitations(host, fixture);
    expect(create).not.toHaveBeenCalled();
    await submit(host, fixture);

    expect(create).toHaveBeenCalledWith({
      name: 'Studio N\u00f6rd',
      teamSize: '6-20',
      primaryUse: 'product-engineering',
      inviteEmails: [],
      logo: null,
    });
    expect(opened(navigate)).toEqual(['/studio-nord', { replaceUrl: true }]);
  });

  it('adds the notice of a logo that could not be uploaded to the address it opens', async () => {
    for (const [destination, address] of [
      ['/studio-nord?onboarding=start', '/studio-nord?onboarding=start&notice=logo-upload-failed'],
      ['/studio-nord', '/studio-nord?notice=logo-upload-failed'],
      ['/organizations', '/organizations'],
    ] as const) {
      TestBed.resetTestingModule();
      const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(
        { ok: true, destination, logoFailed: true },
        'Studio Nord',
      );

      await openInvitations(host, fixture);
      await submit(host, fixture);

      expect(opened(navigate)).toEqual([address, { replaceUrl: true }]);
    }
  });

  it('marks the empty logo with the draft initials and sizes a chosen logo', async () => {
    const createObjectURL: Mock = vi.fn(() => 'blob:logo');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
      { ok: true },
      'Studio Nord',
    );

    expect(host.textContent).toContain('SN');
    expect(host.querySelector('#org-invite')).toBeNull();
    const input: HTMLInputElement | null = host.querySelector('#org-logo');
    if (input === null) throw new Error('Expected the logo input.');
    for (const [size, caption] of [
      [2048, 'logo.png · 2 KB'],
      [1_572_864, 'logo.png · 1.5 MB'],
    ] as const) {
      const file: File = new File([new Uint8Array(size)], 'logo.png', { type: 'image/png' });
      Object.defineProperty(input, 'files', { configurable: true, value: [file] });
      input.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      expect(host.querySelector('#org-logo-help')?.textContent.trim()).toBe(caption);
    }
    vi.unstubAllGlobals();
  });

  it('refuses a name without an address before sending', async () => {
    const { host, fixture, create }: Awaited<ReturnType<typeof render>> = await render(
      { ok: true },
      '***',
    );

    expect(host.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(false);
    await submit(host, fixture);

    expect(host.querySelector('h2')?.textContent.trim()).toBe('Organization');
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      'This name gives no valid address:',
    );
    expect(document.activeElement?.id).toBe('org-name');
    expect(create).not.toHaveBeenCalled();
  });

  it('rejects a blank or overlong trimmed name before continuing', async () => {
    for (const [name, message] of [
      ['   ', 'Enter the name of the organization.'],
      ['a'.repeat(121), 'Use 120 characters at most.'],
    ] as const) {
      TestBed.resetTestingModule();
      const { host, fixture, create }: Awaited<ReturnType<typeof render>> = await render(
        { ok: true },
        name,
      );

      await submit(host, fixture);

      expect(host.querySelector('h2')?.textContent.trim()).toBe('Organization');
      expect(host.querySelector('[role="alert"]')?.textContent).toContain(message);
      expect(document.activeElement?.id).toBe('org-name');
      expect(create).not.toHaveBeenCalled();
    }
  });

  it('accepts a name at the limit after trimming surrounding whitespace', async () => {
    const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
      { ok: true },
      ` ${'a'.repeat(120)} `,
    );

    await submit(host, fixture);

    expect(host.querySelector('h2')?.textContent.trim()).toBe('Team');
  });

  it('shows a reserved or taken address on the name', async () => {
    for (const [code, message] of [
      ['organization.slug-reserved', 'This address is reserved: choose another name.'],
      ['organization.slug-taken', 'This address is already used: choose another name.'],
      [
        'organization.slug-invalid',
        'This name gives no valid address: use at least 2 letters or digits.',
      ],
    ] as const) {
      TestBed.resetTestingModule();
      const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(
        {
          ok: false,
          problem: { status: 422, code, remainingAttempts: null },
          created: null,
          outcomeUnknown: false,
        },
        'Settings',
      );
      await openInvitations(host, fixture);
      await submit(host, fixture);

      expect(host.querySelector('h2')?.textContent.trim()).toBe('Organization');
      expect(host.querySelector('[role="alert"]')?.textContent).toContain(message);
      expect(navigate).not.toHaveBeenCalled();
    }
  });

  it('keeps the created organization for the account and opens the chooser with it and its unsaved logo flag when the session could not move', async () => {
    const studioNord: OrganizationChoice = {
      id: 'org-studio',
      name: 'Studio Nord',
      slug: 'studio-nord',
      role: 'owner',
      memberCount: 1,
      plan: 'free',
      deletion: null,
    };
    vi.stubGlobal(
      'URL',
      Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:logo'), revokeObjectURL: vi.fn() }),
    );
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 8, 9, 0), toFake: ['Date'] });
    for (const withLogo of [false, true]) {
      TestBed.resetTestingModule();
      sessionStorage.clear();
      const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(
        {
          ok: false,
          problem: { status: 404, code: 'organization.not-found', remainingAttempts: null },
          created: studioNord,
          outcomeUnknown: false,
        },
        'Studio Nord',
      );
      if (withLogo) {
        const input: HTMLInputElement | null = host.querySelector('#org-logo');
        if (input === null) throw new Error('Expected the logo input.');
        const file: File = new File([new Uint8Array(2048)], 'logo.png', { type: 'image/png' });
        Object.defineProperty(input, 'files', { configurable: true, value: [file] });
        input.dispatchEvent(new Event('change'));
        await fixture.whenStable();
      }
      await openInvitations(host, fixture);
      await submit(host, fixture);

      expect(navigate, withLogo ? 'with a logo' : 'without a logo').toHaveBeenCalledWith(
        '/organizations',
        {
          replaceUrl: true,
          state: { createdOrganization: studioNord, createdLogoLost: withLogo },
        },
      );
      expect(JSON.parse(sessionStorage.getItem('cadenway-created-organization') ?? 'null')).toEqual(
        {
          accountId: 'user-camille',
          createdAt: Date.UTC(2026, 11, 8, 9, 0),
          organization: {
            id: 'org-studio',
            name: 'Studio Nord',
            slug: 'studio-nord',
            role: 'owner',
            memberCount: 1,
            plan: 'free',
          },
        },
      );
      expect(JSON.parse(sessionStorage.getItem('cadenway-created-logo-lost') ?? 'null')).toEqual(
        withLogo
          ? {
              accountId: 'user-camille',
              createdAt: Date.UTC(2026, 11, 8, 9, 0),
              organizationId: 'org-studio',
              name: 'Studio Nord',
            }
          : null,
      );
    }
    sessionStorage.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('opens the chooser, without an error, when the creation outcome is unknown', async () => {
    const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(
      {
        ok: false,
        problem: { status: 0, code: 'auth.write-outcome-unknown', remainingAttempts: null },
        created: null,
        outcomeUnknown: true,
      },
      'Studio Nord',
    );
    await openInvitations(host, fixture);
    await submit(host, fixture);

    expect(navigate).toHaveBeenCalledWith('/organizations', { replaceUrl: true });
  });

  it('disables My organizations while the creation request or the sign-out runs', async () => {
    const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
      { ok: true, destination: '/studio-nord', logoFailed: false },
      'Studio Nord',
    );
    const back: HTMLAnchorElement | null = host.querySelector('[data-testid="creation-back"]');
    expect(back?.getAttribute('aria-disabled')).toBeNull();

    (
      TestBed.inject(OrganizationCreateStore) as unknown as { creating: WritableSignal<boolean> }
    ).creating.set(true);
    await fixture.whenStable();
    expect(back?.getAttribute('aria-disabled')).toBe('true');
    expect(back?.getAttribute('tabindex')).toBe('-1');

    const creation: { creating: WritableSignal<boolean>; signingOut: WritableSignal<boolean> } =
      TestBed.inject(OrganizationCreateStore) as unknown as {
        creating: WritableSignal<boolean>;
        signingOut: WritableSignal<boolean>;
      };
    creation.creating.set(false);
    creation.signingOut.set(true);
    await fixture.whenStable();
    expect(back?.getAttribute('aria-disabled')).toBe('true');

    creation.signingOut.set(false);
    await fixture.whenStable();
    expect(back?.getAttribute('aria-disabled')).toBeNull();
  });

  it('adds and removes invitations and completes a domain from the current list', async () => {
    const { host, fixture, create }: Awaited<ReturnType<typeof render>> = await render(
      { ok: true, destination: '/studio-nord', logoFailed: false },
      'Studio Nord',
    );
    await openInvitations(host, fixture);

    const input: HTMLInputElement = await typeInvite(host, fixture, ' lead@example.com ');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    await fixture.whenStable();
    const lead: HTMLButtonElement | null = host.querySelector(
      'button[aria-label*="lead@example.com"]',
    );
    expect(lead?.closest('li')?.textContent).toContain('Member');
    expect(lead?.closest('ul')?.getAttribute('aria-label')).toBe('Addresses to invite');

    await typeInvite(host, fixture, 'LEAD@EXAMPLE.COM');
    const add: HTMLButtonElement | undefined = Array.from(host.querySelectorAll('button')).find(
      (button: HTMLButtonElement): boolean => button.textContent.trim() === 'Add',
    );
    if (add === undefined) throw new Error('Expected the Add button.');
    add.click();
    await fixture.whenStable();
    expect(host.querySelectorAll('button[aria-label*="lead@example.com" i]')).toHaveLength(1);

    await typeInvite(host, fixture, 'team@');
    const suggestion: HTMLButtonElement | undefined = Array.from(
      host.querySelectorAll('button'),
    ).find((button: HTMLButtonElement): boolean => button.textContent.includes('team@example.com'));
    if (suggestion === undefined) throw new Error('Expected the suggested address.');
    suggestion.click();
    await fixture.whenStable();
    expect(input.value).toBe('team@example.com');

    lead?.click();
    await fixture.whenStable();
    expect(host.querySelector('button[aria-label*="lead@example.com"]')).toBeNull();
    expect(create).not.toHaveBeenCalled();
    await submit(host, fixture);
    expect(create).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ inviteEmails: ['team@example.com'] }),
    );
  });

  it('blocks an invalid draft and keeps the invitations step on a server limit', async () => {
    const { host, fixture, navigate, create }: Awaited<ReturnType<typeof render>> = await render(
      {
        ok: false,
        problem: { status: 429, code: 'invitation.daily-limit-reached', remainingAttempts: null },
        created: null,
        outcomeUnknown: false,
      },
      'Studio Nord',
    );
    await openInvitations(host, fixture);

    await typeInvite(host, fixture, 'colleague@');
    await submit(host, fixture);
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    expect(create).not.toHaveBeenCalled();

    await typeInvite(host, fixture, 'colleague@example.com');
    await submit(host, fixture);
    expect(host.querySelector('h2')?.textContent.trim()).toBe('Invitations');
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Too many invitations');
    expect(navigate).not.toHaveBeenCalled();
  });
});
