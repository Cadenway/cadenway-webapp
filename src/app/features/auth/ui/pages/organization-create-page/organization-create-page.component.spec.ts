import { signal, type WritableSignal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter, Router, type UrlTree } from '@angular/router';
import { provideCadenwayIcons } from '@cadenway/icons';
import { describe, expect, it, type Mock, vi } from 'vitest';

import type { OrganizationChoice } from '../../../models/organization/organization.interface';

import { AuthStorageService } from '../../../services/auth-storage/auth-storage.service';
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
 * @param {Record<string, unknown>} [store] - Other members of the faked store.
 * @returns {Promise<{ host: HTMLElement; fixture: ComponentFixture<OrganizationCreatePage>; navigate: Mock; create: Mock }>}
 * The page and its fakes.
 */
async function render(
  result: unknown,
  name: string,
  signOutFailed: boolean = false,
  store: Record<string, unknown> = {},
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
          sending: signal(false),
          pause: signal(null),
          held: signal(false),
          signingOut: signal(false),
          signOutFailed: signal(signOutFailed),
          pendingBody: (): null => null,
          resume: vi.fn(() => Promise.resolve(null)),
          create,
          ...store,
        },
      },
    ],
  });
  const router: Router = TestBed.inject(Router);
  let current: string = '/';
  const navigate: Mock = vi
    .spyOn(router, 'navigateByUrl')
    .mockImplementation((url: string | UrlTree): Promise<boolean> => {
      current = typeof url === 'string' ? url : router.serializeUrl(url);
      return Promise.resolve(true);
    }) as Mock;
  vi.spyOn(router, 'url', 'get').mockImplementation((): string => current);
  const fixture: ComponentFixture<OrganizationCreatePage> =
    TestBed.createComponent(OrganizationCreatePage);
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement as HTMLElement;
  const input: HTMLInputElement | null = host.querySelector('#org-name');
  if (input !== null) {
    input.value = name;
    input.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  } else if (name !== '') {
    throw new Error('Expected the name.');
  }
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
    const { host }: Awaited<ReturnType<typeof render>> = await render(
      { kind: 'stopped' },
      '',
      true,
    );

    expect(host.querySelector('[role="alert"]')?.textContent.trim()).toBe(
      'The session could not be closed. Try again.',
    );
  });

  it('offers the four team sizes of the mockup on the team step', async () => {
    const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
      { kind: 'stopped' },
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
      {
        kind: 'opened',
        destination: '/studio-nord',
        logoFailed: false,
        accountId: 'user-camille',
        unresolved: null,
      },
      'Studio N\u00f6rd',
    );

    expect(host.querySelector<HTMLInputElement>('#org-slug')?.value).toBe('studio-nord');
    await openInvitations(host, fixture);
    expect(create).not.toHaveBeenCalled();
    await submit(host, fixture);

    expect(create).toHaveBeenCalledWith(
      {
        name: 'Studio N\u00f6rd',
        teamSize: '6-20',
        primaryUse: 'product-engineering',
        inviteEmails: [],
        logo: null,
      },
      { accountId: 'user-camille', outcomeKeys: [] },
    );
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
        {
          kind: 'opened',
          destination,
          logoFailed: true,
          accountId: 'user-camille',
          unresolved: null,
        },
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
      { kind: 'stopped' },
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
      { kind: 'stopped' },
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
        { kind: 'stopped' },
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
      { kind: 'stopped' },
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
        { kind: 'refused', problem: { status: 422, code, remainingAttempts: null } },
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
          kind: 'created-not-opened',
          created: studioNord,
          accountId: 'user-camille',
          logoLost: withLogo,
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
          state: {
            createdOrganization: studioNord,
            createdAccountId: 'user-camille',
            createdLogoLost: withLogo,
          },
        },
      );
      expect(
        JSON.parse(sessionStorage.getItem('cadenway-created-organization:user-camille') ?? 'null'),
      ).toEqual({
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
      });
      expect(
        JSON.parse(sessionStorage.getItem('cadenway-created-logo-lost:user-camille') ?? 'null'),
      ).toEqual(
        withLogo
          ? [
              {
                accountId: 'user-camille',
                createdAt: Date.UTC(2026, 11, 8, 9, 0),
                organizationId: 'org-studio',
                name: 'Studio Nord',
              },
            ]
          : null,
      );
    }
    sessionStorage.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('disables My organizations while the creation request or the sign-out runs', async () => {
    const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
      {
        kind: 'opened',
        destination: '/studio-nord',
        logoFailed: false,
        accountId: 'user-camille',
        unresolved: null,
      },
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
      {
        kind: 'opened',
        destination: '/studio-nord',
        logoFailed: false,
        accountId: 'user-camille',
        unresolved: null,
      },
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
      { accountId: 'user-camille', outcomeKeys: [] },
    );
  });

  it('blocks an invalid draft and keeps the invitations step on a server limit', async () => {
    const { host, fixture, navigate, create }: Awaited<ReturnType<typeof render>> = await render(
      {
        kind: 'refused',
        problem: { status: 429, code: 'invitation.daily-limit-reached', remainingAttempts: null },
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

  it('says why a creation waits to be sent again, and how to finish it after the session ended', async () => {
    const pause: WritableSignal<string | null> = signal('retrying');
    const { host, fixture }: Awaited<ReturnType<typeof render>> = await render(
      { kind: 'stopped' },
      'Studio Nord',
      false,
      { pause },
    );

    expect(host.querySelector('[data-testid="creation-retrying"]')?.textContent).toContain(
      'The connection was interrupted: the creation is being sent again. Your organization will not be created twice.',
    );

    pause.set('sign-in');
    await fixture.whenStable();
    const waiting: Element | null = host.querySelector('[data-testid="creation-sign-in"]');
    expect(waiting?.textContent).toContain(
      'Your session has ended. Sign in again with the same account to finish creating the organization.',
    );
    expect(
      Array.from(waiting?.querySelectorAll('a') ?? [])
        .find((link: HTMLAnchorElement) => link.textContent.trim() === 'Sign in again')
        ?.getAttribute('href'),
    ).toBe('/login?next=%2Forganizations%2Fnew');
  });

  it('says that a creation is on hold while another account is signed in', async () => {
    const { host }: Awaited<ReturnType<typeof render>> = await render(
      { kind: 'stopped' },
      'Studio Nord',
      false,
      { held: signal(true) },
    );

    expect(host.querySelector('[data-testid="creation-held"]')?.textContent).toContain(
      'Another account is signed in: the creation started with the previous account is on hold until it signs in again.',
    );
  });

  it('shows the refusals of the key above the form', async () => {
    for (const [code, message] of [
      [
        'idempotency.key-expired',
        'The date or time of this device seems wrong. Correct it, then create the organization again.',
      ],
      [
        'organization.keyed-creation-limit-reached',
        'Too many organizations were created recently. Try again later.',
      ],
      ['user.not-synchronized', 'The action is unavailable. Try again in a moment.'],
    ] as const) {
      TestBed.resetTestingModule();
      const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(
        { kind: 'refused', problem: { status: 422, code, remainingAttempts: null } },
        'Studio Nord',
      );
      await openInvitations(host, fixture);
      await submit(host, fixture);

      expect(host.querySelector('cw-alert[role="alert"]')?.textContent).toContain(message);
      expect(navigate).not.toHaveBeenCalled();
    }
  });

  it('says that nothing was sent when the tab storage cannot keep the creation', async () => {
    const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(
      { kind: 'unsaved' },
      'Studio Nord',
    );
    await openInvitations(host, fixture);
    await submit(host, fixture);

    expect(host.querySelector('cw-alert[role="alert"]')?.textContent).toContain(
      'This browser does not let Cadenway keep the creation in this tab, so it was not sent.',
    );
    expect(navigate).not.toHaveBeenCalled();
  });

  it('keeps an organization created for another account for that account, showing it to nobody else', async () => {
    vi.useFakeTimers({ now: Date.UTC(2026, 11, 8, 9, 0), toFake: ['Date'] });
    sessionStorage.clear();
    const studioNord: OrganizationChoice = {
      id: 'org-studio',
      name: 'Studio Nord',
      slug: 'studio-nord',
      role: 'owner',
      memberCount: 1,
      plan: 'free',
      deletion: null,
    };
    const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(
      { kind: 'other-account', created: studioNord, accountId: 'user-camille', logoLost: false },
      'Studio Nord',
    );
    await openInvitations(host, fixture);
    await submit(host, fixture);

    expect(navigate).toHaveBeenCalledWith('/organizations', { replaceUrl: true });
    expect(
      JSON.parse(sessionStorage.getItem('cadenway-created-organization:user-camille') ?? 'null'),
    ).toMatchObject({ accountId: 'user-camille', organization: { id: 'org-studio' } });
    expect(sessionStorage.getItem('cadenway-created-logo-lost:user-camille')).toBeNull();
    vi.useRealTimers();
    sessionStorage.clear();
  });

  it('opens the organizations with a notice, bound to the account, when the outcome is not known', async () => {
    for (const outcome of ['key-reused', 'unknown'] as const) {
      TestBed.resetTestingModule();
      const unresolved: Record<string, string> = {
        accountId: 'user-camille',
        name: 'Studio Nord',
        outcome,
      };
      const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(
        { kind: 'uncertain', unresolved },
        'Studio Nord',
      );
      await openInvitations(host, fixture);
      await submit(host, fixture);

      expect(navigate).toHaveBeenCalledWith('/organizations', {
        replaceUrl: true,
        state: { creationOutcome: unresolved },
      });
    }
  });

  it('opens the organizations with the duplicate notice once a resend created it without honouring its key', async () => {
    const unresolved: Record<string, string> = {
      accountId: 'user-camille',
      name: 'Studio Nord',
      outcome: 'duplicate',
    };
    const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(
      {
        kind: 'opened',
        destination: '/organizations',
        logoFailed: false,
        accountId: 'user-camille',
        unresolved,
      },
      'Studio Nord',
    );
    await openInvitations(host, fixture);
    await submit(host, fixture);

    expect(navigate).toHaveBeenCalledWith('/organizations', {
      replaceUrl: true,
      state: { creationOutcome: unresolved },
    });
  });

  it('shows a creation the tab keeps pending on the last step and resumes it', async () => {
    const resume: Mock = vi.fn(() =>
      Promise.resolve({
        kind: 'opened',
        destination: '/atelier-nord',
        logoFailed: false,
        accountId: 'user-camille',
        unresolved: null,
      }),
    );
    const { host, navigate, create }: Awaited<ReturnType<typeof render>> = await render(
      { kind: 'stopped' },
      '',
      false,
      {
        pendingBody: (accountId: string | null) =>
          accountId === 'user-camille'
            ? {
                name: 'Atelier Nord',
                teamSize: '21-100',
                primaryUse: 'other',
                inviteEmails: ['ines.robert@ateliernord.fr'],
              }
            : null,
        resume,
      },
    );

    expect(host.querySelector('h2')?.textContent.trim()).toBe('Invitations');
    expect(host.textContent).toContain('ines.robert@ateliernord.fr');
    expect(resume).toHaveBeenCalledOnce();
    expect(create).not.toHaveBeenCalled();
    expect(opened(navigate)[0]).toBe('/atelier-nord');
  });

  it('shows and resumes the pending creation a submission finds, instead of the draft, when the account was not known', async () => {
    const resume: Mock = vi.fn(() =>
      Promise.resolve({
        kind: 'opened',
        destination: '/atelier-nord',
        logoFailed: false,
        accountId: 'user-camille',
        unresolved: null,
      }),
    );
    const { host, fixture, navigate, create }: Awaited<ReturnType<typeof render>> = await render(
      {
        kind: 'pending',
        body: {
          name: 'Atelier Nord',
          teamSize: '21-100',
          primaryUse: 'other',
          inviteEmails: ['ines.robert@ateliernord.fr'],
        },
      },
      'Studio Nord',
      false,
      { resume },
    );
    await openInvitations(host, fixture);
    await submit(host, fixture);
    await fixture.whenStable();

    expect(create).toHaveBeenCalledOnce();
    expect(host.querySelector('h2')?.textContent.trim()).toBe('Invitations');
    expect(host.textContent).toContain('ines.robert@ateliernord.fr');
    expect(resume).toHaveBeenCalledOnce();
    expect(opened(navigate)[0]).toBe('/atelier-nord');
  });

  it('opens the chooser, which offers it, after a reload once the organization was created but not opened', async () => {
    sessionStorage.setItem(
      'cadenway-created-organization:user-camille',
      JSON.stringify({
        accountId: 'user-camille',
        createdAt: Date.now(),
        organization: {
          id: 'org-atelier-nord',
          name: 'Atelier Nord',
          slug: 'atelier-nord',
          role: 'owner',
          memberCount: 1,
          plan: 'free',
        },
      }),
    );
    const resume: Mock = vi.fn();
    const { navigate, create }: Awaited<ReturnType<typeof render>> = await render(
      { kind: 'stopped' },
      '',
      false,
      {
        pendingBody: () => ({ name: 'Atelier Nord', teamSize: '6-20', primaryUse: 'other' }),
        resume,
      },
    );

    expect(navigate).toHaveBeenCalledWith('/organizations', { replaceUrl: true });
    expect(resume).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    sessionStorage.clear();
  });

  it('warns, with a link to the chooser, of a creation of the signed-in account whose outcome stays unresolved, never of another account', async () => {
    sessionStorage.setItem(
      'cadenway-creation-outcomes',
      JSON.stringify([
        {
          key: 'key-camille',
          accountId: 'user-camille',
          createdAt: Date.now(),
          name: 'Atelier Nord',
          outcome: 'unknown',
        },
        {
          key: 'key-noah',
          accountId: 'user-noah',
          createdAt: Date.now(),
          name: 'Studio Noah',
          outcome: 'unknown',
        },
      ]),
    );
    const { host }: Awaited<ReturnType<typeof render>> = await render({ kind: 'stopped' }, '');

    const notices: Element[] = [...host.querySelectorAll('[data-testid="creation-unresolved"]')];
    expect(notices).toHaveLength(1);
    const notice: Element | undefined = notices.at(0);
    expect(notice?.textContent).toContain(
      'An earlier attempt to create Atelier Nord may already have created it. Check your organizations before creating it again.',
    );
    expect(notice?.querySelector('a')?.getAttribute('href')).toBe('/organizations');
    expect(notice?.querySelector('a')?.textContent).toContain('Check my organizations');
    sessionStorage.clear();
  });

  it('forgets the recovery of the created organization once it opened, and keeps its lost logo for the chooser', async () => {
    sessionStorage.setItem('cadenway-created-organization:user-camille', '{}');
    sessionStorage.setItem('cadenway-created-logo-lost:user-camille', '{}');
    const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(
      {
        kind: 'opened',
        destination: '/studio-nord?onboarding=start',
        logoFailed: false,
        accountId: 'user-camille',
        unresolved: null,
      },
      'Studio Nord',
    );
    const kept: (string | null)[] = [];
    navigate.mockImplementation(() => {
      kept.push(sessionStorage.getItem('cadenway-created-organization:user-camille'));
      return Promise.resolve(true);
    });
    vi.spyOn(TestBed.inject(Router), 'url', 'get').mockReturnValue('/studio-nord?onboarding=start');
    await openInvitations(host, fixture);
    await submit(host, fixture);

    expect(kept).toEqual(['{}']);
    expect(sessionStorage.getItem('cadenway-created-organization:user-camille')).toBeNull();
    expect(sessionStorage.getItem('cadenway-created-logo-lost:user-camille')).toBe('{}');
  });

  it('opens the chooser when the confirmed account keeps an organization created but not opened', async () => {
    const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(
      { kind: 'recovery', accountId: 'user-hugo', created: true, outcomes: [] },
      'Studio Nord',
    );
    await openInvitations(host, fixture);
    await submit(host, fixture);

    expect(opened(navigate)).toEqual(['/organizations', { replaceUrl: true }]);
  });

  it('warns above the form about the unresolved creations of the confirmed account, then submits them as seen', async () => {
    const create: Mock = vi
      .fn()
      .mockResolvedValueOnce({
        kind: 'recovery',
        accountId: 'user-hugo',
        created: false,
        outcomes: [
          { key: 'key-hugo', accountId: 'user-hugo', name: 'Studio Hugo', outcome: 'unknown' },
        ],
      })
      .mockResolvedValue({ kind: 'stopped' });
    const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(
      null,
      'Studio Nord',
      false,
      { create },
    );
    expect(host.querySelector('[data-testid="creation-unresolved"]')).toBeNull();
    await openInvitations(host, fixture);
    await submit(host, fixture);

    expect(host.querySelector('[data-testid="creation-unresolved"]')?.textContent).toContain(
      'An earlier attempt to create Studio Hugo may already have created it.',
    );
    expect(navigate).not.toHaveBeenCalled();
    await submit(host, fixture);
    expect(create).toHaveBeenLastCalledWith(expect.anything(), {
      accountId: 'user-hugo',
      outcomeKeys: ['key-hugo'],
    });
  });

  it('forgets the pending entry kept for an unrecorded organization only once the navigation happened', async () => {
    for (const navigated of [false, true]) {
      TestBed.resetTestingModule();
      sessionStorage.setItem(
        'cadenway-organization-creations',
        JSON.stringify([{ key: 'key-unrecorded' }]),
      );
      const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(
        {
          kind: 'opened',
          destination: '/studio-nord?onboarding=start',
          logoFailed: false,
          accountId: 'user-camille',
          unresolved: null,
          pendingKey: 'key-unrecorded',
        },
        'Studio Nord',
      );
      const forget: Mock = vi.spyOn(
        TestBed.inject(AuthStorageService),
        'forgetPendingCreation',
      ) as Mock;
      navigate.mockResolvedValue(navigated);
      vi.spyOn(TestBed.inject(Router), 'url', 'get').mockReturnValue(
        navigated ? '/studio-nord?onboarding=start' : '/organizations/new',
      );
      await openInvitations(host, fixture);
      await submit(host, fixture);

      expect(navigate, String(navigated)).toHaveBeenCalledOnce();
      if (navigated) expect(forget).toHaveBeenCalledExactlyOnceWith('key-unrecorded');
      else expect(forget).not.toHaveBeenCalled();
      sessionStorage.clear();
    }
  });

  it('keeps the recovery and the pending entry when a guard redirects the workspace navigation elsewhere', async () => {
    sessionStorage.setItem('cadenway-created-organization:user-camille', '{}');
    const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(
      {
        kind: 'opened',
        destination: '/studio-nord?onboarding=start',
        logoFailed: false,
        accountId: 'user-camille',
        unresolved: null,
        pendingKey: 'key-unrecorded',
      },
      'Studio Nord',
    );
    const forget: Mock = vi.spyOn(
      TestBed.inject(AuthStorageService),
      'forgetPendingCreation',
    ) as Mock;
    navigate.mockResolvedValue(true);
    vi.spyOn(TestBed.inject(Router), 'url', 'get').mockReturnValue('/organizations');
    await openInvitations(host, fixture);
    await submit(host, fixture);

    expect(navigate).toHaveBeenCalledOnce();
    expect(forget).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('cadenway-created-organization:user-camille')).toBe('{}');
    sessionStorage.clear();
  });

  it('keeps the recovery of the created organization when the workspace navigation does not happen', async () => {
    sessionStorage.setItem('cadenway-created-organization:user-camille', '{}');
    const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(
      {
        kind: 'opened',
        destination: '/studio-nord?onboarding=start',
        logoFailed: false,
        accountId: 'user-camille',
        unresolved: null,
      },
      'Studio Nord',
    );
    navigate.mockResolvedValue(false);
    await openInvitations(host, fixture);
    await submit(host, fixture);

    expect(navigate).toHaveBeenCalledOnce();
    expect(sessionStorage.getItem('cadenway-created-organization:user-camille')).toBe('{}');
    sessionStorage.clear();
  });

  it('opens nothing and keeps the recovery of the created organization when the page is left before the switch ends', async () => {
    sessionStorage.setItem('cadenway-created-organization:user-camille', '{}');
    let answer: (result: unknown) => void = (): void => undefined;
    const { host, fixture, navigate }: Awaited<ReturnType<typeof render>> = await render(
      null,
      'Studio Nord',
      false,
      {
        create: vi.fn(
          () =>
            new Promise<unknown>((resolve: (result: unknown) => void) => {
              answer = resolve;
            }),
        ),
      },
    );
    await openInvitations(host, fixture);
    host.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.destroy();
    answer({
      kind: 'opened',
      destination: '/studio-nord?onboarding=start',
      logoFailed: false,
      accountId: 'user-camille',
      unresolved: null,
    });
    await new Promise<void>((resolve: () => void) => {
      setTimeout(resolve);
    });

    expect(navigate).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('cadenway-created-organization:user-camille')).toBe('{}');
    sessionStorage.clear();
  });

  it('shows a refusal of a resumed creation on the name', async () => {
    const { host }: Awaited<ReturnType<typeof render>> = await render(
      { kind: 'stopped' },
      'Atelier Nord',
      false,
      {
        pendingBody: () => ({ name: 'Atelier Nord', teamSize: '6-20', primaryUse: 'other' }),
        resume: () =>
          Promise.resolve({
            kind: 'refused',
            problem: { status: 409, code: 'organization.slug-taken', remainingAttempts: null },
          }),
      },
    );

    expect(host.querySelector('h2')?.textContent.trim()).toBe('Organization');
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      'This address is already used: choose another name.',
    );
  });
});
