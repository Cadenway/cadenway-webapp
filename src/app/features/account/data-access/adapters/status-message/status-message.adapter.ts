import type {
  CurrentStatusMessage as CurrentStatusMessageDto,
  StatusMessage as StatusMessageDto,
  StatusMessageInput as StatusMessageInputDto,
} from '@cadenway/api-client';

import { STATUS_MESSAGE_ICONS } from '../../../constants/status-message/status-message.constants';
import type {
  StatusMessage,
  StatusMessageClearAfter,
  StatusMessageIcon,
  StatusMessageInput,
  StatusMessageSnapshot,
} from '../../../models/status-message/status-message.interface';

/**
 * Constant CLEAR_AFTER_VALUES
 *
 * @description
 * The `clearAfter` values this version knows; a later contract may add others.
 *
 * @type {readonly StatusMessageClearAfter[]}
 */
const CLEAR_AFTER_VALUES: readonly StatusMessageClearAfter[] = [
  '30-minutes',
  '1-hour',
  '4-hours',
  'today',
  'never',
];

/**
 * Function toIcon
 *
 * @description
 * A read pictogram; one this version does not know shows as `chat`, as the contract asks.
 *
 * @param {string} value - The read value.
 * @returns {StatusMessageIcon} The pictogram to show.
 */
function toIcon(value: string): StatusMessageIcon {
  return STATUS_MESSAGE_ICONS.find((option) => option.value === value)?.value ?? 'chat';
}

/**
 * Function toClearAfter
 *
 * @description
 * A read `clearAfter`; one this version does not know is null, so `clearsAt` shows instead.
 *
 * @param {string} value - The read value.
 * @returns {StatusMessageClearAfter | null} The choice, or null.
 */
function toClearAfter(value: string): StatusMessageClearAfter | null {
  return CLEAR_AFTER_VALUES.find((choice: StatusMessageClearAfter) => choice === value) ?? null;
}

/**
 * Function toClearsAt
 *
 * @description
 * The expiry instant in milliseconds since the epoch; null for `never` or an unreadable instant.
 *
 * @param {string | null} value - The read `clearsAt`.
 * @returns {number | null} The instant, or null.
 */
function toClearsAt(value: string | null): number | null {
  if (value === null) return null;
  const instant: number = Date.parse(value);
  return Number.isNaN(instant) ? null : instant;
}

/**
 * Function toStatusMessage
 *
 * @description
 * Maps a stored message to its display model.
 *
 * @param {StatusMessageDto} dto - The stored message.
 * @returns {StatusMessage} The display model.
 */
export function toStatusMessage(dto: StatusMessageDto): StatusMessage {
  return {
    icon: toIcon(dto.icon),
    text: dto.text,
    clearAfter: toClearAfter(dto.clearAfter),
    clearsAt: toClearsAt(dto.clearsAt),
  };
}

/**
 * Function toStatusMessageSnapshot
 *
 * @description
 * Maps a read or a save answer to its display model.
 *
 * @param {CurrentStatusMessageDto} dto - The answer.
 * @returns {StatusMessageSnapshot} The message and its version.
 */
export function toStatusMessageSnapshot(dto: CurrentStatusMessageDto): StatusMessageSnapshot {
  return {
    message: dto.statusMessage === null ? null : toStatusMessage(dto.statusMessage),
    version: dto.version,
  };
}

/**
 * Function toStatusMessageInputDto
 *
 * @description
 * The body of a save.
 *
 * @param {StatusMessageInput} input - The message to save, its text trimmed and not empty.
 * @returns {StatusMessageInputDto} The body.
 */
export function toStatusMessageInputDto(input: StatusMessageInput): StatusMessageInputDto {
  return { icon: input.icon, text: input.text, clearAfter: input.clearAfter };
}

/**
 * Function versionOfEtag
 *
 * @description
 * Reads the version of an `ETag` (`"5"`, or the weak `W/"5"`).
 *
 * @param {string | null} etag - The header, or null when absent or not exposed.
 * @returns {number | null} The version, or null when the header holds none.
 */
export function versionOfEtag(etag: string | null): number | null {
  const match: RegExpExecArray | null = /^(?:W\/)?"(\d+)"$/u.exec(etag?.trim() ?? '');
  return match?.[1] === undefined ? null : Number(match[1]);
}

/**
 * Function ifMatch
 *
 * @description
 * The `If-Match` header of a write made from a known version, or none: without it the last write
 * wins, which only happens when no read or write told the version.
 *
 * @param {number | null} version - The version the write was made from.
 * @returns {Record<string, string>} The headers to send.
 */
export function ifMatch(version: number | null): Record<string, string> {
  return version === null ? {} : { 'If-Match': `"${String(version)}"` };
}
