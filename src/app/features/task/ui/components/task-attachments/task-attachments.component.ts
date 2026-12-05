import {
  Component,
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
} from '@cadenway/ui/components/alert-dialog';
import { CwAttachment, type CwAttachmentLabels } from '@cadenway/ui/components/attachment';
import { CwButton } from '@cadenway/ui/components/button';
import { CwDropzone } from '@cadenway/ui/components/dropzone';
import { CwSkeleton } from '@cadenway/ui/components/skeleton';
import { NgIcon } from '@ng-icons/core';

import { injectAccountDatePattern } from '@features/account/ports/account-preferences';

import type { Person } from '../../../models/person/person.interface';
import type { TaskAttachment } from '../../../models/task-detail-sections/task-detail-sections.interface';
import type { TaskAttachmentUpload } from '../../../state/task-attachments/task-attachments.store';
import {
  firstName,
  relativeInstant,
} from '../../../utils/task-detail-sections/task-detail-sections.util';

/**
 * Component TaskAttachments
 *
 * @description
 * The `Attachments` of `Details` (`App.dc.html` lines 2169-2191): the title, the count and `Add`
 * (several files), the attachments as `cw-attachment` tiles reading `<size> · <first name> ·
 * <when>` (`uploadedBy`, `uploadedAt` in the account's date format; the name opens the preview,
 * `Remove <name>` asks `Remove “<name>”?` first), the files being sent with an indeterminate
 * spinner and `Sending…` (the transfer reports no percentage), and
 * the drop zone (`Drop files here`, `or click to browse · 25 MB per file`). The list's loading
 * skeleton, inline error with `Retry`, and nothing more when it is empty (the drop zone is the
 * empty state, as in the mockup). Without edit rights it lists and previews only. It only emits:
 * the tabs upload, remove and preview.
 */
@Component({
  selector: 'cw-task-attachments',
  imports: [
    CwAlertDialog,
    CwAlertDialogAction,
    CwAlertDialogCancel,
    CwAlertDialogDescription,
    CwAlertDialogTitle,
    CwAttachment,
    CwButton,
    CwDropzone,
    CwSkeleton,
    NgIcon,
  ],
  host: { class: 'flex flex-col gap-2 px-2' },
  templateUrl: './task-attachments.component.html',
})
export class TaskAttachments {
  // #region Properties
  /**
   * Property items
   *
   * @description
   * The ready attachments.
   *
   * @type {InputSignal<readonly TaskAttachment[]>}
   * @readonly
   */
  public readonly items: InputSignal<readonly TaskAttachment[]> =
    input.required<readonly TaskAttachment[]>();

  /**
   * Property people
   *
   * @description
   * The member directory, by account, for the uploaders' first names.
   *
   * @type {InputSignal<ReadonlyMap<string, Person>>}
   * @readonly
   */
  public readonly people: InputSignal<ReadonlyMap<string, Person>> = input<
    ReadonlyMap<string, Person>
  >(new Map());

  /**
   * Property locale
   *
   * @description
   * The active locale, for the upload times.
   *
   * @type {string}
   * @readonly
   */
  private readonly locale: string = inject(LOCALE_ID);

  /**
   * Property datePattern
   *
   * @description
   * The pattern of the upload days past today, in the account's date format once served.
   *
   * @type {Signal<string>}
   * @readonly
   */
  private readonly datePattern: Signal<string> = injectAccountDatePattern('d MMM');

  /**
   * Property uploads
   *
   * @description
   * Files being sent.
   *
   * @type {InputSignal<readonly TaskAttachmentUpload[]>}
   * @readonly
   */
  public readonly uploads: InputSignal<readonly TaskAttachmentUpload[]> = input<
    readonly TaskAttachmentUpload[]
  >([]);

  /**
   * Property loading
   *
   * @description
   * Whether the list is being read.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly loading: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property failed
   *
   * @description
   * Whether the list could not be read.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly failed: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property sendingLabels
   *
   * @description
   * The tile copy of a file being sent: the brick's spinner state with `Sending…` and
   * `Sending in progress` in place of the preview generation copy.
   *
   * @type {Partial<CwAttachmentLabels>}
   * @readonly
   */
  protected readonly sendingLabels: Partial<CwAttachmentLabels> = {
    processing: $localize`:@@task.attachments.uploading:Sending…`,
    working: $localize`:@@task.attachments.sending:Sending in progress`,
  };

  /**
   * Property canEdit
   *
   * @description
   * Whether the caller may add and remove files.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly canEdit: InputSignal<boolean> = input<boolean>(true);

  /**
   * Property removing
   *
   * @description
   * The attachment being removed, or null.
   *
   * @type {InputSignal<string | null>}
   * @readonly
   */
  public readonly removing: InputSignal<string | null> = input<string | null>(null);

  /**
   * Property confirming
   *
   * @description
   * The attachment whose removal is being confirmed, or null; the tabs close it once removed.
   *
   * @type {ModelSignal<TaskAttachment | null>}
   * @readonly
   */
  public readonly confirming: ModelSignal<TaskAttachment | null> = model<TaskAttachment | null>(
    null,
  );

  /**
   * Property filesAdded
   *
   * @description
   * Emits the files chosen or dropped.
   *
   * @type {OutputEmitterRef<File[]>}
   * @readonly
   */
  public readonly filesAdded: OutputEmitterRef<File[]> = output<File[]>();

  /**
   * Property previewed
   *
   * @description
   * Emits the index of the attachment to preview.
   *
   * @type {OutputEmitterRef<number>}
   * @readonly
   */
  public readonly previewed: OutputEmitterRef<number> = output<number>();

  /**
   * Property removed
   *
   * @description
   * Emits the attachment whose removal was confirmed.
   *
   * @type {OutputEmitterRef<TaskAttachment>}
   * @readonly
   */
  public readonly removed: OutputEmitterRef<TaskAttachment> = output<TaskAttachment>();

  /**
   * Property retried
   *
   * @description
   * Emits when `Retry` is pressed after a failed read.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly retried: OutputEmitterRef<void> = output();
  // #endregion

  // #region Methods
  /**
   * Method uploader
   *
   * @description
   * The first name of who uploaded an attachment, empty when the directory does not hold them.
   *
   * @param {TaskAttachment} attachment - The attachment.
   * @returns {string} The first name.
   */
  protected uploader(attachment: TaskAttachment): string {
    const author: Person | undefined = attachment.authorId
      ? this.people().get(attachment.authorId)
      : undefined;
    return author ? firstName(author.name) : '';
  }

  /**
   * Method uploaded
   *
   * @description
   * When an attachment was uploaded, as the detail words it (`just now`, `5 min ago`, `Nov 6`).
   *
   * @param {TaskAttachment} attachment - The attachment.
   * @returns {string} The words.
   */
  protected uploaded(attachment: TaskAttachment): string {
    return relativeInstant(attachment.uploadedAt, new Date(), this.locale, this.datePattern());
  }

  /**
   * Method picked
   *
   * @description
   * Emits the files of the `Add` picker, then empties it so the same file can be chosen again.
   *
   * @param {Event} event - The change event of the picker.
   */
  protected picked(event: Event): void {
    const picker: HTMLInputElement = event.target as HTMLInputElement;
    const files: File[] = Array.from(picker.files ?? []);
    picker.value = '';
    if (files.length > 0) this.filesAdded.emit(files);
  }

  /**
   * Method open
   *
   * @description
   * Shows the preview instead of following the tile's link.
   *
   * @param {MouseEvent} event - The click on the name.
   * @param {number} index - The attachment's position.
   */
  protected open(event: MouseEvent, index: number): void {
    event.preventDefault();
    this.previewed.emit(index);
  }

  /**
   * Method ask
   *
   * @description
   * Asks to confirm the removal of an attachment.
   *
   * @param {TaskAttachment} attachment - The attachment.
   */
  protected ask(attachment: TaskAttachment): void {
    this.confirming.set(attachment);
  }

  /**
   * Method confirmChanged
   *
   * @description
   * Forgets the attachment when the confirmation closes.
   *
   * @param {boolean} open - Whether the confirmation is open.
   */
  protected confirmChanged(open: boolean): void {
    if (!open) this.confirming.set(null);
  }

  /**
   * Method confirm
   *
   * @description
   * Emits the confirmed removal; the confirmation stays open, pending, until the tabs close it.
   */
  protected confirm(): void {
    const attachment: TaskAttachment | null = this.confirming();
    if (attachment) this.removed.emit(attachment);
  }

  /**
   * Method removeTitle
   *
   * @description
   * Title of the confirmation.
   *
   * @param {TaskAttachment} attachment - The attachment.
   * @returns {string} The title.
   */
  protected removeTitle(attachment: TaskAttachment): string {
    return $localize`:@@task.attachments.confirm-title:Remove “${attachment.name}:name:”?`;
  }
  // #endregion
}
