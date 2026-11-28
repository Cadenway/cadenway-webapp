import type { AuthService } from '@cadenway/api-client';

/**
 * Interface StatusMessageDto
 *
 * @description
 * A stored status message as the gateway answers it (`StatusMessage` of `auth.yaml`).
 * `@cadenway/api-client` 1.7.0 declares this type without exporting it, so the data access names
 * it here; `icon` and `clearAfter` stay strings, since later contracts add values.
 */
export interface StatusMessageDto {
  // #region Properties
  /**
   * Property icon
   *
   * @description
   * The pictogram, possibly one this version does not know.
   *
   * @type {string}
   * @readonly
   */
  readonly icon: string;

  /**
   * Property text
   *
   * @description
   * The stored, trimmed text.
   *
   * @type {string}
   * @readonly
   */
  readonly text: string;

  /**
   * Property clearAfter
   *
   * @description
   * The choice of `Clear after`, possibly one this version does not know.
   *
   * @type {string}
   * @readonly
   */
  readonly clearAfter: string;

  /**
   * Property clearsAt
   *
   * @description
   * UTC instant from which the message no longer exists, or null for `never`.
   *
   * @type {string | null}
   * @readonly
   */
  readonly clearsAt: string | null;
  // #endregion
}

/**
 * Interface CurrentStatusMessageDto
 *
 * @description
 * The answer of a read or a save (`CurrentStatusMessage` of `auth.yaml`), declared but not
 * exported by `@cadenway/api-client` 1.7.0.
 */
export interface CurrentStatusMessageDto {
  // #region Properties
  /**
   * Property statusMessage
   *
   * @description
   * The current message, or null when there is none or it expired.
   *
   * @type {StatusMessageDto | null}
   * @readonly
   */
  readonly statusMessage: StatusMessageDto | null;

  /**
   * Property version
   *
   * @description
   * The version of the status message, also its `ETag`.
   *
   * @type {number}
   * @readonly
   */
  readonly version: number;
  // #endregion
}

/**
 * Type StatusMessageInputDto
 *
 * @description
 * The body of a save, as the generated `AuthService.setStatusMessage` takes it.
 *
 * @type {Parameters<AuthService['setStatusMessage']>[0]}
 */
export type StatusMessageInputDto = Parameters<AuthService['setStatusMessage']>[0];
