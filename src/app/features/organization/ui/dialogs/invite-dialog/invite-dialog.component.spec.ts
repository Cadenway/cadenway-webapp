import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { afterEach, describe, expect, it, type Mock, vi } from 'vitest';

import { InviteDialog, type InviteRequest, parseAddresses } from './invite-dialog.component';

/**
 * Function find
 *
 * @description
 * Finds an element by `data-testid` in the overlays.
 *
 * @param {string} id - The test id.
 * @returns {HTMLElement | null} The element.
 */
function find(id: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
}

/**
 * Function text
 *
 * @description
 * The trimmed, single-spaced text of an element.
 *
 * @param {HTMLElement | null} element - The element.
 * @returns {string} Its text.
 */
function text(element: HTMLElement | null): string {
  return (element?.textContent ?? '').replace(/\s+/gu, ' ').trim();
}

/**
 * Function addresses
 *
 * @description
 * A list of distinct addresses of Atelier Nord.
 *
 * @param {number} count - How many.
 * @returns {string} The addresses, comma-separated.
 */
function addresses(count: number): string {
  return Array.from(
    { length: count },
    (_value: unknown, index: number) => `p${String(index)}@ateliernord.fr`,
  ).join(', ');
}

/**
 * Function open
 *
 * @description
 * Opens the dialog with the seats of the Team plan.
 *
 * @param {number | null} seatsFree - Free seats; null when unknown.
 * @returns {Promise<[ComponentFixture<InviteDialog>, Mock]>} The dialog and its submit listener.
 */
async function open(seatsFree: number | null): Promise<[ComponentFixture<InviteDialog>, Mock]> {
  TestBed.configureTestingModule({ imports: [InviteDialog], providers: [provideCadenwayIcons()] });
  const fixture: ComponentFixture<InviteDialog> = TestBed.createComponent(InviteDialog);
  const submitted: Mock = vi.fn();
  fixture.componentInstance.submitted.subscribe((request: InviteRequest) => {
    submitted(request);
  });
  fixture.componentRef.setInput('seatsFree', seatsFree);
  fixture.componentRef.setInput('planName', 'Team');
  fixture.componentRef.setInput('open', true);
  await fixture.whenStable();
  return [fixture, submitted];
}

/**
 * Function type
 *
 * @description
 * Types addresses in the field.
 *
 * @param {ComponentFixture<InviteDialog>} fixture - The dialog.
 * @param {string} value - What is typed.
 * @returns {Promise<void>} Resolves once rendered.
 */
async function type(fixture: ComponentFixture<InviteDialog>, value: string): Promise<void> {
  const field: HTMLInputElement = find('invite-emails') as HTMLInputElement;
  field.value = value;
  field.dispatchEvent(new Event('input'));
  await fixture.whenStable();
}

/**
 * Function submit
 *
 * @description
 * Presses `Invite`.
 *
 * @param {ComponentFixture<InviteDialog>} fixture - The dialog.
 * @returns {Promise<void>} Resolves once rendered.
 */
async function submit(fixture: ComponentFixture<InviteDialog>): Promise<void> {
  find('invite-submit')?.click();
  await fixture.whenStable();
  await fixture.whenStable();
}

/**
 * Function pickGuest
 *
 * @description
 * Picks `Guest` in the `Role` select.
 *
 * @param {ComponentFixture<InviteDialog>} fixture - The dialog.
 * @returns {Promise<void>} Resolves once rendered.
 */
async function pickGuest(fixture: ComponentFixture<InviteDialog>): Promise<void> {
  find('invite-role')?.querySelector<HTMLElement>('[role="combobox"], button')?.click();
  await fixture.whenStable();
  const option: HTMLElement | undefined = [
    ...document.querySelectorAll<HTMLElement>('[role="option"]'),
  ].find((item: HTMLElement) => item.textContent.includes('Guest'));
  option?.click();
  await fixture.whenStable();
}

describe('parseAddresses', () => {
  it('splits on spaces, commas, semicolons and line breaks and keeps each address once', () => {
    expect(
      parseAddresses(
        'marc.roux@ateliernord.fr, lucie@example.com;\nMARC.ROUX@ateliernord.fr  zoe@a.io',
      ),
    ).toEqual({
      valid: ['marc.roux@ateliernord.fr', 'lucie@example.com', 'zoe@a.io'],
      invalid: [],
    });
  });

  it('refuses what the contract refuses', () => {
    const long: string = `${'a'.repeat(250)}@x.fr`;

    expect(parseAddresses(`lucie@ .lea@a.fr a..b@a.fr marc@a.f marc@a ${long}`).valid).toEqual([]);
    expect(
      parseAddresses(`lucie@ .lea@a.fr a..b@a.fr marc@a.f marc@a ${long}`).invalid,
    ).toHaveLength(6);
  });
});

describe('InviteDialog', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('tells how to add addresses to the single-line field and names their list', async () => {
    const [fixture]: [ComponentFixture<InviteDialog>, Mock] = await open(null);

    expect(text(find('invite-hint'))).toBe('Add each address with Enter or Add, or paste a list.');
    await type(fixture, 'first@example.com');
    find('invite-add')?.click();
    await fixture.whenStable();

    expect(find('invite-addresses')?.getAttribute('aria-label')).toBe('Addresses to invite');
  });

  it('adds and removes addresses, and sends the remaining typed address with the list', async () => {
    const [fixture, submitted]: [ComponentFixture<InviteDialog>, Mock] = await open(null);
    await type(fixture, 'first@example.com, second@example.com');
    find('invite-add')?.click();
    await fixture.whenStable();

    expect(text(find('invite-addresses'))).toContain('first@example.com');
    expect(text(find('invite-addresses'))).toContain('second@example.com');
    expect((find('invite-emails') as HTMLInputElement).value).toBe('');
    document.querySelector<HTMLButtonElement>('[aria-label="Remove first@example.com"]')?.click();
    await fixture.whenStable();
    await type(fixture, 'third@example.com');
    await submit(fixture);

    expect(submitted).toHaveBeenLastCalledWith({
      emails: ['second@example.com', 'third@example.com'],
      role: 'member',
    });
  });

  it('pastes a multiline batch at the selection and adds distinct addresses on Enter', async () => {
    const [fixture, submitted]: [ComponentFixture<InviteDialog>, Mock] = await open(null);
    await type(fixture, 'first@example.com, replace');
    const field: HTMLInputElement = find('invite-emails') as HTMLInputElement;
    field.setSelectionRange(field.value.indexOf('replace'), field.value.length);
    const paste: Event = new Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(paste, 'clipboardData', {
      value: { getData: () => 'second@example.com\r\nFirst@example.com' },
    });
    field.dispatchEvent(paste);
    expect(paste.defaultPrevented).toBe(true);
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await fixture.whenStable();
    expect(find('invite-addresses')?.querySelectorAll('li')).toHaveLength(2);
    expect(submitted).not.toHaveBeenCalled();
    await submit(fixture);
    expect(submitted).toHaveBeenCalledWith({
      emails: ['first@example.com', 'second@example.com'],
      role: 'member',
    });
  });

  it('offers domains from added addresses and lets Enter confirm and add the suggestion', async () => {
    const [fixture]: [ComponentFixture<InviteDialog>, Mock] = await open(null);
    await type(fixture, 'first@example.com');
    find('invite-add')?.click();
    await fixture.whenStable();
    await type(fixture, 'second@exa');
    expect(document.body.textContent).toContain('Use second@example.com');
    find('invite-emails')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    await fixture.whenStable();
    expect((find('invite-emails') as HTMLInputElement).value).toBe('second@example.com');
    find('invite-emails')?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    await fixture.whenStable();
    expect(text(find('invite-addresses'))).toContain('second@example.com');
  });

  it('keeps an invalid typed address available for correction alongside added addresses', async () => {
    const [fixture, submitted]: [ComponentFixture<InviteDialog>, Mock] = await open(null);
    await type(fixture, 'first@example.com');
    find('invite-add')?.click();
    await fixture.whenStable();
    await type(fixture, 'second@');
    find('invite-add')?.click();
    await fixture.whenStable();

    expect(text(find('invite-addresses'))).toContain('first@example.com');
    expect((find('invite-emails') as HTMLInputElement).value).toBe('second@');
    expect(text(find('invite-error'))).toBe('Check these addresses: second@.');
    await submit(fixture);
    expect(submitted).not.toHaveBeenCalled();
  });

  it('explains invitation roles in the menu and shows the chosen role in the trigger', async () => {
    const [fixture]: [ComponentFixture<InviteDialog>, Mock] = await open(3);
    const trigger: HTMLElement | null =
      find('invite-role')?.querySelector('[role="combobox"]') ?? null;
    expect(text(trigger)).toBe('Member');
    trigger?.click();
    await fixture.whenStable();
    const guest: HTMLElement | undefined = [
      ...document.querySelectorAll<HTMLElement>('[role="option"]'),
    ].find((option: HTMLElement) => option.textContent.includes('Guest'));
    expect(text(guest ?? null)).toContain('Access to specific lists, free');
    guest?.click();
    await fixture.whenStable();
    expect(text(trigger)).toBe('Guest');
  });

  it('counts the seats left and refuses more members than free seats', async () => {
    const [fixture, submitted]: [ComponentFixture<InviteDialog>, Mock] = await open(3);

    expect(text(find('invite-seats'))).toBe('3 seats available on the Team plan.');
    await type(fixture, addresses(2));
    expect(text(find('invite-hint'))).toBe('2 valid addresses · 1 seat left afterwards');
    await type(fixture, addresses(4));
    expect(text(find('invite-hint'))).toBe(
      '4 valid addresses · only 3 free seats: add some from Billing',
    );
    await submit(fixture);

    expect(text(find('invite-error'))).toBe('Not enough free seats: add some from Billing.');
    expect(submitted).not.toHaveBeenCalled();
  });

  it('lets guests through without a seat', async () => {
    const [fixture, submitted]: [ComponentFixture<InviteDialog>, Mock] = await open(1);

    await pickGuest(fixture);
    await type(fixture, addresses(3));
    expect(text(find('invite-hint'))).toBe('3 valid addresses · guests do not take a seat');
    await submit(fixture);

    expect(submitted).toHaveBeenCalledWith({
      emails: ['p0@ateliernord.fr', 'p1@ateliernord.fr', 'p2@ateliernord.fr'],
      role: 'guest',
    });
  });

  it('refuses more than 50 addresses at a time', async () => {
    const [fixture, submitted]: [ComponentFixture<InviteDialog>, Mock] = await open(null);

    await type(fixture, addresses(51));
    await submit(fixture);

    expect(text(find('invite-error'))).toBe('Invite at most 50 addresses at a time.');
    expect(submitted).not.toHaveBeenCalled();
  });

  it('names the invalid addresses and those the API refused', async () => {
    const [fixture, submitted]: [ComponentFixture<InviteDialog>, Mock] = await open(null);

    await type(fixture, 'marc.roux@ateliernord.fr, lucie@');
    await submit(fixture);
    expect(text(find('invite-error'))).toBe('Check these addresses: lucie@.');
    await type(fixture, 'marc.roux@ateliernord.fr lucie@example.com');
    fixture.componentRef.setInput('refused', ['marc.roux@ateliernord.fr']);
    await fixture.whenStable();

    expect(text(find('invite-error'))).toBe('Check these addresses: marc.roux@ateliernord.fr.');
    expect(submitted).not.toHaveBeenCalled();
  });

  it('forgets the refused addresses once they change and when it opens again', async () => {
    const [fixture, submitted]: [ComponentFixture<InviteDialog>, Mock] = await open(null);
    await type(fixture, 'marc.roux@ateliernord.fr');
    await submit(fixture);
    fixture.componentRef.setInput('refused', ['marc.roux@ateliernord.fr']);
    await fixture.whenStable();
    expect(find('invite-error')).not.toBeNull();

    await type(fixture, 'marc.roux@ateliernord.fr ');
    expect(find('invite-error')).toBeNull();
    fixture.componentRef.setInput('open', false);
    await fixture.whenStable();
    fixture.componentRef.setInput('open', true);
    await fixture.whenStable();
    await type(fixture, 'marc.roux@ateliernord.fr');
    await submit(fixture);

    expect(find('invite-error')).toBeNull();
    expect(submitted).toHaveBeenCalledTimes(2);
  });

  it('starts empty, as a member, each time it opens again', async () => {
    const [fixture, submitted]: [ComponentFixture<InviteDialog>, Mock] = await open(null);
    await pickGuest(fixture);
    await type(fixture, addresses(2));

    fixture.componentRef.setInput('open', false);
    await fixture.whenStable();
    fixture.componentRef.setInput('open', true);
    await fixture.whenStable();

    expect((find('invite-emails') as HTMLInputElement).value).toBe('');
    await type(fixture, addresses(1));
    await submit(fixture);
    expect(submitted).toHaveBeenCalledWith({ emails: ['p0@ateliernord.fr'], role: 'member' });
  });

  describe('while the invitations are sent', () => {
    /**
     * Function roleLocked
     *
     * @description
     * Whether the `Role` select's trigger is disabled.
     *
     * @returns {boolean} Whether the role cannot be changed.
     */
    function roleLocked(): boolean {
      const trigger: HTMLElement | null | undefined = find(
        'invite-role',
      )?.querySelector<HTMLElement>('[role="combobox"], button');
      return (
        trigger?.hasAttribute('disabled') === true ||
        trigger?.getAttribute('aria-disabled') === 'true'
      );
    }

    const answers: readonly [string, readonly string[]][] = [
      ['a partial answer', ['p2@ateliernord.fr']],
      ['an unknown outcome', ['p0@ateliernord.fr', 'p1@ateliernord.fr', 'p2@ateliernord.fr']],
    ];

    for (const [name, kept] of answers) {
      it(`locks the fields, then holds the kept addresses and the role after ${name}`, async () => {
        const [fixture, submitted]: [ComponentFixture<InviteDialog>, Mock] = await open(null);
        await pickGuest(fixture);
        await type(fixture, addresses(3));
        await submit(fixture);
        fixture.componentRef.setInput('pending', true);
        await fixture.whenStable();

        const field: HTMLInputElement = find('invite-emails') as HTMLInputElement;
        expect(field.disabled).toBe(true);
        expect(roleLocked()).toBe(true);

        fixture.componentRef.setInput('pending', false);
        fixture.componentRef.setInput('kept', kept);
        await fixture.whenStable();

        expect(field.disabled).toBe(false);
        expect(roleLocked()).toBe(false);
        expect(field.value).toBe('');
        for (const address of kept) {
          expect(text(find('invite-addresses'))).toContain(address);
        }
        await submit(fixture);
        expect(submitted).toHaveBeenLastCalledWith({ emails: kept, role: 'guest' });
      });
    }
  });

  it('keeps the role sent after a batch of unknown outcome, even once the field is cleared', async () => {
    const [fixture, submitted]: [ComponentFixture<InviteDialog>, Mock] = await open(null);
    const roleDisabled: () => boolean = (): boolean => {
      const trigger: HTMLElement | null | undefined = find(
        'invite-role',
      )?.querySelector<HTMLElement>('[role="combobox"], button');
      return (
        trigger?.hasAttribute('disabled') === true ||
        trigger?.getAttribute('aria-disabled') === 'true'
      );
    };
    await pickGuest(fixture);
    await type(fixture, addresses(2));
    await submit(fixture);
    fixture.componentRef.setInput('kept', ['p0@ateliernord.fr', 'p1@ateliernord.fr']);
    fixture.componentRef.setInput('roleLocked', true);
    await fixture.whenStable();

    expect(roleDisabled()).toBe(true);
    expect(text(find('invite-role-locked'))).toBe(
      'The role stays the one sent until this dialog closes: the addresses sent may already be invited with it.',
    );
    document.querySelector<HTMLButtonElement>('[aria-label="Remove p0@ateliernord.fr"]')?.click();
    await fixture.whenStable();
    expect(roleDisabled()).toBe(true);
    expect(find('invite-role-locked')).not.toBeNull();
    await type(fixture, 'p1@ateliernord.fr');
    await submit(fixture);

    expect(submitted).toHaveBeenLastCalledWith({ emails: ['p1@ateliernord.fr'], role: 'guest' });
  });

  it('replaces the addresses with those kept to send again, keeping the role', async () => {
    const [fixture, submitted]: [ComponentFixture<InviteDialog>, Mock] = await open(null);
    await pickGuest(fixture);
    await type(fixture, addresses(3));
    await submit(fixture);

    fixture.componentRef.setInput('kept', ['p1@ateliernord.fr', 'p2@ateliernord.fr']);
    await fixture.whenStable();
    expect(text(find('invite-addresses'))).toContain('p1@ateliernord.fr');
    expect(text(find('invite-addresses'))).toContain('p2@ateliernord.fr');
    await submit(fixture);

    expect(submitted).toHaveBeenLastCalledWith({
      emails: ['p1@ateliernord.fr', 'p2@ateliernord.fr'],
      role: 'guest',
    });
  });
});
