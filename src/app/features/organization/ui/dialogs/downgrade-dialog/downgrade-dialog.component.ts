import {
  Component,
  computed,
  inject,
  input,
  type InputSignal,
  LOCALE_ID,
  model,
  type ModelSignal,
  output,
  type OutputEmitterRef,
  type Signal,
} from '@angular/core';
import {
  CwAlertDialog,
  CwAlertDialogAction,
  CwAlertDialogCancel,
  CwAlertDialogDescription,
  CwAlertDialogMedia,
  CwAlertDialogTitle,
} from '@cadenway/ui/components/alert-dialog';
import { CwButton } from '@cadenway/ui/components/button';
import { NgIcon } from '@ng-icons/core';

import {
  billingDate,
  storageAmount,
} from '../../../models/subscription-details/billing-format.util';
import type { UsageOverPlan } from '../../../state/billing-details/billing-details.store';
import { planName } from '../../../utils/plan-label/plan-label.util';

/**
 * Interface DowngradeUsage
 *
 * @description
 * The usage the dialog compares with the Free plan; the storage is null while unknown.
 */
export interface DowngradeUsage {
  // #region Properties
  /**
   * Property seatsInUse
   *
   * @description
   * Seats in use.
   *
   * @type {number}
   * @readonly
   */
  readonly seatsInUse: number;

  /**
   * Property seatLimit
   *
   * @description
   * Seats of the Free plan, or null when it publishes none.
   *
   * @type {number | null}
   * @readonly
   */
  readonly seatLimit: number | null;

  /**
   * Property storageBytesUsed
   *
   * @description
   * Attachment bytes in use, or null while unknown.
   *
   * @type {number | null}
   * @readonly
   */
  readonly storageBytesUsed: number | null;

  /**
   * Property storageByteLimit
   *
   * @description
   * Storage of the Free plan in bytes, or null when it publishes none.
   *
   * @type {number | null}
   * @readonly
   */
  readonly storageByteLimit: number | null;
  // #endregion
}

/**
 * Component DowngradeDialog
 *
 * @description
 * `Switch to the Free plan?` of `Organisation.dc.html` lines 688-694: what the Free plan accepts
 * and what the organization uses, then either what to remove first (`Downgrade` disabled) or when
 * the change takes effect. Billing's own figures (`409 billing.usage-exceeds-plan`, `refused`)
 * replace the page's once it refused the change. `Keep <plan>` closes it.
 *
 * Presentational: `Downgrade` emits `confirmed`; the page closes the dialog once Billing answered.
 */
@Component({
  selector: 'cw-downgrade-dialog',
  imports: [
    CwAlertDialog,
    CwAlertDialogAction,
    CwAlertDialogCancel,
    CwAlertDialogDescription,
    CwAlertDialogMedia,
    CwAlertDialogTitle,
    CwButton,
    NgIcon,
  ],
  templateUrl: './downgrade-dialog.component.html',
})
export class DowngradeDialog {
  // #region Properties
  /**
   * Property open
   *
   * @description
   * Whether the dialog is open.
   *
   * @type {ModelSignal<boolean>}
   * @readonly
   */
  public readonly open: ModelSignal<boolean> = model<boolean>(false);

  /**
   * Property organizationName
   *
   * @description
   * Name of the organization.
   *
   * @type {InputSignal<string>}
   * @readonly
   */
  public readonly organizationName: InputSignal<string> = input.required<string>();

  /**
   * Property currentPlan
   *
   * @description
   * Key of the plan kept by `Keep <plan>`.
   *
   * @type {InputSignal<string>}
   * @readonly
   */
  public readonly currentPlan: InputSignal<string> = input.required<string>();

  /**
   * Property usage
   *
   * @description
   * The usage and the Free plan's limits as the page knows them.
   *
   * @type {InputSignal<DowngradeUsage>}
   * @readonly
   */
  public readonly usage: InputSignal<DowngradeUsage> = input.required<DowngradeUsage>();

  /**
   * Property refused
   *
   * @description
   * Billing's figures after it refused the change, which replace the page's, or null.
   *
   * @type {InputSignal<UsageOverPlan | null>}
   * @readonly
   */
  public readonly refused: InputSignal<UsageOverPlan | null> = input<UsageOverPlan | null>(null);

  /**
   * Property renewsAt
   *
   * @description
   * The renewal, when the change takes effect, or null while unknown.
   *
   * @type {InputSignal<string | null>}
   * @readonly
   */
  public readonly renewsAt: InputSignal<string | null> = input<string | null>(null);

  /**
   * Property pending
   *
   * @description
   * Whether the change waits for Billing.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly pending: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property confirmed
   *
   * @description
   * Emitted by `Downgrade`.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly confirmed: OutputEmitterRef<void> = output();

  /**
   * Property locale
   *
   * @description
   * Locale of the figures and the date.
   *
   * @type {string}
   * @readonly
   */
  private readonly locale: string = inject(LOCALE_ID);

  /**
   * Property figures
   *
   * @description
   * The figures shown: Billing's after a refusal, else the page's.
   *
   * @type {Signal<DowngradeUsage>}
   * @readonly
   */
  private readonly figures: Signal<DowngradeUsage> = computed(
    (): DowngradeUsage => this.refused() ?? this.usage(),
  );

  /**
   * Property seatsOver
   *
   * @description
   * Members to remove first.
   *
   * @type {Signal<number>}
   * @readonly
   */
  private readonly seatsOver: Signal<number> = computed((): number => {
    const { seatsInUse, seatLimit }: DowngradeUsage = this.figures();
    return seatLimit === null ? 0 : Math.max(0, seatsInUse - seatLimit);
  });

  /**
   * Property storageOver
   *
   * @description
   * Bytes to free first.
   *
   * @type {Signal<number>}
   * @readonly
   */
  private readonly storageOver: Signal<number> = computed((): number => {
    const { storageBytesUsed, storageByteLimit }: DowngradeUsage = this.figures();
    return storageBytesUsed === null || storageByteLimit === null
      ? 0
      : Math.max(0, storageBytesUsed - storageByteLimit);
  });

  /**
   * Property blocked
   *
   * @description
   * Whether the organization uses more than the Free plan allows, which disables `Downgrade`.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly blocked: Signal<boolean> = computed(
    (): boolean => this.refused() !== null || this.seatsOver() > 0 || this.storageOver() > 0,
  );

  /**
   * Property title
   *
   * @description
   * `Switch to the Free plan?`.
   *
   * @type {string}
   * @readonly
   */
  protected readonly title: string = $localize`:@@organization.billing.downgrade-title:Switch to the ${planName('free')}:plan: plan?`;

  /**
   * Property keepLabel
   *
   * @description
   * `Keep <plan>`.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly keepLabel: Signal<string> = computed(
    (): string =>
      $localize`:@@organization.billing.keep-plan:Keep ${planName(this.currentPlan())}:plan:`,
  );

  /**
   * Property description
   *
   * @description
   * What the Free plan accepts and the organization uses, then what to remove first or when the
   * change takes effect.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly description: Signal<string> = computed((): string => {
    const figures: DowngradeUsage = this.figures();
    const plan: string = planName('free');
    const name: string = this.organizationName();
    const used: number = figures.seatsInUse;
    const gb: string = $localize`:@@organization.billing.unit-gb:GB`;
    const tb: string = $localize`:@@organization.billing.unit-tb:TB`;
    const parts: string[] = [];
    if (figures.seatLimit !== null && figures.storageByteLimit !== null) {
      const seats: number = figures.seatLimit;
      const storage: string = storageAmount(figures.storageByteLimit, this.locale, gb, tb);
      parts.push(
        figures.storageBytesUsed === null
          ? $localize`:@@organization.billing.downgrade-limits-seats:The ${plan}:plan: plan accepts ${seats}:seats: members and ${storage}:storage:: ${name}:organization: has ${used}:used:.`
          : $localize`:@@organization.billing.downgrade-limits:The ${plan}:plan: plan accepts ${seats}:seats: members and ${storage}:storage:: ${name}:organization: has ${used}:used: and uses ${storageAmount(figures.storageBytesUsed, this.locale, gb, tb)}:usedStorage:.`,
      );
    }
    const members: number = this.seatsOver();
    const space: string = storageAmount(this.storageOver(), this.locale, gb, tb);
    if (members > 0 && this.storageOver() > 0) {
      parts.push(
        members === 1
          ? $localize`:@@organization.billing.downgrade-first-both-one:First, remove 1 member and free up ${space}:storage:.`
          : $localize`:@@organization.billing.downgrade-first-both:First, remove ${members}:count: members and free up ${space}:storage:.`,
      );
    } else if (members > 0) {
      parts.push(
        members === 1
          ? $localize`:@@organization.billing.downgrade-first-member-one:First, remove 1 member.`
          : $localize`:@@organization.billing.downgrade-first-members:First, remove ${members}:count: members.`,
      );
    } else if (this.storageOver() > 0) {
      parts.push(
        $localize`:@@organization.billing.downgrade-first-storage:First, free up ${space}:storage:.`,
      );
    } else if (this.refused() !== null) {
      parts.push(
        $localize`:@@organization.billing.downgrade-refused:Billing finds the usage above the ${plan}:plan: plan.`,
      );
    } else {
      const renewal: string | null = this.renewsAt();
      parts.push(
        renewal === null
          ? $localize`:@@organization.billing.downgrade-at-renewal:The change takes effect at the renewal.`
          : $localize`:@@organization.billing.downgrade-effective:The change takes effect at the renewal on ${billingDate(renewal, this.locale)}:date:.`,
      );
    }
    return parts.join(' ');
  });
  // #endregion

  // #region Methods
  /**
   * Method confirm
   *
   * @description
   * Emits the confirmation unless blocked or waiting.
   */
  protected confirm(): void {
    if (!this.blocked() && !this.pending()) this.confirmed.emit();
  }
  // #endregion
}
