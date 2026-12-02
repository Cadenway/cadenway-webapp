/**
 * Type OnboardingImportTool
 *
 * @description
 * A tool the `Import` step imports from (`ImportSource` of `components/imports.yaml`): `trello`
 * (a board JSON export), `jira` (a Jira CSV export) or `csv` (any CSV file with a header row).
 *
 * @type {'trello' | 'jira' | 'csv'}
 */
export type OnboardingImportTool = 'trello' | 'jira' | 'csv';

/**
 * Type OnboardingImportStatus
 *
 * @description
 * Where an import stands (`ImportStatus`): `analyzing`, `ready`, `queued`, `running`, then the
 * terminal `completed`, `failed`, `cancelled` or `expired`. A status a later contract adds reads as
 * `other` and counts as not terminal.
 *
 * @type {'analyzing' | 'ready' | 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' | 'expired' | 'other'}
 */
export type OnboardingImportStatus =
  | 'analyzing'
  | 'ready'
  | 'queued'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'expired'
  | 'other';

/**
 * Type OnboardingImportUploadState
 *
 * @description
 * The chosen file's transfer: `idle` (no file), `uploading`, `uploaded` (an import can be created
 * from it) or `failed` (refused locally or by the gateway, or the transfer failed).
 *
 * @type {'idle' | 'uploading' | 'uploaded' | 'failed'}
 */
export type OnboardingImportUploadState = 'idle' | 'uploading' | 'uploaded' | 'failed';

/**
 * Type OnboardingImportUploadError
 *
 * @description
 * Why the chosen file is not uploaded: `type` (the extension does not fit the tool, or
 * `422 import.file-type-unsupported`), `size` (above 20 MiB, or `422 import.file-too-large`),
 * `empty` (no byte), `name` (shorter than 5 or longer than 255 characters), `limit`
 * (`409 import.upload-limit-reached`: 5 unused reservations), `refused` (another definite refusal)
 * or `unknown` (no answer, a `5xx`, a failed transfer: sending again is safe).
 *
 * @type {'type' | 'size' | 'empty' | 'name' | 'limit' | 'refused' | 'unknown'}
 */
export type OnboardingImportUploadError =
  'type' | 'size' | 'empty' | 'name' | 'limit' | 'refused' | 'unknown';

/**
 * Type OnboardingImportStage
 *
 * @description
 * Where the import of the provisioned space stands in the assistant: `idle` (not begun),
 * `creating` (`createImport`), `analyzing` (the file is read), `ready` (analysed after a reload,
 * waiting for the person's `Start the import` or `Discard`), `starting` (the members are matched
 * and `startImport` is sent), `running` (`queued` or `running`), `completed`, or `stopped` (failed,
 * cancelled, expired or refused: nothing was imported).
 *
 * @type {'idle' | 'creating' | 'analyzing' | 'ready' | 'starting' | 'running' | 'completed' | 'stopped'}
 */
export type OnboardingImportStage =
  'idle' | 'creating' | 'analyzing' | 'ready' | 'starting' | 'running' | 'completed' | 'stopped';

/**
 * Type OnboardingImportRecordStep
 *
 * @description
 * The stretch a kept import record was in: `finishing` (`Create the space` sent or about to be,
 * the space not confirmed yet), `creating` (`createImport` sent or about to be, its outcome
 * unknown until the record holds the import), `analyzing`, `starting` (`startImport` sent or about
 * to be) or `running` (started).
 *
 * @type {'finishing' | 'creating' | 'analyzing' | 'starting' | 'running'}
 */
export type OnboardingImportRecordStep =
  'finishing' | 'creating' | 'analyzing' | 'starting' | 'running';

/**
 * Type OnboardingImportProblem
 *
 * @description
 * Why the import stopped or waits: `failed` (the run failed, see the failure code), `cancelled`,
 * `expired`, `active` (`409 import.already-active`: another import of the person is under way),
 * `upload-lost` (the upload lapsed or was used: `404 import.upload-not-found`,
 * `409 import.upload-used`), `lost` (the import kept after a reload is gone:
 * `404 import.not-found`), `unconfirmed` (a creation of unknown outcome sent again under its key
 * could not be confirmed: `422 idempotency.key-reused`, or `409 import.upload-used`, an import
 * already made from the upload), `forbidden` (no `edit` on the space), `refused` (another
 * definite refusal) or `unknown` (an answer was lost, or the import or the members could not be
 * read: Retry sends the same request again, which is safe).
 *
 * @type {'failed' | 'cancelled' | 'expired' | 'active' | 'upload-lost' | 'lost' | 'unconfirmed' | 'forbidden' | 'refused' | 'unknown'}
 */
export type OnboardingImportProblem =
  | 'failed'
  | 'cancelled'
  | 'expired'
  | 'active'
  | 'upload-lost'
  | 'lost'
  | 'unconfirmed'
  | 'forbidden'
  | 'refused'
  | 'unknown';

/**
 * Type OnboardingImportEnd
 *
 * @description
 * How a stretch of the import ended for the assistant: `started` (`startImport` accepted),
 * `completed`, `stopped` (nothing imported; the assistant offers another file or to go on without
 * importing), `paused` (an outcome is unknown: Retry resumes), `ready` (an import resumed after a
 * reload is analysed and waits for the person's `Start the import` or `Discard`) or `dropped` (the
 * organization changed or the store was destroyed: nothing more is shown).
 *
 * @type {'started' | 'completed' | 'stopped' | 'paused' | 'ready' | 'dropped'}
 */
export type OnboardingImportEnd =
  'started' | 'completed' | 'stopped' | 'paused' | 'ready' | 'dropped';
