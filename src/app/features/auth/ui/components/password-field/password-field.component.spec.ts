import { Component, signal, type WritableSignal } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { FormField, type FieldTree, form, required } from '@angular/forms/signals';
import { provideCadenwayIcons } from '@cadenway/icons';
import { CwInputGroupInput } from '@cadenway/ui/components/input-group';
import { describe, expect, it } from 'vitest';

import { PasswordField } from './password-field.component';

/**
 * Interface Credentials
 *
 * @description
 * Model of the form the host binds the projected input to.
 */
interface Credentials {
  // #region Properties
  /**
   * Property password
   *
   * @description
   * Password typed in the field.
   *
   * @type {string}
   */
  password: string;
  // #endregion
}

/**
 * Component FieldHost
 *
 * @description
 * Host that projects a Signal Forms input into the password field and owns the reveal state, as
 * the sign-in, sign-up and reset pages do.
 */
@Component({
  imports: [CwInputGroupInput, FormField, PasswordField],
  template: `
    <cw-auth-password-field [(revealed)]="revealed">
      <input
        cwInputGroupInput
        id="field"
        autocomplete="current-password"
        [type]="revealed() ? 'text' : 'password'"
        [formField]="passwordForm.password"
      />
    </cw-auth-password-field>
  `,
})
class FieldHost {
  // #region Properties
  /**
   * Property revealed
   *
   * @description
   * Whether the password shows.
   *
   * @type {WritableSignal<boolean>}
   * @readonly
   */
  protected readonly revealed: WritableSignal<boolean> = signal(false);

  /**
   * Property model
   *
   * @description
   * Form model.
   *
   * @type {WritableSignal<Credentials>}
   * @readonly
   */
  protected readonly model: WritableSignal<Credentials> = signal<Credentials>({ password: '' });

  /**
   * Property passwordForm
   *
   * @description
   * Signal form of the model, the password required.
   *
   * @type {FieldTree<Credentials>}
   * @readonly
   */
  protected readonly passwordForm: FieldTree<Credentials> = form(this.model, (path) => {
    required(path.password);
  });
  // #endregion
}

/**
 * Interface Rendered
 *
 * @description
 * The elements a spec reads from the rendered host.
 */
interface Rendered {
  // #region Properties
  /**
   * Property fixture
   *
   * @description
   * Fixture of the host.
   *
   * @type {ComponentFixture<FieldHost>}
   */
  fixture: ComponentFixture<FieldHost>;

  /**
   * Property group
   *
   * @description
   * The input group frame.
   *
   * @type {HTMLElement}
   */
  group: HTMLElement;

  /**
   * Property input
   *
   * @description
   * The projected input.
   *
   * @type {HTMLInputElement}
   */
  input: HTMLInputElement;

  /**
   * Property button
   *
   * @description
   * The eye button.
   *
   * @type {HTMLButtonElement}
   */
  button: HTMLButtonElement;
  // #endregion
}

/**
 * Function render
 *
 * @description
 * Renders the host and returns the group, the input and the eye button.
 *
 * @returns {Promise<Rendered>} The rendered elements.
 */
async function render(): Promise<Rendered> {
  TestBed.configureTestingModule({ imports: [FieldHost], providers: [provideCadenwayIcons()] });
  const fixture: ComponentFixture<FieldHost> = TestBed.createComponent(FieldHost);
  await fixture.whenStable();
  const root: HTMLElement = fixture.nativeElement as HTMLElement;
  const group: HTMLElement | null = root.querySelector('cw-input-group');
  const input: HTMLInputElement | null = root.querySelector('input');
  const button: HTMLButtonElement | null = root.querySelector('button');
  if (!group || !input || !button) throw new Error('The password field did not render.');
  return { fixture, group, input, button };
}

describe('PasswordField', () => {
  it('puts the eye button inside the field group, after the input', async () => {
    const view: Rendered = await render();

    expect(view.group.contains(view.input)).toBe(true);
    expect(view.group.contains(view.button)).toBe(true);
    expect(view.button.closest('cw-input-group-addon')?.getAttribute('data-align')).toBe(
      'inline-end',
    );
    expect(
      view.input.compareDocumentPosition(view.button) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(view.input.getAttribute('autocomplete')).toBe('current-password');
  });

  it('names the button after its action and reports its state', async () => {
    const view: Rendered = await render();

    expect(view.input.type).toBe('password');
    expect(view.button.getAttribute('aria-label')).toBe('Show the password');
    expect(view.button.getAttribute('aria-pressed')).toBe('false');

    view.button.click();
    await view.fixture.whenStable();

    expect(view.input.type).toBe('text');
    expect(view.button.getAttribute('aria-label')).toBe('Hide the password');
    expect(view.button.getAttribute('aria-pressed')).toBe('true');

    view.button.click();
    await view.fixture.whenStable();

    expect(view.input.type).toBe('password');
  });

  it('keeps the eye button out of the form submission', async () => {
    const view: Rendered = await render();

    expect(view.button.type).toBe('button');
  });
});
