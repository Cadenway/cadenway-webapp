import { computed, DOCUMENT, inject, type Signal, type Type } from '@angular/core';
import { CwToastService } from '@cadenway/ui/components/toast';
import {
  patchState,
  signalMethod,
  signalStore,
  withComputed,
  withHooks,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';
import type { Subscription } from 'rxjs';

import {
  type ApiProblem,
  hasProblemCode,
  isDroppedOrganizationWrite,
  isUnknownWriteOutcome,
  OrganizationPin,
  readProblem,
} from '@core/api';
import { saveTextFile } from '@features/spaces/utils/file-download';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import {
  ONBOARDING_IMPORT_DEFAULT,
  type OnboardingImportSource,
} from '../../constants/import-sources/onboarding-import-sources.constants';
import { OnboardingImportApi } from '../../data-access/services/onboarding-import-api/onboarding-import-api.service';
import type {
  OnboardingImportFinish,
  OnboardingImportPair,
  OnboardingImportRecord,
  OnboardingImportRestored,
  OnboardingImportRun,
  OnboardingImportTarget,
  OnboardingImportTransfer,
} from '../../models/onboarding-import/onboarding-import.interface';
import type {
  OnboardingImportEnd,
  OnboardingImportProblem,
  OnboardingImportRecordStep,
  OnboardingImportStage,
  OnboardingImportStatus,
  OnboardingImportTool,
  OnboardingImportUploadError,
  OnboardingImportUploadState,
} from '../../models/onboarding-import/onboarding-import.type';
import { OnboardingImportRecords } from '../../services/import-records/onboarding-import-records.service';
import { importFileProblem } from '../../utils/import-file/import-file.util';
import { proposeMemberPairs } from '../../utils/import-members/import-members.util';

/**
 * Constant IMPORT_POLL_INTERVAL
 *
 * @description
 * Delay between two reads of an import, in milliseconds ("every 2 seconds is enough",
 * `openapi/public/imports.yaml`).
 *
 * @type {number}
 */
export const IMPORT_POLL_INTERVAL: number = 2000;

/**
 * Constant READ_FAILURES
 *
 * @description
 * Consecutive failed reads after which following the import pauses with a Retry; fewer are
 * retried silently at the next interval.
 *
 * @type {number}
 */
const READ_FAILURES: number = 3;

/**
 * Constant TRANSFER_MARGIN
 *
 * @description
 * Time left on a signed transfer below which it is not used again, in milliseconds: the next
 * attempt reserves a new upload instead.
 *
 * @type {number}
 */
const TRANSFER_MARGIN: number = 30_000;

/**
 * Constant TERMINAL
 *
 * @description
 * The terminal statuses of an import.
 *
 * @type {ReadonlySet<OnboardingImportStatus>}
 */
const TERMINAL: ReadonlySet<OnboardingImportStatus> = new Set<OnboardingImportStatus>([
  'completed',
  'failed',
  'cancelled',
  'expired',
]);

/**
 * Function sleep
 *
 * @description
 * Resolves after a delay.
 *
 * @param {number} delay - The delay, in milliseconds.
 * @returns {Promise<void>} Resolves once elapsed.
 */
function sleep(delay: number): Promise<void> {
  return new Promise<void>((resolve: () => void): void => {
    setTimeout(resolve, delay);
  });
}

/**
 * Function timeZone
 *
 * @description
 * The person's IANA time zone, which dates the imported due dates and comments.
 *
 * @returns {string} The time zone.
 */
function timeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/**
 * Interface OnboardingImportRuns
 *
 * @description
 * Bookkeeping outside the state: the file, its transfer and the requests to send again, which no
 * view reads.
 */
interface OnboardingImportRuns {
  // #region Properties
  /**
   * Property destroyed
   *
   * @description
   * Whether the store was destroyed: nothing more is read, sent or applied.
   *
   * @type {boolean}
   */
  destroyed: boolean;

  /**
   * Property generation
   *
   * @description
   * Moved on by an organization change and by `chooseAnother`: a stretch of the import begun
   * before applies nothing more.
   *
   * @type {number}
   */
  generation: number;

  /**
   * Property file
   *
   * @description
   * The chosen file, kept out of the state.
   *
   * @type {File | null}
   */
  file: File | null;

  /**
   * Property transfer
   *
   * @description
   * The reservation and its signed transfer, used again by a retried transfer while it lasts.
   *
   * @type {OnboardingImportTransfer | null}
   */
  transfer: OnboardingImportTransfer | null;

  /**
   * Property reserveKey
   *
   * @description
   * The `Idempotency-Key` of a reservation whose outcome is unknown, sent again by the retry.
   *
   * @type {string | null}
   */
  reserveKey: string | null;

  /**
   * Property uploading
   *
   * @description
   * The transfer under way; unsubscribing aborts it.
   *
   * @type {Subscription | null}
   */
  uploading: Subscription | null;

  /**
   * Property uploadGeneration
   *
   * @description
   * Moved on by each upload and each file change, so an earlier upload applies nothing more.
   *
   * @type {number}
   */
  uploadGeneration: number;

  /**
   * Property target
   *
   * @description
   * The space the import goes into, and its first list, both kept in the record.
   *
   * @type {OnboardingImportTarget | null}
   */
  target: OnboardingImportTarget | null;

  /**
   * Property uploadId
   *
   * @description
   * The uploaded reservation the import is created from, taken from the transfer at submit time or
   * from the record after a reload.
   *
   * @type {string | null}
   */
  uploadId: string | null;

  /**
   * Property restored
   *
   * @description
   * The record `restore` took after a reload, which `recover` resumes once.
   *
   * @type {OnboardingImportRecord | null}
   */
  restored: OnboardingImportRecord | null;

  /**
   * Property restoredImportId
   *
   * @description
   * The import a restored record names, before this store read it, so settling it (a
   * `404 import.not-found`) still recognises the record as its own.
   *
   * @type {string | null}
   */
  restoredImportId: string | null;

  /**
   * Property timeZone
   *
   * @description
   * The time zone of the creation body, kept with `createKey` so a replay sends the same body.
   *
   * @type {string | null}
   */
  timeZone: string | null;

  /**
   * Property createKey
   *
   * @description
   * The `Idempotency-Key` of the creation, sent again while its outcome is unknown.
   *
   * @type {string | null}
   */
  createKey: string | null;

  /**
   * Property pairs
   *
   * @description
   * The member pairs proposed for this analysis, sent again unchanged by a retried start.
   *
   * @type {readonly OnboardingImportPair[] | null}
   */
  pairs: readonly OnboardingImportPair[] | null;

  /**
   * Property resume
   *
   * @description
   * What Retry does while the import is paused on an unknown outcome.
   *
   * @type {(() => Promise<OnboardingImportEnd>) | null}
   */
  resume: (() => Promise<OnboardingImportEnd>) | null;
  // #endregion
}

/**
 * Interface OnboardingImportState
 *
 * @description
 * State of the `Import` step for the current organization.
 */
interface OnboardingImportState {
  // #region Properties
  /**
   * Property source
   *
   * @description
   * The source card checked; `later` imports nothing.
   *
   * @type {OnboardingImportSource}
   * @readonly
   */
  readonly source: OnboardingImportSource;

  /**
   * Property fileName
   *
   * @description
   * Name of the chosen file, or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly fileName: string | null;

  /**
   * Property fileSize
   *
   * @description
   * Size of the chosen file, in bytes.
   *
   * @type {number}
   * @readonly
   */
  readonly fileSize: number;

  /**
   * Property upload
   *
   * @description
   * Where the file's transfer stands.
   *
   * @type {OnboardingImportUploadState}
   * @readonly
   */
  readonly upload: OnboardingImportUploadState;

  /**
   * Property uploadPercent
   *
   * @description
   * Percentage of the file sent, 0 to 100.
   *
   * @type {number}
   * @readonly
   */
  readonly uploadPercent: number;

  /**
   * Property uploadError
   *
   * @description
   * Why the file is not uploaded, or null.
   *
   * @type {OnboardingImportUploadError | null}
   * @readonly
   */
  readonly uploadError: OnboardingImportUploadError | null;

  /**
   * Property stage
   *
   * @description
   * Where the import of the space stands.
   *
   * @type {OnboardingImportStage}
   * @readonly
   */
  readonly stage: OnboardingImportStage;

  /**
   * Property run
   *
   * @description
   * The import as last read, or null before its creation.
   *
   * @type {OnboardingImportRun | null}
   * @readonly
   */
  readonly run: OnboardingImportRun | null;

  /**
   * Property problem
   *
   * @description
   * Why the import stopped or waits for Retry, or null.
   *
   * @type {OnboardingImportProblem | null}
   * @readonly
   */
  readonly problem: OnboardingImportProblem | null;

  /**
   * Property cancelling
   *
   * @description
   * Whether a cancellation is under way.
   *
   * @type {boolean}
   * @readonly
   */
  readonly cancelling: boolean;

  /**
   * Property held
   *
   * @description
   * Whether `Create the space` took the uploaded file for its import: the source, the file and its
   * upload no longer change until the import begins or the finish gives the file back.
   *
   * @type {boolean}
   * @readonly
   */
  readonly held: boolean;

  /**
   * Property _organizationId
   *
   * @description
   * Organization the state belongs to; a switch starts over.
   *
   * @type {string | null}
   * @readonly
   */
  readonly _organizationId: string | null;
  // #endregion
}

/**
 * Constant initialState
 *
 * @description
 * Nothing chosen: `Later` checked.
 *
 * @type {OnboardingImportState}
 */
const initialState: OnboardingImportState = {
  source: ONBOARDING_IMPORT_DEFAULT,
  fileName: null,
  fileSize: 0,
  upload: 'idle',
  uploadPercent: 0,
  uploadError: null,
  stage: 'idle',
  run: null,
  problem: null,
  cancelling: false,
  held: false,
  _organizationId: null,
};

/**
 * Constant RECORD_STAGES
 *
 * @description
 * The stage a restored import shows until it is read again.
 *
 * @type {Readonly<Record<OnboardingImportRecordStep, OnboardingImportStage>>}
 */
const RECORD_STAGES: Readonly<Record<OnboardingImportRecordStep, OnboardingImportStage>> = {
  finishing: 'idle',
  creating: 'creating',
  analyzing: 'analyzing',
  starting: 'starting',
  running: 'running',
};

/**
 * Interface OnboardingImportStoreInstance
 *
 * @description
 * Public API of the `Import` step's store.
 */
interface OnboardingImportStoreInstance {
  // #region Properties
  /**
   * Property source
   *
   * @description
   * The source card checked.
   *
   * @type {Signal<OnboardingImportSource>}
   * @readonly
   */
  readonly source: Signal<OnboardingImportSource>;

  /**
   * Property tool
   *
   * @description
   * The tool chosen, or null for `Later`.
   *
   * @type {Signal<OnboardingImportTool | null>}
   * @readonly
   */
  readonly tool: Signal<OnboardingImportTool | null>;

  /**
   * Property fileName
   *
   * @description
   * Name of the chosen file, or null.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  readonly fileName: Signal<string | null>;

  /**
   * Property fileSize
   *
   * @description
   * Size of the chosen file, in bytes.
   *
   * @type {Signal<number>}
   * @readonly
   */
  readonly fileSize: Signal<number>;

  /**
   * Property upload
   *
   * @description
   * Where the file's transfer stands.
   *
   * @type {Signal<OnboardingImportUploadState>}
   * @readonly
   */
  readonly upload: Signal<OnboardingImportUploadState>;

  /**
   * Property uploadPercent
   *
   * @description
   * Percentage of the file sent.
   *
   * @type {Signal<number>}
   * @readonly
   */
  readonly uploadPercent: Signal<number>;

  /**
   * Property uploadError
   *
   * @description
   * Why the file is not uploaded, or null.
   *
   * @type {Signal<OnboardingImportUploadError | null>}
   * @readonly
   */
  readonly uploadError: Signal<OnboardingImportUploadError | null>;

  /**
   * Property pending
   *
   * @description
   * Whether a tool is chosen and its file uploaded: `Create the space` then imports it.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly pending: Signal<boolean>;

  /**
   * Property stage
   *
   * @description
   * Where the import of the space stands.
   *
   * @type {Signal<OnboardingImportStage>}
   * @readonly
   */
  readonly stage: Signal<OnboardingImportStage>;

  /**
   * Property run
   *
   * @description
   * The import as last read.
   *
   * @type {Signal<OnboardingImportRun | null>}
   * @readonly
   */
  readonly run: Signal<OnboardingImportRun | null>;

  /**
   * Property problem
   *
   * @description
   * Why the import stopped or waits for Retry.
   *
   * @type {Signal<OnboardingImportProblem | null>}
   * @readonly
   */
  readonly problem: Signal<OnboardingImportProblem | null>;

  /**
   * Property cancellable
   *
   * @description
   * Whether `Cancel the import` is offered: the import exists, has not ended and no cancellation
   * is under way.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly cancellable: Signal<boolean>;

  /**
   * Property cancelling
   *
   * @description
   * Whether a cancellation is under way.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly cancelling: Signal<boolean>;

  /**
   * Property held
   *
   * @description
   * Whether `Create the space` took the uploaded file: the source cards, the drop zone and the
   * file's removal are disabled.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly held: Signal<boolean>;
  // #endregion

  // #region Methods
  /**
   * Method pickSource
   *
   * @description
   * Checks a source card while the import has not begun; another tool drops the chosen file (an
   * unused reservation lapses on its own after an hour).
   *
   * @param {OnboardingImportSource} source - The source.
   */
  pickSource(source: OnboardingImportSource): void;

  /**
   * Method addFile
   *
   * @description
   * Takes the chosen file in place of any other while a tool is chosen and the import has not
   * begun: checks it against the contract's bounds (`importFileProblem`), then reserves its upload
   * and sends it to the signed transfer, reporting the percentage sent. A reservation whose outcome
   * is unknown keeps its `Idempotency-Key` for the retry; a refusal (`import.file-too-large`,
   * `import.file-type-unsupported`, `import.upload-limit-reached`) shows its reason, without retry.
   *
   * @param {File} file - The file.
   */
  addFile(file: File): void;

  /**
   * Method retryUpload
   *
   * @description
   * Sends the file again after a failure of unknown outcome: the same reservation while its
   * transfer lasts, else the same reservation key, else a new reservation.
   */
  retryUpload(): void;

  /**
   * Method removeFile
   *
   * @description
   * Drops the chosen file, aborting its transfer; nothing while the file is held.
   */
  removeFile(): void;

  /**
   * Method hold
   *
   * @description
   * Takes the uploaded file for the import at the moment `Create the space` is pressed, so a later
   * change of the screen cannot drop it: until the import begins or `release` gives it back, the
   * source, the file and its upload stay as they are.
   *
   * @returns {boolean} Whether a file is to be imported (a tool chosen and its file uploaded).
   */
  hold(): boolean;

  /**
   * Method rememberFinish
   *
   * @description
   * Keeps the record of the held file before `Create the space` is sent (step `finishing`): the
   * upload, the tool, the file name and the finish body with its `Idempotency-Key`, so a reload
   * while the space is provisioned finds the submitted import again.
   *
   * @param {OnboardingImportFinish} finish - The finish about to be sent.
   */
  rememberFinish(finish: OnboardingImportFinish): void;

  /**
   * Method release
   *
   * @description
   * Gives the held file back to the screen once `Create the space` did not provision the space.
   * The record of the submission is kept while the finish's outcome is unknown (a reload then
   * reconciles it), and forgotten after a definite refusal.
   *
   * @param {boolean} keepRecord - Whether the finish's outcome is unknown.
   */
  release(keepRecord: boolean): void;

  /**
   * Method abandon
   *
   * @description
   * Drops a file restored with an unconfirmed finish once the onboarding progress shows the
   * assistant closed without a space, and forgets its record.
   */
  abandon(): void;

  /**
   * Method prepare
   *
   * @description
   * Imports the uploaded file into the space: creates the import (`createImport`, with the
   * person's time zone, under a key sent again while its outcome is unknown), reads it every 2
   * seconds until the analysis is `ready`, proposes a member for each source person from the
   * directory (`proposeMemberPairs`), then starts it (`startImport`). A mapped account the gateway
   * refuses (`422 import.member-invalid`) is left out and the start sent once more. Nothing is
   * applied once the organization changed or the store was destroyed. Before each write it keeps
   * the import's record for the person and organization (`OnboardingImportRecords`), which a
   * reload resumes (`restore`, `recover`); a completion, a cancellation, any stop and a lost import
   * forget it.
   *
   * @param {OnboardingImportTarget} target - The space provisioned by the assistant.
   * @returns {Promise<OnboardingImportEnd>} `started`, or why it went no further.
   */
  prepare(target: OnboardingImportTarget): Promise<OnboardingImportEnd>;

  /**
   * Method restore
   *
   * @description
   * After a reload, a closed tab or another session, takes the import record kept for the person
   * in the current organization while nothing is under way here. A record whose space is
   * provisioned shows its tool, file and stage and returns its target space (`import`); `recover`
   * resumes it. A record whose `Create the space` was not confirmed shows the uploaded file again,
   * held, and returns that finish (`finish`) for the assistant to reconcile. Nothing is sent.
   *
   * @returns {OnboardingImportRestored | null} What was found, or null without a record.
   */
  restore(): OnboardingImportRestored | null;

  /**
   * Method recover
   *
   * @description
   * Resumes the restored import: reads it (`getImport`), or, when its creation's answer was lost,
   * sends the creation again with its key and exact body (upload, space, time zone), which replays
   * the original answer or creates it once; an import is never looked up by its file name. A replay
   * the gateway cannot confirm (`422 idempotency.key-reused`, or `409 import.upload-used` once the
   * key expired) stops as `unconfirmed`. It then goes on
   * as `prepare` does from where the import stands, except that an import found `ready` waits for
   * the person (`ready`): it sat analysed while nobody watched. An import that is gone
   * (`404 import.not-found`) stops as `lost` and its record is forgotten.
   *
   * @returns {Promise<OnboardingImportEnd>} How the resumed stretch ended.
   */
  recover(): Promise<OnboardingImportEnd>;

  /**
   * Method startReady
   *
   * @description
   * `Start the import` on a restored import found `ready`: proposes the member pairs and starts it,
   * as `prepare` does.
   *
   * @returns {Promise<OnboardingImportEnd>} `started`, or why it went no further.
   */
  startReady(): Promise<OnboardingImportEnd>;

  /**
   * Method discard
   *
   * @description
   * `Discard` on a restored import found `ready`: cancels it (`cancelImport`, which the contract
   * allows before its write begins), so it neither waits 24 hours nor blocks another import, and
   * forgets its record. A failure shows a toast and keeps it.
   *
   * @returns {Promise<boolean>} Whether the import is discarded (cancelled, or already gone).
   */
  discard(): Promise<boolean>;

  /**
   * Method follow
   *
   * @description
   * Reads the started import every 2 seconds until it ends: `completed`, or `stopped` once failed,
   * cancelled or expired. Three failed reads in a row pause it with a Retry.
   *
   * @returns {Promise<OnboardingImportEnd>} How it ended.
   */
  follow(): Promise<OnboardingImportEnd>;

  /**
   * Method retry
   *
   * @description
   * Resumes an import paused on an unknown outcome where it stopped, sending the same request.
   *
   * @returns {Promise<OnboardingImportEnd>} How the resumed stretch ended.
   */
  retry(): Promise<OnboardingImportEnd>;

  /**
   * Method cancel
   *
   * @description
   * Cancels the import before its write begins (`cancelImport`): it stops, nothing imported.
   * `409 import.not-cancellable` says so in a toast and the import goes on; an unknown outcome
   * says the cancellation may not have been taken, and the next read shows the truth.
   *
   * @returns {Promise<void>} Resolves once settled; never rejects.
   */
  cancel(): Promise<void>;

  /**
   * Method chooseAnother
   *
   * @description
   * After an import stopped, returns to the source cards with no file, the tool kept, so another
   * file can be imported into the same space.
   */
  chooseAnother(): void;

  /**
   * Method downloadReport
   *
   * @description
   * Saves the report of a completed import (`getImportReport`) as `import-<id>.csv`; a failure
   * shows a toast.
   *
   * @param {string} importId - The import.
   * @returns {Promise<void>} Resolves once settled; never rejects.
   */
  downloadReport(importId: string): Promise<void>;
  // #endregion
}

/**
 * Function createOnboardingImportStore
 *
 * @description
 * Creates the `Import` step's store.
 *
 * @returns {Type<OnboardingImportStoreInstance>} Injectable store constructor.
 */
function createOnboardingImportStore(): Type<OnboardingImportStoreInstance> {
  return signalStore(
    withState<OnboardingImportState>(initialState),
    withProps(() => {
      const runs: OnboardingImportRuns = {
        destroyed: false,
        generation: 0,
        file: null,
        transfer: null,
        reserveKey: null,
        uploading: null,
        uploadGeneration: 0,
        target: null,
        uploadId: null,
        restored: null,
        restoredImportId: null,
        timeZone: null,
        createKey: null,
        pairs: null,
        resume: null,
      };
      return {
        _api: inject(OnboardingImportApi),
        _records: inject(OnboardingImportRecords),
        _workspace: inject<WorkspaceContextPort>(WORKSPACE_CONTEXT),
        _pin: inject(OrganizationPin),
        _toasts: inject(CwToastService),
        _document: inject(DOCUMENT),
        _runs: runs,
      };
    }),
    withComputed((store) => ({
      tool: (): OnboardingImportTool | null => {
        const source: OnboardingImportSource = store.source();
        return source === 'later' ? null : source;
      },
      pending: (): boolean => store.source() !== 'later' && store.upload() === 'uploaded',
      cancellable: (): boolean => {
        const stage: OnboardingImportStage = store.stage();
        return (
          store.run() !== null &&
          !store.cancelling() &&
          (stage === 'analyzing' || stage === 'starting' || stage === 'running')
        );
      },
    })),
    withMethods((store) => {
      const runs: OnboardingImportRuns = store._runs;

      // As in `OnboardingStore`: the resolver commits another organization (workspace context and
      // pin) before `_followOrganization` resets the state, so check all of them.
      const live: (organizationId: string, generation: number) => boolean = (
        organizationId: string,
        generation: number,
      ): boolean =>
        !runs.destroyed &&
        runs.generation === generation &&
        store._organizationId() === organizationId &&
        store._workspace.organization().id === organizationId &&
        store._pin.current() === organizationId;

      const dropFile: () => void = (): void => {
        runs.uploadGeneration += 1;
        runs.uploading?.unsubscribe();
        runs.uploading = null;
        runs.file = null;
        runs.transfer = null;
        runs.uploadId = null;
        runs.restoredImportId = null;
        runs.createKey = null;
        runs.timeZone = null;
        runs.reserveKey = null;
        patchState(store, {
          fileName: null,
          fileSize: 0,
          upload: 'idle',
          uploadPercent: 0,
          uploadError: null,
        });
      };

      const reserveError: (error: unknown) => OnboardingImportUploadError = (
        error: unknown,
      ): OnboardingImportUploadError => {
        switch (readProblem(error)?.code) {
          case 'import.file-too-large':
            return 'size';
          case 'import.file-type-unsupported':
            return 'type';
          case 'import.upload-limit-reached':
            return 'limit';
          default:
            return 'refused';
        }
      };

      const send: () => Promise<void> = async (): Promise<void> => {
        const file: File | null = runs.file;
        const tool: OnboardingImportTool | null = store.tool();
        if (file === null || tool === null) return;
        runs.uploadGeneration += 1;
        const generation: number = runs.uploadGeneration;
        const current: () => boolean = (): boolean =>
          !runs.destroyed && runs.uploadGeneration === generation;
        patchState(store, { upload: 'uploading', uploadPercent: 0, uploadError: null });
        let reserving: boolean = false;
        try {
          let transfer: OnboardingImportTransfer | null = runs.transfer;
          if (transfer === null || transfer.expiresAt - Date.now() < TRANSFER_MARGIN) {
            reserving = true;
            runs.transfer = null;
            runs.reserveKey ??= crypto.randomUUID();
            transfer = await store._api.reserve(tool, file, runs.reserveKey);
            if (!current()) return;
            runs.transfer = transfer;
            runs.reserveKey = null;
            reserving = false;
          }
          const signed: OnboardingImportTransfer = transfer;
          await new Promise<void>((resolve: () => void, reject: (error: unknown) => void): void => {
            runs.uploading = store._api.transfer(signed, tool, file).subscribe({
              next: (percent: number): void => {
                if (current()) patchState(store, { uploadPercent: percent });
              },
              error: reject,
              complete: resolve,
            });
          });
          if (!current()) return;
          runs.uploading = null;
          patchState(store, { upload: 'uploaded', uploadPercent: 100 });
        } catch (error: unknown) {
          if (!current()) return;
          runs.uploading = null;
          if (isDroppedOrganizationWrite(error)) {
            dropFile();
            return;
          }
          let reason: OnboardingImportUploadError = 'unknown';
          if (reserving && !isUnknownWriteOutcome(error)) {
            runs.reserveKey = null;
            reason = reserveError(error);
          }
          patchState(store, { upload: 'failed', uploadError: reason });
        }
      };

      // Whether a kept record is this store's operation: the same upload, and the same import once
      // one is known, else the same creation key.
      const owns: (record: OnboardingImportRecord) => boolean = (
        record: OnboardingImportRecord,
      ): boolean => {
        const uploadId: string | null = runs.uploadId ?? runs.transfer?.uploadId ?? null;
        if (record.uploadId !== uploadId) return false;
        if (record.importId !== null) {
          return record.importId === (store.run()?.id ?? runs.restoredImportId);
        }
        return (
          record.createKey === null ||
          runs.createKey === null ||
          record.createKey === runs.createKey
        );
      };

      // Keeps the import's record for the person and organization before a write is sent (the
      // finish that provisions its space included) and once an answer moved the import on, so a
      // reload finds what was sent and resumes it safely.
      const write: (
        step: OnboardingImportRecordStep,
        finish: OnboardingImportFinish | null,
      ) => void = (
        step: OnboardingImportRecordStep,
        finish: OnboardingImportFinish | null,
      ): void => {
        const organizationId: string | null = store._organizationId();
        const tool: OnboardingImportTool | null = store.tool();
        const fileName: string | null = store.fileName();
        const uploadId: string | null = runs.uploadId ?? runs.transfer?.uploadId ?? null;
        if (organizationId === null || tool === null || fileName === null || uploadId === null) {
          return;
        }
        const userId: string = store._workspace.user().id;
        const kept: OnboardingImportRecord | null = store._records.read(userId, organizationId);
        // Another tab resuming the same upload already holds its import: never step it back.
        if (
          kept !== null &&
          kept.uploadId === uploadId &&
          kept.importId !== null &&
          store.run() === null
        ) {
          return;
        }
        const target: OnboardingImportTarget | null = runs.target;
        store._records.write(userId, organizationId, {
          source: tool,
          fileName: fileName.trim(),
          fileSize: store.fileSize(),
          uploadId,
          finish,
          spaceId: target?.spaceId ?? null,
          firstListId: target?.firstListId ?? null,
          timeZone: runs.timeZone,
          createKey: runs.createKey,
          importId: store.run()?.id ?? null,
          step,
        });
      };

      const remember: (step: OnboardingImportRecordStep) => void = (
        step: OnboardingImportRecordStep,
      ): void => {
        if (runs.target !== null) write(step, null);
      };

      // Forgets the record once nothing is left to resume: the import completed, stopped (failed,
      // cancelled, expired, refused), was discarded or is gone.
      // Clears the record only while it still describes this store's operation, read again just
      // before: another tab resuming the same record may have moved it on (its import created
      // under the shared key), and settling this tab's stretch must not erase that one.
      const clearOwn: (only: (record: OnboardingImportRecord) => boolean) => void = (
        only: (record: OnboardingImportRecord) => boolean,
      ): void => {
        const organizationId: string | null = store._organizationId();
        if (organizationId === null) return;
        const userId: string = store._workspace.user().id;
        const record: OnboardingImportRecord | null = store._records.read(userId, organizationId);
        if (record !== null && owns(record) && only(record)) {
          store._records.clear(userId, organizationId);
        }
      };

      const forget: () => void = (): void => {
        clearOwn((): boolean => true);
      };

      // Forgets a record still waiting for its space (`finishing`) once the file it names is no
      // longer the one submitted: changed, removed, not imported, or its finish refused.
      const forgetUnprovisioned: () => void = (): void => {
        if (store.stage() !== 'idle') return;
        clearOwn((record: OnboardingImportRecord): boolean => record.step === 'finishing');
      };

      const stop: (problem: OnboardingImportProblem) => OnboardingImportEnd = (
        problem: OnboardingImportProblem,
      ): OnboardingImportEnd => {
        runs.resume = null;
        forget();
        patchState(store, { stage: 'stopped', problem });
        return 'stopped';
      };

      const cancelFailed: (error: unknown) => void = (error: unknown): void => {
        if (hasProblemCode(error, 'import.not-cancellable')) {
          store._toasts.error(
            $localize`:@@onboarding.import.toast.not-cancellable:The import can no longer be cancelled`,
            {
              description: $localize`:@@onboarding.import.toast.not-cancellable-text:Its tasks are being written into the space.`,
            },
          );
          return;
        }
        store._toasts.error(
          $localize`:@@onboarding.import.toast.cancel-failed:The import could not be cancelled`,
          {
            description: $localize`:@@onboarding.import.toast.cancel-failed-text:Try again in a moment.`,
          },
        );
      };

      const pause: (resume: () => Promise<OnboardingImportEnd>) => OnboardingImportEnd = (
        resume: () => Promise<OnboardingImportEnd>,
      ): OnboardingImportEnd => {
        runs.resume = resume;
        patchState(store, { problem: 'unknown' });
        return 'paused';
      };

      const settle: (run: OnboardingImportRun) => OnboardingImportEnd = (
        run: OnboardingImportRun,
      ): OnboardingImportEnd => {
        switch (run.status) {
          case 'completed':
            runs.resume = null;
            forget();
            patchState(store, { stage: 'completed', problem: null });
            return 'completed';
          case 'failed':
            return stop('failed');
          case 'cancelled':
            return stop('cancelled');
          case 'expired':
            return stop('expired');
          default:
            patchState(store, { stage: 'running', problem: null });
            remember('running');
            return 'started';
        }
      };

      // Reads the import every interval while `waiting` holds for its status; returns the import
      // once it does not, or how the stretch ended (stopped by a cancellation, dropped, paused
      // after `READ_FAILURES` failed reads in a row).
      const poll: (
        organizationId: string,
        generation: number,
        waiting: (status: OnboardingImportStatus) => boolean,
        resume: () => Promise<OnboardingImportEnd>,
      ) => Promise<OnboardingImportRun | OnboardingImportEnd> = async (
        organizationId: string,
        generation: number,
        waiting: (status: OnboardingImportStatus) => boolean,
        resume: () => Promise<OnboardingImportEnd>,
      ): Promise<OnboardingImportRun | OnboardingImportEnd> => {
        let failures: number = 0;
        for (;;) {
          const shown: OnboardingImportRun | null = store.run();
          if (store.stage() === 'stopped') return 'stopped';
          if (shown === null) return stop('refused');
          if (!waiting(shown.status)) return shown;
          await sleep(IMPORT_POLL_INTERVAL);
          if (!live(organizationId, generation)) return 'dropped';
          if (store.stage() === 'stopped') return 'stopped';
          try {
            const read: OnboardingImportRun = await store._api.read(shown.id);
            if (!live(organizationId, generation)) return 'dropped';
            if (store.stage() === 'stopped') return 'stopped';
            failures = 0;
            patchState(store, { run: read, problem: null });
          } catch (error: unknown) {
            if (!live(organizationId, generation) || isDroppedOrganizationWrite(error)) {
              return 'dropped';
            }
            if (hasProblemCode(error, 'import.not-found')) return stop('lost');
            failures += 1;
            if (failures >= READ_FAILURES) return pause(resume);
          }
        }
      };

      const follow: (
        organizationId: string,
        generation: number,
      ) => Promise<OnboardingImportEnd> = async (
        organizationId: string,
        generation: number,
      ): Promise<OnboardingImportEnd> => {
        const ended: OnboardingImportRun | OnboardingImportEnd = await poll(
          organizationId,
          generation,
          (status: OnboardingImportStatus): boolean => !TERMINAL.has(status),
          (): Promise<OnboardingImportEnd> => follow(organizationId, generation),
        );
        return typeof ended === 'string' ? ended : settle(ended);
      };

      const begin: (
        organizationId: string,
        generation: number,
        run: OnboardingImportRun,
      ) => Promise<OnboardingImportEnd> = async (
        organizationId: string,
        generation: number,
        run: OnboardingImportRun,
      ): Promise<OnboardingImportEnd> => {
        const again: () => Promise<OnboardingImportEnd> = (): Promise<OnboardingImportEnd> =>
          begin(organizationId, generation, run);
        patchState(store, { stage: 'starting', problem: null });
        if (runs.pairs === null) {
          try {
            runs.pairs =
              run.people.length === 0
                ? []
                : proposeMemberPairs(run.people, await store._api.directory());
          } catch (error: unknown) {
            if (!live(organizationId, generation) || isDroppedOrganizationWrite(error)) {
              return 'dropped';
            }
            return pause(again);
          }
          if (!live(organizationId, generation)) return 'dropped';
        }
        remember('starting');
        let pruned: boolean = false;
        for (;;) {
          if (store.stage() === 'stopped') return 'stopped';
          try {
            const started: OnboardingImportRun = await store._api.start(run.id, runs.pairs);
            if (!live(organizationId, generation)) return 'dropped';
            if (store.stage() === 'stopped') return 'stopped';
            patchState(store, { run: started });
            return settle(started);
          } catch (error: unknown) {
            if (!live(organizationId, generation) || isDroppedOrganizationWrite(error)) {
              return 'dropped';
            }
            if (store.stage() === 'stopped') return 'stopped';
            if (isUnknownWriteOutcome(error)) return pause(again);
            const problem: ApiProblem | null = readProblem(error);
            const refused: unknown = problem?.details?.['userIds'];
            if (problem?.code === 'import.member-invalid' && !pruned && Array.isArray(refused)) {
              pruned = true;
              const invalid: ReadonlySet<unknown> = new Set<unknown>(refused);
              runs.pairs = runs.pairs.filter(
                (pair: OnboardingImportPair): boolean => !invalid.has(pair.userId),
              );
              continue;
            }
            if (problem?.code === 'import.not-ready') {
              patchState(store, { run: { ...run, status: 'analyzing' } });
              return analyze(organizationId, generation);
            }
            if (problem?.code === 'import.already-started' || problem?.code === 'import.ended') {
              try {
                const read: OnboardingImportRun = await store._api.read(run.id);
                if (!live(organizationId, generation)) return 'dropped';
                patchState(store, { run: read });
                return settle(read);
              } catch {
                return live(organizationId, generation) ? pause(again) : 'dropped';
              }
            }
            return stop(problem?.status === 403 ? 'forbidden' : 'refused');
          }
        }
      };

      const analyze: (
        organizationId: string,
        generation: number,
      ) => Promise<OnboardingImportEnd> = async (
        organizationId: string,
        generation: number,
      ): Promise<OnboardingImportEnd> => {
        patchState(store, { stage: 'analyzing' });
        const analyzed: OnboardingImportRun | OnboardingImportEnd = await poll(
          organizationId,
          generation,
          (status: OnboardingImportStatus): boolean => status === 'analyzing' || status === 'other',
          (): Promise<OnboardingImportEnd> => analyze(organizationId, generation),
        );
        if (typeof analyzed === 'string') return analyzed;
        return analyzed.status === 'ready'
          ? begin(organizationId, generation, analyzed)
          : settle(analyzed);
      };

      const create: (
        organizationId: string,
        generation: number,
      ) => Promise<OnboardingImportEnd> = async (
        organizationId: string,
        generation: number,
      ): Promise<OnboardingImportEnd> => {
        const uploadId: string | null = runs.uploadId;
        const target: OnboardingImportTarget | null = runs.target;
        if (uploadId === null || target === null) return stop('upload-lost');
        // The key is minted once (when `Create the space` is kept, or here) and kept in the record:
        // every send of this creation, from this tab after an unknown outcome or from another tab
        // resuming the same record, carries the same key and body, so the gateway replays the
        // original answer (the same import) or creates it once.
        runs.createKey ??= crypto.randomUUID();
        runs.timeZone ??= timeZone();
        patchState(store, { stage: 'creating', problem: null });
        remember('creating');
        let created: OnboardingImportRun;
        try {
          created = await store._api.create(
            uploadId,
            target.spaceId,
            runs.timeZone,
            runs.createKey,
          );
        } catch (error: unknown) {
          if (!live(organizationId, generation) || isDroppedOrganizationWrite(error)) {
            return 'dropped';
          }
          if (isUnknownWriteOutcome(error)) {
            return pause((): Promise<OnboardingImportEnd> => create(organizationId, generation));
          }
          const problem: ApiProblem | null = readProblem(error);
          let ended: OnboardingImportEnd;
          switch (problem?.code) {
            case 'import.already-active':
              ended = stop('active');
              break;
            // Another body under the key, or an import already made from the upload (under the
            // key once expired, or elsewhere): whether that import is this one cannot be told,
            // and it is never guessed from another import.
            case 'idempotency.key-reused':
            case 'import.upload-used':
              ended = stop('unconfirmed');
              break;
            case 'import.upload-not-found':
              ended = stop('upload-lost');
              break;
            default:
              ended = stop(
                problem?.status === 403 || problem?.code === 'space.not-found'
                  ? 'forbidden'
                  : 'refused',
              );
          }
          // Dropped after the stop, which clears the record only while it is this creation's.
          runs.createKey = null;
          runs.timeZone = null;
          return ended;
        }
        if (!live(organizationId, generation)) return 'dropped';
        runs.createKey = null;
        runs.timeZone = null;
        runs.transfer = null;
        patchState(store, { run: created });
        remember('analyzing');
        return analyze(organizationId, generation);
      };

      // Resumes a restored import from what the gateway says of it now; `ready` waits for the
      // person, since it sat analysed while nobody watched. A creation whose answer was lost is
      // sent again with its key and exact body, never looked up among other imports.
      const recover: (
        organizationId: string,
        generation: number,
        importId: string | null,
      ) => Promise<OnboardingImportEnd> = async (
        organizationId: string,
        generation: number,
        importId: string | null,
      ): Promise<OnboardingImportEnd> => {
        if (importId === null) return create(organizationId, generation);
        let found: OnboardingImportRun;
        try {
          found = await store._api.read(importId);
        } catch (error: unknown) {
          if (!live(organizationId, generation) || isDroppedOrganizationWrite(error)) {
            return 'dropped';
          }
          if (hasProblemCode(error, 'import.not-found')) return stop('lost');
          return pause((): Promise<OnboardingImportEnd> =>
            recover(organizationId, generation, importId),
          );
        }
        if (!live(organizationId, generation)) return 'dropped';
        patchState(store, { run: found, problem: null });
        switch (found.status) {
          case 'analyzing':
          case 'other':
            remember('analyzing');
            return analyze(organizationId, generation);
          case 'ready':
            remember('analyzing');
            patchState(store, { stage: 'ready' });
            return 'ready';
          default:
            return settle(found);
        }
      };

      // Starts over for another organization: what was under way applies nothing more, and the
      // records of the previous one stay for its own resumption.
      const reset: (organizationId: string) => void = (organizationId: string): void => {
        runs.generation += 1;
        runs.target = null;
        runs.restored = null;
        runs.timeZone = null;
        runs.createKey = null;
        runs.pairs = null;
        runs.resume = null;
        dropFile();
        patchState(store, { ...initialState, _organizationId: organizationId });
      };

      // A change of the file by the person: the record of an earlier, unconfirmed submission no
      // longer describes it.
      const change: () => void = (): void => {
        forgetUnprovisioned();
        dropFile();
      };

      return {
        _followOrganization: signalMethod<string>((organizationId: string): void => {
          if (organizationId !== store._organizationId()) reset(organizationId);
        }),
        pickSource(source: OnboardingImportSource): void {
          if (store.stage() !== 'idle' || store.held() || source === store.source()) return;
          change();
          patchState(store, { source });
        },
        addFile(file: File): void {
          const tool: OnboardingImportTool | null = store.tool();
          if (store.stage() !== 'idle' || store.held() || tool === null) return;
          change();
          runs.file = file;
          patchState(store, { fileName: file.name, fileSize: file.size });
          const problem: OnboardingImportUploadError | null = importFileProblem(tool, file);
          if (problem !== null) {
            patchState(store, { upload: 'failed', uploadError: problem });
            return;
          }
          void send();
        },
        retryUpload(): void {
          if (store.held() || store.upload() !== 'failed' || store.uploadError() !== 'unknown') {
            return;
          }
          void send();
        },
        removeFile(): void {
          if (store.stage() === 'idle' && !store.held()) change();
        },
        hold(): boolean {
          if (store.stage() !== 'idle' || !store.pending()) {
            forgetUnprovisioned();
            return false;
          }
          patchState(store, { held: true });
          return true;
        },
        rememberFinish(finish: OnboardingImportFinish): void {
          if (store.stage() !== 'idle' || !store.held()) return;
          runs.target = null;
          // The creation's key and body's time zone are fixed now and kept with the finish, so
          // every tab and every reload creating this import sends the same request.
          runs.createKey ??= crypto.randomUUID();
          runs.timeZone ??= timeZone();
          write('finishing', finish);
        },
        release(keepRecord: boolean): void {
          if (store.stage() !== 'idle') return;
          if (!keepRecord) forgetUnprovisioned();
          patchState(store, { held: false });
        },
        abandon(): void {
          if (store.stage() !== 'idle') return;
          forgetUnprovisioned();
          dropFile();
          patchState(store, { held: false });
        },
        async prepare(target: OnboardingImportTarget): Promise<OnboardingImportEnd> {
          const organizationId: string | null = store._organizationId();
          if (organizationId === null || store.stage() !== 'idle' || !store.pending()) {
            return 'stopped';
          }
          runs.target = target;
          runs.uploadId = runs.transfer?.uploadId ?? runs.uploadId;
          runs.pairs = null;
          patchState(store, { held: false });
          return create(organizationId, runs.generation);
        },
        restore(): OnboardingImportRestored | null {
          const organizationId: string = store._workspace.organization().id;
          if (organizationId !== store._organizationId()) reset(organizationId);
          if (store.stage() !== 'idle' || store.held()) return null;
          const record: OnboardingImportRecord | null = store._records.read(
            store._workspace.user().id,
            organizationId,
          );
          if (record === null) return null;
          dropFile();
          runs.generation += 1;
          runs.uploadId = record.uploadId;
          runs.pairs = null;
          runs.resume = null;
          const shown: Partial<OnboardingImportState> = {
            source: record.source,
            fileName: record.fileName,
            fileSize: record.fileSize,
            run: null,
            problem: null,
            cancelling: false,
          };
          if (
            record.step === 'finishing' ||
            record.spaceId === null ||
            record.firstListId === null
          ) {
            // The space is not confirmed: the uploaded file is shown again, held until the
            // assistant reconciles the finish with the onboarding progress.
            if (record.finish === null) return null;
            runs.target = null;
            runs.createKey = record.createKey;
            runs.timeZone = record.timeZone;
            patchState(store, { ...shown, upload: 'uploaded', uploadPercent: 100, held: true });
            return { kind: 'finish', finish: record.finish };
          }
          runs.target = { spaceId: record.spaceId, firstListId: record.firstListId };
          runs.timeZone = record.importId === null ? record.timeZone : null;
          runs.createKey = record.importId === null ? record.createKey : null;
          runs.restoredImportId = record.importId;
          runs.restored = record;
          patchState(store, { ...shown, stage: RECORD_STAGES[record.step] });
          return { kind: 'import', target: runs.target };
        },
        async recover(): Promise<OnboardingImportEnd> {
          const organizationId: string | null = store._organizationId();
          const record: OnboardingImportRecord | null = runs.restored;
          if (organizationId === null || record === null) return 'stopped';
          runs.restored = null;
          return recover(organizationId, runs.generation, record.importId);
        },
        async startReady(): Promise<OnboardingImportEnd> {
          const organizationId: string | null = store._organizationId();
          const run: OnboardingImportRun | null = store.run();
          if (organizationId === null || run === null || store.stage() !== 'ready') {
            return 'stopped';
          }
          if (store.cancelling()) return 'ready';
          return begin(organizationId, runs.generation, run);
        },
        async discard(): Promise<boolean> {
          const run: OnboardingImportRun | null = store.run();
          const organizationId: string | null = store._organizationId();
          if (run === null || organizationId === null || store.stage() !== 'ready') return false;
          if (store.cancelling()) return false;
          const generation: number = runs.generation;
          patchState(store, { cancelling: true });
          try {
            const cancelled: OnboardingImportRun = await store._api.cancel(run.id);
            if (!live(organizationId, generation)) return false;
            patchState(store, { run: cancelled, cancelling: false });
            settle(cancelled);
            return store.stage() === 'stopped';
          } catch (error: unknown) {
            if (!live(organizationId, generation)) return false;
            patchState(store, { cancelling: false });
            if (isDroppedOrganizationWrite(error)) return false;
            if (hasProblemCode(error, 'import.not-found')) {
              stop('lost');
              return true;
            }
            cancelFailed(error);
            return false;
          }
        },
        async follow(): Promise<OnboardingImportEnd> {
          const organizationId: string | null = store._organizationId();
          if (organizationId === null || store.stage() !== 'running') return 'stopped';
          return follow(organizationId, runs.generation);
        },
        async retry(): Promise<OnboardingImportEnd> {
          const resume: (() => Promise<OnboardingImportEnd>) | null = runs.resume;
          if (resume === null || store.problem() !== 'unknown') return 'stopped';
          runs.resume = null;
          patchState(store, { problem: null });
          return resume();
        },
        async cancel(): Promise<void> {
          const run: OnboardingImportRun | null = store.run();
          const organizationId: string | null = store._organizationId();
          if (run === null || organizationId === null || !store.cancellable()) return;
          const generation: number = runs.generation;
          patchState(store, { cancelling: true });
          try {
            const cancelled: OnboardingImportRun = await store._api.cancel(run.id);
            if (!live(organizationId, generation)) return;
            patchState(store, { run: cancelled, cancelling: false });
            settle(cancelled);
          } catch (error: unknown) {
            if (!live(organizationId, generation)) return;
            patchState(store, { cancelling: false });
            if (isDroppedOrganizationWrite(error)) return;
            cancelFailed(error);
          }
        },
        chooseAnother(): void {
          if (store.stage() !== 'stopped') return;
          runs.generation += 1;
          runs.createKey = null;
          runs.uploadId = null;
          runs.pairs = null;
          runs.resume = null;
          dropFile();
          patchState(store, {
            stage: 'idle',
            run: null,
            problem: null,
            cancelling: false,
            held: false,
          });
        },
        async downloadReport(importId: string): Promise<void> {
          try {
            const report: string = await store._api.report(importId);
            if (saveTextFile(store._document, `import-${importId}.csv`, report)) return;
          } catch {
            // The toast below says the report could not be saved.
          }
          if (runs.destroyed) return;
          store._toasts.error(
            $localize`:@@onboarding.import.toast.report-failed:The report could not be downloaded`,
            {
              description: $localize`:@@onboarding.import.toast.report-failed-text:Try again in a moment.`,
            },
          );
        },
      };
    }),
    withHooks({
      onInit(store): void {
        store._followOrganization(computed((): string => store._workspace.organization().id));
      },
      onDestroy(store): void {
        store._runs.destroyed = true;
        store._runs.uploading?.unsubscribe();
      },
    }),
  );
}

/**
 * Constant OnboardingImportStore
 *
 * @description
 * The assistant's `Import` step (`App.dc.html` lines 2697-2701, `ONB_IMPORTS`), provided by
 * `OnboardingWizardHost` beside `OnboardingWizardStore`: the source chosen, the file uploaded to
 * Storage's signed transfer as soon as it is chosen, then, once the space is provisioned, the
 * import's creation, analysis, automatic member pairs, start and progress, its cancellation and its
 * report (`openapi/public/imports.yaml`). Every stretch is fenced on the organization it began in
 * and on the store's life; an organization switch starts over. Before each write of the import it
 * keeps a record per person and organization in this browser (`OnboardingImportRecords`), which a
 * reload, a closed tab or a lost session resumes (`restore`, `recover`); a completion, any stop and
 * a discard forget it.
 *
 * @type {Type<OnboardingImportStoreInstance>}
 */
export const OnboardingImportStore: Type<OnboardingImportStoreInstance> =
  createOnboardingImportStore();

/**
 * Type OnboardingImportStore
 *
 * @description
 * Instance type of the `Import` step's store.
 *
 * @type {OnboardingImportStoreInstance}
 */
export type OnboardingImportStore = OnboardingImportStoreInstance;
