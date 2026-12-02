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
  CwAttachmentViewer,
  type CwAttachmentViewerItem,
} from '@cadenway/ui/components/attachment';

import { injectAccountDatePattern } from '@features/account/ports/account-preferences';

import type { Person } from '../../../models/person/person.interface';
import type { TaskAttachment } from '../../../models/task-detail-sections/task-detail-sections.interface';
import {
  firstName,
  isPreviewableImage,
  relativeInstant,
} from '../../../utils/task-detail-sections/task-detail-sections.util';

/**
 * Interface TaskAttachmentViewerItem
 *
 * @description
 * A file of the viewer, with the attachment it shows, which its `download` hands back.
 */
interface TaskAttachmentViewerItem extends CwAttachmentViewerItem {
  // #region Properties
  /**
   * Property attachment
   *
   * @description
   * The attachment shown.
   *
   * @type {TaskAttachment}
   * @readonly
   */
  readonly attachment: TaskAttachment;
  // #endregion
}

/**
 * Component TaskAttachmentsPreview
 *
 * @description
 * The preview of an attachment (`App.dc.html` lines 2644-2673, 5021-5034): `cw-attachment-viewer`,
 * the mockup's dark full-screen layer named `Preview: <name>`, with the name, `<size> · <first
 * name> · <when>` (the account's date format past today), the position `<i> / <n>`, `Download`
 * and `Close the preview`; `Previous file` and `Next file` (disabled at the ends, also ArrowLeft
 * and ArrowRight), Escape closes and the focus goes back to the tile that opened it. A raster
 * image shows from its signed address (`imageUrl`, given by the tabs for the shown file); any
 * other file, and an SVG (never rendered inline), says `Preview unavailable for this type of
 * file.` with `Download · <size>`. `index` is the shown attachment, null while closed.
 */
@Component({
  selector: 'cw-task-attachments-preview',
  imports: [CwAttachmentViewer],
  templateUrl: './task-attachments-preview.component.html',
})
export class TaskAttachmentsPreview {
  // #region Properties
  /**
   * Property items
   *
   * @description
   * The attachments, in the section's order.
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
   * The member directory, by account.
   *
   * @type {InputSignal<ReadonlyMap<string, Person>>}
   * @readonly
   */
  public readonly people: InputSignal<ReadonlyMap<string, Person>> = input<
    ReadonlyMap<string, Person>
  >(new Map());

  /**
   * Property imageUrl
   *
   * @description
   * Signed address of the shown image, or null while it is signed or for another file.
   *
   * @type {InputSignal<string | null>}
   * @readonly
   */
  public readonly imageUrl: InputSignal<string | null> = input<string | null>(null);

  /**
   * Property index
   *
   * @description
   * Position of the shown attachment, null while closed.
   *
   * @type {ModelSignal<number | null>}
   * @readonly
   */
  public readonly index: ModelSignal<number | null> = model<number | null>(null);

  /**
   * Property downloaded
   *
   * @description
   * Emits the attachment to download.
   *
   * @type {OutputEmitterRef<TaskAttachment>}
   * @readonly
   */
  public readonly downloaded: OutputEmitterRef<TaskAttachment> = output<TaskAttachment>();

  /**
   * Property viewerItems
   *
   * @description
   * The files of the viewer: each attachment's name, type, size, uploader's first name and
   * worded upload time; the shown raster image takes its signed address once given, an SVG is a
   * plain file.
   *
   * @type {Signal<readonly TaskAttachmentViewerItem[]>}
   * @readonly
   */
  protected readonly viewerItems: Signal<readonly TaskAttachmentViewerItem[]> = computed(
    (): readonly TaskAttachmentViewerItem[] => {
      const shown: number | null = this.index();
      const url: string | null = this.imageUrl();
      const people: ReadonlyMap<string, Person> = this.people();
      const now: Date = new Date();
      const pattern: string = this.datePattern();
      return this.items().map(
        (attachment: TaskAttachment, position: number): TaskAttachmentViewerItem => {
          const author: Person | undefined = attachment.authorId
            ? people.get(attachment.authorId)
            : undefined;
          const image: boolean = isPreviewableImage(attachment.contentType);
          return {
            attachment,
            name: attachment.name,
            mimeType: attachment.contentType,
            type: image ? 'image' : 'file',
            fileSize: attachment.size,
            uploadedBy: author ? firstName(author.name) : undefined,
            uploadedAt: relativeInstant(attachment.uploadedAt, now, this.locale, pattern),
            src: image && position === shown && url !== null ? url : undefined,
          };
        },
      );
    },
  );

  /**
   * Property locale
   *
   * @description
   * The active locale, for the dates.
   *
   * @type {string}
   * @readonly
   */
  private readonly locale: string = inject(LOCALE_ID);

  /**
   * Property datePattern
   *
   * @description
   * The pattern of the dates past today, in the account's date format once the account serves
   * it (`ACCOUNT_PREFERENCES`), otherwise the short date (`28 Oct`).
   *
   * @type {Signal<string>}
   * @readonly
   */
  private readonly datePattern: Signal<string> = injectAccountDatePattern('d MMM');
  // #endregion

  // #region Methods
  /**
   * Method openChanged
   *
   * @description
   * Closing the viewer clears the shown file.
   *
   * @param {boolean} open - Whether the viewer is open.
   */
  protected openChanged(open: boolean): void {
    if (!open) this.index.set(null);
  }
  // #endregion
}
