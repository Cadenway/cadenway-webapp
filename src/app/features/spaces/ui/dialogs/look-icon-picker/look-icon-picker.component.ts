import {
  Component,
  computed,
  input,
  type InputSignal,
  model,
  type ModelSignal,
  type Signal,
} from '@angular/core';
import { CwToggleGroup, CwToggleGroupItem } from '@cadenway/ui/components/toggle-group';
import { NgIcon } from '@ng-icons/core';

import { lookIconLabels } from '../../../constants/view-labels/view-labels.constants';
import type { LookIcon } from '../../../models/look/look.type';
import { isLookIconKey, LOOK_ICON_KEYS, lookIconName } from '../../../utils/look/look.util';

/**
 * Constant DEFAULT_ICON
 *
 * @description
 * Value of the `Initial` or `Default` choice in the icon group.
 *
 * @type {string}
 */
const DEFAULT_ICON: string = 'default';

/**
 * Component LookIconPicker
 *
 * @description
 * The `Icon` group shared by the space and list dialogs and the saved view's dialog: a single choice
 * among a default (a space's initial, a list's or a view's own icon) and the shared look icons,
 * each named for assistive technologies. Presentational: `icon` is a two-way model, null meaning the
 * default. The 32 px choices wrap with the same 8 px gap as the color swatches, adapting the number
 * of icons per row to the available width.
 */
@Component({
  selector: 'cw-look-icon-picker',
  imports: [CwToggleGroup, CwToggleGroupItem, NgIcon],
  host: { class: 'block' },
  template: `
    <cw-toggle-group
      type="single"
      spacing="1"
      class="min-w-full flex-wrap gap-2 *:w-8 *:shrink-0"
      ariaLabel="Icon"
      i18n-ariaLabel="@@spaces.look.icon"
      data-testid="look-icons"
      [value]="iconValue()"
      (valueChange)="pickIcon($event)"
    >
      <button
        cwToggleGroupItem
        [value]="defaultValue"
        [attr.aria-label]="defaultLabel()"
        [attr.title]="defaultLabel()"
      >
        @if (initial(); as letter) {
          <span class="text-base font-semibold" aria-hidden="true">{{ letter }}</span>
        } @else {
          <ng-icon [name]="defaultIcon()" size="1rem" aria-hidden="true" />
        }
      </button>
      @for (choice of icons; track choice.value) {
        <button
          cwToggleGroupItem
          [value]="choice.value"
          [attr.aria-label]="choice.label"
          [attr.title]="choice.label"
        >
          <ng-icon [name]="choice.name" size="1rem" aria-hidden="true" />
        </button>
      }
    </cw-toggle-group>
  `,
})
export class LookIconPicker {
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
   * Property initial
   *
   * @description
   * The letter the default choice shows (a space's initial), or null for `defaultIcon`.
   *
   * @type {InputSignal<string | null>}
   * @readonly
   */
  public readonly initial: InputSignal<string | null> = input<string | null>(null);

  /**
   * Property defaultIcon
   *
   * @description
   * Name of the glyph the default choice shows when there is no initial.
   *
   * @type {InputSignal<string>}
   * @readonly
   */
  public readonly defaultIcon: InputSignal<string> = input<string>('phosphorListBulletsBold');

  /**
   * Property defaultLabel
   *
   * @description
   * Name of the default choice (`Initial`, `Default`, `View icon (List)`).
   *
   * @type {InputSignal<string>}
   * @readonly
   */
  public readonly defaultLabel: InputSignal<string> = input.required<string>();

  /**
   * Property defaultValue
   *
   * @description
   * Value of the default choice in the icon group.
   *
   * @type {string}
   * @readonly
   */
  protected readonly defaultValue: string = DEFAULT_ICON;

  /**
   * Property labels
   *
   * @description
   * Accessible names and tooltips, prepared once for the icon choices.
   *
   * @type {Readonly<Record<Exclude<LookIcon, null>, string>>}
   * @readonly
   */
  private readonly labels: Readonly<Record<Exclude<LookIcon, null>, string>> = lookIconLabels();

  /**
   * Property icons
   *
   * @description
   * The catalogue in display order, with Bold glyphs and localized names.
   *
   * @type {readonly { value: string; name: string; label: string }[]}
   * @readonly
   */
  protected readonly icons: readonly { value: string; name: string; label: string }[] =
    LOOK_ICON_KEYS.map((key: Exclude<LookIcon, null>) => ({
      value: key,
      name: lookIconName(key),
      label: this.labels[key],
    }));

  /**
   * Property iconValue
   *
   * @description
   * The icon group's value.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly iconValue: Signal<string> = computed(
    (): string => this.icon() ?? DEFAULT_ICON,
  );
  // #endregion

  // #region Methods
  /**
   * Method pickIcon
   *
   * @description
   * Takes the icon chosen; clearing the single choice keeps the default.
   *
   * @param {string | null | readonly string[]} value - The group's value.
   */
  protected pickIcon(value: string | null | readonly string[]): void {
    this.icon.set(isLookIconKey(value) ? value : null);
  }
  // #endregion
}
