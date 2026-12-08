import { inject, type Signal, type Type } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';

import { isReservedSlug, workspacePath } from '@core/routing';

import { authProblem } from '../../utils/auth-problem/auth-problem.util';
import { CreationOutcomeUnknownError } from '../../data-access/services/organization-api/creation-outcome-unknown.error';
import { OrganizationApi } from '../../data-access/services/organization-api/organization-api.service';
import type { AuthProblem } from '../../models/auth-problem/auth-problem.interface';
import type {
  OrganizationChoice,
  OrganizationDraft,
} from '../../models/organization/organization.interface';
import { AuthStorageService } from '../../services/auth-storage/auth-storage.service';
import { LateCreation } from '../../services/late-creation/late-creation.service';
import {
  storedCreatedOrganization,
  storedLostLogo,
} from '../../utils/created-organization/created-organization.util';
import { AuthFlowStore, type StepResult } from '../auth-flow/auth-flow.store';

/**
 * Type CreationResult
 *
 * @description
 * Outcome of a creation: the new workspace address, which asks Onboarding's assistant to open
 * (`/<slug>?onboarding=start`, or `/organizations` for a reserved slug), or the refusal.
 * `created` is the organization when the creation itself succeeded but moving the session to it
 * failed. `outcomeUnknown` says the creation got no answer within `CREATION_BOUND_MS`: it may
 * still be applied, and a late answer is recorded for the chooser (`AuthStorageService`) and
 * relayed to it (`LateCreation`). It also refuses a creation while an earlier one of the same
 * account is still pending, so the person sees the chooser instead of creating a duplicate.
 *
 * @type {{ readonly ok: true; readonly destination: string; readonly logoFailed: boolean } | { readonly ok: false; readonly problem: AuthProblem; readonly created: OrganizationChoice | null; readonly outcomeUnknown: boolean }}
 */
export type CreationResult =
  | { readonly ok: true; readonly destination: string; readonly logoFailed: boolean }
  | {
      readonly ok: false;
      readonly problem: AuthProblem;
      readonly created: OrganizationChoice | null;
      readonly outcomeUnknown: boolean;
    };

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
   * Whether a creation is running.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly creating: Signal<boolean>;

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
   * Method create
   *
   * @description
   * Creates the organization, then moves the session to it and uploads the logo under one
   * exclusive session lock (`OrganizationApi.enterCreated`). A failed logo upload does not undo
   * the creation: the result says so, for the next screen to tell the person. A creation without
   * an answer within `CREATION_BOUND_MS` settles as `outcomeUnknown`, so the person can leave the
   * form; if its answer still arrives, the organization is kept as the chooser's recovery record,
   * and the chooser open meanwhile hears of it (`LateCreation`). Until that answer, another
   * creation for the same account settles as `outcomeUnknown` without being sent.
   *
   * @param {OrganizationDraft} draft - The submitted form.
   * @returns {Promise<CreationResult>} The workspace path or the refusal.
   */
  create(draft: OrganizationDraft): Promise<CreationResult>;

  /**
   * Method signOut
   *
   * @description
   * Closes the session while keeping organization creation blocked.
   *
   * @returns {Promise<boolean>} Whether sign-out succeeded.
   */
  signOut(): Promise<boolean>;
  // #endregion
}

/**
 * Function createOrganizationCreateStore
 *
 * @description
 * Creates the store shared by the creation page and its header `Sign out`.
 *
 * @returns {Type<OrganizationCreateStoreInstance>} The store provider.
 */
function createOrganizationCreateStore(): Type<OrganizationCreateStoreInstance> {
  return signalStore(
    withState({ creating: false, signingOut: false, signOutFailed: false }),
    withMethods(
      (
        store,
        api: OrganizationApi = inject(OrganizationApi),
        flow: AuthFlowStore = inject(AuthFlowStore),
        storage: AuthStorageService = inject(AuthStorageService),
        lateCreation: LateCreation = inject(LateCreation),
      ) => {
        const recordLate: (
          late: Promise<OrganizationChoice | null>,
          draft: OrganizationDraft,
        ) => void = (late: Promise<OrganizationChoice | null>, draft: OrganizationDraft): void => {
          const accountId: string | undefined = flow.account()?.id;
          if (accountId === undefined) return;
          lateCreation.follow(
            { accountId, name: draft.name },
            late.then((created: OrganizationChoice | null): OrganizationChoice | null => {
              if (created === null || flow.account()?.id !== accountId) return null;
              const now: number = Date.now();
              storage.keepCreatedOrganization(storedCreatedOrganization(created, accountId, now));
              storage.keepLostLogo(draft.logo ? storedLostLogo(created, accountId, now) : null);
              return created;
            }),
          );
        };
        return {
          async create(draft: OrganizationDraft): Promise<CreationResult> {
            if (store.creating() || store.signingOut()) {
              return {
                ok: false,
                problem: authProblem(null),
                created: null,
                outcomeUnknown: false,
              };
            }
            const accountId: string | undefined = flow.account()?.id;
            if (accountId !== undefined && lateCreation.pending()?.accountId === accountId) {
              // An earlier creation may still be applied: send the person to the chooser, which
              // says so, rather than create a second organization.
              return {
                ok: false,
                problem: authProblem(null),
                created: null,
                outcomeUnknown: true,
              };
            }
            patchState(store, { creating: true, signOutFailed: false });
            let created: OrganizationChoice | null = null;
            let logoFailed: boolean;
            try {
              created = await api.create(draft);
              const entered: { readonly logoFailed: boolean } = await api.enterCreated(
                created.id,
                draft.logo,
              );
              logoFailed = entered.logoFailed;
            } catch (error: unknown) {
              patchState(store, { creating: false });
              const outcomeUnknown: boolean = error instanceof CreationOutcomeUnknownError;
              if (error instanceof CreationOutcomeUnknownError) recordLate(error.late, draft);
              return { ok: false, problem: authProblem(error), created, outcomeUnknown };
            }
            patchState(store, { creating: false });
            return { ok: true, destination: creationDestination(created.slug), logoFailed };
          },
          async signOut(): Promise<boolean> {
            if (store.creating() || store.signingOut()) return false;
            patchState(store, { signingOut: true, signOutFailed: false });
            try {
              const result: StepResult = await flow.signOut();
              patchState(store, { signOutFailed: !result.ok });
              return result.ok;
            } finally {
              patchState(store, { signingOut: false });
            }
          },
        };
      },
    ),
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
