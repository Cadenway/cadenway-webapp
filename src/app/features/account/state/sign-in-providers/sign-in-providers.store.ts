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
import { WriteOutcomeUnknownError } from '@features/auth';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import { AccountChangedError } from '../../data-access/services/notification-preferences-api/account-changed.error';
import { SignInProvidersApi } from '../../data-access/services/sign-in-providers-api/sign-in-providers-api.service';
import type {
  LinkStartOutcome,
  SignInProvider,
  SignInProviderRow,
  SignInProvidersOverview,
  UnlinkOutcome,
} from '../../models/sign-in-provider/sign-in-provider.interface';
import { ReauthenticationCancelledError } from '../../reauthentication/reauthentication-cancelled.error';
import { ReauthenticationService } from '../../reauthentication/reauthentication.service';
import { refusalOf } from '../../utils/sign-in-provider-refusal/sign-in-provider-refusal.util';
import { SECURITY_REREAD_DELAYS } from '../security/security-reread-delays.token';

/**
 * Type SignInProviderAction
 *
 * @description
 * The write a row runs: `link` (until the browser leaves for the provider) or `unlink`.
 *
 * @type {'link' | 'unlink'}
 */
export type SignInProviderAction = 'link' | 'unlink';

/**
 * Interface SignInProvidersState
 *
 * @description
 * What the store holds besides the read.
 */
interface SignInProvidersState {
  // #region Properties
  /**
   * Property busy
   *
   * @description
   * The write under way (waiting for the gateway or the reauthentication dialog), or null.
   *
   * @type {SignInProviderAction | null}
   * @readonly
   */
  readonly busy: SignInProviderAction | null;

  /**
   * Property busyProvider
   *
   * @description
   * The provider that write acts on, or null.
   *
   * @type {SignInProvider | null}
   * @readonly
   */
  readonly busyProvider: SignInProvider | null;

  /**
   * Property sending
   *
   * @description
   * Whether a removal is on its way to the gateway, which may still apply it, its reads again
   * included. False while a write only waits for the reauthentication dialog.
   *
   * @type {boolean}
   * @readonly
   */
  readonly sending: boolean;
  // #endregion
}

/**
 * Interface SignInProvidersStoreInstance
 *
 * @description
 * The `Sign-in providers` card's state: its read and its writes.
 */
interface SignInProvidersStoreInstance {
  // #region Properties
  /**
   * Property providers
   *
   * @description
   * The card's read, keyed by the workspace's account. It is a secondary read: its failure stays
   * in the card, with `Retry`, and never reaches the route's error boundary.
   *
   * @type {ResourceRef<SignInProvidersOverview | undefined>}
   * @readonly
   */
  readonly providers: ResourceRef<SignInProvidersOverview | undefined>;

  /**
   * Property overview
   *
   * @description
   * The card's data, undefined while it is read or after a failed read.
   *
   * @type {Signal<SignInProvidersOverview | undefined>}
   * @readonly
   */
  readonly overview: Signal<SignInProvidersOverview | undefined>;

  /**
   * Property failed
   *
   * @description
   * Whether the last read failed.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly failed: Signal<boolean>;

  /**
   * Property busy
   *
   * @description
   * The write under way, or null.
   *
   * @type {Signal<SignInProviderAction | null>}
   * @readonly
   */
  readonly busy: Signal<SignInProviderAction | null>;

  /**
   * Property busyProvider
   *
   * @description
   * The provider that write acts on, or null.
   *
   * @type {Signal<SignInProvider | null>}
   * @readonly
   */
  readonly busyProvider: Signal<SignInProvider | null>;

  /**
   * Property sending
   *
   * @description
   * Whether a removal is on its way to the gateway.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly sending: Signal<boolean>;
  // #endregion

  // #region Methods
  /**
   * Method reload
   *
   * @description
   * Reads the card again (`Retry`, or after a link continuation).
   */
  reload(): void;

  /**
   * Method sent
   *
   * @description
   * Waits for the removal on its way to settle; resolves at once when none is.
   *
   * @returns {Promise<void>} Settles once nothing is on its way.
   */
  sent(): Promise<void>;

  /**
   * Method link
   *
   * @description
   * Starts linking a provider, through the reauthentication, and returns the address to send the
   * browser to. Nothing is linked until the continuation finishes it.
   *
   * @param {SignInProvider} provider - The provider.
   * @returns {Promise<LinkStartOutcome>} How it ended.
   */
  link(provider: SignInProvider): Promise<LinkStartOutcome>;

  /**
   * Method unlink
   *
   * @description
   * Removes the link of a provider, through the reauthentication, and shows the row unlinked.
   *
   * @param {SignInProvider} provider - The provider.
   * @returns {Promise<UnlinkOutcome>} How it ended.
   */
  unlink(provider: SignInProvider): Promise<UnlinkOutcome>;
  // #endregion
}

/**
 * Function isUncertain
 *
 * @description
 * Whether a failed removal may still have been applied: its answer was lost (no status), timed
 * out (`408`), the gateway failed (`5xx`) or the session lock's bound cut it short
 * (`WriteOutcomeUnknownError`), except `503 upstream.unavailable`, which applied nothing
 * (identity-service does not serve the route yet, or could not verify a company sign-in
 * membership, and keeps the link).
 *
 * @param {unknown} error - What the write rejected with.
 * @returns {boolean} Whether its outcome is unknown.
 */
function isUncertain(error: unknown): boolean {
  if (error instanceof WriteOutcomeUnknownError) return true;
  const problem: ApiProblem | null = readProblem(error);
  if (problem === null) return false;
  if (problem.status === 503 && problem.code === 'upstream.unavailable') return false;
  return problem.status === 0 || problem.status === 408 || problem.status >= 500;
}

/**
 * Function isLinked
 *
 * @description
 * Whether a read of the card shows a link of a provider.
 *
 * @param {SignInProvidersOverview} overview - The card.
 * @param {SignInProvider} provider - The provider.
 * @returns {boolean} Whether it is linked.
 */
function isLinked(overview: SignInProvidersOverview, provider: SignInProvider): boolean {
  return overview.rows.some(
    (row: SignInProviderRow): boolean => row.provider === provider && row.linked,
  );
}

/**
 * Function withoutLink
 *
 * @description
 * The card once a link is removed: its row reads `Not linked`, or leaves when its provider is
 * no longer configured.
 *
 * @param {SignInProvidersOverview} overview - The card before.
 * @param {SignInProvider} provider - The provider unlinked.
 * @returns {SignInProvidersOverview} The card after.
 */
function withoutLink(
  overview: SignInProvidersOverview,
  provider: SignInProvider,
): SignInProvidersOverview {
  return {
    ...overview,
    rows: overview.rows
      .filter((row: SignInProviderRow): boolean => row.provider !== provider || row.enabled)
      .map((row: SignInProviderRow): SignInProviderRow =>
        row.provider === provider ? { ...row, linked: false, accountLabel: null } : row,
      ),
  };
}

/**
 * Function createSignInProvidersStore
 *
 * @description
 * Creates the sign-in providers store.
 *
 * @returns {Type<SignInProvidersStoreInstance>} Injectable store constructor.
 */
function createSignInProvidersStore(): Type<SignInProvidersStoreInstance> {
  return signalStore(
    withState<SignInProvidersState>({ busy: null, busyProvider: null, sending: false }),
    withProps(() => {
      const api: SignInProvidersApi = inject(SignInProvidersApi);
      const workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);
      return {
        providers: resource({
          params: (): string => workspace.user().id,
          loader: ({
            params,
            abortSignal,
          }: {
            params: string;
            abortSignal: AbortSignal;
          }): Promise<SignInProvidersOverview> => api.overview(params, abortSignal),
        }),
      };
    }),
    withComputed((store) => ({
      overview: (): SignInProvidersOverview | undefined =>
        store.providers.hasValue() ? store.providers.value() : undefined,
      failed: (): boolean => store.providers.status() === 'error',
    })),
    withMethods(
      (
        store,
        api: SignInProvidersApi = inject(SignInProvidersApi),
        reauthentication: ReauthenticationService = inject(ReauthenticationService),
        workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT),
        destroyRef: DestroyRef = inject(DestroyRef),
        rereadDelays: readonly number[] = inject(SECURITY_REREAD_DELAYS),
      ) => {
        // Who waits in `sent()` for the removal on its way.
        let waiters: (() => void)[] = [];
        const markSending: (sending: boolean) => void = (sending: boolean): void => {
          patchState(store, { sending });
          if (sending) return;
          const settled: (() => void)[] = waiters;
          waiters = [];
          for (const resolve of settled) resolve();
        };

        // Whether a write still belongs to the account shown when it started and to the page.
        const binding: () => () => boolean = (): (() => boolean) => {
          const userId: string = workspace.user().id;
          return (): boolean => !destroyRef.destroyed && workspace.user().id === userId;
        };

        // Whether a failure shows nothing: the reauthentication was closed, or the account or
        // the page changed.
        const silent: (error: unknown, stillWanted: () => boolean) => boolean = (
          error: unknown,
          stillWanted: () => boolean,
        ): boolean =>
          error instanceof ReauthenticationCancelledError ||
          error instanceof AccountChangedError ||
          !stillWanted();

        return {
          reload(): void {
            store.providers.reload();
          },

          sent(): Promise<void> {
            if (!store.sending()) return Promise.resolve();
            return new Promise<void>((resolve: () => void): void => {
              waiters.push(resolve);
            });
          },

          async link(provider: SignInProvider): Promise<LinkStartOutcome> {
            if (store.overview() === undefined || store.busy() !== null) return { kind: 'skipped' };
            const stillWanted: () => boolean = binding();
            const userId: string = workspace.user().id;
            patchState(store, { busy: 'link', busyProvider: provider });
            try {
              const url: string = await reauthentication.run(async (): Promise<string> => {
                if (!stillWanted()) throw new AccountChangedError();
                return api.startLink(userId, provider);
              });
              return stillWanted() ? { kind: 'redirect', url } : { kind: 'cancelled' };
            } catch (error: unknown) {
              if (silent(error, stillWanted)) return { kind: 'cancelled' };
              return { kind: 'refused', reason: refusalOf(error) };
            } finally {
              patchState(store, { busy: null, busyProvider: null });
            }
          },

          async unlink(provider: SignInProvider): Promise<UnlinkOutcome> {
            if (store.overview() === undefined || store.busy() !== null) return { kind: 'skipped' };
            const stillWanted: () => boolean = binding();
            const userId: string = workspace.user().id;
            const applyUnlinked: () => UnlinkOutcome = (): UnlinkOutcome => {
              const overview: SignInProvidersOverview | undefined = store.overview();
              if (overview !== undefined) store.providers.set(withoutLink(overview, provider));
              return { kind: 'unlinked' };
            };
            patchState(store, { busy: 'unlink', busyProvider: provider });
            try {
              // A sent removal stays `sending` until its result is settled here, the reads again
              // of a lost answer included; a refusal applied nothing, so it ends at once (the
              // removal may go on to the reauthentication dialog).
              await reauthentication.run(async (): Promise<void> => {
                if (!stillWanted()) throw new AccountChangedError();
                markSending(true);
                try {
                  await api.unlink(userId, provider);
                } catch (error: unknown) {
                  if (!isUncertain(error)) markSending(false);
                  throw error;
                }
              });
              return stillWanted() ? applyUnlinked() : { kind: 'cancelled' };
            } catch (error: unknown) {
              if (silent(error, stillWanted)) return { kind: 'cancelled' };
              const problem: ApiProblem | null = readProblem(error);
              if (problem?.status === 404 && problem.code === 'sign-in-provider.not-found') {
                return applyUnlinked();
              }
              if (!isUncertain(error)) return { kind: 'refused', reason: refusalOf(error) };
              // The gateway may have removed the link, or may still remove it: read the card
              // again at once, then after each delay, until a read shows it gone.
              for (const delay of rereadDelays) {
                if (delay > 0) {
                  await new Promise<void>((resolve: () => void): void => {
                    setTimeout(resolve, delay);
                  });
                }
                if (!stillWanted()) return { kind: 'cancelled' };
                const fresh: SignInProvidersOverview | null = await api
                  .overview(userId)
                  .catch((): null => null);
                if (!stillWanted()) return { kind: 'cancelled' };
                if (fresh !== null) {
                  store.providers.set(fresh);
                  if (!isLinked(fresh, provider)) return { kind: 'unlinked' };
                }
              }
              return { kind: 'unconfirmed' };
            } finally {
              patchState(store, { busy: null, busyProvider: null });
              markSending(false);
            }
          },
        };
      },
    ),
  );
}

/**
 * Constant SignInProvidersStore
 *
 * @description
 * Page-scoped store of the `Sign-in providers` card, provided by `SecurityPage`.
 *
 * @type {Type<SignInProvidersStoreInstance>}
 */
export const SignInProvidersStore: Type<SignInProvidersStoreInstance> =
  createSignInProvidersStore();
