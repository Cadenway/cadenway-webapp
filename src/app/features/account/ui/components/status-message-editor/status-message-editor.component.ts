import {
  Component,
  computed,
  input,
  type InputSignal,
  type Signal,
  viewChild,
} from '@angular/core';
import { type FieldTree, FormField } from '@angular/forms/signals';
import { CwButton } from '@cadenway/ui/components/button';
import {
  CwInputGroup,
  CwInputGroupAddon,
  CwInputGroupButton,
  CwInputGroupInput,
  CwInputGroupText,
} from '@cadenway/ui/components/input-group';
import { CwPopover, CwPopoverTrigger } from '@cadenway/ui/components/popover';
import { CwToggleGroup, CwToggleGroupItem } from '@cadenway/ui/components/toggle-group';
import { NgIcon } from '@ng-icons/core';

import {
  STATUS_MESSAGE_CLEAR_AFTER,
  STATUS_MESSAGE_ICONS,
  STATUS_MESSAGE_MAX_LENGTH,
  STATUS_MESSAGE_PRESETS,
  type StatusMessageClearAfterOption,
  type StatusMessageIconOption,
  type StatusMessagePreset,
  statusMessageIcon,
} from '../../../constants/status-message/status-message.constants';
import type {
  StatusMessageDraft,
  StatusMessageIcon,
} from '../../../models/status-message/status-message.interface';

/**
 * Type StatusMessageEditorLayout
 *
 * @description
 * Where the editor shows: in the status dialog (`dialog`, the suggestions in one column) or in the
 * profile's `Status and availability` card (`card`, a labelled field and two columns of
 * suggestions from 640 px).
 *
 * @type {'dialog' | 'card'}
 */
export type StatusMessageEditorLayout = 'dialog' | 'card';

/**
 * Component StatusMessageEditor
 *
 * @description
 * The fields of a status message (mockup `App.dc.html` lines 3194-3213, `Compte.dc.html` lines
 * 227-251), bound to the caller's Signal Forms `form`, which owns the draft and its rules:
 *
 * - The icon button at the start of the field opens the 18 pictograms (`cw-popover` holding a
 *   single-choice `cw-toggle-group`, six per row); the arrows move the choice, a click, Enter or
 *   Space closes it, the focus returning to the button, named `Message icon: <name>. Change`.
 * - The text field (`What are you doing?`) takes 80 UTF-16 code units at most (`maxlength`) and
 *   counts them (`n / 80`, the field's description), `maxlength` coming from the form's rules;
 *   the form's error shows under it once touched.
 * - `Suggestions` set the text and the pictogram; the one whose text is the draft's is pressed.
 * - `Clear after` is a single-choice `cw-toggle-group` of the five choices.
 *
 * The whole editor is read-only while the form disables the draft. The design system has no icon
 * picker brick; the picker is composed of `cw-popover` and
 * `cw-toggle-group`. It is presentational: it writes the draft through the form's fields and emits
 * nothing.
 */
@Component({
  selector: 'cw-status-message-editor',
  imports: [
    CwButton,
    CwInputGroup,
    CwInputGroupAddon,
    CwInputGroupButton,
    CwInputGroupInput,
    CwInputGroupText,
    CwPopover,
    CwPopoverTrigger,
    CwToggleGroup,
    CwToggleGroupItem,
    FormField,
    NgIcon,
  ],
  host: { class: 'flex flex-col gap-4' },
  templateUrl: './status-message-editor.component.html',
})
export class StatusMessageEditor {
  // #region Properties
  /**
   * Property form
   *
   * @description
   * The draft's form, owned by the caller.
   *
   * @type {InputSignal<FieldTree<StatusMessageDraft>>}
   * @readonly
   */
  public readonly form: InputSignal<FieldTree<StatusMessageDraft>> =
    input.required<FieldTree<StatusMessageDraft>>();

  /**
   * Property layout
   *
   * @description
   * Where the editor shows.
   *
   * @type {InputSignal<StatusMessageEditorLayout>}
   * @readonly
   */
  public readonly layout: InputSignal<StatusMessageEditorLayout> =
    input<StatusMessageEditorLayout>('dialog');

  /**
   * Property idPrefix
   *
   * @description
   * Prefix of the element ids, unique on the page (`status-dialog`, `profile-status`).
   *
   * @type {InputSignal<string>}
   * @readonly
   */
  public readonly idPrefix: InputSignal<string> = input.required<string>();

  /**
   * Property icons
   *
   * @description
   * The pictograms of the picker.
   *
   * @type {readonly StatusMessageIconOption[]}
   * @readonly
   */
  protected readonly icons: readonly StatusMessageIconOption[] = STATUS_MESSAGE_ICONS;

  /**
   * Property presets
   *
   * @description
   * The suggestions.
   *
   * @type {readonly StatusMessagePreset[]}
   * @readonly
   */
  protected readonly presets: readonly StatusMessagePreset[] = STATUS_MESSAGE_PRESETS;

  /**
   * Property clearAfterOptions
   *
   * @description
   * The choices of `Clear after`.
   *
   * @type {readonly StatusMessageClearAfterOption[]}
   * @readonly
   */
  protected readonly clearAfterOptions: readonly StatusMessageClearAfterOption[] =
    STATUS_MESSAGE_CLEAR_AFTER;

  /**
   * Property picker
   *
   * @description
   * The icon picker, closed after a pick.
   *
   * @type {Signal<CwPopover | undefined>}
   * @readonly
   */
  private readonly picker: Signal<CwPopover | undefined> = viewChild(CwPopover);

  /**
   * Property icon
   *
   * @description
   * The draft's pictogram.
   *
   * @type {Signal<StatusMessageIconOption>}
   * @readonly
   */
  protected readonly icon: Signal<StatusMessageIconOption> = computed((): StatusMessageIconOption =>
    statusMessageIcon(this.form().icon().value()),
  );

  /**
   * Property iconLabel
   *
   * @description
   * Accessible name of the icon button.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly iconLabel: Signal<string> = computed((): string => {
    const name: string = this.icon().label;
    return $localize`:@@account.status-message.icon-button:Message icon: ${name}:icon:. Change`;
  });

  /**
   * Property count
   *
   * @description
   * The counter, `n / 80`, in UTF-16 code units as the contract counts them.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly count: Signal<string> = computed((): string => {
    const length: number = this.form().text().value().length;
    const limit: number = STATUS_MESSAGE_MAX_LENGTH;
    return $localize`:@@account.status-message.count:${length}:count: / ${limit}:limit:`;
  });

  /**
   * Property locked
   *
   * @description
   * Whether the form made the draft read-only (a write on its way, or no confirmed version yet):
   * the text field follows its field state, and the icon button, the suggestions and the
   * `Clear after` choices are disabled with it.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly locked: Signal<boolean> = computed((): boolean => this.form()().disabled());

  /**
   * Property textError
   *
   * @description
   * The text's error, once the field is touched.
   *
   * @type {Signal<string | undefined>}
   * @readonly
   */
  protected readonly textError: Signal<string | undefined> = computed((): string | undefined =>
    this.form().text().touched() ? this.form().text().errors()[0]?.message : undefined,
  );

  /**
   * Property clearAfterError
   *
   * @description
   * The error of `Clear after`, once touched (a saved choice this version does not know and none
   * picked).
   *
   * @type {Signal<string | undefined>}
   * @readonly
   */
  protected readonly clearAfterError: Signal<string | undefined> = computed(
    (): string | undefined =>
      this.form().clearAfter().touched()
        ? this.form().clearAfter().errors()[0]?.message
        : undefined,
  );
  // #endregion

  // #region Methods
  /**
   * Method pickIcon
   *
   * @description
   * Sets the pictogram the picker's value moved to (a click, or an arrow key, which selects as it
   * moves).
   *
   * @param {unknown} value - The toggle group's new value.
   */
  protected pickIcon(value: unknown): void {
    if (this.locked()) return;
    const option: StatusMessageIconOption | undefined = STATUS_MESSAGE_ICONS.find(
      (candidate: StatusMessageIconOption) => candidate.value === value,
    );
    if (option !== undefined) this.form().icon().value.set(option.value);
  }

  /**
   * Method closePicker
   *
   * @description
   * Closes the picker once a pictogram is clicked or confirmed with Enter or Space, the current one
   * included; the focus returns to the icon button.
   */
  protected closePicker(): void {
    this.picker()?.open.set(false);
  }

  /**
   * Method pickPreset
   *
   * @description
   * Sets a suggestion's text and pictogram.
   *
   * @param {StatusMessagePreset} preset - The suggestion.
   */
  protected pickPreset(preset: StatusMessagePreset): void {
    if (this.locked()) return;
    this.form().text().value.set(preset.text);
    this.form().icon().value.set(preset.icon);
    this.form().text().markAsTouched();
  }

  /**
   * Method pickClearAfter
   *
   * @description
   * Sets the picked choice; the single-choice group never reports none.
   *
   * @param {unknown} value - The toggle group's new value.
   */
  protected pickClearAfter(value: unknown): void {
    if (this.locked()) return;
    const option: StatusMessageClearAfterOption | undefined = STATUS_MESSAGE_CLEAR_AFTER.find(
      (candidate: StatusMessageClearAfterOption) => candidate.value === value,
    );
    if (option === undefined) return;
    this.form().clearAfter().value.set(option.value);
    this.form().clearAfter().markAsTouched();
  }

  /**
   * Method isPreset
   *
   * @description
   * Whether a suggestion is the draft's text.
   *
   * @param {StatusMessagePreset} preset - The suggestion.
   * @returns {boolean} True when pressed.
   */
  protected isPreset(preset: StatusMessagePreset): boolean {
    return this.form().text().value() === preset.text;
  }

  /**
   * Method iconOf
   *
   * @description
   * The Phosphor icon of a pictogram.
   *
   * @param {StatusMessageIcon} value - The pictogram.
   * @returns {string} The icon's name.
   */
  protected iconOf(value: StatusMessageIcon): string {
    return statusMessageIcon(value).icon;
  }
  // #endregion
}
