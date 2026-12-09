import { inject, type Signal, type Type } from '@angular/core';
import {
  patchState,
  signalStore,
  withHooks,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';

import { isReservedSlug, workspacePath } from '@core/routing';

import { authProblem } from '../../utils/auth-problem/auth-problem.util';
import {
  creationOutcomeSettles,
  readStoredCreatedOrganization,
  storedCreatedOrganization,
  storedLostLogo,
  type UnresolvedCreation,
  unresolvedCreation,
} from '../../utils/created-organization/created-organization.util';
import {
  CREATION_RETRY_DEADLINE_MS,
  type CreationResolution,
  FALLBACK_PAUSE_MAX_MS,
  NO_ANSWER_DELAY_MS,
  resolveCreationAnswer,
} from '../../utils/creation-resolution/creation-resolution.util';
import { isReplayProtected } from '../../utils/pending-creation/pending-creation.util';
import { uuidV7 } from '../../utils/uuid-v7/uuid-v7.util';
import { OrganizationApi } from '../../data-access/services/organization-api/organization-api.service';
import type { AuthProblem } from '../../models/auth-problem/auth-problem.interface';
import type {
  CheckedCreation,
  CreationAdmission,
  CreationAnswer,
  CreationContext,
  CreationProof,
  EnteredCreation,
  OrganizationCreationBody,
  PendingCreation,
} from '../../models/organization-creation/organization-creation.interface';
import type {
  OrganizationChoice,
  OrganizationDraft,
} from '../../models/organization/organization.interface';
import { AuthStorageService } from '../../services/auth-storage/auth-storage.service';
import { AuthFlowStore, type StepResult } from '../auth-flow/auth-flow.store';

/**
 * Constant NOT_SYNCHRONIZED_DELAY_MS
 *
 * @description
 * The wait before a creation refused with `404 user.not-synchronized` is submitted again with a new
 * key, in milliseconds: organization-service applies the sign-up within seconds.
 *
 * @type {number}
 */
const NOT_SYNCHRONIZED_DELAY_MS: number = 1_000;

/**
 * Constant SIGN_IN_CHECK_MS
 *
 * @description
 * How often a creation waiting for its account to sign in again reads the session, in
 * milliseconds, so that a sign-in from another tab resumes it.
 *
 * @type {number}
 */
const SIGN_IN_CHECK_MS: number = 30_000;

/**
 * Type CreationPause
 *
 * @description
 * Why a pending creation is not being sent right now: `retrying` while it waits to send the same
 * request again (no answer, `Retry-After`, a request still in progress), `sign-in` while the
 * session has ended and the same account has to sign in again.
 *
 * @type {'retrying' | 'sign-in'}
 */
export type CreationPause = 'retrying' | 'sign-in';

/**
 * Type CreationResult
 *
 * @description
 * How a creation ended for the page:
 * - `opened`: created by `accountId`, and the session moved to it; `destination` is the workspace
 *   address, which asks Onboarding's assistant to open (`/<slug>?onboarding=start`, or
 *   `/organizations` for a reserved slug or when `unresolved` says an earlier unanswered sending
 *   may have created it too); `logoFailed` when a chosen logo was not uploaded; `pendingKey` names
 *   the pending entry the tab still keeps because the organization could not be recorded, which
 *   the page forgets once its navigation actually happened;
 * - `created-not-opened`: created, but the session could not move to it; the page keeps it for
 *   the chooser, bound to `accountId`;
 * - `other-account`: created, but another account was signed in by the time the session would
 *   move to it; the session is left as it is, and the page keeps it for the chooser of its own
 *   account (`accountId`) without showing it to the signed-in one;
 * - `pending`: the tab keeps a creation pending for the signed-in account, which a submission
 *   never replaces; nothing was sent, and the page shows `body` again, then resumes it;
 * - `unsaved`: the tab's storage could not keep the pending creation, so nothing was sent;
 * - `refused`: nothing was created; the refusal is shown as a first answer;
 * - `uncertain`: automatic sending stopped and an organization may exist (`key-reused`) or the
 *   outcome is unknown (`unknown`), as `unresolved` says, recorded for its account before the
 *   pending creation went; the person checks their organizations before submitting again;
 * - `held`: another account is signed in; the creation stays pending for its own account;
 * - `stopped`: the page closed, or the session was signed out, before the creation ended;
 * - `recovery`: the confirmed account (`accountId`) keeps recovery state the page has not shown
 *   for it: an organization created but not opened (`created`, offered by the chooser) or
 *   unresolved creations (`outcomes`, warned about above the form); no new key was sent.
 *
 * @type {{ readonly kind: 'opened'; readonly destination: string; readonly logoFailed: boolean; readonly accountId: string; readonly unresolved: UnresolvedCreation | null; readonly pendingKey: string | null } | { readonly kind: 'created-not-opened'; readonly created: OrganizationChoice; readonly accountId: string; readonly logoLost: boolean } | { readonly kind: 'other-account'; readonly created: OrganizationChoice; readonly accountId: string; readonly logoLost: boolean } | { readonly kind: 'pending'; readonly body: OrganizationCreationBody } | { readonly kind: 'unsaved' } | { readonly kind: 'refused'; readonly problem: AuthProblem } | { readonly kind: 'uncertain'; readonly unresolved: UnresolvedCreation } | { readonly kind: 'held' } | { readonly kind: 'stopped' } | { readonly kind: 'recovery'; readonly accountId: string; readonly created: boolean; readonly outcomes: readonly UnresolvedCreation[] }}
 */
export type CreationResult =
  | {
      readonly kind: 'opened';
      readonly destination: string;
      readonly logoFailed: boolean;
      readonly accountId: string;
      readonly unresolved: UnresolvedCreation | null;
      readonly pendingKey: string | null;
    }
  | {
      readonly kind: 'created-not-opened';
      readonly created: OrganizationChoice;
      readonly accountId: string;
      readonly logoLost: boolean;
    }
  | {
      readonly kind: 'other-account';
      readonly created: OrganizationChoice;
      readonly accountId: string;
      readonly logoLost: boolean;
    }
  | { readonly kind: 'pending'; readonly body: OrganizationCreationBody }
  | { readonly kind: 'unsaved' }
  | { readonly kind: 'refused'; readonly problem: AuthProblem }
  | { readonly kind: 'uncertain'; readonly unresolved: UnresolvedCreation }
  | { readonly kind: 'held' }
  | { readonly kind: 'stopped' }
  | {
      readonly kind: 'recovery';
      readonly accountId: string;
      readonly created: boolean;
      readonly outcomes: readonly UnresolvedCreation[];
    };

/**
 * Interface ShownRecovery
 *
 * @description
 * What the page has shown, above the form, of an account's recovery state: the unresolved
 * creations it warns about. A new key is sent for that account only once every unresolved
 * creation it keeps has been shown.
 */
export interface ShownRecovery {
  // #region Properties
  /**
   * Property accountId
   *
   * @description
   * The account the warnings are about.
   *
   * @type {string}
   * @readonly
   */
  readonly accountId: string;

  /**
   * Property outcomeKeys
   *
   * @description
   * The keys of the unresolved creations shown.
   *
   * @type {readonly string[]}
   * @readonly
   */
  readonly outcomeKeys: readonly string[];
  // #endregion
}

/**
 * Function creationDestination
 *
 * @description
 * The address a creation opens: the new workspace with `?onboarding=start`, which asks
 * Onboarding's first-launch assistant to open there, or `/organizations` without the parameter
 * when the slug is reserved or empty.
 *
 * @param {string} slug - Slug of the created organization.
 * @returns {string} `/<slug>?onboarding=start` or `/organizations`.
 */
function creationDestination(slug: string): string {
  const path: string = workspacePath(slug);
  return slug === '' || isReservedSlug(slug) ? path : `${path}?onboarding=start`;
}

/**
 * Function creationBody
 *
 * @description
 * The body a submission sends, without `inviteEmails` when nobody is invited.
 *
 * @param {OrganizationDraft} draft - The submitted form.
 * @returns {OrganizationCreationBody} The body.
 */
function creationBody(draft: OrganizationDraft): OrganizationCreationBody {
  const body: OrganizationCreationBody = {
    name: draft.name,
    teamSize: draft.teamSize,
    primaryUse: draft.primaryUse,
  };
  return draft.inviteEmails.length > 0 ? { ...body, inviteEmails: [...draft.inviteEmails] } : body;
}

/**
 * Function sleep
 *
 * @description
 * Waits, or less once the signal aborts.
 *
 * @param {number} milliseconds - The wait.
 * @param {AbortSignal} signal - Ends the wait early.
 * @returns {Promise<void>} Resolves after the wait or the abort.
 */
function sleep(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve: () => void) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer: ReturnType<typeof setTimeout> = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, milliseconds);
    const abort: () => void = (): void => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', abort, { once: true });
  });
}

/**
 * Function exhausted
 *
 * @description
 * Whether an entry may no longer be sent automatically, its outcome left unknown: it was sent
 * before without proven replay protection, the automatic retry deadline (1 hour from the first
 * submission) has passed, or its next sending would fall past it.
 *
 * @param {PendingCreation} entry - The entry.
 * @param {number} now - The current instant, in milliseconds since the epoch.
 * @returns {boolean} Whether it ends with an unknown outcome.
 */
function exhausted(entry: PendingCreation, now: number): boolean {
  const deadline: number = entry.submittedAt + CREATION_RETRY_DEADLINE_MS;
  return (
    (entry.sendings > 0 && !entry.protectedByReplay) ||
    now >= deadline ||
    entry.notBefore >= deadline
  );
}

/**
 * Interface FreshCreation
 *
 * @description
 * A submission not yet given a key: its entry is written only under the session lock, right
 * before its first sending.
 */
interface FreshCreation {
  // #region Properties
  /**
   * Property body
   *
   * @description
   * The body to send.
   *
   * @type {OrganizationCreationBody}
   * @readonly
   */
  readonly body: OrganizationCreationBody;

  /**
   * Property logo
   *
   * @description
   * The chosen logo, or null.
   *
   * @type {File | null}
   * @readonly
   */
  readonly logo: File | null;

  /**
   * Property renewed
   *
   * @description
   * Whether it replaces a key refused with `404 user.not-synchronized`.
   *
   * @type {boolean}
   * @readonly
   */
  readonly renewed: boolean;
  // #endregion
}

/**
 * Type Admission
 *
 * @description
 * What the store decided under the session lock, handed back with the outcome: `sending` the
 * entry (with the logo chosen for its key on this page, kept in memory while the page lives, null
 * for an entry resumed after a reload),
 * `stopped` because the page closed or a sign-out started, `nothing` pending for the account,
 * `held` for another account, `ended` with a result, or `waiting` for an entry resumed before its
 * next sending is due.
 *
 * @type {{ readonly kind: 'sending'; readonly entry: PendingCreation; readonly logo: File | null } | { readonly kind: 'stopped' } | { readonly kind: 'nothing' } | { readonly kind: 'held' } | { readonly kind: 'ended'; readonly result: CreationResult } | { readonly kind: 'waiting'; readonly entry: PendingCreation }}
 */
type Admission =
  | { readonly kind: 'sending'; readonly entry: PendingCreation; readonly logo: File | null }
  | { readonly kind: 'stopped' }
  | { readonly kind: 'nothing' }
  | { readonly kind: 'held' }
  | { readonly kind: 'ended'; readonly result: CreationResult }
  | { readonly kind: 'waiting'; readonly entry: PendingCreation };

/**
 * Interface CreationRuntime
 *
 * @description
 * What a running creation shares with the store outside its state: the signal the store's
 * destruction aborts, and the sign-out running while the creation pauses.
 */
interface CreationRuntime {
  // #region Properties
  /**
   * Property destroyed
   *
   * @description
   * Aborted when the store is destroyed with its route.
   *
   * @type {AbortController}
   * @readonly
   */
  readonly destroyed: AbortController;

  /**
   * Property logos
   *
   * @description
   * The logo chosen for each pending key on this page, kept in memory for the page's lifetime so
   * that every sending of the key, and its success, still has the file; the tab's storage never
   * holds it.
   *
   * @type {Map<string, File>}
   * @readonly
   */
  readonly logos: Map<string, File>;

  /**
   * Property signOut
   *
   * @description
   * The sign-out under way, resolving to whether it closed the session, or null.
   *
   * @type {Promise<boolean> | null}
   */
  signOut: Promise<boolean> | null;

  /**
   * Property signedOut
   *
   * @description
   * Whether that sign-out closed the session: the creation then stops, and leaves the tab's
   * storage to the sign-out, which forgets its entry.
   *
   * @type {boolean}
   */
  signedOut: boolean;
  // #endregion
}

/**
 * Interface OrganizationCreateState
 *
 * @description
 * State of the creation page and its header `Sign out`.
 */
interface OrganizationCreateState {
  // #region Properties
  /**
   * Property creating
   *
   * @description
   * Whether a creation runs, its pauses included: the form takes no new submission meanwhile.
   *
   * @type {boolean}
   */
  creating: boolean;

  /**
   * Property sending
   *
   * @description
   * Whether a request of the creation is on its way, the move of the session to the new
   * organization and the logo upload included: neither leaving nor signing out is allowed.
   *
   * @type {boolean}
   */
  sending: boolean;

  /**
   * Property pause
   *
   * @description
   * Why the running creation waits, or null.
   *
   * @type {CreationPause | null}
   */
  pause: CreationPause | null;

  /**
   * Property held
   *
   * @description
   * Whether the last creation stopped because another account signed in; it stays pending for its
   * own account.
   *
   * @type {boolean}
   */
  held: boolean;

  /**
   * Property signingOut
   *
   * @description
   * Whether the header's `Sign out` is closing the session.
   *
   * @type {boolean}
   */
  signingOut: boolean;

  /**
   * Property signOutFailed
   *
   * @description
   * Whether the last attempt to close the session failed.
   *
   * @type {boolean}
   */
  signOutFailed: boolean;
  // #endregion
}

/**
 * Interface OrganizationCreateStoreInstance
 *
 * @description
 * Public API of the creation store.
 */
interface OrganizationCreateStoreInstance {
  // #region Properties
  /**
   * Property creating
   *
   * @description
   * Whether a creation runs, its pauses included.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly creating: Signal<boolean>;

  /**
   * Property sending
   *
   * @description
   * Whether a request of the creation is on its way.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly sending: Signal<boolean>;

  /**
   * Property pause
   *
   * @description
   * Why the running creation waits, or null.
   *
   * @type {Signal<CreationPause | null>}
   * @readonly
   */
  readonly pause: Signal<CreationPause | null>;

  /**
   * Property held
   *
   * @description
   * Whether the last creation is on hold for another account.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly held: Signal<boolean>;

  /**
   * Property signingOut
   *
   * @description
   * Whether the header's `Sign out` is closing the session.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly signingOut: Signal<boolean>;

  /**
   * Property signOutFailed
   *
   * @description
   * Whether the last attempt to close the session failed.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly signOutFailed: Signal<boolean>;
  // #endregion

  // #region Methods
  /**
   * Method pendingBody
   *
   * @description
   * The body of the creation the tab keeps pending for an account, which the page shows again
   * while `resume()` settles it, or null.
   *
   * @param {string | null} accountId - The signed-in account, or null when unknown.
   * @returns {OrganizationCreationBody | null} The body, or null.
   */
  pendingBody(accountId: string | null): OrganizationCreationBody | null;

  /**
   * Method create
   *
   * @description
   * Submits a creation: under the exclusive session lock, reads the session (`GET /v1/me`) for
   * its account and the proof of replay protection, writes a pending entry with a new UUIDv7 key
   * and the body, and sends it; then applies the contract's rules, each resend under the lock
   * after a fresh read, until the outcome is known or can no longer be learnt. When the read names
   * an account the tab keeps a creation pending for, the draft is not sent: the result `pending`
   * hands that creation's body to the page, which shows it and resumes it. Once created, the session
   * moves to the organization and the logo is uploaded under one exclusive session lock
   * (`OrganizationApi.enterCreated`); a failed upload does not undo the creation. When the read
   * names an account whose recovery state the page has not shown for it (an organization created
   * but not opened, or an unresolved creation), nothing is sent: the result `recovery` hands it to
   * the page.
   *
   * @param {OrganizationDraft} draft - The submitted form.
   * @param {ShownRecovery | null} [shown] - What the page shows of an account's recovery state.
   * @returns {Promise<CreationResult>} How the creation ended.
   */
  create(draft: OrganizationDraft, shown?: ShownRecovery | null): Promise<CreationResult>;

  /**
   * Method resume
   *
   * @description
   * Resumes, with its own key and body, the creation the tab keeps pending for the signed-in
   * account (after a reload, or on coming back to the page). An entry never sent is sent, like a
   * submission, only once the page has shown the account's recovery state (`recovery`).
   *
   * @param {ShownRecovery | null} [shown] - What the page shows of an account's recovery state.
   * @returns {Promise<CreationResult | null>} How it ended, or null when nothing is pending for the
   * signed-in account. While the session cannot be read it reads again (`pause` says why), until
   * it can or the store is destroyed.
   */
  resume(shown?: ShownRecovery | null): Promise<CreationResult | null>;

  /**
   * Method signOut
   *
   * @description
   * Closes the session while keeping organization creation blocked; refused while a request of
   * the creation is on its way. A creation paused meanwhile sends nothing until the sign-out
   * settles, and stops once it succeeds.
   *
   * @returns {Promise<boolean>} Whether sign-out succeeded.
   */
  signOut(): Promise<boolean>;
  // #endregion
}

/**
 * Constant initialState
 *
 * @description
 * Nothing runs.
 *
 * @type {OrganizationCreateState}
 */
const initialState: OrganizationCreateState = {
  creating: false,
  sending: false,
  pause: null,
  held: false,
  signingOut: false,
  signOutFailed: false,
};

/**
 * Function createOrganizationCreateStore
 *
 * @description
 * Creates the store shared by the creation page and its header `Sign out`. It applies the client
 * rules of `POST /v1/organizations` ("Pending creation" and what follows in `organizations.yaml`):
 * one pending entry per account in the tab's `sessionStorage`, resent with the same key and body
 * only while replay protection is proven, the automatic retry deadline has not passed and the
 * entry's account is signed in, all checked under the exclusive session lock right before each
 * sending (`OrganizationApi.sendCreationChecked`).
 *
 * @returns {Type<OrganizationCreateStoreInstance>} The store provider.
 */
function createOrganizationCreateStore(): Type<OrganizationCreateStoreInstance> {
  return signalStore(
    withState(initialState),
    withProps(() => {
      const runtime: CreationRuntime = {
        destroyed: new AbortController(),
        signOut: null,
        signedOut: false,
        logos: new Map<string, File>(),
      };
      return { _runtime: runtime, _storage: inject(AuthStorageService) };
    }),
    withMethods(
      (
        store,
        api: OrganizationApi = inject(OrganizationApi),
        flow: AuthFlowStore = inject(AuthFlowStore),
      ) => {
        const storage: AuthStorageService = store._storage;
        const runtime: CreationRuntime = store._runtime;
        const signal: AbortSignal = runtime.destroyed.signal;

        const halted: () => boolean = (): boolean => signal.aborted || runtime.signedOut;

        const noteSupport: (context: CreationContext) => void = (
          context: CreationContext,
        ): void => {
          const previous: CreationProof | null = storage.creationProof();
          storage.keepCreationProof({
            accountId: context.accountId,
            supported: context.keyedCreationSupported,
            keyStatusSeen:
              previous?.accountId === context.accountId ? previous.keyStatusSeen : false,
          });
        };

        const noteAnswer: (answer: CreationAnswer, accountId: string) => void = (
          answer: CreationAnswer,
          accountId: string,
        ): void => {
          if (answer.kind === 'no-answer') return;
          const previous: CreationProof | null = storage.creationProof();
          const own: CreationProof =
            previous?.accountId === accountId
              ? previous
              : { accountId, supported: false, keyStatusSeen: false };
          if (answer.keyStatus !== null) {
            storage.keepCreationProof({ ...own, keyStatusSeen: true });
          } else if (answer.kind === 'created') {
            storage.keepCreationProof({ accountId, supported: false, keyStatusSeen: false });
          }
        };

        const ownEntry: (accountId: string) => PendingCreation | undefined = (
          accountId: string,
        ): PendingCreation | undefined =>
          storage
            .pendingCreations()
            .find((entry: PendingCreation) => entry.accountId === accountId);

        const newEntry: (fresh: FreshCreation, accountId: string) => PendingCreation = (
          fresh: FreshCreation,
          accountId: string,
        ): PendingCreation => {
          const now: number = Date.now();
          return {
            key: uuidV7(now),
            body: fresh.body,
            submittedAt: now,
            accountId,
            sendings: 0,
            protectedByReplay: isReplayProtected(storage.creationProof(), accountId),
            notBefore: 0,
            fallbackPauseMs: null,
            withLogo: fresh.logo !== null,
            renewed: fresh.renewed,
          };
        };

        const end: (entry: PendingCreation, result: CreationResult) => CreationResult = (
          entry: PendingCreation,
          result: CreationResult,
        ): CreationResult => {
          storage.forgetPendingCreation(entry.key);
          runtime.logos.delete(entry.key);
          return result;
        };

        // Records, for the entry's account, why its outcome stays unresolved, so that the chooser
        // tells that account across a reload until it is dismissed. Returns whether
        // the tab's storage holds the record.
        const recordUnresolved: (unresolved: UnresolvedCreation) => boolean = (
          unresolved: UnresolvedCreation,
        ): boolean => storage.keepCreationOutcome(unresolved);

        // Ends an entry whose outcome stays unresolved: its record is written and read back
        // first, and only then the entry goes. When the record cannot be kept, the entry stays, so
        // that the next visit of its account ends it again and says so.
        const endUnresolved: (
          entry: PendingCreation,
          outcome: 'key-reused' | 'unknown',
        ) => CreationResult = (
          entry: PendingCreation,
          outcome: 'key-reused' | 'unknown',
        ): CreationResult => {
          const unresolved: UnresolvedCreation = {
            key: entry.key,
            accountId: entry.accountId,
            name: entry.body.name,
            outcome,
          };
          if (recordUnresolved(unresolved)) storage.forgetPendingCreation(entry.key);
          runtime.logos.delete(entry.key);
          return { kind: 'uncertain', unresolved };
        };

        // Ends an entry whose real deadline could not be stored, once its unknown outcome is
        // recorded (two attempts, read back): only then its own key is removed, and when that
        // removal fails the record settles the entry, never sent again. When the record cannot be
        // kept either, the entry stays, the last durable evidence of its key: the creation goes on
        // in this page's memory, and a reload resends the same key no earlier than the pause
        // stored before its sending (five minutes, see `admit`), which the server replays or
        // answers as in progress, never as a second organization. Returns null then.
        const endUndated: (entry: PendingCreation) => CreationResult | null = (
          entry: PendingCreation,
        ): CreationResult | null => {
          const unresolved: UnresolvedCreation = {
            key: entry.key,
            accountId: entry.accountId,
            name: entry.body.name,
            outcome: 'unknown',
          };
          if (!recordUnresolved(unresolved) && !recordUnresolved(unresolved)) return null;
          storage.forgetPendingCreation(entry.key);
          runtime.logos.delete(entry.key);
          return { kind: 'uncertain', unresolved };
        };

        const opened: (
          entry: PendingCreation,
          organization: OrganizationChoice,
          logo: File | null,
          keyHonoured: boolean,
        ) => Promise<CreationResult> = async (
          entry: PendingCreation,
          organization: OrganizationChoice,
          logo: File | null,
          keyHonoured: boolean,
        ): Promise<CreationResult> => {
          // The organization exists: it is recorded for its account, with the logo still to upload,
          // before the pending entry goes, so that a reload from here on lands on the chooser that
          // offers it rather than on a form that could create it again. A resend answered without
          // `Idempotency-Key-Status` was not deduplicated by its key: an earlier unanswered sending
          // may have created the organization too, which is recorded the same way. When a record
          // cannot be kept, the entry stays until the session has moved to the organization: the
          // next visit of its account resends its key, which replays the creation, or, when the
          // key was not honoured, ends it with the unknown outcome without sending it again.
          const now: number = Date.now();
          // A `duplicate` record carries the organization, so that it alone lets the chooser offer
          // it, and settles the entry kept beside it only then.
          const unresolved: UnresolvedCreation | null =
            !keyHonoured && entry.sendings > 1
              ? {
                  key: entry.key,
                  accountId: entry.accountId,
                  name: organization.name,
                  outcome: 'duplicate',
                  organization,
                }
              : null;
          const record: string = storedCreatedOrganization(organization, entry.accountId, now);
          storage.keepCreatedOrganization(entry.accountId, record);
          // The notice of this creation only: another creation's lost logo stays as it is.
          if (entry.withLogo) {
            storage.keepLostLogo(
              entry.accountId,
              organization.id,
              storedLostLogo(organization, entry.accountId, now),
            );
          }
          const duplicateRecorded: boolean = unresolved === null || recordUnresolved(unresolved);
          const recorded: boolean =
            storage.createdOrganization(entry.accountId) === record && duplicateRecorded;
          // The deletion is read back: an entry the tab could not delete is named to the page
          // (`pendingKey`), which deletes it once its navigation happened.
          const released: boolean = recorded && storage.forgetPendingCreation(entry.key);
          if (!recorded) {
            storage.keepPendingCreation({
              ...entry,
              notBefore: 0,
              protectedByReplay: entry.protectedByReplay && keyHonoured,
            });
          }
          runtime.logos.delete(entry.key);
          patchState(store, { sending: true });
          try {
            // Bound to the page's lifetime: a page left before the switch is sent withdraws it and
            // leaves the shared session as it is; a switch already sent completes, and the page,
            // gone, opens nothing. Either way the recovery record stays for the chooser.
            const entered: EnteredCreation = await api.enterCreated(
              organization.id,
              entry.accountId,
              logo,
              signal,
            );
            if (entered.kind === 'other-account') {
              return {
                kind: 'other-account',
                created: organization,
                accountId: entry.accountId,
                logoLost: entry.withLogo,
              };
            }
            if (logo !== null && !entered.logoFailed) {
              storage.keepLostLogo(entry.accountId, organization.id, null);
            }
            // An entry kept because the created organization could not be recorded stays until
            // the page's navigation to the organization (or the chooser) actually happens, which
            // forgets it (`pendingKey`): a page left or a navigation cancelled meanwhile keeps it,
            // so the next visit replays its key. A possible duplicate whose warning the tab could
            // not keep leaves its entry for good, never proven honoured: the next visit ends it
            // with the unknown outcome, durable then, without sending it again.
            return {
              kind: 'opened',
              destination:
                unresolved === null ? creationDestination(organization.slug) : '/organizations',
              logoFailed: (entry.withLogo && logo === null) || entered.logoFailed,
              accountId: entry.accountId,
              unresolved,
              pendingKey: duplicateRecorded && !released ? entry.key : null,
            };
          } catch {
            if (signal.aborted) return { kind: 'stopped' };
            return {
              kind: 'created-not-opened',
              created: organization,
              accountId: entry.accountId,
              logoLost: entry.withLogo,
            };
          }
        };

        // The recovery state of the confirmed account that the page has not shown for it: an
        // organization it created but has not opened (only the chooser offers it) and the
        // unresolved creations it keeps (each warned about above the form). Null when there is
        // none, or all of it was shown.
        const unseenRecovery: (
          accountId: string,
          shown: ShownRecovery | null,
        ) => CreationResult | null = (
          accountId: string,
          shown: ShownRecovery | null,
        ): CreationResult | null => {
          const stored: string | null = storage.createdOrganization(accountId);
          const created: boolean =
            stored !== null &&
            typeof readStoredCreatedOrganization(stored, accountId, Date.now()) !== 'string';
          const outcomes: UnresolvedCreation[] = storage
            .creationOutcomes(accountId)
            .map(({ key, name, outcome }: UnresolvedCreation): UnresolvedCreation => ({
              key,
              accountId,
              name,
              outcome,
            }));
          const seen: readonly string[] = shown?.accountId === accountId ? shown.outcomeKeys : [];
          const unseen: boolean = outcomes.some(
            (outcome: UnresolvedCreation) => !seen.includes(outcome.key),
          );
          return created || unseen ? { kind: 'recovery', accountId, created, outcomes } : null;
        };

        // Runs under the exclusive session lock, right after the fresh session read, and decides
        // synchronously: nothing else changes the session or the tab's storage meanwhile. It
        // writes nothing once the page closed or a sign-out started. A fresh submission gets its
        // entry only here, right before its first sending.
        const admit: (
          context: CreationContext,
          current: PendingCreation | null,
          fresh: FreshCreation | null,
          shown: ShownRecovery | null,
        ) => CreationAdmission<Admission> = (
          context: CreationContext,
          current: PendingCreation | null,
          fresh: FreshCreation | null,
          shown: ShownRecovery | null,
        ): CreationAdmission<Admission> => {
          if (halted() || runtime.signOut !== null) {
            return { kind: 'hold', note: { kind: 'stopped' } };
          }
          noteSupport(context);
          const now: number = Date.now();
          let entry: PendingCreation;
          if (current !== null) {
            if (current.accountId !== context.accountId) {
              // A renewed key not sent yet is kept for its own account, which resumes it.
              if (current.sendings === 0) storage.keepPendingCreation(current);
              return { kind: 'hold', note: { kind: 'held' } };
            }
            entry = current;
          } else {
            const pending: PendingCreation | undefined = ownEntry(context.accountId);
            if (pending !== undefined && fresh !== null) {
              // The page did not show this creation (its account was not known yet): sending it in
              // place of the visible draft would create what the person does not see.
              return {
                kind: 'hold',
                note: { kind: 'ended', result: { kind: 'pending', body: pending.body } },
              };
            }
            if (pending !== undefined) {
              entry = pending;
            } else if (fresh !== null) {
              entry = newEntry(fresh, context.accountId);
              if (fresh.logo !== null) runtime.logos.set(entry.key, fresh.logo);
            } else {
              return { kind: 'hold', note: { kind: 'nothing' } };
            }
          }
          // An entry whose key has a settling outcome record ended already (its deletion may have
          // failed): it is removed by its own key and never sent again.
          const settled: UnresolvedCreation | undefined = storage
            .creationOutcomes(entry.accountId)
            .find(
              (record: UnresolvedCreation) =>
                record.key === entry.key && creationOutcomeSettles(record),
            );
          if (settled !== undefined) {
            return {
              kind: 'hold',
              note: {
                kind: 'ended',
                result: end(entry, { kind: 'uncertain', unresolved: unresolvedCreation(settled) }),
              },
            };
          }
          if (exhausted(entry, now)) {
            return {
              kind: 'hold',
              note: { kind: 'ended', result: endUnresolved(entry, 'unknown') },
            };
          }
          if (entry.notBefore > now) return { kind: 'hold', note: { kind: 'waiting', entry } };
          // A new key (a submission, a renewal after `user.not-synchronized`, an entry never sent)
          // may create one more organization: it is sent only once the page has shown the
          // confirmed account's recovery state. An entry already sent keeps its key, which never
          // creates a second organization. One never sent goes: the form still holds its body.
          if (entry.sendings === 0) {
            const recovery: CreationResult | null = unseenRecovery(context.accountId, shown);
            if (recovery !== null) {
              return { kind: 'hold', note: { kind: 'ended', result: end(entry, recovery) } };
            }
          }
          // The entry is stored before its sending with the longest fallback pause already set
          // (five minutes, the contract's ceiling): an answer then stores the pause it asks for,
          // read back, which a reload follows. When that later write fails, or the page reloads
          // before the answer, a resumed page waits those five minutes from the sending rather than
          // resending at once; this page keeps following the pause in its memory.
          const sent: PendingCreation = {
            ...entry,
            sendings: entry.sendings + 1,
            notBefore: now + FALLBACK_PAUSE_MAX_MS,
          };
          if (!storage.keepPendingCreation(sent)) {
            // Without a kept entry a reload would lose the key: the contract keeps every pending
            // creation in the tab's storage, so nothing is sent.
            const result: CreationResult =
              entry.sendings === 0
                ? end(entry, { kind: 'unsaved' })
                : endUnresolved(entry, 'unknown');
            return { kind: 'hold', note: { kind: 'ended', result } };
          }
          const logo: File | null = runtime.logos.get(sent.key) ?? null;
          patchState(store, { sending: true });
          return {
            kind: 'send',
            key: sent.key,
            body: sent.body,
            note: { kind: 'sending', entry: sent, logo },
          };
        };

        // Sends an entry, or a fresh submission, and follows the contract's rules until the
        // creation ends. Every sending reads the session again under the lock (`admit`), after
        // every wait. Once the store is destroyed or the session signed out, it stops without
        // touching the tab's storage again. Resolves null when nothing is pending for the
        // signed-in account and there is no fresh submission; a resume reads the session again
        // while it cannot be read.
        const drive: (
          initial: PendingCreation | null,
          submitted: FreshCreation | null,
          shown: ShownRecovery | null,
        ) => Promise<CreationResult | null> = async (
          initial: PendingCreation | null,
          submitted: FreshCreation | null,
          shown: ShownRecovery | null,
        ): Promise<CreationResult | null> => {
          let entry: PendingCreation | null = initial;
          let fresh: FreshCreation | null = submitted;
          // When the session may be read again after a failed read.
          let readAt: number = 0;
          for (;;) {
            if (runtime.signOut !== null) await runtime.signOut;
            if (halted()) return { kind: 'stopped' };
            if (entry !== null) {
              // An exhausted entry is ended by the admission only, once the session read under the
              // lock names its account: for another account it stays pending for its owner, and
              // the signed-in one is not told about it.
              const now: number = Date.now();
              const wait: number = (exhausted(entry, now) ? readAt : entry.notBefore) - now;
              if (wait > 0) {
                await sleep(wait, signal);
                continue;
              }
            }

            const current: PendingCreation | null = entry;
            const plan: FreshCreation | null = fresh;
            const outcome: CheckedCreation<Admission> = await api.sendCreationChecked(
              (context: CreationContext): CreationAdmission<Admission> =>
                admit(context, current, plan, shown),
              signal,
            );
            patchState(store, { sending: false });
            if (halted()) return { kind: 'stopped' };

            if (outcome.kind === 'unread') {
              const signedOut: boolean = authProblem(outcome.error).status === 401;
              if (entry === null) {
                if (fresh !== null) {
                  return { kind: 'refused', problem: authProblem(outcome.error) };
                }
                // A resume whose session read failed does not know yet whose creation the tab
                // keeps: it reads again, the form still pending, while the page lives, and waits
                // for a sign-in after a 401.
                patchState(store, { pause: signedOut ? 'sign-in' : 'retrying' });
                await sleep(signedOut ? SIGN_IN_CHECK_MS : NO_ANSWER_DELAY_MS, signal);
                continue;
              }
              patchState(store, { pause: signedOut ? 'sign-in' : 'retrying' });
              readAt = Date.now() + (signedOut ? SIGN_IN_CHECK_MS : NO_ANSWER_DELAY_MS);
              // A later Retry-After stands: only the next read is scheduled.
              entry = { ...entry, notBefore: Math.max(entry.notBefore, readAt) };
              storage.keepPendingCreation(entry);
              continue;
            }

            const note: Admission = outcome.note;
            if (outcome.kind === 'held' || note.kind !== 'sending') {
              switch (note.kind) {
                case 'nothing':
                  return null;
                case 'held':
                  patchState(store, { held: true });
                  return { kind: 'held' };
                case 'ended':
                  return note.result;
                case 'waiting':
                case 'sending':
                  patchState(store, { pause: 'retrying' });
                  entry = note.entry;
                  fresh = null;
                  continue;
                case 'stopped':
                  continue;
              }
            }

            entry = note.entry;
            fresh = null;
            const answer: CreationAnswer = outcome.answer;
            noteAnswer(answer, entry.accountId);
            if (answer.kind !== 'no-answer' && answer.keyStatus !== null) {
              entry = { ...entry, protectedByReplay: true };
            }
            const resolution: CreationResolution = resolveCreationAnswer(answer, {
              first: entry.sendings === 1,
              protectedByReplay: entry.protectedByReplay,
              fallbackPauseMs: entry.fallbackPauseMs,
            });
            switch (resolution.kind) {
              case 'created':
                patchState(store, { pause: null });
                return opened(
                  entry,
                  resolution.organization,
                  note.logo,
                  answer.kind !== 'no-answer' && answer.keyStatus !== null,
                );
              case 'key-reused':
                return endUnresolved(entry, 'key-reused');
              case 'unknown':
                return endUnresolved(entry, 'unknown');
              case 'refused':
                if (resolution.problem.code !== 'user.not-synchronized' || entry.renewed) {
                  return end(entry, { kind: 'refused', problem: resolution.problem });
                }
                // A new key, bound to the same account and body, replaces the refused one in the
                // tab at once, so that a reload during the wait resumes it: the admission holds it
                // when another account signed in meanwhile.
                runtime.logos.delete(entry.key);
                entry = {
                  ...newEntry(
                    { body: entry.body, logo: note.logo, renewed: true },
                    entry.accountId,
                  ),
                  withLogo: entry.withLogo,
                };
                storage.keepPendingCreation(entry);
                if (note.logo !== null) runtime.logos.set(entry.key, note.logo);
                await sleep(NOT_SYNCHRONIZED_DELAY_MS, signal);
                break;
              case 'pause': {
                patchState(store, { pause: 'retrying' });
                entry = {
                  ...entry,
                  notBefore: Date.now() + resolution.delayMs,
                  fallbackPauseMs: resolution.fallbackPauseMs,
                };
                // The pause must be stored, or a reload could resend before it. The entry stored
                // before the sending already waits five minutes: enough when the answer asks for
                // no longer. Otherwise the write is tried once more, and when the tab still cannot
                // keep it the creation ends with the unknown outcome, never sent again, once that
                // outcome is recorded; when it cannot be, the entry stays and this page follows
                // the pause in its memory (`endUndated`).
                const paused: PendingCreation = entry;
                if (
                  !storage.keepPendingCreation(paused) &&
                  !storage.keepPendingCreation(paused) &&
                  !storage
                    .pendingCreations()
                    .some(
                      (stored: PendingCreation) =>
                        stored.key === paused.key && stored.notBefore >= paused.notBefore,
                    )
                ) {
                  const ended: CreationResult | null = endUndated(paused);
                  if (ended !== null) return ended;
                }
                break;
              }
              case 'sign-in':
                patchState(store, { pause: 'sign-in' });
                entry = { ...entry, notBefore: Date.now() + SIGN_IN_CHECK_MS };
                storage.keepPendingCreation(entry);
                break;
            }
          }
        };

        const run: (
          start: () => Promise<CreationResult | null>,
        ) => Promise<CreationResult | null> = async (
          start: () => Promise<CreationResult | null>,
        ): Promise<CreationResult | null> => {
          patchState(store, { creating: true, held: false, pause: null, signOutFailed: false });
          try {
            return await start();
          } finally {
            patchState(store, { creating: false, sending: false, pause: null });
          }
        };

        return {
          pendingBody(accountId: string | null): OrganizationCreationBody | null {
            if (accountId === null) return null;
            return (
              storage
                .pendingCreations()
                .find((entry: PendingCreation) => entry.accountId === accountId)?.body ?? null
            );
          },
          async create(
            draft: OrganizationDraft,
            shown: ShownRecovery | null = null,
          ): Promise<CreationResult> {
            if (store.creating() || store.signingOut()) {
              return { kind: 'refused', problem: authProblem(null) };
            }
            const result: CreationResult | null = await run(() =>
              drive(null, { body: creationBody(draft), logo: draft.logo, renewed: false }, shown),
            );
            return result ?? { kind: 'stopped' };
          },
          async resume(shown: ShownRecovery | null = null): Promise<CreationResult | null> {
            if (store.creating() || store.signingOut()) return null;
            if (storage.pendingCreations().length === 0) return null;
            return run(() => drive(null, null, shown));
          },
          async signOut(): Promise<boolean> {
            if (store.sending() || store.signingOut()) return false;
            patchState(store, { signingOut: true, signOutFailed: false });
            const closing: Promise<boolean> = flow
              .signOut()
              .then((result: StepResult) => {
                runtime.signedOut = result.ok;
                return result.ok;
              })
              .catch(() => false);
            runtime.signOut = closing;
            try {
              const ok: boolean = await closing;
              patchState(store, { signOutFailed: !ok });
              return ok;
            } finally {
              runtime.signOut = null;
              patchState(store, { signingOut: false });
            }
          },
        };
      },
    ),
    withHooks({
      onDestroy(store): void {
        store._runtime.destroyed.abort();
      },
    }),
  );
}

/**
 * Constant OrganizationCreateStore
 *
 * @description
 * Creation state scoped to the `organizations/new` layout route, shared by the creation page and
 * its header `Sign out`.
 *
 * @type {Type<OrganizationCreateStoreInstance>}
 */
export const OrganizationCreateStore: Type<OrganizationCreateStoreInstance> =
  createOrganizationCreateStore();

/**
 * Type OrganizationCreateStore
 *
 * @description
 * Instance type of the creation store.
 *
 * @type {OrganizationCreateStoreInstance}
 */
export type OrganizationCreateStore = OrganizationCreateStoreInstance;
