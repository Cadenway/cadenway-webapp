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
  CwAlert,
  CwAlertActions,
  CwAlertDescription,
  CwAlertTitle,
} from '@cadenway/ui/components/alert';
import { CwButton } from '@cadenway/ui/components/button';
import { CwProgress } from '@cadenway/ui/components/progress';

import type {
  OnboardingImportProgress,
  OnboardingImportRun,
} from '../../../models/onboarding-import/onboarding-import.interface';
import type {
  OnboardingImportProblem,
  OnboardingImportStage,
} from '../../../models/onboarding-import/onboarding-import.type';

/**
 * Component OnboardingImportRunPanel
 *
 * @description
 * The `Import` screen once the space is provisioned and its import has begun (no mockup screen:
 * the mockup imports at once). While the import runs it says what is happening (`Reading your
 * file…`, `Matching members…`, `Importing your tasks…`) over a `cw-progress`, determinate with
 * `<done> of <total> tasks prepared` once the gateway reports progress, and offers
 * `Cancel the import` while it may be cancelled. An unknown outcome shows a warning whose Retry
 * resumes. Once stopped (failed, cancelled, expired, refused, lost, unconfirmed) it says why, that
 * nothing was imported (or that it may already be, when unconfirmed), and offers `Choose another file` and `Open the space without importing`. An import
 * resumed after a reload and found analysed (`ready`) says it is ready to start and offers
 * `Start the import` and `Discard`. It emits the choices and sends nothing.
 */
@Component({
  selector: 'cw-onboarding-import-run-panel',
  imports: [CwAlert, CwAlertActions, CwAlertDescription, CwAlertTitle, CwButton, CwProgress],
  template: `
    <div class="flex flex-col gap-4" data-testid="onboarding-import-run">
      @if (stage() === 'stopped') {
        <cw-alert
          [variant]="problem() === 'cancelled' ? 'info' : 'destructive'"
          data-testid="onboarding-import-stopped"
        >
          <cw-alert-title>{{ stoppedTitle() }}</cw-alert-title>
          <cw-alert-description>{{ stoppedText() }}</cw-alert-description>
        </cw-alert>
        <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            cwButton
            type="button"
            variant="ghost"
            size="lg"
            (click)="left.emit()"
            data-testid="onboarding-import-leave"
          >
            <ng-container i18n="@@onboarding.import.leave"
              >Open the space without importing</ng-container
            >
          </button>
          <button
            cwButton
            type="button"
            size="lg"
            (click)="anotherFile.emit()"
            data-testid="onboarding-import-another"
          >
            <ng-container i18n="@@onboarding.import.another">Choose another file</ng-container>
          </button>
        </div>
      } @else if (stage() === 'ready') {
        <cw-alert variant="info" data-testid="onboarding-import-ready">
          <cw-alert-title i18n="@@onboarding.import.ready"
            >Your import is ready to start</cw-alert-title
          >
          <cw-alert-description i18n="@@onboarding.import.ready-text"
            >Your file was read. Nothing is in the space yet: start the import, or discard
            it.</cw-alert-description
          >
        </cw-alert>
        <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            cwButton
            type="button"
            variant="ghost"
            size="lg"
            [loading]="cancelling()"
            (click)="discarded.emit()"
            data-testid="onboarding-import-discard"
          >
            <ng-container i18n="@@onboarding.import.discard">Discard</ng-container>
          </button>
          <button
            cwButton
            type="button"
            size="lg"
            [disabled]="cancelling()"
            (click)="started.emit()"
            data-testid="onboarding-import-start"
          >
            <ng-container i18n="@@onboarding.import.start">Start the import</ng-container>
          </button>
        </div>
      } @else {
        <div class="flex flex-col gap-2">
          <p class="text-sm font-medium" aria-live="polite" data-testid="onboarding-import-label">
            {{ label() }}
          </p>
          <cw-progress
            variant="primary"
            ariaLabel="Import progress"
            i18n-ariaLabel="@@onboarding.import.progress"
            [value]="percent()"
            [valueText]="detail()"
          />
          @if (detail(); as text) {
            <p class="text-xs text-muted-foreground" data-testid="onboarding-import-detail">
              {{ text }}
            </p>
          }
        </div>
        @if (problem() === 'unknown') {
          <cw-alert variant="warning" data-testid="onboarding-import-unknown">
            <cw-alert-title i18n="@@onboarding.import.unknown"
              >The connection to the import was interrupted</cw-alert-title
            >
            <cw-alert-description i18n="@@onboarding.import.unknown-text"
              >Retry: nothing is sent twice.</cw-alert-description
            >
            <cw-alert-actions>
              <button
                cwButton
                type="button"
                variant="outline"
                size="sm"
                (click)="retried.emit()"
                data-testid="onboarding-import-retry"
              >
                <ng-container i18n="@@onboarding.import.retry">Retry</ng-container>
              </button>
            </cw-alert-actions>
          </cw-alert>
        }
        @if (cancellable() || cancelling()) {
          <div class="flex justify-end">
            <button
              cwButton
              type="button"
              variant="ghost"
              size="lg"
              [loading]="cancelling()"
              (click)="cancelled.emit()"
              data-testid="onboarding-import-cancel"
            >
              <ng-container i18n="@@onboarding.import.cancel">Cancel the import</ng-container>
            </button>
          </div>
        }
      }
    </div>
  `,
})
export class OnboardingImportRunPanel {
  // #region Properties
  /**
   * Property stage
   *
   * @description
   * Where the import stands.
   *
   * @type {InputSignal<OnboardingImportStage>}
   * @readonly
   */
  public readonly stage: InputSignal<OnboardingImportStage> =
    input.required<OnboardingImportStage>();

  /**
   * Property run
   *
   * @description
   * The import as last read, or null before its creation.
   *
   * @type {InputSignal<OnboardingImportRun | null>}
   * @readonly
   */
  public readonly run: InputSignal<OnboardingImportRun | null> = input<OnboardingImportRun | null>(
    null,
  );

  /**
   * Property problem
   *
   * @description
   * Why the import stopped or waits for Retry, or null.
   *
   * @type {InputSignal<OnboardingImportProblem | null>}
   * @readonly
   */
  public readonly problem: InputSignal<OnboardingImportProblem | null> =
    input<OnboardingImportProblem | null>(null);

  /**
   * Property cancellable
   *
   * @description
   * Whether `Cancel the import` is offered.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly cancellable: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property cancelling
   *
   * @description
   * Whether a cancellation is under way.
   *
   * @type {InputSignal<boolean>}
   * @readonly
   */
  public readonly cancelling: InputSignal<boolean> = input<boolean>(false);

  /**
   * Property cancelled
   *
   * @description
   * `Cancel the import` pressed.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly cancelled: OutputEmitterRef<void> = output();

  /**
   * Property retried
   *
   * @description
   * Retry pressed after an unknown outcome.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly retried: OutputEmitterRef<void> = output();

  /**
   * Property anotherFile
   *
   * @description
   * `Choose another file` pressed after the import stopped.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly anotherFile: OutputEmitterRef<void> = output();

  /**
   * Property left
   *
   * @description
   * `Open the space without importing` pressed after the import stopped.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly left: OutputEmitterRef<void> = output();

  /**
   * Property started
   *
   * @description
   * `Start the import` pressed on an import resumed after a reload and found ready.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly started: OutputEmitterRef<void> = output();

  /**
   * Property discarded
   *
   * @description
   * `Discard` pressed on an import resumed after a reload and found ready.
   *
   * @type {OutputEmitterRef<void>}
   * @readonly
   */
  public readonly discarded: OutputEmitterRef<void> = output();

  /**
   * Property progress
   *
   * @description
   * The tasks prepared, once the gateway reports a total.
   *
   * @type {Signal<OnboardingImportProgress | null>}
   * @readonly
   */
  private readonly progress: Signal<OnboardingImportProgress | null> = computed(
    (): OnboardingImportProgress | null => {
      const progress: OnboardingImportProgress | null = this.run()?.progress ?? null;
      return this.stage() === 'running' && progress !== null && progress.total > 0
        ? progress
        : null;
    },
  );

  /**
   * Property percent
   *
   * @description
   * The bar's value: the share of tasks prepared, 100 once completed, null (unknown) otherwise.
   *
   * @type {Signal<number | null>}
   * @readonly
   */
  protected readonly percent: Signal<number | null> = computed((): number | null => {
    if (this.stage() === 'completed') return 100;
    const progress: OnboardingImportProgress | null = this.progress();
    return progress === null
      ? null
      : Math.min(100, Math.round((progress.done / progress.total) * 100));
  });

  /**
   * Property label
   *
   * @description
   * What the import is doing.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly label: Signal<string> = computed((): string => {
    switch (this.stage()) {
      case 'starting':
        return $localize`:@@onboarding.import.stage.starting:Matching members…`;
      case 'running':
        return $localize`:@@onboarding.import.stage.running:Importing your tasks…`;
      case 'completed':
        return $localize`:@@onboarding.import.stage.completed:Import finished`;
      default:
        return $localize`:@@onboarding.import.stage.reading:Reading your file…`;
    }
  });

  /**
   * Property detail
   *
   * @description
   * `<done> of <total> tasks prepared` while the gateway reports progress, else null.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  protected readonly detail: Signal<string | null> = computed((): string | null => {
    const progress: OnboardingImportProgress | null = this.progress();
    if (progress === null) return null;
    const done: number = progress.done;
    const total: number = progress.total;
    return $localize`:@@onboarding.import.prepared:${done}:done: of ${total}:total: tasks prepared`;
  });

  /**
   * Property stoppedTitle
   *
   * @description
   * Title of the stopped import's alert.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly stoppedTitle: Signal<string> = computed((): string => {
    switch (this.problem()) {
      case 'cancelled':
        return $localize`:@@onboarding.import.stopped.cancelled:Import cancelled`;
      case 'expired':
        return $localize`:@@onboarding.import.stopped.expired:The import expired`;
      case 'active':
        return $localize`:@@onboarding.import.stopped.active:Another import is under way`;
      case 'upload-lost':
        return $localize`:@@onboarding.import.stopped.upload-lost:The file is no longer available`;
      case 'lost':
        return $localize`:@@onboarding.import.stopped.lost:The import can no longer be found`;
      case 'unconfirmed':
        return $localize`:@@onboarding.import.stopped.unconfirmed:The import could not be confirmed`;
      case 'forbidden':
        return $localize`:@@onboarding.import.stopped.forbidden:You cannot import into this space`;
      case 'failed':
        return $localize`:@@onboarding.import.stopped.failed:The import failed`;
      default:
        return $localize`:@@onboarding.import.stopped.refused:The import could not start`;
    }
  });

  /**
   * Property stoppedText
   *
   * @description
   * Why it stopped and what to do, saying that nothing was imported.
   *
   * @type {Signal<string>}
   * @readonly
   */
  protected readonly stoppedText: Signal<string> = computed((): string => {
    switch (this.problem()) {
      case 'cancelled':
        return $localize`:@@onboarding.import.stopped.cancelled-text:Nothing was imported into the space.`;
      case 'expired':
        return $localize`:@@onboarding.import.stopped.expired-text:It waited too long to start. Nothing was imported.`;
      case 'active':
        return $localize`:@@onboarding.import.stopped.active-text:Wait until it ends, then try again.`;
      case 'upload-lost':
        return $localize`:@@onboarding.import.stopped.upload-lost-text:Choose the file again to import it.`;
      case 'lost':
        return $localize`:@@onboarding.import.stopped.lost-text:Nothing was imported. Choose the file again to import it.`;
      case 'unconfirmed':
        return $localize`:@@onboarding.import.stopped.unconfirmed-text:It may already be in the space: open it before choosing the file again.`;
      case 'forbidden':
        return $localize`:@@onboarding.import.stopped.forbidden-text:Your role on the space does not allow it.`;
      case 'failed':
        return this.failureText();
      default:
        return $localize`:@@onboarding.import.stopped.refused-text:Try again in a moment.`;
    }
  });
  // #endregion

  // #region Methods
  /**
   * Method failureText
   *
   * @description
   * Why the run failed (`ImportFailureCode`), in words; nothing was written into the space.
   *
   * @returns {string} The text.
   */
  private failureText(): string {
    switch (this.run()?.failure) {
      case 'file-missing':
        return $localize`:@@onboarding.import.failure.file-missing:The file did not reach Cadenway. Choose it again.`;
      case 'file-unreadable':
        return $localize`:@@onboarding.import.failure.file-unreadable:The file could not be read: it must be UTF-8 text.`;
      case 'format-unrecognized':
        return $localize`:@@onboarding.import.failure.format-unrecognized:The file is not in the format expected for this tool.`;
      case 'task-limit-exceeded':
        return $localize`:@@onboarding.import.failure.task-limit:The file holds more than 5,000 tasks: split it and import each part.`;
      case 'list-limit-exceeded':
        return $localize`:@@onboarding.import.failure.list-limit:The file would create more than 20 lists.`;
      case 'column-limit-exceeded':
        return $localize`:@@onboarding.import.failure.column-limit:The file has more than 100 columns.`;
      case 'space-unavailable':
        return $localize`:@@onboarding.import.failure.space-unavailable:The space is no longer available to you.`;
      default:
        return $localize`:@@onboarding.import.failure.other:Something went wrong. Nothing was imported: try again.`;
    }
  }
  // #endregion
}
