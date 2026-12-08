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
  CREATION_RETRY_DEADLINE_MS,
  type CreationResolution,
  NO_ANSWER_DELAY_MS,
  resolveCreationAnswer,
} from '../../utils/creation-resolution/creation-resolution.util';
import { isReplayProtected } from '../../utils/pending-creation/pending-creation.util';
import { uuidV7 } from '../../utils/uuid-v7/uuid-v7.util';
import { OrganizationApi } from '../../data-access/services/organization-api/organization-api.service';
import type { AuthProblem } from '../../models/auth-problem/auth-problem.interface';
import type {
  CreationAnswer,
  CreationContext,
  CreationProof,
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
 * - `opened`: created, and the session moved to it; `destination` is the workspace address,
 *   which asks Onboarding's assistant to open (`/<slug>?onboarding=start`, or `/organizations`
 *   for a reserved slug); `logoFailed` when a chosen logo was not uploaded;
 * - `created-not-opened`: created, but the session could not move to it; the page keeps it for
 *   the chooser, bound to `accountId`;
 * - `refused`: nothing was created; the refusal is shown as a first answer;
 * - `uncertain`: automatic sending stopped and an organization may exist (`key-reused`) or the
 *   outcome is unknown (`unknown`); the person checks their organizations before submitting again;
 * - `held`: another account is signed in; the creation stays pending for its own account;
 * - `stopped`: the page closed, or the session was signed out, before the creation ended.
 *
 * @type {{ readonly kind: 'opened'; readonly destination: string; readonly logoFailed: boolean } | { readonly kind: 'created-not-opened'; readonly created: OrganizationChoice; readonly accountId: string; readonly logoLost: boolean } | { readonly kind: 'refused'; readonly problem: AuthProblem } | { readonly kind: 'uncertain'; readonly reason: 'key-reused' | 'unknown' } | { readonly kind: 'held' } | { readonly kind: 'stopped' }}
 */
export type CreationResult =
  | { readonly kind: 'opened'; readonly destination: string; readonly logoFailed: boolean }
  | {
      readonly kind: 'created-not-opened';
      readonly created: OrganizationChoice;
      readonly accountId: string;
      readonly logoLost: boolean;
    }
  | { readonly kind: 'refused'; readonly problem: AuthProblem }
  | { readonly kind: 'uncertain'; readonly reason: 'key-reused' | 'unknown' }
  | { readonly kind: 'held' }
  | { readonly kind: 'stopped' };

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
   * Submits a creation: reads the session (`GET /v1/me`) for its account and the proof of replay
   * protection, keeps a pending entry with a new UUIDv7 key and the body, then sends it and
   * applies the contract's rules until the outcome is known or can no longer be learnt. A pending
   * entry of the same account is resumed instead of a second creation. Once created, the session
   * moves to the organization and the logo is uploaded under one exclusive session lock
   * (`OrganizationApi.enterCreated`); a failed upload does not undo the creation.
   *
   * @param {OrganizationDraft} draft - The submitted form.
   * @returns {Promise<CreationResult>} How the creation ended.
   */
  create(draft: OrganizationDraft): Promise<CreationResult>;

  /**
   * Method resume
   *
   * @description
   * Resumes, with its own key and body, the creation the tab keeps pending for the signed-in
   * account (after a reload, or on coming back to the page).
   *
   * @returns {Promise<CreationResult | null>} How it ended, or null when nothing is pending for the
   * signed-in account or the session cannot be read.
   */
  resume(): Promise<CreationResult | null>;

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
 * entry's account is signed in.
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
        ): PendingCreation | undefined => {
          const now: number = Date.now();
          for (const entry of storage.pendingCreations()) {
            if (
              now - entry.submittedAt >= CREATION_RETRY_DEADLINE_MS &&
              entry.accountId !== accountId
            ) {
              storage.forgetPendingCreation(entry.key);
            }
          }
          return storage
            .pendingCreations()
            .find((entry: PendingCreation) => entry.accountId === accountId);
        };

        const newEntry: (
          body: OrganizationCreationBody,
          accountId: string,
          withLogo: boolean,
          renewed: boolean,
        ) => PendingCreation = (
          body: OrganizationCreationBody,
          accountId: string,
          withLogo: boolean,
          renewed: boolean,
        ): PendingCreation => {
          const now: number = Date.now();
          const entry: PendingCreation = {
            key: uuidV7(now),
            body,
            submittedAt: now,
            accountId,
            sendings: 0,
            protectedByReplay: isReplayProtected(storage.creationProof(), accountId),
            notBefore: 0,
            fallbackPauseMs: null,
            withLogo,
            renewed,
          };
          storage.keepPendingCreation(entry);
          return entry;
        };

        const end: (entry: PendingCreation, result: CreationResult) => CreationResult = (
          entry: PendingCreation,
          result: CreationResult,
        ): CreationResult => {
          storage.forgetPendingCreation(entry.key);
          return result;
        };

        const opened: (
          entry: PendingCreation,
          organization: OrganizationChoice,
          logo: File | null,
        ) => Promise<CreationResult> = async (
          entry: PendingCreation,
          organization: OrganizationChoice,
          logo: File | null,
        ): Promise<CreationResult> => {
          storage.forgetPendingCreation(entry.key);
          patchState(store, { sending: true });
          try {
            const entered: { readonly logoFailed: boolean } = await api.enterCreated(
              organization.id,
              logo,
            );
            return {
              kind: 'opened',
              destination: creationDestination(organization.slug),
              logoFailed: (entry.withLogo && logo === null) || entered.logoFailed,
            };
          } catch {
            return {
              kind: 'created-not-opened',
              created: organization,
              accountId: entry.accountId,
              logoLost: entry.withLogo,
            };
          }
        };

        // Sends an entry and follows the contract's rules until the creation ends. `checked` says
        // that the session was read for the entry's account right before; otherwise it is read
        // again before each sending. Once the store is destroyed or the session signed out, it
        // stops without touching the tab's storage again.
        const drive: (
          initial: PendingCreation,
          logo: File | null,
          checked: boolean,
        ) => Promise<CreationResult> = async (
          initial: PendingCreation,
          logo: File | null,
          checked: boolean,
        ): Promise<CreationResult> => {
          let entry: PendingCreation = initial;
          let accountChecked: boolean = checked;
          for (;;) {
            const deadline: number = entry.submittedAt + CREATION_RETRY_DEADLINE_MS;
            if (entry.sendings > 0 && !entry.protectedByReplay) {
              return end(entry, { kind: 'uncertain', reason: 'unknown' });
            }
            if (Date.now() >= deadline || entry.notBefore >= deadline) {
              return end(entry, { kind: 'uncertain', reason: 'unknown' });
            }
            const wait: number = entry.notBefore - Date.now();
            if (wait > 0) await sleep(wait, signal);
            if (runtime.signOut !== null) await runtime.signOut;
            if (halted()) return { kind: 'stopped' };

            if (!accountChecked) {
              let context: CreationContext;
              try {
                context = await api.creationContext();
              } catch (error: unknown) {
                if (halted()) return { kind: 'stopped' };
                const signedOut: boolean = authProblem(error).status === 401;
                patchState(store, { pause: signedOut ? 'sign-in' : 'retrying' });
                entry = {
                  ...entry,
                  notBefore: Date.now() + (signedOut ? SIGN_IN_CHECK_MS : NO_ANSWER_DELAY_MS),
                };
                storage.keepPendingCreation(entry);
                continue;
              }
              if (halted()) return { kind: 'stopped' };
              noteSupport(context);
              if (context.accountId !== entry.accountId) {
                patchState(store, { held: true });
                return { kind: 'held' };
              }
            }
            accountChecked = false;

            entry = { ...entry, sendings: entry.sendings + 1 };
            storage.keepPendingCreation(entry);
            patchState(store, { sending: true });
            const answer: CreationAnswer = await api.sendCreation(entry.key, entry.body);
            patchState(store, { sending: false });
            if (halted()) return { kind: 'stopped' };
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
                return opened(entry, resolution.organization, logo);
              case 'key-reused':
                return end(entry, { kind: 'uncertain', reason: 'key-reused' });
              case 'unknown':
                return end(entry, { kind: 'uncertain', reason: 'unknown' });
              case 'refused':
                if (resolution.problem.code !== 'user.not-synchronized' || entry.renewed) {
                  return end(entry, { kind: 'refused', problem: resolution.problem });
                }
                storage.forgetPendingCreation(entry.key);
                await sleep(NOT_SYNCHRONIZED_DELAY_MS, signal);
                if (halted()) return { kind: 'stopped' };
                entry = newEntry(entry.body, entry.accountId, entry.withLogo, true);
                accountChecked = true;
                break;
              case 'pause':
                patchState(store, { pause: 'retrying' });
                entry = {
                  ...entry,
                  notBefore: Date.now() + resolution.delayMs,
                  fallbackPauseMs: resolution.fallbackPauseMs,
                };
                storage.keepPendingCreation(entry);
                break;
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
          async create(draft: OrganizationDraft): Promise<CreationResult> {
            if (store.creating() || store.signingOut()) {
              return { kind: 'refused', problem: authProblem(null) };
            }
            const result: CreationResult | null = await run(async () => {
              let context: CreationContext;
              try {
                context = await api.creationContext();
              } catch (error: unknown) {
                return { kind: 'refused', problem: authProblem(error) };
              }
              noteSupport(context);
              const pending: PendingCreation | undefined = ownEntry(context.accountId);
              if (pending !== undefined) return drive(pending, null, true);
              const entry: PendingCreation = newEntry(
                creationBody(draft),
                context.accountId,
                draft.logo !== null,
                false,
              );
              return drive(entry, draft.logo, true);
            });
            return result ?? { kind: 'stopped' };
          },
          async resume(): Promise<CreationResult | null> {
            if (store.creating() || store.signingOut()) return null;
            if (storage.pendingCreations().length === 0) return null;
            return run(async () => {
              let context: CreationContext;
              try {
                context = await api.creationContext();
              } catch {
                return null;
              }
              noteSupport(context);
              const pending: PendingCreation | undefined = ownEntry(context.accountId);
              return pending === undefined ? null : drive(pending, null, true);
            });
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
