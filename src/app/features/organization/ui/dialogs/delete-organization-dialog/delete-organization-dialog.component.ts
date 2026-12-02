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
  CwAlertDialogTitle,
  provideCwAlertDialogLabels,
} from '@cadenway/ui/components/alert-dialog';
import { CwButton } from '@cadenway/ui/components/button';
import { NgIcon } from '@ng-icons/core';

import type { OrganizationDeletionImpact } from '../../../models/organization-deletion/organization-deletion.interface';
import {
  type DeletionImpactPhrases,
  deletionImpactPhrases,
} from '../../../utils/deletion-impact/deletion-impact.util';

/**
 * Constant CONFIRM_TEXT_SLOT
 *
 * @description
 * The placeholder `cw-alert-dialog` replaces with the text to type in its confirmation label.
 *
 * @type {string}
 */
const CONFIRM_TEXT_SLOT: string = '{text}';

/**
 * Component DeleteOrganizationDialog
 *
 * @description
 * The owner's confirmation of `Delete organization` (`Organisation.dc.html` lines 703-710, texts
 * line 1828), a `cw-alert-dialog` (`destructive`, the focus starting on `Cancel`):
 * `Delete <organization>?`, then the mockup's `16 members and 2 guests will lose access to 6
 * spaces and 1,284 tasks. Restoration possible for 30 days, then permanent deletion.` (without the
 * spaces and tasks when the gateway could not count them); the person types the organization's
 * name to confirm under the mockup's `Type “Atelier Nord” to confirm` (`confirmText`, compared
 * trimmed by the brick, which keeps `Delete organization` disabled until it matches; the label's
 * `{text}` placeholder places the name), and `Delete organization` emits `confirmed`. `mismatch`
 * shows, under the description, why the gateway refused the name
 * (`422 organization.deletion-confirmation-mismatch`).
 *
 * It holds no state: the action never closes the dialog itself (`closeOnConfirm` off), so a
 * refusal, however fast, leaves it open; `pending` shows the action's spinner while the
 * scheduling runs, and the page closes it through `open` once scheduled. `Cancel` and Escape
 * close it, unless pending.
 */
@Component({
  selector: 'cw-delete-organization-dialog',
  imports: [
    CwAlertDialog,
    CwAlertDialogAction,
    CwAlertDialogCancel,
    CwAlertDialogDescription,
    CwAlertDialogTitle,
    CwButton,
    NgIcon,
  ],
  providers: [
    provideCwAlertDialogLabels(() => ({
      confirm: $localize`:@@organization.general.delete-confirm-label:Type “${CONFIRM_TEXT_SLOT}:text:” to confirm`,
    })),
  ],
  template: `
    <cw-alert-dialog
      variant="destructive"
      data-testid="organization-deletion-dialog"
      [(open)]="open"
      [confirmText]="organizationName()"
      [pending]="pending()"
      [closeOnConfirm]="false"
      initialFocus="cancel"
      (confirm)="confirmed.emit()"
    >
      <h2 cwAlertDialogTitle>{{ title() }}</h2>
      <p cwAlertDialogDescription class="tabular-nums" data-testid="organization-deletion-impact">
        {{ description() }}
      </p>
      @if (mismatch()) {
        <p
          class="text-start text-sm text-destructive"
          role="alert"
          data-testid="organization-deletion-mismatch"
          i18n="@@organization.general.delete-mismatch"
        >
          Type the exact name of the organization to confirm.
        </p>
      }
      <button
        cwButton
        cwAlertDialogCancel
        variant="outline"
        i18n="@@organization.general.delete-cancel"
      >
        Cancel
      </button>
      <button
        cwButton
        cwAlertDialogAction
        variant="destructive"
        data-testid="organization-deletion-confirm"
        [loading]="pending()"
      >
        <ng-icon name="phosphorTrashBold" aria-hidden="true" />
        <ng-container i18n="@@organization.general.delete-submit">Delete organization</ng-container>
      </button>
    </cw-alert-dialog>
  `,
})
export class DeleteOrganizationDialog {
  // #region Properties
  /**
   * Property open
   *
   * @description
   * Whether the confirmation is open.
   *
   * @type {ModelSignal<boolean>}
   * @readonly
   */
  public readonly open: ModelSignal<boolean> = model<boolean>(false);

  /**
   * Property organizationName
   *
   * @description
   * The saved name of the organization, in the title and typed to confirm.
   *
   * @type {InputSignal<string>}
   * @readonly
   */
  public readonly organizationName: InputSignal<string> = input.required<string>();

  /**
   * Property impact
   *
   * @description
   * What the deletion removes, or null when it could not be read.
   *
   * @type {InputSignal<OrganizationDeletionImpact | null>}
   * @readonly
   */
  public readonly impact: InputSignal<OrganizationDeletionImpact | null> =
    input<OrganizationDeletionImpact | null>(null);

  /**
   * Property pending
   *
   * @description
   * Whether the scheduling runs.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly pending: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property mismatch
   *
   * @description
   * Whether the gateway refused the name typed, which no longer is the organization's.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly mismatch: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property confirmed
   *
   * @description
   * Emits once the person typed the name and confirmed.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly confirmed: OutputEmitterRef<void> = output();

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
   * Property title
   *
   * @description
   * `Delete <organization>?`.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly title: Signal<string> = computed((): string => {
    const name: string = this.organizationName();
    return $localize`:@@organization.general.delete-dialog-title:Delete ${name}:organization:?`;
  });

  /**
   * Property description
   *
   * @description
   * Who loses access to what, then the 30 days of restoration.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly description: Signal<string> = computed((): string => {
    const impact: OrganizationDeletionImpact | null = this.impact();
    if (impact === null) {
      return $localize`:@@organization.general.delete-dialog-text-plain:Restoration possible for 30 days, then permanent deletion.`;
    }
    const { members, guests, spaces, tasks }: DeletionImpactPhrases = deletionImpactPhrases(
      impact,
      this.locale,
    );
    return spaces !== null && tasks !== null
      ? $localize`:@@organization.general.delete-dialog-text:${members}:members: and ${guests}:guests: will lose access to ${spaces}:spaces: and ${tasks}:tasks:. Restoration possible for 30 days, then permanent deletion.`
      : $localize`:@@organization.general.delete-dialog-text-people:${members}:members: and ${guests}:guests: will lose access. Restoration possible for 30 days, then permanent deletion.`;
  });
  // #endregion
}
