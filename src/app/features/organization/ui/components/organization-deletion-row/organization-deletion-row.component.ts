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

import type { OrganizationDeletionImpact } from '../../../models/organization-deletion/organization-deletion.interface';
import {
  type DeletionImpactPhrases,
  deletionImpactPhrases,
} from '../../../utils/deletion-impact/deletion-impact.util';

/**
 * Component OrganizationDeletionRow
 *
 * @description
 * The `Delete organization` row of the owner's `Danger zone` (`Organisation.dc.html` lines
 * 219-222), projected into `OwnershipTransferCard` below the transfer row. Its text is the
 * mockup's `6 spaces, 1,284 tasks and 1.2 GB of files deleted after 30 days.` from the impact
 * read; a part the gateway could not read is left out (`6 spaces and 1,284 tasks deleted after 30
 * days.`, `1.2 GB of files deleted after 30 days.`), and without both the row says who loses
 * access instead. The destructive `Delete organization` button emits `deleteRequested`; it is
 * disabled while the impact is read, while the deletion is not served (`unavailable`, which the
 * row says) and while a scheduling runs. A failed read says so with `Retry` (`retried`) in place
 * of the button; while read, a skeleton line replaces the text. It holds no state.
 */
@Component({
  selector: 'cw-organization-deletion-row',
  imports: [CwButton, CwSkeleton, NgIcon],
  host: { class: 'flex flex-wrap items-center gap-4 p-4' },
  template: `
    <div class="flex min-w-0 flex-1 basis-64 flex-col gap-0.5">
      <span class="leading-5 font-medium" i18n="@@organization.general.delete-title"
        >Delete organization</span
      >
      @if (loading()) {
        <div cwSkeleton class="mt-1 h-3 w-3/4" aria-hidden="true"></div>
      } @else {
        <span
          class="text-sm text-muted-foreground tabular-nums"
          [attr.role]="failed() || unavailable() ? 'status' : null"
          data-testid="organization-deletion-text"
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
        data-testid="organization-deletion-retry"
      >
        <ng-icon name="phosphorArrowClockwiseBold" aria-hidden="true" />
        <ng-container i18n="@@organization.general.delete-retry">Retry</ng-container>
      </button>
    } @else {
      <button
        cwButton
        type="button"
        variant="destructive"
        [disabled]="loading() || unavailable() || pending() || impact() === null"
        (click)="deleteRequested.emit()"
        data-testid="organization-deletion-open"
      >
        <ng-icon name="phosphorTrashBold" aria-hidden="true" />
        <ng-container i18n="@@organization.general.delete-open">Delete organization</ng-container>
      </button>
    }
  `,
})
export class OrganizationDeletionRow {
  // #region Properties
  /**
   * Property impact
   *
   * @description
   * What the deletion removes, or null while not read or unavailable.
   *
   * @type {InputSignal<OrganizationDeletionImpact | null>}
   * @readonly
   */
  public readonly impact: InputSignal<OrganizationDeletionImpact | null> =
    input<OrganizationDeletionImpact | null>(null);

  /**
   * Property loading
   *
   * @description
   * Whether the impact is being read.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly loading: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property failed
   *
   * @description
   * Whether the impact read failed.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly failed: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property unavailable
   *
   * @description
   * Whether the deletion is not served yet.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly unavailable: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property pending
   *
   * @description
   * Whether a scheduling runs.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly pending: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property deleteRequested
   *
   * @description
   * Emits when `Delete organization` is pressed.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly deleteRequested: OutputEmitterRef<void> = output();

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
   * Locale of the build, for the counts.
   *
   * @type {string}
   * @readonly
   */
  private readonly locale: string = inject(LOCALE_ID);

  /**
   * Property text
   *
   * @description
   * The row's text for the impact's state.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly text: Signal<string> = computed((): string => {
    if (this.failed()) {
      return $localize`:@@organization.general.delete-failed:What the deletion removes could not be loaded.`;
    }
    const impact: OrganizationDeletionImpact | null = this.impact();
    if (this.unavailable() || impact === null) {
      return $localize`:@@organization.general.delete-unavailable:The deletion of the organization is not available yet.`;
    }
    const {
      members,
      guests,
      spaces,
      tasks,
      gigabytes: size,
    }: DeletionImpactPhrases = deletionImpactPhrases(impact, this.locale);
    if (spaces !== null && tasks !== null) {
      return size === null
        ? $localize`:@@organization.general.delete-row-content:${spaces}:spaces: and ${tasks}:tasks: deleted after 30 days.`
        : $localize`:@@organization.general.delete-row:${spaces}:spaces:, ${tasks}:tasks: and ${size}:size: GB of files deleted after 30 days.`;
    }
    return size === null
      ? $localize`:@@organization.general.delete-row-people:${members}:members: and ${guests}:guests: lose access, everything is deleted after 30 days.`
      : $localize`:@@organization.general.delete-row-storage:${size}:size: GB of files deleted after 30 days.`;
  });
  // #endregion
}
