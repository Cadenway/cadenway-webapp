import {
  Component,
  computed,
  input,
  type InputSignal,
  output,
  type OutputEmitterRef,
  type Signal,
} from '@angular/core';
import {
  type CwAttachmentState,
  CwAttachment,
  provideCwAttachmentLabels,
} from '@cadenway/ui/components/attachment';
import {
  CwDropzone,
  type CwDropzoneRejection,
  provideCwDropzoneLabels,
} from '@cadenway/ui/components/dropzone';
import { CwRadioGroup, CwRadioGroupItem } from '@cadenway/ui/components/radio-group';
import { NgIcon } from '@ng-icons/core';

import {
  type OnboardingImportChoice,
  type OnboardingImportSource,
  onboardingImportSources,
} from '../../../constants/import-sources/onboarding-import-sources.constants';
import type {
  OnboardingImportTool,
  OnboardingImportUploadError,
  OnboardingImportUploadState,
} from '../../../models/onboarding-import/onboarding-import.type';
import { IMPORT_MAX_BYTES, importExtension } from '../../../utils/import-file/import-file.util';

/**
 * Component OnboardingImportStep
 *
 * @description
 * The assistant's `Import` screen (`App.dc.html` lines 2697-2701): a radio group named `Source
 * tool` of four cards (`Trello`, `Jira`, `CSV file`, `Later`), the checked card's icon and name in
 * `text-primary` as in the mockup. Once a tool is checked it says how to export the file from that
 * tool and offers a drop zone for one file of that tool's type (`.json` for Trello, `.csv`
 * otherwise) and 20 MiB at most; the chosen file then shows as an attachment with its upload
 * progress, a cancel button while it is sent, and Retry after a failure of unknown outcome. A file
 * refused by its type, size or name, or by the gateway, shows the drop zone again with the reason
 * in an alert. The component sends nothing: it emits the choices for the assistant's
 * `OnboardingImportStore`.
 */
@Component({
  selector: 'cw-onboarding-import-step',
  imports: [CwAttachment, CwDropzone, CwRadioGroup, CwRadioGroupItem, NgIcon],
  providers: [
    provideCwDropzoneLabels(() => ({
      title: $localize`:@@onboarding.import.drop-title:Drop your export here`,
      browse: $localize`:@@onboarding.import.browse:browse`,
      max: $localize`:@@onboarding.import.max:max`,
      or: $localize`:@@onboarding.import.or:or`,
      browseAria: $localize`:@@onboarding.import.browse-aria:the file`,
      drop: $localize`:@@onboarding.import.drop:Release to import the file`,
      reject: $localize`:@@onboarding.import.reject:Type not accepted`,
      limit: $localize`:@@onboarding.import.limit:Limit reached`,
      file: $localize`:@@onboarding.import.file:file`,
      files: $localize`:@@onboarding.import.files:files`,
    })),
    provideCwAttachmentLabels(() => ({
      image: $localize`:@@onboarding.import.kind-image:Image`,
      file: $localize`:@@onboarding.import.kind-file:File`,
      download: $localize`:@@onboarding.import.download:Download`,
      open: $localize`:@@onboarding.import.open:Open`,
      retry: $localize`:@@onboarding.import.retry-of:Retry sending`,
      cancel: $localize`:@@onboarding.import.cancel-of:Cancel sending`,
      progress: $localize`:@@onboarding.import.progress-of:Sending`,
      processing: $localize`:@@onboarding.import.processing:Processing…`,
      processingShort: $localize`:@@onboarding.import.processing-short:Processing…`,
      uploading: $localize`:@@onboarding.import.uploading:Sending…`,
      failed: $localize`:@@onboarding.import.failed:Failed`,
      sending: $localize`:@@onboarding.import.sending:Sending in progress`,
      working: $localize`:@@onboarding.import.working:Processing`,
      done: $localize`:@@onboarding.import.done:sent`,
      remove: $localize`:@@onboarding.import.remove:Remove`,
    })),
  ],
  template: `
    <div class="flex flex-col gap-4">
      <cw-radio-group
        class="grid grid-cols-2 gap-2 sm:grid-cols-4"
        ariaLabel="Source tool"
        i18n-ariaLabel="@@onboarding.wizard.import.label"
        data-testid="onboarding-imports"
        [value]="source()"
        [disabled]="disabled()"
        (valueChange)="pick($event)"
      >
        @for (choice of sources; track choice.value) {
          <cw-radio-group-item variant="card" [indicator]="false" [value]="choice.value">
            <span
              class="flex flex-col items-center gap-2 text-sm font-medium"
              [class.text-primary]="choice.value === source()"
            >
              <ng-icon size="1.25rem" [name]="choice.icon" aria-hidden="true" />
              {{ choice.label }}
            </span>
          </cw-radio-group-item>
        }
      </cw-radio-group>

      @if (tool(); as tool) {
        <p class="text-sm text-muted-foreground" data-testid="onboarding-import-hint">
          {{ hint() }}
        </p>
        @if (showsFile()) {
          <cw-attachment
            data-testid="onboarding-import-file"
            [name]="fileName() ?? ''"
            [fileSize]="fileSize()"
            [state]="attachmentState()"
            [progress]="uploadPercent()"
            [error]="errorText() ?? ''"
            [removable]="upload() !== 'uploading' && !disabled()"
            (retry)="retry()"
            (cancel)="remove()"
            (remove)="remove()"
          />
        } @else {
          <cw-dropzone
            data-testid="onboarding-import-dropzone"
            [accept]="accept()"
            [maxSize]="maxBytes"
            [multiple]="false"
            [disabled]="disabled()"
            (filesAdded)="take($event)"
            (filesRejected)="refuse($event)"
          />
          @if (errorText(); as message) {
            <p
              role="alert"
              class="flex items-center gap-2 text-sm text-destructive"
              data-testid="onboarding-import-file-error"
            >
              <ng-icon
                name="phosphorWarningCircleBold"
                size="1rem"
                class="shrink-0"
                aria-hidden="true"
              />
              <span class="min-w-0 flex-1">{{ message }}</span>
            </p>
          }
        }
      }
    </div>
  `,
})
export class OnboardingImportStep {
  // #region Properties
  /**
   * Property source
   *
   * @description
   * The source card checked.
   *
   * @type {InputSignal<OnboardingImportSource>}
   * @readonly
   */
  public readonly source: InputSignal<OnboardingImportSource> =
    input<OnboardingImportSource>('later');

  /**
   * Property fileName
   *
   * @description
   * Name of the chosen file, or null.
   *
   * @type {InputSignal<string | null>}
   * @readonly
   */
  public readonly fileName: InputSignal<string | null> = input<string | null>(null);

  /**
   * Property fileSize
   *
   * @description
   * Size of the chosen file, in bytes.
   *
   * @type {InputSignal<number>}
   * @readonly
   */
  public readonly fileSize: InputSignal<number> = input<number>(0);

  /**
   * Property upload
   *
   * @description
   * Where the file's transfer stands.
   *
   * @type {InputSignal<OnboardingImportUploadState>}
   * @readonly
   */
  public readonly upload: InputSignal<OnboardingImportUploadState> =
    input<OnboardingImportUploadState>('idle');

  /**
   * Property uploadPercent
   *
   * @description
   * Percentage of the file sent.
   *
   * @type {InputSignal<number>}
   * @readonly
   */
  public readonly uploadPercent: InputSignal<number> = input<number>(0);

  /**
   * Property uploadError
   *
   * @description
   * Why the file is not uploaded, or null.
   *
   * @type {InputSignal<OnboardingImportUploadError | null>}
   * @readonly
   */
  public readonly uploadError: InputSignal<OnboardingImportUploadError | null> =
    input<OnboardingImportUploadError | null>(null);

  /**
   * Property disabled
   *
   * @description
   * Whether the cards, the drop zone and the file's removal and retry are disabled (the space is
   * being created with the file taken for its import).
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly disabled: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property sourceChange
   *
   * @description
   * The card checked.
   *
   * @type {OutputEmitterRef<OnboardingImportSource>}
   * @readonly
   */
  public readonly sourceChange: OutputEmitterRef<OnboardingImportSource> =
    output<OnboardingImportSource>();

  /**
   * Property fileChosen
   *
   * @description
   * The file dropped, browsed or pasted, refused ones included, so the store says why.
   *
   * @type {OutputEmitterRef<File>}
   * @readonly
   */
  public readonly fileChosen: OutputEmitterRef<File> = output<File>();

  /**
   * Property retried
   *
   * @description
   * Retry on a file whose upload failed with an unknown outcome.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly retried: OutputEmitterRef<void> = output();

  /**
   * Property removed
   *
   * @description
   * The file removed, or its upload cancelled.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly removed: OutputEmitterRef<void> = output();

  /**
   * Property sources
   *
   * @description
   * The source cards.
   *
   * @type {readonly OnboardingImportChoice[]}
   * @readonly
   */
  protected readonly sources: readonly OnboardingImportChoice[] = onboardingImportSources();

  /**
   * Property maxBytes
   *
   * @description
   * Largest file the drop zone takes, 20 MiB.
   *
   * @type {number}
   * @readonly
   */
  protected readonly maxBytes: number = IMPORT_MAX_BYTES;

  /**
   * Property tool
   *
   * @description
   * The tool checked, or null for `Later`.
   *
   * @type {Signal<OnboardingImportTool | null>}
   * @readonly
   */
  protected readonly tool: Signal<OnboardingImportTool | null> = computed(
    (): OnboardingImportTool | null => {
      const source: OnboardingImportSource = this.source();
      return source === 'later' ? null : source;
    },
  );

  /**
   * Property accept
   *
   * @description
   * The drop zone's accepted extension.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly accept: Signal<string> = computed((): string => {
    const tool: OnboardingImportTool | null = this.tool();
    return tool === null ? '' : importExtension(tool);
  });

  /**
   * Property hint
   *
   * @description
   * How to export the file from the tool checked.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly hint: Signal<string> = computed((): string => {
    switch (this.tool()) {
      case 'trello':
        return $localize`:@@onboarding.import.hint.trello:In Trello, open the board menu, then Print, export and share, then Export as JSON.`;
      case 'jira':
        return $localize`:@@onboarding.import.hint.jira:In Jira, export your issues with Export, then Export Excel CSV (all fields).`;
      default:
        return $localize`:@@onboarding.import.hint.csv:A CSV file with a header row: name, status, assignee, due date, labels…`;
    }
  });

  /**
   * Property showsFile
   *
   * @description
   * Whether the file shows as an attachment: while it is sent, once sent, or after a failure Retry
   * may fix. A refused file shows the drop zone again.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  protected readonly showsFile: Signal<boolean> = computed(
    (): boolean =>
      this.fileName() !== null && (this.upload() !== 'failed' || this.uploadError() === 'unknown'),
  );

  /**
   * Property attachmentState
   *
   * @description
   * The attachment's state for the upload's.
   *
   * @type {Signal<CwAttachmentState>}
   * @readonly
   */
  protected readonly attachmentState: Signal<CwAttachmentState> = computed(
    (): CwAttachmentState => {
      switch (this.upload()) {
        case 'uploading':
          return 'uploading';
        case 'failed':
          return 'error';
        default:
          return 'done';
      }
    },
  );

  /**
   * Property errorText
   *
   * @description
   * Why the file is not uploaded, in words, or null.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly errorText: Signal<string | null> = computed((): string | null => {
    switch (this.uploadError()) {
      case 'type':
        return this.tool() === 'trello'
          ? $localize`:@@onboarding.import.error.type-json:Choose the .json file of a Trello board export.`
          : $localize`:@@onboarding.import.error.type-csv:Choose a .csv file.`;
      case 'size':
        return $localize`:@@onboarding.import.error.size:The file is larger than 20 MB.`;
      case 'empty':
        return $localize`:@@onboarding.import.error.empty:The file is empty.`;
      case 'name':
        return $localize`:@@onboarding.import.error.name:The file name must have 5 to 255 characters.`;
      case 'limit':
        return $localize`:@@onboarding.import.error.limit:Too many files are waiting to be imported. Try again in an hour.`;
      case 'refused':
        return $localize`:@@onboarding.import.error.refused:The file could not be sent.`;
      case 'unknown':
        return $localize`:@@onboarding.import.error.unknown:The file could not be sent. Try again.`;
      default:
        return null;
    }
  });
  // #endregion

  // #region Methods
  /**
   * Method pick
   *
   * @description
   * Emits the card chosen.
   *
   * @param {string | null} value - The radio group's value.
   */
  protected pick(value: string | null): void {
    const found: OnboardingImportChoice | undefined = this.sources.find(
      (choice: OnboardingImportChoice): boolean => choice.value === value,
    );
    if (found) this.sourceChange.emit(found.value);
  }

  /**
   * Method take
   *
   * @description
   * Emits the first accepted file.
   *
   * @param {File[]} files - The accepted files of one drop.
   */
  protected take(files: File[]): void {
    const file: File | undefined = files.at(0);
    if (file) this.fileChosen.emit(file);
  }

  /**
   * Method refuse
   *
   * @description
   * Emits a file the drop zone refused by its type or size, so the store says why; a file refused
   * only because one was already taken from the same drop is ignored.
   *
   * @param {CwDropzoneRejection[]} rejections - The refused files of one drop.
   */
  protected refuse(rejections: CwDropzoneRejection[]): void {
    const refused: CwDropzoneRejection | undefined = rejections.find(
      (rejection: CwDropzoneRejection): boolean => rejection.reason !== 'count',
    );
    if (refused) this.fileChosen.emit(refused.file);
  }

  /**
   * Method remove
   *
   * @description
   * Emits the file's removal, or its upload's cancellation, unless the screen is disabled.
   */
  protected remove(): void {
    if (!this.disabled()) this.removed.emit();
  }

  /**
   * Method retry
   *
   * @description
   * Emits a retried upload, unless the screen is disabled.
   */
  protected retry(): void {
    if (!this.disabled()) this.retried.emit();
  }
  // #endregion
}
