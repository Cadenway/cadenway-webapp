import type { Member, StatusMessage as StatusMessageDto } from '@cadenway/api-client';

import type {
  ColleagueStatusMessage,
  MemberStatusRead,
} from '../../../models/colleague-status/colleague-status.interface';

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
 * Function toColleagueStatusMessage
 *
 * @description
 * Maps a stored status message; the pictogram stays the contract's value, since the label maps
 * it and shows one a later contract adds as `chat`.
 *
 * @param {StatusMessageDto} dto - The stored message.
 * @returns {ColleagueStatusMessage} The display model.
 */
export function toColleagueStatusMessage(dto: StatusMessageDto): ColleagueStatusMessage {
  return { icon: dto.icon, text: dto.text, clearsAt: toClearsAt(dto.clearsAt) };
}

/**
 * Function toMemberStatusRead
 *
 * @description
 * What a member of a read says about its status message. The contract sends `statusMessage` and
 * `statusMessageVersion` together; an answer missing either carries no status.
 *
 * @param {Member} member - The member as the gateway answered it.
 * @returns {MemberStatusRead} The member's status, or none.
 */
export function toMemberStatusRead(member: Member): MemberStatusRead {
  const version: number | undefined = member.statusMessageVersion;
  if (member.statusMessage === undefined || version === undefined) {
    return { memberId: member.id, status: null };
  }
  return {
    memberId: member.id,
    status: {
      message:
        member.statusMessage === null ? null : toColleagueStatusMessage(member.statusMessage),
      version,
    },
  };
}
