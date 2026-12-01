import { HttpContext } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import {
  type ListMembersParams,
  type Member,
  type MemberPage as MemberPageDto,
  MembersService,
} from '@cadenway/api-client';
import { firstValueFrom, fromEvent, type Observable, takeUntil } from 'rxjs';

import { hasProblemCode, PASSIVE_REQUEST } from '@core/api';

import type { MemberStatusRead } from '../../../models/colleague-status/colleague-status.interface';
import type {
  AssignableMemberRole,
  MemberPage,
  MemberQuery,
  OrganizationMember,
} from '../../../models/member/member.interface';
import { toMemberStatusRead } from '../../adapters/colleague-status/colleague-status.adapter';
import { toMemberPage, toOrganizationMember } from '../../adapters/member/member.adapter';

/**
 * Constant COMPLETE_READ_LIMIT
 *
 * @description
 * Page size of a complete read, the largest the contract accepts.
 *
 * @type {number}
 */
const COMPLETE_READ_LIMIT: number = 100;

/**
 * Constant SEARCH_MAX_LENGTH
 *
 * @description
 * Longest `search` the contract accepts.
 *
 * @type {number}
 */
const SEARCH_MAX_LENGTH: number = 100;

/**
 * Function abortable
 *
 * @description
 * Reads the first value of a request, given up when the signal aborts.
 *
 * @template T
 * @param {Observable<T>} source - Request of the generated client.
 * @param {AbortSignal} [signal] - Abort signal of the resource.
 * @returns {Promise<T>} The answer.
 */
function abortable<T>(source: Observable<T>, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted();
  return firstValueFrom(signal ? source.pipe(takeUntil(fromEvent(signal, 'abort'))) : source);
}

/**
 * Function paramsOf
 *
 * @description
 * Turns a query into the parameters of `listMembers`: a blank search and no role are left out.
 *
 * @param {MemberQuery} query - Search and roles.
 * @param {number} limit - Page size.
 * @param {string | null} cursor - Cursor of the page, null for the first.
 * @returns {ListMembersParams} The parameters.
 */
function paramsOf(query: MemberQuery, limit: number, cursor: string | null): ListMembersParams {
  const search: string = query.search.trim().slice(0, SEARCH_MAX_LENGTH);
  return {
    limit,
    ...(cursor === null ? {} : { cursor }),
    ...(search === '' ? {} : { search }),
    ...(query.roles.length === 0 ? {} : { role: [...query.roles] }),
  };
}

/**
 * Service MembersApi
 *
 * @description
 * The organization feature's access to the members of the current organization, mapped to display
 * models. Reads are owner, administrator and member only (a guest gets `403`); writes are owner
 * and administrator only.
 */
@Service()
export class MembersApi {
  // #region Properties
  /**
   * Property members
   *
   * @description
   * Generated members operations.
   *
   * @type {MembersService}
   * @readonly
   */
  private readonly members: MembersService = inject(MembersService);
  // #endregion

  // #region Methods
  /**
   * Method page
   *
   * @description
   * Reads one page of the members matching the query, sorted by name.
   *
   * @param {MemberQuery} query - Search and roles.
   * @param {number} limit - Page size (1 to 100).
   * @param {string | null} cursor - Cursor of the page, null for the first.
   * @param {AbortSignal} [signal] - Abort signal of the resource.
   * @returns {Promise<MemberPage>} The page, its total and the counts by role.
   */
  public async page(
    query: MemberQuery,
    limit: number,
    cursor: string | null,
    signal?: AbortSignal,
  ): Promise<MemberPage> {
    signal?.throwIfAborted();
    const page: MemberPageDto = await abortable(
      this.members.listMembers(paramsOf(query, limit, cursor)),
      signal,
    );
    return toMemberPage(page);
  }

  /**
   * Method all
   *
   * @description
   * Reads the members matching the query, page after page, for a filter the API does not offer
   * (presence), up to `limit` members: the read then stops and is flagged `truncated`. Its
   * `nextCursor` is null. Aborting the signal stops between pages and rejects.
   *
   * @param {MemberQuery} query - Search and roles.
   * @param {number} limit - Most members read.
   * @param {AbortSignal} [signal] - Abort signal of the resource.
   * @returns {Promise<MemberPage>} The members read, the total and the counts by role.
   */
  public async all(query: MemberQuery, limit: number, signal?: AbortSignal): Promise<MemberPage> {
    const items: OrganizationMember[] = [];
    const statuses: MemberStatusRead[] = [];
    let cursor: string | null = null;
    let last: MemberPage;
    do {
      const size: number = Math.min(COMPLETE_READ_LIMIT, limit - items.length);
      last = await this.page(query, size, cursor, signal);
      items.push(...last.items);
      statuses.push(...last.statuses);
      cursor = last.nextCursor;
    } while (cursor !== null && items.length < limit);
    return { ...last, items, statuses, nextCursor: null, truncated: cursor !== null };
  }

  /**
   * Method status
   *
   * @description
   * Reads one member again for its status message (`getMember`), after a realtime notice named it.
   * The read is passive: it is refused locally while the organization pin is stale, and pinned to
   * the organization shown, so `404 member.not-found` means the member left that organization.
   *
   * @param {string} memberId - The membership.
   * @returns {Promise<MemberStatusRead | null>} Its status message, or null when the member is not
   * found. Rejects on any other failure.
   */
  public async status(memberId: string): Promise<MemberStatusRead | null> {
    try {
      const member: Member = await firstValueFrom(
        this.members.getMember(memberId, {
          context: new HttpContext().set(PASSIVE_REQUEST, true),
        }),
      );
      return toMemberStatusRead(member);
    } catch (error: unknown) {
      if (hasProblemCode(error, 'member.not-found')) return null;
      throw error;
    }
  }

  /**
   * Method changeRole
   *
   * @description
   * Gives a member another role, sending the version shown as `If-Match`. Rejects with
   * `412 request.version-mismatch` when the member changed meanwhile, `409
   * organization.seat-quota-exceeded` when a guest would take a seat beyond the plan, and `422
   * member.owner-protected` for the owner.
   *
   * @param {string} memberId - The membership.
   * @param {AssignableMemberRole} role - The new role.
   * @param {number} version - Version of the membership shown.
   * @returns {Promise<OrganizationMember>} The membership as the API now holds it.
   */
  public async changeRole(
    memberId: string,
    role: AssignableMemberRole,
    version: number,
  ): Promise<OrganizationMember> {
    const member: Member = await firstValueFrom(
      this.members.changeMemberRole(
        memberId,
        { role },
        { headers: { 'If-Match': `"${String(version)}"` } },
      ),
    );
    return toOrganizationMember(member);
  }

  /**
   * Method remove
   *
   * @description
   * Removes a member from the organization; their tasks stay assigned and a seat is freed.
   *
   * @param {string} memberId - The membership.
   * @returns {Promise<void>} Resolves once removed.
   */
  public async remove(memberId: string): Promise<void> {
    await firstValueFrom(this.members.removeMember(memberId), { defaultValue: undefined });
  }
  // #endregion
}
