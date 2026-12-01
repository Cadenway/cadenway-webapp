/**
 * Interface VisibleLargestFile
 *
 * @description
 * An attachment of a task the reader can open, as the largest files dialog lists it.
 */
export interface VisibleLargestFile {
  // #region Properties
  /**
   * Property redacted
   *
   * @description
   * False: the file is named.
   *
   * @type {false}
   * @readonly
   */
  readonly redacted: false;

  /**
   * Property id
   *
   * @description
   * Id of the attachment.
   *
   * @type {string}
   * @readonly
   */
  readonly id: string;

  /**
   * Property taskKey
   *
   * @description
   * Key of the task it is attached to (`CAD-482`), shown where the mockup shows the list.
   *
   * @type {string}
   * @readonly
   */
  readonly taskKey: string;

  /**
   * Property fileName
   *
   * @description
   * Name of the file.
   *
   * @type {string}
   * @readonly
   */
  readonly fileName: string;

  /**
   * Property contentType
   *
   * @description
   * Media type of the file, which picks its icon.
   *
   * @type {string}
   * @readonly
   */
  readonly contentType: string;

  /**
   * Property sizeBytes
   *
   * @description
   * Size in bytes.
   *
   * @type {number}
   * @readonly
   */
  readonly sizeBytes: number;

  /**
   * Property uploadedAt
   *
   * @description
   * When it was attached, an ISO 8601 instant.
   *
   * @type {string}
   * @readonly
   */
  readonly uploadedAt: string;
  // #endregion
}

/**
 * Interface PrivateLargestFile
 *
 * @description
 * An attachment of a task the reader cannot open: the gateway withholds what identifies it and
 * its task, so it shows as a private file with its size and date only.
 */
export interface PrivateLargestFile {
  // #region Properties
  /**
   * Property redacted
   *
   * @description
   * True: nothing names the file.
   *
   * @type {true}
   * @readonly
   */
  readonly redacted: true;

  /**
   * Property sizeBytes
   *
   * @description
   * Size in bytes.
   *
   * @type {number}
   * @readonly
   */
  readonly sizeBytes: number;

  /**
   * Property uploadedAt
   *
   * @description
   * When it was attached, an ISO 8601 instant.
   *
   * @type {string}
   * @readonly
   */
  readonly uploadedAt: string;
  // #endregion
}

/**
 * Type LargestFile
 *
 * @description
 * One row of the largest files dialog, told apart by `redacted`.
 *
 * @type {VisibleLargestFile | PrivateLargestFile}
 */
export type LargestFile = VisibleLargestFile | PrivateLargestFile;

/**
 * Interface LargestFilePage
 *
 * @description
 * One page of the organization's attachments, the largest first.
 */
export interface LargestFilePage {
  // #region Properties
  /**
   * Property items
   *
   * @description
   * The files of the page; a page may hold fewer than asked, or none, before its end.
   *
   * @type {readonly LargestFile[]}
   * @readonly
   */
  readonly items: readonly LargestFile[];

  /**
   * Property nextCursor
   *
   * @description
   * Cursor of the next page, or null once the list ends.
   *
   * @type {string | null}
   * @readonly
   */
  readonly nextCursor: string | null;
  // #endregion
}
