import { formatDate } from '@angular/common';
import {
  Component,
  computed,
  inject,
  input,
  type InputSignal,
  LOCALE_ID,
  output,
  type OutputEmitterRef,
  type Signal,
} from '@angular/core';
import { CwButton } from '@cadenway/ui/components/button';
import { CwSkeleton } from '@cadenway/ui/components/skeleton';
import { NgIcon } from '@ng-icons/core';

import { injectAccountDatePattern } from '@features/account/ports/account-preferences';

import type { PendingOwnershipTransfer } from '../../../models/ownership-transfer/ownership-transfer.interface';

/**
 * Component OwnershipTransferCard
 *
 * @description
 * The `Danger zone` card of the General section (`Organisation.dc.html` lines 213-223), for the
 * owner: its `Transfer ownership` row, then the projected content, the page's
 * `OrganizationDeletionRow`. The transfer row's text follows the transfer: the mockup's `You will become an administrator. The new
 * owner manages billing.` with `Transfer` (`transferRequested`); for a pending request, who must
 * accept it and by when, with `Cancel the request` (`cancelled`); for an expired one, when it
 * lapsed, with `Transfer` again. While the transfers are not served (`unavailable`) the row says
 * so and `Transfer` is disabled; a failed read says so with `Retry` (`retried`); while read, a
 * skeleton line replaces the text. It holds no state.
 */
@Component({
  selector: 'cw-ownership-transfer-card',
  imports: [CwButton, CwSkeleton, NgIcon],
  template: `
    <section
      class="flex flex-col rounded-xl border border-border bg-card"
      aria-labelledby="general-danger-title"
      data-testid="ownership-transfer"
    >
      <h2 id="general-danger-title" class="px-4 pt-4 text-base leading-5 font-semibold">
        <ng-container i18n="@@organization.general.danger-zone">Danger zone</ng-container>
      </h2>
      <div class="flex flex-wrap items-center gap-4 border-b border-border p-4">
        <div class="flex min-w-0 flex-1 basis-64 flex-col gap-0.5">
          <span class="leading-5 font-medium" i18n="@@organization.general.transfer-title"
            >Transfer ownership</span
          >
          @if (loading()) {
            <div cwSkeleton class="mt-1 h-3 w-3/4" aria-hidden="true"></div>
          } @else {
            <span
              class="text-sm text-muted-foreground"
              [attr.role]="failed() || unavailable() ? 'status' : null"
              data-testid="ownership-transfer-text"
              >{{ text() }}</span
            >
          }
        </div>
        @if (failed()) {
          <button
            cwButton
            type="button"
            variant="outline"
            (click)="retried.emit()"
            data-testid="ownership-transfer-retry"
          >
            <ng-icon name="phosphorArrowClockwiseBold" aria-hidden="true" />
            <ng-container i18n="@@organization.general.transfer-retry">Retry</ng-container>
          </button>
        } @else if (transfer() !== null && !transfer()?.expired) {
          <button
            cwButton
            type="button"
            variant="outline"
            [loading]="pending() === 'cancel'"
            [disabled]="pending() !== null"
            (click)="cancelled.emit()"
            data-testid="ownership-transfer-cancel"
          >
            <ng-container i18n="@@organization.general.transfer-cancel"
              >Cancel the request</ng-container
            >
          </button>
        } @else {
          <button
            cwButton
            type="button"
            variant="outline"
            [disabled]="loading() || unavailable() || pending() !== null"
            (click)="transferRequested.emit()"
            data-testid="ownership-transfer-open"
          >
            <ng-container i18n="@@organization.general.transfer-open">Transfer</ng-container>
          </button>
        }
      </div>
      <ng-content />
    </section>
  `,
})
export class OwnershipTransferCard {
  // #region Properties
  /**
   * Property transfer
   *
   * @description
   * The pending or expired transfer, or null.
   *
   * @type {InputSignal<PendingOwnershipTransfer | null>}
   * @readonly
   */
  public readonly transfer: InputSignal<PendingOwnershipTransfer | null> =
    input<PendingOwnershipTransfer | null>(null);

  /**
   * Property loading
   *
   * @description
   * Whether the transfer is being read.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly loading: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property failed
   *
   * @description
   * Whether the read failed.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly failed: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property unavailable
   *
   * @description
   * Whether the transfers are not served yet.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly unavailable: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property pending
   *
   * @description
   * The write under way, or null.
   *
   * @type {InputSignal<'request' | 'cancel' | null>}
   * @readonly
   */
  public readonly pending: InputSignal<'request' | 'cancel' | null> = input<
    'request' | 'cancel' | null
  >(null);

  /**
   * Property transferRequested
   *
   * @description
   * Emits when `Transfer` is pressed.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly transferRequested: OutputEmitterRef<void> = output();

  /**
   * Property cancelled
   *
   * @description
   * Emits when `Cancel the request` is pressed.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly cancelled: OutputEmitterRef<void> = output();

  /**
   * Property retried
   *
   * @description
   * Emits when `Retry` of a failed read is pressed.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly retried: OutputEmitterRef<void> = output();

  /**
   * Property locale
   *
   * @description
   * Locale of the build.
   *
   * @type {string}
   * @readonly
   */
  private readonly locale: string = inject(LOCALE_ID);

  /**
   * Property datePattern
   *
   * @description
   * The account's date format.
   *
   * @type {Signal<string>}
   * @readonly
   */
  private readonly datePattern: Signal<string> = injectAccountDatePattern('mediumDate');

  /**
   * Property text
   *
   * @description
   * The row's text for the transfer's state.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly text: Signal<string> = computed((): string => {
    if (this.failed()) {
      return $localize`:@@organization.general.transfer-failed:The transfer of ownership could not be loaded.`;
    }
    if (this.unavailable()) {
      return $localize`:@@organization.general.transfer-unavailable:The transfer of ownership is not available yet.`;
    }
    const transfer: PendingOwnershipTransfer | null = this.transfer();
    if (transfer === null) {
      return $localize`:@@organization.general.transfer-lead:You will become an administrator. The new owner manages billing.`;
    }
    const name: string =
      transfer.recipientName ??
      $localize`:@@organization.general.transfer-deleted-account:a deleted account`;
    const date: string = formatDate(transfer.expiresAt, this.datePattern(), this.locale);
    return transfer.expired
      ? $localize`:@@organization.general.transfer-expired:The request to ${name}:name: expired on ${date}:date: without an answer.`
      : $localize`:@@organization.general.transfer-pending:Transfer request sent: ${name}:name: must accept it by ${date}:date:.`;
  });
  // #endregion
}
