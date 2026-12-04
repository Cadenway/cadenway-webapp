import { BreakpointObserver } from '@angular/cdk/layout';
import { Component, computed, inject, input, type InputSignal, type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { type FieldTree, FormField } from '@angular/forms/signals';
import {
  CwAutocomplete,
  CwAutocompleteOption,
  CwAutocompleteTrigger,
  provideCwAutocompleteLabels,
} from '@cadenway/ui/components/autocomplete';
import { CwIconPicker, provideCwIconPickerLabels } from '@cadenway/ui/components/icon-picker';
import {
  CwInputGroup,
  CwInputGroupAddon,
  CwInputGroupInput,
  CwInputGroupText,
} from '@cadenway/ui/components/input-group';
import { CwToggleGroup, CwToggleGroupItem } from '@cadenway/ui/components/toggle-group';
import { NgIcon } from '@ng-icons/core';
import { map } from 'rxjs';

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
 * Where the editor shows: in the status dialog (`dialog`, the field named by a hidden label) or in
 * the profile's `Status and availability` card (`card`, a visible label and a smaller field).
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
 * - The icon button at the start of the field (`cw-icon-picker`, titled `Choose the icon`) opens
 *   the pictograms in a `Message icon` listbox. The arrows move, a click, Enter or Space picks
 *   and closes it, and focus returns to the button, named `Message icon: <name>. Change`.
 * - The text field (`What are you doing?`) takes 80 UTF-16 code units at most (`maxlength`) and
 *   counts them (`n / 80`, the field's description), `maxlength` coming from the form's rules;
 *   the form's error shows under it once touched.
 * - The text field is the combobox of a `cw-autocomplete` named `Suggestions`: the presets whose
 *   text contains the typed one (case-insensitive) show below the whole input group, as wide as
 *   it, with their pictogram; an empty field shows all of them on focus, click or ↓ and keeps them
 *   open once cleared; the draft's one is checked; ↓ ↑
 *   highlight, Enter or a click picks one, which sets the text and the pictogram; Escape, or Enter
 *   with none highlighted, closes the list keeping the text without submitting, and Enter with the
 *   list closed submits the form. Free text stays valid; `Clear after` is left as it is.
 * - `Clear after` is a single-choice `cw-toggle-group` of the five choices.
 *
 * The whole editor is read-only while the form disables the draft. It is presentational: it writes the draft through the form's fields and emits
 * nothing.
 */
@Component({
  selector: 'cw-status-message-editor',
  imports: [
    CwAutocomplete,
    CwAutocompleteOption,
    CwAutocompleteTrigger,
    CwInputGroup,
    CwInputGroupAddon,
    CwInputGroupInput,
    CwIconPicker,
    CwInputGroupText,
    CwToggleGroup,
    CwToggleGroupItem,
    FormField,
    NgIcon,
  ],
  host: { class: 'flex flex-col gap-4' },
  providers: [
    provideCwIconPickerLabels(() => ({
      name: $localize`:@@account.status-message.icon-list:Message icon`,
      choose: $localize`:@@account.status-message.icon-tooltip:Choose the icon`,
      current: (name: string, option: string): string =>
        $localize`:@@account.status-message.icon-current:${name}:name:: ${option}:icon:. Change`,
    })),
    provideCwAutocompleteLabels(() => ({
      loading: $localize`:@@account.status-message.suggestions-loading:Searching…`,
      empty: (query: string): string =>
        $localize`:@@account.status-message.suggestions-empty:No suggestion: Enter keeps “${query}:query:”.`,
      aria: $localize`:@@account.status-message.suggestions:Suggestions`,
      results: (count: number): string =>
        count === 1
          ? $localize`:@@account.status-message.suggestions-one:1 suggestion`
          : $localize`:@@account.status-message.suggestions-count:${count}:count: suggestions`,
    })),
  ],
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
   * Property iconColumns
   *
   * @description
   * The picker drops one column below 360 px to leave room beside the profile field's inset.
   * The picker uses the same count for the visible grid and vertical arrow navigation.
   *
   * @type {Signal<number>}
   * @readonly
   */
  protected readonly iconColumns: Signal<number> = toSignal(
    inject(BreakpointObserver)
      .observe('(max-width: 359.98px)')
      .pipe(map((state) => (state.matches ? 6 : 7))),
    { initialValue: 7 },
  );

  /**
   * Property matchingPresets
   *
   * @description
   * The suggestions whose text contains the field's text, case-insensitively, in the presets'
   * order; all of them while the field is empty or blank.
   *
   * @type {Signal<readonly StatusMessagePreset[]>}
   * @readonly
   */
  protected readonly matchingPresets: Signal<readonly StatusMessagePreset[]> = computed(
    (): readonly StatusMessagePreset[] => {
      const typed: string = this.form().text().value().trim().toLocaleLowerCase();
      if (typed === '') return STATUS_MESSAGE_PRESETS;
      return STATUS_MESSAGE_PRESETS.filter((preset: StatusMessagePreset) =>
        preset.text.toLocaleLowerCase().includes(typed),
      );
    },
  );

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
   * the text field (and so its suggestions) follows its field state, and the icon button and the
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
   * Method keepTypedText
   *
   * @description
   * Enter on the text field while its suggestions are open and none is highlighted (the empty
   * message, or the list before ↓): the autocomplete keeps the text but lets the key through, so the
   * form would submit. This closes the list instead and keeps the draft; with the list closed,
   * Enter submits as usual, and a highlighted suggestion is still chosen by the autocomplete. It
   * reads the field's combobox state as it was before this key, so the order of the key listeners
   * does not matter, and closes the list through the field's own Escape key, which the
   * autocomplete handles without letting it reach the dialog.
   *
   * @param {Event} event - The Enter keydown on the text field.
   */
  protected keepTypedText(event: Event): void {
    const field: EventTarget | null = event.currentTarget;
    if (!(field instanceof HTMLInputElement)) return;
    if (field.getAttribute('aria-expanded') !== 'true') return;
    if (field.hasAttribute('aria-activedescendant')) return;
    event.preventDefault();
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  }

  /**
   * Method pickIcon
   *
   * @description
   * Sets the pictogram picked in the picker.
   *
   * @param {unknown} value - The picker's new value.
   */
  protected pickIcon(value: unknown): void {
    if (this.locked()) return;
    const option: StatusMessageIconOption | undefined = STATUS_MESSAGE_ICONS.find(
      (candidate: StatusMessageIconOption) => candidate.value === value,
    );
    if (option !== undefined) this.form().icon().value.set(option.value);
  }

  /**
   * Method pickPreset
   *
   * @description
   * Sets the text and the pictogram of the suggestion picked in the field's list.
   *
   * @param {unknown} key - The picked suggestion's key.
   */
  protected pickPreset(key: unknown): void {
    if (this.locked()) return;
    const preset: StatusMessagePreset | undefined = STATUS_MESSAGE_PRESETS.find(
      (candidate: StatusMessagePreset) => candidate.key === key,
    );
    if (preset === undefined) return;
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
   * @param {unknown} value - The picker's new value.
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
   * @returns {boolean} True when checked in the list.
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
