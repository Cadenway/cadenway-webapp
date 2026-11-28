import {
  Component,
  effect,
  input,
  type InputSignal,
  output,
  type OutputEmitterRef,
  signal,
  untracked,
  type WritableSignal,
} from '@angular/core';
import { type FieldTree, form, submit } from '@angular/forms/signals';
import { CwAlert, CwAlertActions, CwAlertDescription } from '@cadenway/ui/components/alert';
import { CwButton } from '@cadenway/ui/components/button';
import {
  CwDialog,
  CwDialogDescription,
  CwDialogFooter,
  CwDialogHeader,
  CwDialogTitle,
  provideCwDialogLabels,
} from '@cadenway/ui/components/dialog';

import type {
  StatusMessage,
  StatusMessageDraft,
  StatusMessageInput,
} from '../../../models/status-message/status-message.interface';
import {
  draftOf,
  inputOf,
  sameDraft,
  statusMessageRules,
} from '../../../utils/status-message-draft/status-message-draft.util';
import { StatusMessageEditor } from '../../components/status-message-editor/status-message-editor.component';

/**
 * Component StatusMessageDialog
 *
 * @description
 * The dialog `Set a status message` opens (mockup `App.dc.html` lines 3192-3218): `Status
 * message`, `Visible next to your name in the organization.`, the `StatusMessageEditor` and
 * `Cancel` and `Save`. The draft starts from `message` at each opening, and follows it while the
 * person changed nothing (a read landing after the opening); `reset()` starts it over from the
 * current `message`. `Save` stays enabled while the draft is invalid: an invalid submit shows the
 * error and focuses the text; a valid one emits `saved` with the text trimmed (an empty text
 * clears the message). While `pending` its button spins and the dialog cannot be closed. When the
 * message could not be read, an alert says so with `Retry` (`retried`). Presentational: the
 * caller owns the message and the writes.
 */
@Component({
  selector: 'cw-status-message-dialog',
  imports: [
    CwAlert,
    CwAlertActions,
    CwAlertDescription,
    CwButton,
    CwDialog,
    CwDialogDescription,
    CwDialogFooter,
    CwDialogHeader,
    CwDialogTitle,
    StatusMessageEditor,
  ],
  providers: [
    provideCwDialogLabels(() => ({ close: $localize`:@@account.status-message.close:Close` })),
  ],
  template: `
    <cw-dialog
      [open]="open()"
      [pending]="pending()"
      data-testid="status-message-dialog"
      (openChange)="openChanged($event)"
    >
      <cw-dialog-header>
        <h2 cwDialogTitle i18n="@@account.status-message.title">Status message</h2>
        <p cwDialogDescription i18n="@@account.status-message.description">
          Visible next to your name in the organization.
        </p>
      </cw-dialog-header>
      @if (readFailed()) {
        <cw-alert variant="destructive" role="alert" data-testid="status-message-read-failed">
          <cw-alert-description i18n="@@account.status-message.read-failed"
            >Your status message could not be loaded.</cw-alert-description
          >
          <cw-alert-actions>
            <button
              cwButton
              variant="outline"
              size="sm"
              type="button"
              [loading]="reading()"
              (click)="retried.emit()"
              i18n="@@account.status-message.retry"
            >
              Retry
            </button>
          </cw-alert-actions>
        </cw-alert>
      }
      <form id="status-message-form" class="flex flex-col gap-4" novalidate (submit)="send($event)">
        <cw-status-message-editor idPrefix="status-dialog" [form]="messageForm" />
      </form>
      <cw-dialog-footer>
        <button
          cwButton
          type="button"
          variant="outline"
          data-testid="status-message-cancel"
          [disabled]="pending()"
          (click)="dismiss()"
          i18n="@@account.status-message.cancel"
        >
          Cancel
        </button>
        <button
          cwButton
          type="submit"
          form="status-message-form"
          data-testid="status-message-save"
          [loading]="pending()"
          i18n="@@account.status-message.save"
        >
          Save
        </button>
      </cw-dialog-footer>
    </cw-dialog>
  `,
})
export class StatusMessageDialog {
  // #region Properties
  /**
   * Property open
   *
   * @description
   * Whether the dialog is open.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly open: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property message
   *
   * @description
   * The current message the draft starts from, or null.
   *
   * @type {InputSignal<StatusMessage | null>}
   * @readonly
   */
  public readonly message: InputSignal<StatusMessage | null> = input<StatusMessage | null>(null);

  /**
   * Property pending
   *
   * @description
   * Whether a save or a clear is on its way.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly pending: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property readFailed
   *
   * @description
   * Whether the message could not be read.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly readFailed: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property reading
   *
   * @description
   * Whether a read is on its way, which spins `Retry`.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly reading: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property saved
   *
   * @description
   * Emits the message of a valid submit, its text trimmed; an empty text clears.
   *
   * @type {OutputEmitterRef<StatusMessageInput>}
   * @readonly
   */
  public readonly saved: OutputEmitterRef<StatusMessageInput> = output<StatusMessageInput>();

  /**
   * Property dismissed
   *
   * @description
   * Emits when the dialog closes without a save: `Cancel`, Escape, the backdrop, the close button.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly dismissed: OutputEmitterRef<void> = output();

  /**
   * Property retried
   *
   * @description
   * Emits on `Retry` of a failed read.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly retried: OutputEmitterRef<void> = output();

  /**
   * Property model
   *
   * @description
   * The draft.
   *
   * @type {WritableSignal<StatusMessageDraft>}
   * @readonly
   */
  private readonly model: WritableSignal<StatusMessageDraft> = signal<StatusMessageDraft>(
    draftOf(null),
  );

  /**
   * Property base
   *
   * @description
   * The message the draft started from, to tell whether the person changed it.
   *
   * @type {StatusMessageDraft}
   */
  private base: StatusMessageDraft = draftOf(null);

  /**
   * Property messageForm
   *
   * @description
   * The draft's form, with the contract's rules on the text.
   *
   * @type {FieldTree<StatusMessageDraft>}
   * @readonly
   */
  protected readonly messageForm: FieldTree<StatusMessageDraft> = form(
    this.model,
    statusMessageRules,
  );
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Starts the draft from the message at each opening, and follows a message read afterwards
   * while the person changed nothing.
   *
   * @constructor
   */
  public constructor() {
    let wasOpen: boolean = false;
    effect((): void => {
      const open: boolean = this.open();
      const message: StatusMessage | null = this.message();
      untracked((): void => {
        if (open && (!wasOpen || sameDraft(this.model(), this.base))) this.restart(message);
        wasOpen = open;
      });
    });
  }
  // #endregion

  // #region Methods
  /**
   * Method reset
   *
   * @description
   * Starts the draft over from the current message, after a save that found another one.
   */
  public reset(): void {
    this.restart(this.message());
  }

  /**
   * Method send
   *
   * @description
   * Emits a valid draft, or shows the error and focuses the text.
   *
   * @param {Event} event - The form submission.
   * @returns {Promise<void>} Resolves once handled.
   */
  protected async send(event: Event): Promise<void> {
    event.preventDefault();
    if (this.pending()) return;
    await submit(this.messageForm, {
      action: (): Promise<void> => {
        this.saved.emit(inputOf(this.model()));
        return Promise.resolve();
      },
      onInvalid: (fields: FieldTree<StatusMessageDraft>): void => {
        fields().errorSummary().at(0)?.fieldTree().focusBoundControl();
      },
    });
  }

  /**
   * Method openChanged
   *
   * @description
   * Reports a close of the dialog itself (Escape, the backdrop, the close button).
   *
   * @param {boolean} open - The dialog's new open state.
   */
  protected openChanged(open: boolean): void {
    if (!open) this.dismissed.emit();
  }

  /**
   * Method dismiss
   *
   * @description
   * `Cancel`; ignored while a write runs.
   */
  protected dismiss(): void {
    if (!this.pending()) this.dismissed.emit();
  }

  /**
   * Method restart
   *
   * @description
   * Starts the draft over from a message, untouched.
   *
   * @param {StatusMessage | null} message - The message, or null for none.
   */
  private restart(message: StatusMessage | null): void {
    this.base = draftOf(message);
    this.messageForm().reset(this.base);
  }
  // #endregion
}
