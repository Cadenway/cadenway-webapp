import {
  booleanAttribute,
  Component,
  input,
  type InputSignal,
  type InputSignalWithTransform,
  model,
  type ModelSignal,
  output,
  type OutputEmitterRef,
} from '@angular/core';
import {
  CwCombobox,
  CwComboboxEmpty,
  CwComboboxOption,
  CwComboboxTrigger,
} from '@cadenway/ui/components/combobox';
import { CwButton } from '@cadenway/ui/components/button';
import { NgIcon } from '@ng-icons/core';

import { TASK_COMBOBOX_LABELS } from '../../../constants/task-brick-labels/task-brick-labels.constants';
import type { Person } from '../../../models/person/person.interface';

/**
 * Component TaskPeoplePicker
 *
 * @description
 * The assignees property (`App.dc.html` near line 2915): a multi-check `cw-combobox` of the
 * organization's people, searchable by name, the current user marked `(me)`. The trigger
 * (`cwComboboxTrigger`, `App.dc.html` lines 2911-2914) shows a person icon and `Assign` (muted)
 * when nobody is chosen, otherwise the initials of the first three and the person's name for one
 * or `n people` for more. The chosen user ids are a two-way `value`.
 */
@Component({
  selector: 'cw-task-people-picker',
  imports: [CwButton, CwCombobox, CwComboboxEmpty, CwComboboxOption, CwComboboxTrigger, NgIcon],
  providers: [TASK_COMBOBOX_LABELS],
  template: `
    <cw-combobox
      multiple
      minWidth="56"
      size="sm"
      [value]="value()"
      (valueChange)="choose($event)"
      [loading]="loading()"
      [disabled]="disabled()"
      [summary]="summary"
      placeholder="Assign"
      i18n-placeholder="@@task.people-picker.placeholder"
      searchPlaceholder="Search for a person…"
      i18n-searchPlaceholder="@@task.people-picker.search"
      ariaLabel="Assignees"
      i18n-ariaLabel="@@task.people-picker.label"
    >
      <ng-template cwComboboxTrigger let-values>
        @if (values.length === 0) {
          <ng-icon
            name="phosphorUserBold"
            size="0.875rem"
            class="shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
        } @else {
          <span class="flex -space-x-0.5" aria-hidden="true">
            @for (person of chosen(values).slice(0, 3); track person.id) {
              <span
                class="flex size-4 items-center justify-center rounded-full bg-secondary text-[8px] leading-none font-semibold text-secondary-foreground ring-2 ring-popover"
                >{{ person.initials }}</span
              >
            }
          </span>
        }
        <span class="truncate" [class.text-muted-foreground]="values.length === 0">{{
          triggerText(values)
        }}</span>
      </ng-template>
      @if (failed()) {
        <cw-combobox-empty
          ><span role="alert" i18n="@@task.create.read-failed"
            >Could not load this information.</span
          >
          <button cwButton type="button" size="xs" (click)="retry.emit()">
            {{ retryLabel }}
          </button></cw-combobox-empty
        >
      }
      @for (person of failed() ? [] : people(); track person.id) {
        <cw-combobox-option [value]="person.id" [keywords]="[person.name]">
          <span
            class="flex size-5 shrink-0 items-center justify-center rounded-full bg-secondary text-[10px] leading-none font-semibold text-secondary-foreground"
            aria-hidden="true"
            >{{ person.initials }}</span
          >
          @if (person.id === currentUserId()) {
            <span i18n="@@task.people-picker.me">{{ person.name }} (me)</span>
          } @else {
            <span>{{ person.name }}</span>
          }
        </cw-combobox-option>
      }
    </cw-combobox>
  `,
})
export class TaskPeoplePicker {
  // #region Properties
  /**
   * Property retryLabel
   *
   * @description
   * Label of the `Retry` button of a failed read.
   *
   * @type {string}
   * @readonly
   */
  protected readonly retryLabel: string = $localize`:@@task.retry:Retry`;

  /**
   * Property failed
   *
   * @description
   * Whether the people could not be loaded.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly failed: InputSignal<boolean> = input(false);

  /**
   * Property retry
   *
   * @description
   * Requests another people read.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly retry: OutputEmitterRef<void> = output();

  /**
   * Property people
   *
   * @description
   * People who can be chosen.
   *
   * @type {InputSignal<readonly Person[]>}
   * @readonly
   */
  public readonly people: InputSignal<readonly Person[]> = input<readonly Person[]>([]);

  /**
   * Property currentUserId
   *
   * @description
   * User id of the person using the app, marked `(me)`.
   *
   * @type {InputSignal<string | null>}
   * @readonly
   */
  public readonly currentUserId: InputSignal<string | null> = input<string | null>(null);

  /**
   * Property loading
   *
   * @description
   * Whether the people are still being read.
   *
   * @type {InputSignalWithTransform<boolean, unknown>}
   * @readonly
   */
  public readonly loading: InputSignalWithTransform<boolean, unknown> = input(false, {
    transform: booleanAttribute,
  });

  /**
   * Property disabled
   *
   * @description
   * Whether the choice cannot be changed.
   *
   * @type {InputSignalWithTransform<boolean, unknown>}
   * @readonly
   */
  public readonly disabled: InputSignalWithTransform<boolean, unknown> = input(false, {
    transform: booleanAttribute,
  });

  /**
   * Property value
   *
   * @description
   * User ids of the chosen people, two-way.
   *
   * @type {ModelSignal<readonly string[]>}
   * @readonly
   */
  public readonly value: ModelSignal<readonly string[]> = model<readonly string[]>([]);

  /**
   * Property summary
   *
   * @description
   * Trigger text for several people (`3 people`).
   *
   * @type {(count: number) => string}
   * @readonly
   */
  protected readonly summary: (count: number) => string = (count: number): string =>
    $localize`:@@task.people-picker.summary:${count}:count: people`;

  /**
   * Property placeholder
   *
   * @description
   * Trigger text when nobody is chosen.
   *
   * @type {string}
   * @readonly
   */
  protected readonly placeholder: string = $localize`:@@task.people-picker.placeholder:Assign`;
  // #endregion

  // #region Methods
  /**
   * Method chosen
   *
   * @description
   * The chosen people the list holds, in the trigger's order.
   *
   * @param {readonly unknown[]} values - The chosen user ids.
   * @returns {readonly Person[]} The people.
   */
  protected chosen(values: readonly unknown[]): readonly Person[] {
    const people: readonly Person[] = this.people();
    return values.flatMap((id: unknown): Person[] => {
      const person: Person | undefined = people.find((item: Person): boolean => item.id === id);
      return person ? [person] : [];
    });
  }

  /**
   * Method triggerText
   *
   * @description
   * The trigger's text: `Assign`, the one person's name (without `(me)`), or `n people`.
   *
   * @param {readonly unknown[]} values - The chosen user ids.
   * @returns {string} The text.
   */
  protected triggerText(values: readonly unknown[]): string {
    if (values.length === 0) return this.placeholder;
    if (values.length > 1) return this.summary(values.length);
    return this.chosen(values)[0]?.name ?? this.summary(1);
  }

  /**
   * Method choose
   *
   * @description
   * Takes the combobox's new choice as the value.
   *
   * @param {unknown} value - What the combobox emits: the chosen ids.
   */
  protected choose(value: unknown): void {
    this.value.set(
      Array.isArray(value) ? value.filter((id: unknown) => typeof id === 'string') : [],
    );
  }
  // #endregion
}
