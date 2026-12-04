import { Component, input, type InputSignal, model, type ModelSignal } from '@angular/core';
import { CwToggleGroup, CwToggleGroupItem } from '@cadenway/ui/components/toggle-group';
import { NgIcon } from '@ng-icons/core';

import { LookIconPicker } from '../look-icon-picker/look-icon-picker.component';
import type { LookColorChoice } from '../../../models/look/look-color-choice.interface';
import type { LookColor, LookIcon } from '../../../models/look/look.type';
import { lookColorChoices } from '../../../utils/space-look/space-look.util';

/**
 * Component LookPicker
 *
 * @description
 * The `Icon` and `Color` groups of the space and list dialogs (`lookPicker` in
 * `App.dc.html`): a single choice among the default (the space's initial, or the list's default
 * icon) and the appearance icons (the shared `cw-look-icon-picker` grid), then among the thirteen colors
 * (a `swatch` toggle group of 32 px circles), each named for assistive technologies. Presentational:
 * `icon` and `color` are two-way models. The swatches wrap across the full width as the mockup's
 * `flex flex-wrap gap-2` row does.
 */
@Component({
  selector: 'cw-look-picker',
  imports: [CwToggleGroup, CwToggleGroupItem, LookIconPicker, NgIcon],
  host: { class: 'flex flex-col gap-4' },
  template: `
    <div class="flex flex-col gap-2">
      <span class="text-sm leading-none font-medium" i18n="@@spaces.look.icon">Icon</span>
      <cw-look-icon-picker [defaultLabel]="defaultLabel()" [initial]="initial()" [(icon)]="icon" />
    </div>
    <div class="flex flex-col gap-2">
      <span class="text-sm leading-none font-medium" i18n="@@spaces.look.color">Color</span>
      <cw-toggle-group
        type="single"
        variant="swatch"
        ariaLabel="Color"
        i18n-ariaLabel="@@spaces.look.color"
        data-testid="look-colors"
        [value]="color()"
        (valueChange)="pickColor($event)"
      >
        @for (choice of colors; track choice.value) {
          <button
            cwToggleGroupItem
            [value]="choice.value"
            [attr.aria-label]="choice.label"
            [attr.title]="choice.label"
          >
            <span
              class="flex items-center justify-center text-background"
              [class]="choice.swatch"
              aria-hidden="true"
            >
              @if (color() === choice.value) {
                <ng-icon name="phosphorCheckBold" size="0.875rem" />
              }
            </span>
          </button>
        }
      </cw-toggle-group>
    </div>
  `,
})
export class LookPicker {
  // #region Properties
  /**
   * Property icon
   *
   * @description
   * The icon chosen, or null for the default.
   *
   * @type {ModelSignal<LookIcon>}
   * @readonly
   */
  public readonly icon: ModelSignal<LookIcon> = model<LookIcon>(null);

  /**
   * Property color
   *
   * @description
   * The color chosen.
   *
   * @type {ModelSignal<LookColor>}
   * @readonly
   */
  public readonly color: ModelSignal<LookColor> = model<LookColor>('gris');

  /**
   * Property initial
   *
   * @description
   * The letter the default choice shows (a space's initial), or null for the list icon.
   *
   * @type {InputSignal<string | null>}
   * @readonly
   */
  public readonly initial: InputSignal<string | null> = input<string | null>(null);

  /**
   * Property defaultLabel
   *
   * @description
   * Name of the default choice (`Initial`, `Default`).
   *
   * @type {InputSignal<string>}
   * @readonly
   */
  public readonly defaultLabel: InputSignal<string> = input.required<string>();

  /**
   * Property colors
   *
   * @description
   * The thirteen colors.
   *
   * @type {readonly LookColorChoice[]}
   * @readonly
   */
  protected readonly colors: readonly LookColorChoice[] = lookColorChoices();
  // #endregion

  // #region Methods
  /**
   * Method pickColor
   *
   * @description
   * Takes the color chosen; clearing the single choice keeps the current color.
   *
   * @param {string | null | readonly string[]} value - The group's value.
   */
  protected pickColor(value: string | null | readonly string[]): void {
    const found: LookColorChoice | undefined = this.colors.find(
      (choice: LookColorChoice): boolean => choice.value === value,
    );
    if (found) this.color.set(found.value);
  }
  // #endregion
}
