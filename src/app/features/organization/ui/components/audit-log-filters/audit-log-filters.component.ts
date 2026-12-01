import {
  Component,
  computed,
  input,
  type InputSignal,
  output,
  type OutputEmitterRef,
  type Signal,
} from '@angular/core';
import { CwButton } from '@cadenway/ui/components/button';
import { CwSelect, CwSelectOption } from '@cadenway/ui/components/select';
import { NgIcon } from '@ng-icons/core';

import type {
  AuditActorFilter,
  AuditCategory,
  AuditPeriod,
} from '../../../models/audit-entry/audit-entry.interface';
import { actorName } from '../audit-log-table/audit-log-table.component';

/**
 * Type AuditCategoryChoice
 *
 * @description
 * A choice of the category filter: a category, or `all`.
 *
 * @type {AuditCategory | 'all'}
 */
type AuditCategoryChoice = AuditCategory | 'all';

/**
 * Interface FilterOption
 *
 * @description
 * One option of a filter select.
 */
interface FilterOption<T> {
  // #region Properties
  /**
   * Property value
   *
   * @description
   * The value chosen.
   *
   * @type {T}
   * @readonly
   */
  readonly value: T;

  /**
   * Property label
   *
   * @description
   * What the option shows.
   *
   * @type {string}
   * @readonly
   */
  readonly label: string;
  // #endregion
}

/**
 * Component AuditLogFilters
 *
 * @description
 * The filters of the `Audit log`, which the mockup does not draw and the contract serves
 * (`listAuditLog`): the category (`All categories`, `Organization`, `Members`, `Invitations`,
 * `Billing`), the period (`Whole log`, `Last 24 hours`, `Last 7 days`, `Last 30 days`) and, once
 * an author was picked in the table, a removable chip naming them (`actorCleared`). They are what
 * an export refused for its size needs to fit. It holds no state.
 */
@Component({
  selector: 'cw-audit-log-filters',
  imports: [CwButton, CwSelect, CwSelectOption, NgIcon],
  template: `
    <div class="flex flex-wrap items-center gap-2" role="group" [attr.aria-label]="groupLabel">
      <cw-select
        size="sm"
        class="w-48"
        ariaLabel="Category"
        i18n-ariaLabel="@@organization.audit-log.category"
        [value]="categoryChoice()"
        (valueChange)="pickCategory($event)"
        data-testid="audit-log-category"
      >
        @for (option of categories; track option.value) {
          <cw-select-option [value]="option.value">{{ option.label }}</cw-select-option>
        }
      </cw-select>
      <cw-select
        size="sm"
        class="w-44"
        ariaLabel="Period"
        i18n-ariaLabel="@@organization.audit-log.period"
        [value]="period()"
        (valueChange)="pickPeriod($event)"
        data-testid="audit-log-period"
      >
        @for (option of periods; track option.value) {
          <cw-select-option [value]="option.value">{{ option.label }}</cw-select-option>
        }
      </cw-select>
      @if (actorLabel(); as label) {
        <span
          class="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-muted ps-2.5 pe-0.5 text-xs font-medium"
          data-testid="audit-log-actor"
        >
          {{ label }}
          <button
            cwButton
            type="button"
            variant="ghost"
            size="icon-xs"
            [attr.aria-label]="clearActorLabel()"
            (click)="actorCleared.emit()"
            data-testid="audit-log-actor-clear"
          >
            <ng-icon name="phosphorXBold" aria-hidden="true" />
          </button>
        </span>
      }
    </div>
  `,
})
export class AuditLogFilters {
  // #region Properties
  /**
   * Property category
   *
   * @description
   * The category kept, null for every category.
   *
   * @type {InputSignal<AuditCategory | null>}
   * @readonly
   */
  public readonly category: InputSignal<AuditCategory | null> = input<AuditCategory | null>(null);

  /**
   * Property period
   *
   * @description
   * The period kept.
   *
   * @type {InputSignal<AuditPeriod>}
   * @readonly
   */
  public readonly period: InputSignal<AuditPeriod> = input<AuditPeriod>('all');

  /**
   * Property actor
   *
   * @description
   * The author kept, null for everybody.
   *
   * @type {InputSignal<AuditActorFilter | null>}
   * @readonly
   */
  public readonly actor: InputSignal<AuditActorFilter | null> = input<AuditActorFilter | null>(
    null,
  );

  /**
   * Property categoryChanged
   *
   * @description
   * Emits the category chosen, null for every category.
   *
   * @type {OutputEmitterRef<AuditCategory | null>}
   * @readonly
   */
  public readonly categoryChanged: OutputEmitterRef<AuditCategory | null> =
    output<AuditCategory | null>();

  /**
   * Property periodChanged
   *
   * @description
   * Emits the period chosen.
   *
   * @type {OutputEmitterRef<AuditPeriod>}
   * @readonly
   */
  public readonly periodChanged: OutputEmitterRef<AuditPeriod> = output<AuditPeriod>();

  /**
   * Property actorCleared
   *
   * @description
   * Emits when the author chip is removed.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly actorCleared: OutputEmitterRef<void> = output();

  /**
   * Property groupLabel
   *
   * @description
   * Accessible name of the filters.
   *
   * @type {string}
   * @readonly
   */
  protected readonly groupLabel: string = $localize`:@@organization.audit-log.filters:Filters`;

  /**
   * Property categories
   *
   * @description
   * The category options, in the order of `AuditCategory`.
   *
   * @type {readonly FilterOption<AuditCategoryChoice>[]}
   * @readonly
   */
  protected readonly categories: readonly FilterOption<AuditCategoryChoice>[] = [
    { value: 'all', label: $localize`:@@organization.audit-log.category-all:All categories` },
    {
      value: 'organization',
      label: $localize`:@@organization.audit-log.category-organization:Organization`,
    },
    { value: 'members', label: $localize`:@@organization.audit-log.category-members:Members` },
    {
      value: 'invitations',
      label: $localize`:@@organization.audit-log.category-invitations:Invitations`,
    },
    { value: 'billing', label: $localize`:@@organization.audit-log.category-billing:Billing` },
  ];

  /**
   * Property periods
   *
   * @description
   * The period options.
   *
   * @type {readonly FilterOption<AuditPeriod>[]}
   * @readonly
   */
  protected readonly periods: readonly FilterOption<AuditPeriod>[] = [
    { value: 'all', label: $localize`:@@organization.audit-log.period-all:Whole log` },
    { value: 'day', label: $localize`:@@organization.audit-log.period-day:Last 24 hours` },
    { value: 'week', label: $localize`:@@organization.audit-log.period-week:Last 7 days` },
    { value: 'month', label: $localize`:@@organization.audit-log.period-month:Last 30 days` },
  ];

  /**
   * Property categoryChoice
   *
   * @description
   * The category select's value.
   *
   * @type {Signal<AuditCategoryChoice>}
   * @readonly
   */
  protected readonly categoryChoice: Signal<AuditCategoryChoice> = computed(
    (): AuditCategoryChoice => this.category() ?? 'all',
  );

  /**
   * Property actorLabel
   *
   * @description
   * The chip of the author kept, or null.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly actorLabel: Signal<string | null> = computed((): string | null => {
    const actor: AuditActorFilter | null = this.actor();
    if (actor === null) return null;
    const name: string = actorName(actor.actor);
    return $localize`:@@organization.audit-log.actor-chip:Author: ${name}:name:`;
  });

  /**
   * Property clearActorLabel
   *
   * @description
   * Accessible name of the chip's remove button.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly clearActorLabel: Signal<string> = computed((): string => {
    const actor: AuditActorFilter | null = this.actor();
    const name: string = actor === null ? '' : actorName(actor.actor);
    return $localize`:@@organization.audit-log.actor-clear:Show the actions of everybody, not only ${name}:name:`;
  });
  // #endregion

  // #region Methods
  /**
   * Method pickCategory
   *
   * @description
   * Emits the category chosen.
   *
   * @param {AuditCategoryChoice | null} choice - The option.
   */
  protected pickCategory(choice: AuditCategoryChoice | null): void {
    const category: AuditCategory | null = choice === null || choice === 'all' ? null : choice;
    if (category !== this.category()) this.categoryChanged.emit(category);
  }

  /**
   * Method pickPeriod
   *
   * @description
   * Emits the period chosen.
   *
   * @param {AuditPeriod | null} period - The option.
   */
  protected pickPeriod(period: AuditPeriod | null): void {
    const chosen: AuditPeriod = period ?? 'all';
    if (chosen !== this.period()) this.periodChanged.emit(chosen);
  }
  // #endregion
}
