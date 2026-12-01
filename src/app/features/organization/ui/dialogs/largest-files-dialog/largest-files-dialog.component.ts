import { formatDate, formatNumber } from '@angular/common';
import {
  Component,
  computed,
  effect,
  inject,
  LOCALE_ID,
  model,
  type ModelSignal,
  type Signal,
  untracked,
} from '@angular/core';
import { CwAlert, CwAlertActions, CwAlertDescription } from '@cadenway/ui/components/alert';
import { CwButton } from '@cadenway/ui/components/button';
import {
  CwDialog,
  CwDialogClose,
  CwDialogDescription,
  CwDialogFooter,
  CwDialogHeader,
  CwDialogTitle,
} from '@cadenway/ui/components/dialog';
import {
  CwEmpty,
  CwEmptyContent,
  CwEmptyDescription,
  CwEmptyHeader,
  CwEmptyMedia,
  CwEmptyTitle,
} from '@cadenway/ui/components/empty';
import { CwSkeleton } from '@cadenway/ui/components/skeleton';
import { NgIcon } from '@ng-icons/core';

import { injectAccountDatePattern } from '@features/account/ports/account-preferences';

import type { LargestFile } from '../../../models/largest-file/largest-file.interface';
import { takesSingular } from '../../../models/member/plural-form.util';
import { LargestFilesStore } from '../../../state/largest-files/largest-files.store';

/**
 * Constant KIBIBYTE
 *
 * @description
 * Bytes in a kilobyte, binary as the attachment bricks count them (1 MB = 1,048,576 bytes).
 *
 * @type {number}
 */
const KIBIBYTE: number = 1024;

/**
 * Interface LargestFileRow
 *
 * @description
 * A file as its row shows it.
 */
interface LargestFileRow {
  // #region Properties
  /**
   * Property name
   *
   * @description
   * The file's name, or `Private file`.
   *
   * @type {string}
   * @readonly
   */
  readonly name: string;

  /**
   * Property detail
   *
   * @description
   * `<task key> · Attachment · <date>`, or the date alone for a private file.
   *
   * @type {string}
   * @readonly
   */
  readonly detail: string;

  /**
   * Property size
   *
   * @description
   * The size with its unit.
   *
   * @type {string}
   * @readonly
   */
  readonly size: string;

  /**
   * Property icon
   *
   * @description
   * The icon of its kind, a lock for a private file.
   *
   * @type {string}
   * @readonly
   */
  readonly icon: string;

  /**
   * Property redacted
   *
   * @description
   * Whether the file is private.
   *
   * @type {boolean}
   * @readonly
   */
  readonly redacted: boolean;
  // #endregion
}

/**
 * Function iconOf
 *
 * @description
 * The icon of a media type, as the mockup draws the rows (`Organisation.dc.html` lines
 * 870-881): video, image, PDF, archive, else a plain file.
 *
 * @param {string} contentType - The media type.
 * @returns {string} The icon name.
 */
function iconOf(contentType: string): string {
  const type: string = contentType.toLowerCase();
  if (type.startsWith('video/')) return 'phosphorFileVideoBold';
  if (type.startsWith('image/')) return 'phosphorFileImageBold';
  if (type === 'application/pdf') return 'phosphorFilePdfBold';
  if (/zip|compressed|x-7z|x-tar|x-rar/u.test(type)) return 'phosphorFileZipBold';
  return 'phosphorFileBold';
}

/**
 * Component LargestFilesDialog
 *
 * @description
 * The `Largest files` dialog of Organization › Quotas (`Organisation.dc.html` lines 739-756,
 * `max-w-2xl`, the `lg` size), an overlay acting as a page: it provides `LargestFilesStore` and
 * starts a read each time `open` turns true. The header counts the files read and their size,
 * from the largest to the smallest; each row shows its kind's icon, the name, `<task key> ·
 * Attachment · <date>` and the size. A file of a task the reader cannot open shows as
 * `Private file` with a lock, its date and its size only (no task, no kind). The list scrolls
 * inside 60 % of the viewport.
 *
 * Differences from the mockup the contract states: attachments only (documents and exports are
 * not listed), and the task key where the mockup writes the list. The mockup's `Remove` per row
 * is left out: deleting an attachment keeps its own rules on its task (`deleteTaskAttachment`),
 * and a private file cannot be deleted from here.
 *
 * States: the skeleton during the first read; `No attachments` only once the list ended
 * without any file (never on an empty page that still has a next cursor); a failed first read
 * shows the error panel with `Retry`, a failed later read an inline alert with `Retry` below the
 * rows; `Show more` reads the files that follow while the list has not ended.
 */
@Component({
  selector: 'cw-largest-files-dialog',
  imports: [
    CwAlert,
    CwAlertActions,
    CwAlertDescription,
    CwButton,
    CwDialog,
    CwDialogClose,
    CwDialogDescription,
    CwDialogFooter,
    CwDialogHeader,
    CwDialogTitle,
    CwEmpty,
    CwEmptyContent,
    CwEmptyDescription,
    CwEmptyHeader,
    CwEmptyMedia,
    CwEmptyTitle,
    CwSkeleton,
    NgIcon,
  ],
  providers: [LargestFilesStore],
  templateUrl: './largest-files-dialog.component.html',
})
export class LargestFilesDialog {
  // #region Properties
  /**
   * Property open
   *
   * @description
   * Whether the dialog shows; each opening reads the list again.
   *
   * @type {ModelSignal<boolean>}
   * @readonly
   */
  public readonly open: ModelSignal<boolean> = model<boolean>(false);

  /**
   * Property store
   *
   * @description
   * The rows read and the read under way.
   *
   * @type {InstanceType<typeof LargestFilesStore>}
   * @readonly
   */
  protected readonly store: InstanceType<typeof LargestFilesStore> = inject(LargestFilesStore);

  /**
   * Property skeletonRows
   *
   * @description
   * Rows of the skeleton.
   *
   * @type {readonly number[]}
   * @readonly
   */
  protected readonly skeletonRows: readonly number[] = [0, 1, 2, 3, 4];

  /**
   * Property locale
   *
   * @description
   * Locale of the dates and sizes.
   *
   * @type {string}
   * @readonly
   */
  private readonly locale: string = inject(LOCALE_ID);

  /**
   * Property datePattern
   *
   * @description
   * The pattern of the upload dates: the account's date format once the account serves it
   * (`ACCOUNT_PREFERENCES`), otherwise the locale's medium date.
   *
   * @type {Signal<string>}
   * @readonly
   */
  private readonly datePattern: Signal<string> = injectAccountDatePattern('mediumDate');

  /**
   * Property rows
   *
   * @description
   * The files as their rows show them.
   *
   * @type {Signal<readonly LargestFileRow[]>}
   * @readonly
   */
  protected readonly rows: Signal<readonly LargestFileRow[]> = computed(
    (): readonly LargestFileRow[] =>
      this.store.items().map((file: LargestFile): LargestFileRow => this.row(file)),
  );

  /**
   * Property summary
   *
   * @description
   * `<n> files · <size>, from the largest to the smallest.` over the files read, or null before
   * any.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly summary: Signal<string | null> = computed((): string | null => {
    const count: number = this.store.items().length;
    if (count === 0) return null;
    const files: string = formatNumber(count, this.locale, '1.0-0');
    const size: string = this.size(this.store.totalBytes());
    return takesSingular(count)
      ? $localize`:@@organization.quotas.files-summary-one:${files}:count: file · ${size}:size:, from the largest to the smallest.`
      : $localize`:@@organization.quotas.files-summary:${files}:count: files · ${size}:size:, from the largest to the smallest.`;
  });
  // #endregion

  // #region Constructor
  /**
   * Constructor
   *
   * @description
   * Starts a read each time the dialog opens, and tells the store when it closes, so an
   * organization switch while it is open reads the new organization's list.
   *
   * @constructor
   */
  public constructor() {
    effect((): void => {
      const open: boolean = this.open();
      untracked((): void => {
        if (open) void this.store.start();
        else this.store.stop();
      });
    });
  }
  // #endregion

  // #region Methods
  /**
   * Method more
   *
   * @description
   * Reads the files that follow, or the page that failed (`Retry`).
   */
  protected more(): void {
    void this.store.more();
  }

  /**
   * Method retry
   *
   * @description
   * Reads the list again from its first page after a failed first read.
   */
  protected retry(): void {
    void this.store.start();
  }

  /**
   * Method row
   *
   * @description
   * The row of a file.
   *
   * @param {LargestFile} file - The file.
   * @returns {LargestFileRow} Its row.
   */
  private row(file: LargestFile): LargestFileRow {
    const date: string = formatDate(file.uploadedAt, this.datePattern(), this.locale);
    const size: string = this.size(file.sizeBytes);
    if (file.redacted) {
      return {
        name: $localize`:@@organization.quotas.files-private:Private file`,
        detail: date,
        size,
        icon: 'phosphorLockSimpleBold',
        redacted: true,
      };
    }
    const kind: string = $localize`:@@organization.quotas.files-kind:Attachment`;
    return {
      name: file.fileName,
      detail: $localize`:@@organization.quotas.files-detail:${file.taskKey}:task: · ${kind}:kind: · ${date}:date:`,
      size,
      icon: iconOf(file.contentType),
      redacted: false,
    };
  }

  /**
   * Method size
   *
   * @description
   * A byte count in kilobytes, megabytes or gigabytes (binary), one decimal at most.
   *
   * @param {number} bytes - The count.
   * @returns {string} The size with its unit.
   */
  private size(bytes: number): string {
    const kilobytes: number = bytes / KIBIBYTE;
    if (kilobytes < KIBIBYTE) {
      const value: string = formatNumber(Math.max(kilobytes, 0), this.locale, '1.0-0');
      return $localize`:@@organization.quotas.files-kb:${value}:size: KB`;
    }
    const megabytes: number = kilobytes / KIBIBYTE;
    if (megabytes < KIBIBYTE) {
      const value: string = formatNumber(megabytes, this.locale, '1.0-1');
      return $localize`:@@organization.quotas.files-mb:${value}:size: MB`;
    }
    const value: string = formatNumber(megabytes / KIBIBYTE, this.locale, '1.0-1');
    return $localize`:@@organization.quotas.files-gb:${value}:size: GB`;
  }
  // #endregion
}
