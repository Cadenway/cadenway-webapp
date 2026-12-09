import { HttpClient, HttpErrorResponse, type HttpResponse } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import {
  AuthService,
  type CurrentUser,
  InvitationLinkService,
  InvitationsService,
  type JoinedOrganization,
  type MyOrganizationPage,
  type Organization,
  type OrganizationCreated,
  OrganizationDeletionService,
  OrganizationsService,
  type OwnedOrganizationDeletionPage,
  ProfileMediaService,
  type ProfileMediaUpload,
  type ReceivedInvitation as ReceivedInvitationDto,
  type ReceivedInvitationPage,
  OwnershipTransferService,
  type ReceivedOwnershipTransferPage,
} from '@cadenway/api-client';
import {
  defer,
  firstValueFrom,
  from,
  Observable,
  type Subscriber,
  type Subscription,
  timeout,
  TimeoutError,
} from 'rxjs';

import { readProblem } from '@core/api';

import type {
  CheckedCreation,
  CreationAdmission,
  CreationAnswer,
  CreationContext,
  EnteredCreation,
  OrganizationCreationBody,
} from '../../../models/organization-creation/organization-creation.interface';
import type {
  InvitationLinkPreview,
  OrganizationChoice,
  OwnedOrganizationDeletion,
  ReceivedInvitation,
  ReceivedOwnershipTransfer,
} from '../../../models/organization/organization.interface';
import {
  SESSION_READ_BOUND_MS,
  SESSION_WRITE_BOUND_MS,
  underLock,
  withSessionLock,
} from '../../../services/session-lock/session-lock.service';
import { WriteOutcomeUnknownError } from '../../../services/session-lock/write-outcome-unknown.error';
import {
  invitationLinkPreview,
  organizationChoice,
  ownedOrganizationDeletion,
  receivedInvitation,
  receivedOwnershipTransfer,
} from '../../adapters/organization/organization.adapter';
import {
  creationRefusal,
  creationRequest,
  keyedCreationSupported,
} from '../../adapters/organization-creation/organization-creation.adapter';
import { SessionMutation } from '../session-mutation/session-mutation.service';

/**
 * Constant MEMBERSHIP_ATTEMPTS
 *
 * @description
 * Attempts of a session switch to an organization the caller has just created or joined: the
 * membership takes a few seconds to reach identity-service, which answers `404` meanwhile.
 *
 * @type {number}
 */
const MEMBERSHIP_ATTEMPTS: number = 5;

/**
 * Constant LOGO_ENTRY_BOUND_MS
 *
 * @description
 * How long the entry into a created organization may hold the exclusive session lock when it
 * uploads a logo, in milliseconds: up to five switch attempts a second apart, the current
 * organization's read and a logo of up to 5 MiB sent over a slow connection, which
 * `SESSION_WRITE_BOUND_MS` would cut short.
 *
 * @type {number}
 */
const LOGO_ENTRY_BOUND_MS: number = 60_000;

/**
 * Constant RETRY_DELAY_MS
 *
 * @description
 * Delay between two attempts of a call the contract asks to retry, in milliseconds.
 *
 * @type {number}
 */
const RETRY_DELAY_MS: number = 1_000;

/**
 * Constant CREATION_ANSWER_BOUND_MS
 *
 * @description
 * How long a keyed creation waits for its answer, in milliseconds, before it counts as not
 * answered: twice the 10 s budget the gateway and the services give a public request. The
 * request is then cancelled; the creation may still commit, which only a resend of the same key
 * can tell.
 *
 * @type {number}
 */
const CREATION_ANSWER_BOUND_MS: number = 20_000;

/**
 * Constant CREATION_LOCK_BOUND_MS
 *
 * @description
 * How long a checked creation may hold the exclusive session lock, in milliseconds: the session
 * read (`SESSION_READ_BOUND_MS`), then the creation (`CREATION_ANSWER_BOUND_MS`), with one second
 * to spare so that the creation's own bound, not the lock's, ends a request left unanswered.
 * Sign-in, sign-out and the other tabs' session writes wait at most this long.
 *
 * @type {number}
 */
const CREATION_LOCK_BOUND_MS: number = SESSION_READ_BOUND_MS + CREATION_ANSWER_BOUND_MS + 1_000;

/**
 * Function delay
 *
 * @description
 * Waits before a retried call.
 *
 * @param {number} milliseconds - Delay.
 * @returns {Promise<void>} Resolves after the delay.
 */
function delay(milliseconds: number): Promise<void> {
  return new Promise<void>((resolve: () => void) => {
    setTimeout(resolve, milliseconds);
  });
}

/**
 * Function untilAborted
 *
 * @description
 * Mirrors an observable until a signal aborts, then fails with the signal's reason and
 * unsubscribes, which, for `withSessionLock`, withdraws a lock request still waiting. Once
 * `abandonable` answers false, a later abort leaves the source to complete.
 *
 * @template T
 * @param {Observable<T>} source - The observable.
 * @param {AbortSignal} [signal] - The signal; none mirrors the source as it is.
 * @param {() => boolean} [abandonable] - Whether an abort may still abandon the source; always,
 * by default.
 * @returns {Observable<T>} The observable, abandoned on abort.
 */
function untilAborted<T>(
  source: Observable<T>,
  signal?: AbortSignal,
  abandonable: () => boolean = (): boolean => true,
): Observable<T> {
  if (signal === undefined) return source;
  return new Observable<T>((subscriber: Subscriber<T>) => {
    if (signal.aborted) {
      subscriber.error(signal.reason);
      return undefined;
    }
    const abort: () => void = (): void => {
      if (abandonable()) subscriber.error(signal.reason);
    };
    signal.addEventListener('abort', abort, { once: true });
    const subscription: Subscription = source.subscribe(subscriber);
    return (): void => {
      signal.removeEventListener('abort', abort);
      subscription.unsubscribe();
    };
  });
}

/**
 * Function retryOn
 *
 * @description
 * Repeats a call while it fails with a given status and code, up to a number of attempts.
 *
 * @template T
 * @param {() => Promise<T>} call - The call to repeat.
 * @param {(status: number, code: string | null) => boolean} retryable - Which failures to retry.
 * @param {number} attempts - Total attempts.
 * @param {AbortSignal} [signal] - Stops the attempts: none starts once it is aborted, the wait
 * before a retry included.
 * @returns {Promise<T>} The first success, or the last failure; rejects with the signal's reason
 * once aborted.
 */
async function retryOn<T>(
  call: () => Promise<T>,
  retryable: (status: number, code: string | null) => boolean,
  attempts: number,
  signal?: AbortSignal,
): Promise<T> {
  for (let attempt: number = 1; ; attempt += 1) {
    signal?.throwIfAborted();
    try {
      return await call();
    } catch (error: unknown) {
      const problem: ReturnType<typeof readProblem> = readProblem(error);
      if (attempt >= attempts || problem === null || !retryable(problem.status, problem.code)) {
        throw error;
      }
      await delay(RETRY_DELAY_MS);
    }
  }
}

/**
 * Service OrganizationApi
 *
 * @description
 * The organization chooser's access to the gateway: the caller's organizations and received
 * invitations, the transfers of ownership and the pending deletions of the organizations they
 * own, the session's current organization, the keyed creation (with the session read that tells
 * whether the gateway protects it against replays) and its logo upload. A session
 * switch runs under the exclusive session lock and its uncertainty fence (`SessionMutation`).
 */
@Service()
export class OrganizationApi {
  // #region Properties
  /**
   * Property organizations
   *
   * @description
   * Generated organization operations.
   *
   * @type {OrganizationsService}
   * @readonly
   */
  private readonly organizations: OrganizationsService = inject(OrganizationsService);

  /**
   * Property auth
   *
   * @description
   * Generated current user operation, read before a keyed creation.
   *
   * @type {AuthService}
   * @readonly
   */
  private readonly auth: AuthService = inject(AuthService);

  /**
   * Property invitations
   *
   * @description
   * Generated invitation operations.
   *
   * @type {InvitationsService}
   * @readonly
   */
  private readonly invitations: InvitationsService = inject(InvitationsService);

  /**
   * Property links
   *
   * @description
   * Generated invitation link operations: the inspection and the acceptance.
   *
   * @type {InvitationLinkService}
   * @readonly
   */
  private readonly links: InvitationLinkService = inject(InvitationLinkService);

  /**
   * Property transfers
   *
   * @description
   * Generated transfer of ownership operations: the list, acceptance and decline of the proposed
   * owner.
   *
   * @type {OwnershipTransferService}
   * @readonly
   */
  private readonly transfers: OwnershipTransferService = inject(OwnershipTransferService);

  /**
   * Property deletions
   *
   * @description
   * Generated organization deletion operations: the owner's pending deletions and their
   * cancellation, both outside any organization.
   *
   * @type {OrganizationDeletionService}
   * @readonly
   */
  private readonly deletions: OrganizationDeletionService = inject(OrganizationDeletionService);

  /**
   * Property media
   *
   * @description
   * Generated logo upload operations.
   *
   * @type {ProfileMediaService}
   * @readonly
   */
  private readonly media: ProfileMediaService = inject(ProfileMediaService);

  /**
   * Property http
   *
   * @description
   * Sends the logo bytes to the signed object-storage destination the gateway returns; never used
   * for the API itself.
   *
   * @type {HttpClient}
   * @readonly
   */
  private readonly http: HttpClient = inject(HttpClient);

  /**
   * Property mutations
   *
   * @description
   * The exclusive session lock and its uncertainty fence, for the session switches.
   *
   * @type {SessionMutation}
   * @readonly
   */
  private readonly mutations: SessionMutation = inject(SessionMutation);
  // #endregion

  // #region Methods
  /**
   * Method listMine
   *
   * @description
   * Lists every organization of the caller, following the pages, sorted as the gateway sorts them.
   *
   * @returns {Promise<readonly OrganizationChoice[]>} The organizations.
   */
  public async listMine(): Promise<readonly OrganizationChoice[]> {
    const items: OrganizationChoice[] = [];
    let cursor: string | undefined;
    do {
      const page: MyOrganizationPage = await firstValueFrom(
        this.organizations.listMyOrganizations({ cursor, limit: 100 }),
      );
      items.push(...page.items.map(organizationChoice));
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);
    return items;
  }

  /**
   * Method listReceivedInvitations
   *
   * @description
   * Lists the pending invitations addressed to the caller, most recent first.
   *
   * @returns {Promise<readonly ReceivedInvitation[]>} The invitations.
   */
  public async listReceivedInvitations(): Promise<readonly ReceivedInvitation[]> {
    const items: ReceivedInvitation[] = [];
    let cursor: string | undefined;
    do {
      const page: ReceivedInvitationPage = await firstValueFrom(
        this.invitations.listReceivedInvitations({ cursor, limit: 100 }),
      );
      items.push(
        ...page.items.map((item: ReceivedInvitationDto): ReceivedInvitation =>
          receivedInvitation(item),
        ),
      );
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);
    return items;
  }

  /**
   * Method acceptInvitation
   *
   * @description
   * Joins the organization of an invitation. The session does not move to it.
   *
   * @param {string} invitationId - Invitation identifier.
   * @returns {Promise<OrganizationChoice>} The joined organization.
   */
  public async acceptInvitation(invitationId: string): Promise<OrganizationChoice> {
    const joined: JoinedOrganization = await firstValueFrom(
      this.invitations.acceptInvitation(invitationId, {}),
    );
    return organizationChoice(joined);
  }

  /**
   * Method refuseInvitation
   *
   * @description
   * Refuses an invitation for good: it leaves both lists.
   *
   * @param {string} invitationId - Invitation identifier.
   * @returns {Promise<void>} Resolves once refused.
   */
  public async refuseInvitation(invitationId: string): Promise<void> {
    await firstValueFrom(this.invitations.refuseInvitation(invitationId, {}));
  }

  /**
   * Method inspectLink
   *
   * @description
   * Reads the organization of an invitation link without a session. The token travels in the
   * body, never in a URL of the API. An unknown, replaced or disabled token rejects with
   * `404 invitation-link.not-found`, an expired one with `409 invitation-link.expired`.
   *
   * @param {string} token - The token read from the fragment of the link.
   * @returns {Promise<InvitationLinkPreview>} What the join page shows.
   */
  public async inspectLink(token: string): Promise<InvitationLinkPreview> {
    return invitationLinkPreview(await firstValueFrom(this.links.inspectInvitationLink({ token })));
  }

  /**
   * Method acceptLink
   *
   * @description
   * Joins the organization of an invitation link; a person already a member gets their membership
   * as it is. `404 user.not-synchronized`, right after a sign-up, is retried for a few seconds.
   * The session does not move to it.
   *
   * @param {string} token - The token read from the fragment of the link.
   * @returns {Promise<OrganizationChoice>} The joined organization.
   */
  public async acceptLink(token: string): Promise<OrganizationChoice> {
    const joined: JoinedOrganization = await retryOn(
      () => firstValueFrom(this.links.acceptInvitationLink({ token })),
      (status: number, code: string | null) => status === 404 && code === 'user.not-synchronized',
      MEMBERSHIP_ATTEMPTS,
    );
    return organizationChoice(joined);
  }

  /**
   * Method listReceivedTransfers
   *
   * @description
   * Lists the pending transfers of ownership proposed to the caller, from every organization,
   * most recent first, following the pages.
   *
   * @returns {Promise<readonly ReceivedOwnershipTransfer[]>} The transfers.
   */
  public async listReceivedTransfers(): Promise<readonly ReceivedOwnershipTransfer[]> {
    const items: ReceivedOwnershipTransfer[] = [];
    let cursor: string | undefined;
    do {
      const page: ReceivedOwnershipTransferPage = await firstValueFrom(
        this.transfers.listReceivedOwnershipTransfers({ cursor, limit: 100 }),
      );
      items.push(...page.items.map(receivedOwnershipTransfer));
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);
    return items;
  }

  /**
   * Method acceptTransfer
   *
   * @description
   * Becomes the owner of the organization of a transfer; the previous owner becomes an
   * administrator. `404 ownership-transfer.not-found` or `409 ownership-transfer.not-pending`
   * when it no longer stands.
   *
   * @param {string} transferId - The transfer.
   * @returns {Promise<void>} Resolves once accepted.
   */
  public async acceptTransfer(transferId: string): Promise<void> {
    await firstValueFrom(this.transfers.acceptOwnershipTransfer(transferId, {}));
  }

  /**
   * Method declineTransfer
   *
   * @description
   * Declines a transfer; nothing changes in the organization, and its owner may ask again.
   *
   * @param {string} transferId - The transfer.
   * @returns {Promise<void>} Resolves once declined.
   */
  public async declineTransfer(transferId: string): Promise<void> {
    await firstValueFrom(this.transfers.declineOwnershipTransfer(transferId, {}), {
      defaultValue: undefined,
    });
  }

  /**
   * Method listOwnedDeletions
   *
   * @description
   * Lists the pending deletions of the organizations the caller owns, soonest first, following the
   * pages. Until organization-service enables the deletion, it answers `503 upstream.unavailable`.
   *
   * @returns {Promise<readonly OwnedOrganizationDeletion[]>} The pending deletions.
   */
  public async listOwnedDeletions(): Promise<readonly OwnedOrganizationDeletion[]> {
    const items: OwnedOrganizationDeletion[] = [];
    let cursor: string | undefined;
    do {
      const page: OwnedOrganizationDeletionPage = await firstValueFrom(
        this.deletions.listOwnedOrganizationDeletions({ cursor, limit: 100 }),
      );
      items.push(...page.items.map(ownedOrganizationDeletion));
      cursor = page.nextCursor ?? undefined;
    } while (cursor !== undefined);
    return items;
  }

  /**
   * Method cancelDeletion
   *
   * @description
   * Cancels a pending deletion of an organization the caller owns: it is back for its members at
   * once. `404 organization-deletion.not-found` once it was cancelled or carried out.
   *
   * @param {string} deletionId - The deletion.
   * @returns {Promise<void>} Resolves once cancelled.
   */
  public async cancelDeletion(deletionId: string): Promise<void> {
    await firstValueFrom(this.deletions.cancelOrganizationDeletion(deletionId, {}), {
      defaultValue: undefined,
    });
  }

  /**
   * Method choose
   *
   * @description
   * Makes an organization the current one of the session. For an organization just created or
   * joined, a `404` is retried for a few seconds while the membership propagates.
   *
   * @param {string} organizationId - Organization identifier.
   * @param {boolean} justJoined - Whether the caller has just created or joined it.
   * @param {AbortSignal} [signal] - Abandons the switch: aborted while it waits for the session
   * lock or between retries, no switch is sent; it is checked again once the lock is held, right
   * before the request. A request already sent is not undone.
   * @returns {Promise<void>} Resolves once the session moved; rejects with the signal's reason once
   * abandoned. A switch not answered within the session lock's bound is cancelled and the session's
   * current organization read again: the switch resolves when it reads as the chosen one, and
   * rejects with `WriteOutcomeUnknownError` otherwise. The switch runs behind the session
   * uncertainty fence (`SessionMutation`): it rejects with `SessionUnconfirmedError`, sending
   * nothing, when an earlier mutation without an answer left a session that no longer reads.
   */
  public async choose(
    organizationId: string,
    justJoined: boolean = false,
    signal?: AbortSignal,
  ): Promise<void> {
    try {
      await retryOn(
        () =>
          firstValueFrom(
            untilAborted(
              this.mutations.run(() => {
                signal?.throwIfAborted();
                return this.organizations.switchOrganization({ organizationId });
              }, 'signed-in'),
              signal,
            ),
          ),
        (status: number) => status === 404,
        justJoined ? MEMBERSHIP_ATTEMPTS : 1,
        signal,
      );
    } catch (error: unknown) {
      if (!(error instanceof WriteOutcomeUnknownError)) throw error;
      if (!(await this.isCurrent(organizationId))) throw error;
    }
  }

  /**
   * Method isCurrent
   *
   * @description
   * Whether the session's current organization reads as the given one, after a switch whose
   * outcome is unknown, within `SESSION_READ_BOUND_MS`: past it the read is cancelled. A failed or
   * late read proves nothing and answers false. The cross-tab uncertainty marker stays either way:
   * the switch may still commit later.
   *
   * @param {string} organizationId - The organization the switch was for.
   * @returns {Promise<boolean>} Whether the session is in it.
   */
  private async isCurrent(organizationId: string): Promise<boolean> {
    let organization: Organization;
    try {
      organization = await firstValueFrom(
        this.organizations
          .getCurrentOrganization({ cache: 'no-store' })
          .pipe(timeout({ first: SESSION_READ_BOUND_MS })),
      );
    } catch {
      return false;
    }
    return organization.id === organizationId;
  }

  /**
   * Method current
   *
   * @description
   * Reads the session's current organization; `403 organization.not-selected` or `404` reject
   * when the caller still has to choose.
   *
   * @returns {Promise<{ readonly id: string; readonly slug: string }>} Its id and address.
   */
  public async current(): Promise<{ readonly id: string; readonly slug: string }> {
    const organization: Organization = await firstValueFrom(
      this.organizations.getCurrentOrganization({ cache: 'no-store' }),
    );
    return { id: organization.id, slug: organization.slug };
  }

  /**
   * Method sendCreationChecked
   *
   * @description
   * Sends one keyed creation of an organization owned by the caller, under the exclusive session
   * lock (`withSessionLock`, bounded to `CREATION_LOCK_BOUND_MS`), so that no sign-in, sign-out
   * or organization switch of any tab runs between the session read and the creation. Under the
   * lock it reads `GET /v1/me` (the account the key is scoped to, and whether
   * `Idempotency-Key-Support` lists `organization-creation`), within `SESSION_READ_BOUND_MS`,
   * then hands that context to `admit`, which decides synchronously whether to send and with
   * which key and body; it may write the tab's storage, since nothing else changes the session
   * meanwhile. An admitted creation is sent with its `Idempotency-Key` and the body exactly as
   * given, and the answer is read with its `Idempotency-Key-Status` and `Retry-After`, which the
   * gateway exposes to the web origins. It never retries: the caller applies the contract's rules
   * (`OrganizationCreateStore`). An answer not received within `CREATION_ANSWER_BOUND_MS`, a
   * network failure or a `201` without a body reads as `no-answer`. The lock is released once the
   * creation settles.
   *
   * @template T
   * @param {(context: CreationContext) => CreationAdmission<T>} admit - Decides, under the lock,
   * whether to send.
   * @param {AbortSignal} [signal] - Abandons the sending: aborted while it waits for the lock, the
   * request is withdrawn; aborted later, the read and `admit` still run (which can hold it back),
   * and a creation already sent is not undone.
   * @returns {Promise<CheckedCreation<T>>} The outcome; never rejects. A session that cannot be
   * read, browser coordination that is unavailable or an abandoned sending reads as `unread`.
   */
  public async sendCreationChecked<T>(
    admit: (context: CreationContext) => CreationAdmission<T>,
    signal?: AbortSignal,
  ): Promise<CheckedCreation<T>> {
    const sending: { admitted: { readonly note: T } | null } = { admitted: null };
    const checked: Observable<CheckedCreation<T>> = withSessionLock(
      (lockSignal: AbortSignal) =>
        defer(async (): Promise<CheckedCreation<T>> => {
          let context: CreationContext;
          try {
            context = await this.readCreationContext(lockSignal);
          } catch (error: unknown) {
            lockSignal.throwIfAborted();
            return { kind: 'unread', error };
          }
          const admission: CreationAdmission<T> = admit(context);
          if (admission.kind === 'hold') return { kind: 'held', note: admission.note };
          sending.admitted = { note: admission.note };
          const answer: CreationAnswer = await this.postCreation(
            admission.key,
            admission.body,
            lockSignal,
          );
          return { kind: 'sent', note: admission.note, answer };
        }),
      'exclusive',
      CREATION_LOCK_BOUND_MS,
    );
    try {
      return await firstValueFrom(untilAborted(checked, signal));
    } catch (error: unknown) {
      const sent: { readonly note: T } | null = sending.admitted;
      return sent === null
        ? { kind: 'unread', error }
        : { kind: 'sent', note: sent.note, answer: { kind: 'no-answer' } };
    }
  }

  /**
   * Method readCreationContext
   *
   * @description
   * Reads `GET /v1/me` under the session lock, within `SESSION_READ_BOUND_MS`.
   *
   * @param {AbortSignal} signal - The lock's signal.
   * @returns {Promise<CreationContext>} The account and the support signal; rejects with the read's
   * failure (`401` without a session).
   */
  private async readCreationContext(signal: AbortSignal): Promise<CreationContext> {
    const response: HttpResponse<CurrentUser> = await underLock(
      this.auth
        .getCurrentUser({ cache: 'no-store', observe: 'response' })
        .pipe(timeout({ first: SESSION_READ_BOUND_MS })),
      signal,
    );
    if (response.body === null) throw new TypeError('The current user answer has no body.');
    return {
      accountId: response.body.id,
      keyedCreationSupported: keyedCreationSupported(response.headers),
    };
  }

  /**
   * Method postCreation
   *
   * @description
   * Sends the creation with its key under the session lock and reads its answer.
   *
   * @param {string} key - The UUIDv7 key of the submission.
   * @param {OrganizationCreationBody} body - The body as first sent.
   * @param {AbortSignal} signal - The lock's signal.
   * @returns {Promise<CreationAnswer>} The answer; rejects only once the lock is released.
   */
  private async postCreation(
    key: string,
    body: OrganizationCreationBody,
    signal: AbortSignal,
  ): Promise<CreationAnswer> {
    let response: HttpResponse<OrganizationCreated>;
    try {
      response = await underLock(
        this.organizations
          .createOrganization(creationRequest(body), {
            observe: 'response',
            headers: { 'Idempotency-Key': key },
          })
          .pipe(timeout({ first: CREATION_ANSWER_BOUND_MS })),
        signal,
      );
    } catch (error: unknown) {
      signal.throwIfAborted();
      if (error instanceof HttpErrorResponse) return creationRefusal(error);
      if (error instanceof TimeoutError) return { kind: 'no-answer' };
      throw error;
    }
    if (response.body === null) return { kind: 'no-answer' };
    return {
      kind: 'created',
      organization: organizationChoice(response.body.organization),
      keyStatus: response.headers.get('Idempotency-Key-Status'),
    };
  }

  /**
   * Method enterCreated
   *
   * @description
   * Moves the session to an organization the caller has just created and uploads its logo, all
   * under one exclusive session lock, so no other tab can switch the session in between and send
   * the logo to another organization. Under that lock it first reads `GET /v1/me` (within
   * `SESSION_READ_BOUND_MS`): when another account than the creating one is signed in by then (a
   * sign-in of another tab since the creation released the lock), it leaves the session as it is
   * and answers `other-account`. The switch retries its `404` for a few seconds while the
   * membership propagates. Before uploading, the session's current organization is read again and
   * must be the created one; a logo that cannot be uploaded never undoes the creation.
   *
   * The lock holds for `SESSION_WRITE_BOUND_MS`, or `LOGO_ENTRY_BOUND_MS` with a logo to upload;
   * past it every request under way is cancelled, nothing more is sent, and the call rejects with
   * `WriteOutcomeUnknownError`.
   *
   * @param {string} organizationId - The created organization.
   * @param {string} accountId - The account that created it.
   * @param {File | null} logo - A PNG or SVG image of at most 5 MiB, or null.
   * @param {AbortSignal} [abandon] - The caller's lifetime: aborted before the switch is sent
   * (waiting for the lock, or during the session read), the handover is withdrawn and the session
   * stays as it is; aborted once the switch is sent, the handover completes, logo included.
   * @returns {Promise<EnteredCreation>} Whether the session moved, and whether a chosen logo was
   * not uploaded; rejects when the session could not be read or could not move to the
   * organization, or may not have, and with the signal's reason once withdrawn.
   */
  public async enterCreated(
    organizationId: string,
    accountId: string,
    logo: File | null,
    abandon?: AbortSignal,
  ): Promise<EnteredCreation> {
    const handover: { switching: boolean } = { switching: false };
    return firstValueFrom(
      untilAborted(
        this.mutations.run(
          (signal: AbortSignal) =>
            from(
              this.enterCreatedUnlocked(organizationId, accountId, logo, signal, () => {
                abandon?.throwIfAborted();
                handover.switching = true;
              }),
            ),
          'signed-in',
          logo === null ? SESSION_WRITE_BOUND_MS : LOGO_ENTRY_BOUND_MS,
        ),
        abandon,
        (): boolean => !handover.switching,
      ),
    );
  }

  /**
   * Method enterCreatedUnlocked
   *
   * @description
   * The sequence of `enterCreated`, run while the caller holds the exclusive session lock. Every
   * request goes through `underLock`, so none runs once the lock is released.
   *
   * @param {string} organizationId - The created organization.
   * @param {string} accountId - The account that created it.
   * @param {File | null} logo - The logo, or null.
   * @param {AbortSignal} signal - The lock's signal.
   * @param {() => void} switching - Called right before the switch is sent; throws to withdraw it.
   * @returns {Promise<EnteredCreation>} Whether the session moved, and whether a chosen logo was
   * not uploaded.
   */
  private async enterCreatedUnlocked(
    organizationId: string,
    accountId: string,
    logo: File | null,
    signal: AbortSignal,
    switching: () => void,
  ): Promise<EnteredCreation> {
    const user: CurrentUser = await underLock(
      this.auth
        .getCurrentUser({ cache: 'no-store' })
        .pipe(timeout({ first: SESSION_READ_BOUND_MS })),
      signal,
    );
    if (user.id !== accountId) return { kind: 'other-account' };
    switching();
    await retryOn(
      () => underLock(this.organizations.switchOrganization({ organizationId }), signal),
      (status: number) => status === 404,
      MEMBERSHIP_ATTEMPTS,
      signal,
    );
    if (logo === null) return { kind: 'entered', logoFailed: false };
    try {
      const current: Organization = await underLock(
        this.organizations.getCurrentOrganization({ cache: 'no-store' }),
        signal,
      );
      if (current.id !== organizationId) return { kind: 'entered', logoFailed: true };
      await this.uploadLogo(logo, signal);
      return { kind: 'entered', logoFailed: false };
    } catch {
      return { kind: 'entered', logoFailed: true };
    }
  }

  /**
   * Method uploadLogo
   *
   * @description
   * Uploads the logo of the session's current organization: reserves an upload, sends the bytes to
   * the signed form destination, then publishes the verified reservation. The caller must be its
   * owner or an admin, and the session must already be in it.
   *
   * @param {File} logo - A PNG or SVG image of at most 5 MiB.
   * @param {AbortSignal} signal - The session lock's signal, which cancels the upload.
   * @returns {Promise<void>} Resolves once the logo is published.
   */
  private async uploadLogo(logo: File, signal: AbortSignal): Promise<void> {
    const upload: ProfileMediaUpload = await underLock(
      this.media.startOrganizationLogoUpload(
        {
          contentType: logo.type === 'image/svg+xml' ? 'image/svg+xml' : 'image/png',
          sizeBytes: logo.size,
        },
        { headers: { 'Idempotency-Key': crypto.randomUUID() } },
      ),
      signal,
    );
    const body: FormData = new FormData();
    for (const [name, value] of Object.entries(upload.fields)) body.append(name, value);
    body.append('file', logo);
    await underLock(this.http.post(upload.url, body, { responseType: 'text' }), signal);
    await underLock(this.media.setOrganizationLogo({ uploadId: upload.uploadId }), signal);
  }
  // #endregion
}
