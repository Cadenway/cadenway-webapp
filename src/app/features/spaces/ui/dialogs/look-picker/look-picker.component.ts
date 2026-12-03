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
import type { LookColorChoice } from '../../../models/look/look-color-choice.interface';
import type { LookColor, LookIcon } from '../../../models/look/look.type';
import { LOOK_ICON_KEYS, lookIconName } from '../../../utils/look/look.util';
import { lookColorChoices } from '../../../utils/space-look/space-look.util';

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
 * Component LookPicker
 *
 * @description
 * The `Icon` and `Color` groups of the space and list dialogs (`lookPicker` in
 * `App.dc.html`): a single choice among the default (the space's initial, or the list's default
 * icon) and the seventeen icons, then among the thirteen colors (a `swatch` toggle group of 32 px
 * circles), each named for assistive technologies. Presentational: `icon` and `color` are two-way models.
 * The icons span the form's width in two rows of nine, each a square choice (`aspect-square` with the
 * item's fixed height released) of up to 48 px, its 20 px icon sized through the icon's `size` input.
 * The group becomes a grid (`grid!` wins over the group's own `flex w-fit`, `min-w-full` outgrows its
 * fit-content width) of nine `minmax(0, 3rem)` tracks: below about 624 px of form width they share it
 * equally (the mockup's `grid-cols-9 gap-1`); above, they stop at 48 px and `justify-between` spreads
 * them edge to edge, so the wide `lg` dialogs keep a full row without oversized cells. The one item
 * rule it overrides is the 32 px minimum width (`*:min-w-0`, a child variant that Tailwind emits after
 * the item's own utilities), so a phone's narrower form (below about 320 px) keeps two rows of nine. The
 * swatches wrap across the full width as the mockup's `flex flex-wrap gap-2` row does.
 */
@Component({
  selector: 'cw-look-picker',
  imports: [CwToggleGroup, CwToggleGroupItem, NgIcon],
  host: { class: 'flex flex-col gap-4' },
  template: `
    <div class="flex flex-col gap-2">
      <span class="text-sm leading-none font-medium" i18n="@@spaces.look.icon">Icon</span>
      <cw-toggle-group
        type="single"
        spacing="1"
        class="grid! min-w-full grid-cols-[repeat(9,minmax(0,3rem))] justify-between gap-1 *:aspect-square *:h-auto *:w-full *:min-w-0 *:px-0"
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
            <ng-icon name="phosphorListBulletsBold" size="1.25rem" aria-hidden="true" />
          }
        </button>
        @for (choice of icons; track choice.value) {
          <button
            cwToggleGroupItem
            [value]="choice.value"
            [attr.aria-label]="choice.label"
            [attr.title]="choice.label"
          >
            <ng-icon [name]="choice.name" size="1.25rem" aria-hidden="true" />
          </button>
        }
      </cw-toggle-group>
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
   * Property icons
   *
   * @description
   * The seventeen icons with their Bold glyph and name.
   *
   * @type {readonly { value: string; name: string; label: string }[]}
   * @readonly
   */
  protected readonly icons: readonly { value: string; name: string; label: string }[] =
    LOOK_ICON_KEYS.map((key: Exclude<LookIcon, null>) => ({
      value: key,
      name: lookIconName(key),
      label: lookIconLabels()[key],
    }));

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
    const key: string | undefined = typeof value === 'string' ? value : undefined;
    this.icon.set(
      key !== undefined && (LOOK_ICON_KEYS as readonly string[]).includes(key)
        ? (key as Exclude<LookIcon, null>)
        : null,
    );
  }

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
