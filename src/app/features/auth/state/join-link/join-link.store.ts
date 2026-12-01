import {
  DestroyRef,
  inject,
  resource,
  type ResourceRef,
  type Signal,
  type Type,
} from '@angular/core';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';

import { type ApiProblem, readProblem } from '@core/api';
import { workspacePath } from '@core/routing';

import { AuthApi } from '../../data-access/services/auth-api/auth-api.service';
import { OrganizationApi } from '../../data-access/services/organization-api/organization-api.service';
import type {
  InvitationLinkPreview,
  OrganizationChoice,
} from '../../models/organization/organization.interface';
import type { SignedInAccount } from '../../models/session/session.interface';
import { AuthStorageService } from '../../services/auth-storage/auth-storage.service';
import { authProblem } from '../../utils/auth-problem/auth-problem.util';

/**
 * Constant JOIN_LINK_PATH
 *
 * @description
 * The join page, opened again after a sign-in or sign-up without its fragment.
 *
 * @type {string}
 */
export const JOIN_LINK_PATH: string = '/invite/link';

/**
 * Type JoinLinkFailure
 *
 * @description
 * Why a link cannot be joined: it does not work (`404 invitation-link.not-found`, also for a
 * page opened without a token), it expired (`409 invitation-link.expired`), it is kept to another
 * address domain (`403 invitation-link.email-domain-mismatch`), the organization has no seat left
 * (`409 organization.seat-quota-exceeded`), too many links were read from this address
 * (`429 rate-limit.exceeded`), or the gateway did not answer.
 *
 * @type {'not-found' | 'expired' | 'domain' | 'seats' | 'limited' | 'unavailable'}
 */
export type JoinLinkFailure =
  'not-found' | 'expired' | 'domain' | 'seats' | 'limited' | 'unavailable';

/**
 * Interface JoinLinkState
 *
 * @description
 * The token read and the join under way.
 */
interface JoinLinkState {
  // #region Properties
  /**
   * Property _token
   *
   * @description
   * The token of the link, or null when the page has none.
   *
   * @type {string | null}
   * @readonly
   */
  readonly _token: string | null;

  /**
   * Property started
   *
   * @description
   * Whether the page read its token.
   *
   * @type {boolean}
   * @readonly
   */
  readonly started: boolean;

  /**
   * Property joining
   *
   * @description
   * Whether the join, and the move of the session to the organization, are under way.
   *
   * @type {boolean}
   * @readonly
   */
  readonly joining: boolean;

  /**
   * Property joinFailure
   *
   * @description
   * Why the last join failed, or null.
   *
   * @type {JoinLinkFailure | null}
   * @readonly
   */
  readonly joinFailure: JoinLinkFailure | null;

  /**
   * Property refusedDomain
   *
   * @description
   * The domain a `403 invitation-link.email-domain-mismatch` named, or null.
   *
   * @type {string | null}
   * @readonly
   */
  readonly refusedDomain: string | null;
  // #endregion
}

/**
 * Interface JoinLinkStoreInstance
 *
 * @description
 * What the join page reads and calls.
 */
export interface JoinLinkStoreInstance {
  // #region Properties
  /**
   * Property preview
   *
   * @description
   * The organization of the link, read without a session.
   *
   * @type {ResourceRef<InvitationLinkPreview | undefined>}
   * @readonly
   */
  readonly preview: ResourceRef<InvitationLinkPreview | undefined>;

  /**
   * Property account
   *
   * @description
   * The signed-in account, null when signed out.
   *
   * @type {ResourceRef<SignedInAccount | null | undefined>}
   * @readonly
   */
  readonly account: ResourceRef<SignedInAccount | null | undefined>;

  /**
   * Property started
   *
   * @description
   * Whether the page read its token.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly started: Signal<boolean>;

  /**
   * Property loading
   *
   * @description
   * Whether the link or the session is still read.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly loading: Signal<boolean>;

  /**
   * Property previewFailure
   *
   * @description
   * Why the link cannot be shown, or null.
   *
   * @type {Signal<JoinLinkFailure | null>}
   * @readonly
   */
  readonly previewFailure: Signal<JoinLinkFailure | null>;

  /**
   * Property expiredAt
   *
   * @description
   * When an expired link stopped working, when the answer said.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  readonly expiredAt: Signal<string | null>;

  /**
   * Property domainMismatch
   *
   * @description
   * Whether the signed-in address is not at the domain the link is kept to, told before trying.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly domainMismatch: Signal<boolean>;

  /**
   * Property joining
   *
   * @description
   * Whether the join is under way.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly joining: Signal<boolean>;

  /**
   * Property joinFailure
   *
   * @description
   * Why the last join failed, or null.
   *
   * @type {Signal<JoinLinkFailure | null>}
   * @readonly
   */
  readonly joinFailure: Signal<JoinLinkFailure | null>;

  /**
   * Property refusedDomain
   *
   * @description
   * The domain a refused join named, or null.
   *
   * @type {Signal<string | null>}
   * @readonly
   */
  readonly refusedDomain: Signal<string | null>;
  // #endregion

  // #region Methods
  /**
   * Method start
   *
   * @description
   * Reads the token from the fragment of the link (`token=<token>`), keeps it for the tab so a
   * sign-in or sign-up finds it again, or takes the one kept when the page opens without it.
   *
   * @param {string | null} fragment - The URL fragment, without `#`.
   */
  start(fragment: string | null): void;

  /**
   * Method retry
   *
   * @description
   * Reads the link and the session again.
   */
  retry(): void;

  /**
   * Method keepForSignIn
   *
   * @description
   * Asks the sign-in and sign-up screens to open the join page again once the session opens.
   */
  keepForSignIn(): void;

  /**
   * Method join
   *
   * @description
   * Joins the organization of the link (a member gets their membership as it is), then makes it
   * the session's organization.
   *
   * @returns {Promise<string | null>} The path to open, or null when the join failed or the page
   * was left before it ended (no session switch then).
   */
  join(): Promise<string | null>;
  // #endregion
}

/**
 * Function failureOf
 *
 * @description
 * Why an inspection or a join was refused.
 *
 * @param {ApiProblem | null} problem - The problem answered.
 * @returns {JoinLinkFailure} The failure.
 */
function failureOf(problem: ApiProblem | null): JoinLinkFailure {
  if (problem?.status === 404 && problem.code === 'invitation-link.not-found') return 'not-found';
  if (problem?.status === 409 && problem.code === 'invitation-link.expired') return 'expired';
  if (problem?.status === 403 && problem.code === 'invitation-link.email-domain-mismatch') {
    return 'domain';
  }
  if (problem?.status === 409 && problem.code === 'organization.seat-quota-exceeded')
    return 'seats';
  if (problem?.status === 429) return 'limited';
  return 'unavailable';
}

/**
 * Function causeOf
 *
 * @description
 * The error a resource wrapped, or the error itself.
 *
 * @param {Error | undefined} error - The resource error.
 * @returns {unknown} The original error.
 */
function causeOf(error: Error | undefined): unknown {
  return error?.cause ?? error;
}

/**
 * Function domainOf
 *
 * @description
 * The domain of an address, lowercase, or an empty string.
 *
 * @param {string} email - The address.
 * @returns {string} The domain.
 */
function domainOf(email: string): string {
  const at: number = email.lastIndexOf('@');
  return at < 0 ? '' : email.slice(at + 1).toLowerCase();
}

/**
 * Function createJoinLinkStore
 *
 * @description
 * Creates the store of the join page (`/invite/link`), provided by the page. The token comes from
 * the fragment of the link, which no server receives, is kept in the tab's `sessionStorage` while
 * the person signs in or signs up, and travels to the API in bodies only. The link is read
 * without a session; the session is read on its own (`401` is signed out). A join that succeeds,
 * or a link that no longer works or expired, forgets the token. The join is bound to the page: an
 * answer once it is gone opens nothing.
 *
 * @returns {Type<JoinLinkStoreInstance>} The store provider.
 */
function createJoinLinkStore(): Type<JoinLinkStoreInstance> {
  return signalStore(
    withState<JoinLinkState>({
      _token: null,
      started: false,
      joining: false,
      joinFailure: null,
      refusedDomain: null,
    }),
    withProps((store) => {
      const organizations: OrganizationApi = inject(OrganizationApi);
      const auth: AuthApi = inject(AuthApi);
      return {
        _organizations: organizations,
        _storage: inject(AuthStorageService),
        preview: resource({
          params: (): string | undefined => store._token() ?? undefined,
          loader: ({ params }: { params: string }): Promise<InvitationLinkPreview> =>
            organizations.inspectLink(params),
        }),
        account: resource({
          params: (): true | undefined => (store.started() ? true : undefined),
          loader: async (): Promise<SignedInAccount | null> => {
            try {
              return await auth.currentAccount();
            } catch (error: unknown) {
              if (authProblem(error).status === 401) return null;
              throw error;
            }
          },
        }),
      };
    }),
    withComputed((store) => ({
      loading: (): boolean =>
        !store.started() ||
        store.preview.status() === 'loading' ||
        store.account.status() === 'loading',
      previewFailure: (): JoinLinkFailure | null => {
        if (store.started() && store._token() === null) return 'not-found';
        if (store.preview.status() === 'error') {
          return failureOf(readProblem(causeOf(store.preview.error())));
        }
        return store.account.status() === 'error' ? 'unavailable' : null;
      },
      expiredAt: (): string | null => {
        const at: unknown = readProblem(causeOf(store.preview.error()))?.details?.['expiresAt'];
        return typeof at === 'string' ? at : null;
      },
      domainMismatch: (): boolean => {
        const preview: InvitationLinkPreview | undefined = store.preview.hasValue()
          ? store.preview.value()
          : undefined;
        const account: SignedInAccount | null | undefined = store.account.hasValue()
          ? store.account.value()
          : undefined;
        if (!preview?.allowedEmailDomain || !account) return false;
        return domainOf(account.email) !== preview.allowedEmailDomain.toLowerCase();
      },
    })),
    withMethods((store, destroyRef: DestroyRef = inject(DestroyRef)) => {
      // Aborted with the page: a session switch it asked for is withdrawn while it waits for the
      // session lock or for a retry, and never started afterwards.
      const leaving: AbortController = new AbortController();
      destroyRef.onDestroy(() => {
        leaving.abort(new Error('The join page was left.'));
      });
      // Forgets the kept token only while it is still the one this join sent: a link opened in
      // this tab since keeps its own.
      const forget: (token: string) => void = (token: string): void => {
        if (store._storage.invitationLinkToken() === token) {
          store._storage.keepInvitationLinkToken(null);
        }
      };
      return {
        start(fragment: string | null): void {
          const fromLink: string | null = new URLSearchParams(fragment ?? '').get('token');
          if (fromLink !== null && fromLink !== '')
            store._storage.keepInvitationLinkToken(fromLink);
          const token: string | null =
            fromLink !== null && fromLink !== '' ? fromLink : store._storage.invitationLinkToken();
          patchState(store, { _token: token, started: true });
        },

        retry(): void {
          store.preview.reload();
          store.account.reload();
        },

        keepForSignIn(): void {
          store._storage.keepReturnUrl(JOIN_LINK_PATH);
        },

        async join(): Promise<string | null> {
          const token: string | null = store._token();
          if (token === null || store.joining()) return null;
          patchState(store, { joining: true, joinFailure: null, refusedDomain: null });
          let joined: OrganizationChoice;
          try {
            joined = await store._organizations.acceptLink(token);
          } catch (error: unknown) {
            if (destroyRef.destroyed) return null;
            const problem: ApiProblem | null = readProblem(error);
            if (problem?.status === 401) {
              patchState(store, { joining: false });
              store.account.reload();
              return null;
            }
            const failure: JoinLinkFailure = failureOf(problem);
            if (failure === 'not-found' || failure === 'expired') forget(token);
            const domain: unknown = problem?.details?.['allowedEmailDomain'];
            patchState(store, {
              joining: false,
              joinFailure: failure,
              refusedDomain: typeof domain === 'string' ? domain : null,
            });
            return null;
          }
          forget(token);
          // An acceptance answered once the page is gone joined, but the person left: the session
          // stays where it is and nothing opens.
          const left: () => boolean = (): boolean => destroyRef.destroyed;
          if (left()) return null;
          try {
            await store._organizations.choose(joined.id, true, leaving.signal);
            return left() ? null : workspacePath(joined.slug);
          } catch {
            // The membership is there: the chooser lists the organization to open it from.
            return left() ? null : '/organizations';
          } finally {
            if (!left()) patchState(store, { joining: false });
          }
        },
      };
    }),
  );
}

/**
 * Constant JoinLinkStore
 *
 * @description
 * State of the join page, provided by the page.
 *
 * @type {Type<JoinLinkStoreInstance>}
 */
export const JoinLinkStore: Type<JoinLinkStoreInstance> = createJoinLinkStore();
