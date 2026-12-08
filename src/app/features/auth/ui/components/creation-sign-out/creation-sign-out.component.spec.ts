import { signal, type WritableSignal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideCadenwayIcons } from '@cadenway/icons';
import { describe, expect, it, type Mock, vi } from 'vitest';

import { SignOut } from '../../../services/sign-out/sign-out.service';
import { OrganizationCreateStore } from '../../../state/organization-create/organization-create.store';
import { CreationSignOut } from './creation-sign-out.component';

/**
 * Function render
 *
 * @description
 * Renders the header's sign-out with a faked creation store and sign-out service.
 *
 * @param {boolean} closed - What the store's sign-out resolves to.
 * @returns {Promise<{ button: HTMLButtonElement; fixture: ComponentFixture<CreationSignOut>; signOut: Mock; leaveLocally: Mock; sending: WritableSignal<boolean> }>}
 * The button and its fakes.
 */
async function render(closed: boolean): Promise<{
  button: HTMLButtonElement;
  fixture: ComponentFixture<CreationSignOut>;
  signOut: Mock;
  leaveLocally: Mock;
  sending: WritableSignal<boolean>;
}> {
  const sending: WritableSignal<boolean> = signal(false);
  const signOut: Mock = vi.fn(() => Promise.resolve(closed));
  const leaveLocally: Mock = vi.fn(() => Promise.resolve());
  TestBed.configureTestingModule({
    imports: [CreationSignOut],
    providers: [
      provideCadenwayIcons(),
      {
        provide: OrganizationCreateStore,
        useValue: { sending, signingOut: signal(false), signOut },
      },
      { provide: SignOut, useValue: { leaveLocally } },
    ],
  });
  const fixture: ComponentFixture<CreationSignOut> = TestBed.createComponent(CreationSignOut);
  await fixture.whenStable();
  const button: HTMLButtonElement | null = (fixture.nativeElement as HTMLElement).querySelector(
    'button',
  );
  if (button === null) throw new Error('Expected the sign-out button.');
  return { button, fixture, signOut, leaveLocally, sending };
}

describe('CreationSignOut', () => {
  it('closes the session, then opens the signed-out screen', async () => {
    const { button, fixture, signOut, leaveLocally }: Awaited<ReturnType<typeof render>> =
      await render(true);

    expect(button.textContent.trim()).toBe('Sign out');
    button.click();
    await fixture.whenStable();

    expect(signOut).toHaveBeenCalledOnce();
    expect(leaveLocally).toHaveBeenCalledOnce();
  });

  it('stays on the page when the session could not be closed', async () => {
    const { button, fixture, leaveLocally }: Awaited<ReturnType<typeof render>> =
      await render(false);

    button.click();
    await fixture.whenStable();

    expect(leaveLocally).not.toHaveBeenCalled();
  });

  it('is disabled while a request of the creation is on its way', async () => {
    const { button, fixture, sending }: Awaited<ReturnType<typeof render>> = await render(true);

    sending.set(true);
    await fixture.whenStable();

    expect(button.disabled).toBe(true);
  });
});
