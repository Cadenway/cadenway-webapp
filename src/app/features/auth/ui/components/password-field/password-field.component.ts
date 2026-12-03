import {
  Component,
  computed,
  input,
  type InputSignal,
  model,
  type ModelSignal,
  type Signal,
} from '@angular/core';
import {
  CwInputGroup,
  CwInputGroupAddon,
  CwInputGroupButton,
} from '@cadenway/ui/components/input-group';
import { NgIcon } from '@ng-icons/core';

/**
 * Component PasswordField
 *
 * @description
 * The frame of a password field with its eye button: a Design System input group whose
 * trailing addon holds the reveal button, so the eye sits inside the field's right edge with the
 * same height, border, focus ring and invalid state as every other field. The caller projects its
 * own `<input cwInputGroupInput>` (id, `[formField]`, `autocomplete` and `[type]` stay the page's)
 * and owns the reveal state through `[(revealed)]`, so one eye can also reveal sibling fields. The
 * button is named after what pressing it does and reports its state through `aria-pressed`.
 */
@Component({
  selector: 'cw-auth-password-field',
  imports: [CwInputGroup, CwInputGroupAddon, CwInputGroupButton, NgIcon],
  host: { class: 'block' },
  template: `
    <cw-input-group>
      <ng-content select="input" />
      <cw-input-group-addon align="inline-end">
        <button
          cwInputGroupButton
          type="button"
          size="icon-xs"
          [attr.aria-label]="label()"
          [attr.aria-pressed]="revealed()"
          (click)="revealed.set(!revealed())"
        >
          <ng-icon
            [name]="revealed() ? 'phosphorEyeSlashBold' : 'phosphorEyeBold'"
            aria-hidden="true"
          />
        </button>
      </cw-input-group-addon>
    </cw-input-group>
  `,
})
export class PasswordField {
  // #region Properties
  /**
   * Property revealed
   *
   * @description
   * Whether the projected field shows its text. Two-way: the caller applies it to the input's
   * `type`.
   *
   * @type {ModelSignal<boolean>}
   * @readonly
   */
  public readonly revealed: ModelSignal<boolean> = model<boolean>(false);

  /**
   * Property showLabel
   *
   * @description
   * Name of the eye button while the text is hidden.
   *
   * @type {InputSignal<string>}
   * @readonly
   */
  public readonly showLabel: InputSignal<string> = input<string>(
    $localize`:@@auth.password.show:Show the password`,
  );

  /**
   * Property hideLabel
   *
   * @description
   * Name of the eye button while the text shows.
   *
   * @type {InputSignal<string>}
   * @readonly
   */
  public readonly hideLabel: InputSignal<string> = input<string>(
    $localize`:@@auth.password.hide:Hide the password`,
  );

  /**
   * Property label
   *
   * @description
   * Accessible name of the eye button: the action it performs.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly label: Signal<string> = computed(() =>
    this.revealed() ? this.hideLabel() : this.showLabel(),
  );
  // #endregion
}
