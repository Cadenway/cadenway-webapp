import { LocationStrategy } from '@angular/common';
import {
  computed,
  DestroyRef,
  inject,
  resource,
  type ResourceRef,
  type Signal,
  type Type,
} from '@angular/core';
import {
  patchState,
  signalMethod,
  signalStore,
  withComputed,
  withHooks,
  withMethods,
  withProps,
  withState,
} from '@ngrx/signals';

import {
  type ApiProblem,
  isDroppedOrganizationWrite,
  isUnknownWriteOutcome,
  readProblem,
} from '@core/api';
import {
  WORKSPACE_CONTEXT,
  type WorkspaceContextPort,
} from '@features/workspace/ports/workspace-context';

import {
  BillingApi,
  type PortalFlow,
  retryAfterSeconds,
} from '../../data-access/services/billing-api/billing-api.service';
import type {
  PlanChange,
  SeatChange,
  SubscriptionDetails,
} from '../../models/subscription-details/subscription-details.interface';
import {
  CHECKOUT_REDIRECT,
  type CheckoutRedirect,
} from '../billing-checkout/checkout-redirect.token';
import { SubscriptionStore } from '../subscription/subscription.store';

/**
 * Type DetailsAction
 *
 * @description
 * A change of the subscription the page makes: the seats (`seats`), the cancellation of a
 * scheduled seat decrease (`cancel-seats`), the return to Free (`downgrade`) and its cancellation
 * (`keep-plan`).
 *
 * @type {'seats' | 'cancel-seats' | 'downgrade' | 'keep-plan'}
 */
export type DetailsAction = 'seats' | 'cancel-seats' | 'downgrade' | 'keep-plan';

/**
 * Interface UsageOverPlan
 *
 * @description
 * What `409 billing.usage-exceeds-plan` reports: the usage and the Free plan's limits.
 */
export interface UsageOverPlan {
  // #region Properties
  /**
   * Property seatsInUse
   *
   * @description
   * Seats in use.
   *
   * @type {number}
   * @readonly
   */
  readonly seatsInUse: number;

  /**
   * Property seatLimit
   *
   * @description
   * Seats of the target plan.
   *
   * @type {number}
   * @readonly
   */
  readonly seatLimit: number;

  /**
   * Property storageBytesUsed
   *
   * @description
   * Attachment bytes in use.
   *
   * @type {number}
   * @readonly
   */
  readonly storageBytesUsed: number;

  /**
   * Property storageByteLimit
   *
   * @description
   * Storage allowance of the target plan, in bytes.
   *
   * @type {number}
   * @readonly
   */
  readonly storageByteLimit: number;
  // #endregion
}

/**
 * Type DetailsOutcome
 *
 * @description
 * How a change of the subscription ended: `done`; `uncertain` when Billing's answer was lost
 * (the change is kept to be confirmed or sent again); `outdated` when the subscription changed
 * since it was read (`412 request.version-mismatch`, read again); `busy` while another change is
 * applied (`409 billing.subscription-change-in-progress`, read again); `below-usage` with the
 * seats in use; `not-adjustable` when the seats cannot change; `usage-exceeds` with the usage over
 * the Free plan; `change-unavailable` when no self-service plan change exists;
 * `rate-limited` with the seconds to wait; `failed` for another refusal; `dropped` once the
 * organization or the page changed; `skipped` while another change runs or one is uncertain.
 *
 * @type {{ kind: 'done' | 'uncertain' | 'outdated' | 'busy' | 'not-adjustable' | 'change-unavailable' | 'failed' | 'dropped' | 'skipped' } | { kind: 'below-usage'; seatsInUse: number | null } | { kind: 'usage-exceeds'; usage: UsageOverPlan | null } | { kind: 'rate-limited'; retryAfter: number | null }}
 */
export type DetailsOutcome =
  | {
      kind:
        | 'done'
        | 'uncertain'
        | 'outdated'
        | 'busy'
        | 'not-adjustable'
        | 'change-unavailable'
        | 'failed'
        | 'dropped'
        | 'skipped';
    }
  | { kind: 'below-usage'; seatsInUse: number | null }
  | { kind: 'usage-exceeds'; usage: UsageOverPlan | null }
  | { kind: 'rate-limited'; retryAfter: number | null };

/**
 * Type PortalOutcome
 *
 * @description
 * How opening the Stripe Billing Portal ended: `redirected`; `no-customer` for an organization
 * that never paid (`409 billing.customer-missing`); `rate-limited`; `failed`; `dropped` once the
 * organization or the page changed; `skipped` while the portal is already being opened.
 *
 * @type {'redirected' | 'no-customer' | 'rate-limited' | 'failed' | 'dropped' | 'skipped'}
 */
export type PortalOutcome =
  'redirected' | 'no-customer' | 'rate-limited' | 'failed' | 'dropped' | 'skipped';

/**
 * Interface KeptWrite
 *
 * @description
 * A change of the subscription as sent: repeating it sends the same body, version and key, so
 * Billing replays its first answer instead of applying it twice.
 */
interface KeptWrite {
  // #region Properties
  /**
   * Property organizationId
   *
   * @description
   * Organization it was sent for.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationId: string;

  /**
   * Property action
   *
   * @description
   * The change.
   *
   * @type {DetailsAction}
   * @readonly
   */
  readonly action: DetailsAction;

  /**
   * Property quantity
   *
   * @description
   * Seats asked for by a `seats` change, or null.
   *
   * @type {number | null}
   * @readonly
   */
  readonly quantity: number | null;

  /**
   * Property billed
   *
   * @description
   * Seats billed when the change was sent, or null.
   *
   * @type {number | null}
   * @readonly
   */
  readonly billed: number | null;

  /**
   * Property version
   *
   * @description
   * Version the change was made from (`If-Match`).
   *
   * @type {number}
   * @readonly
   */
  readonly version: number;

  /**
   * Property key
   *
   * @description
   * The `Idempotency-Key`.
   *
   * @type {string}
   * @readonly
   */
  readonly key: string;
  // #endregion
}

/**
 * Interface AppliedDetails
 *
 * @description
 * The details a confirmed change left for an organization: a read answering an older version is
 * not shown over them.
 */
interface AppliedDetails {
  // #region Properties
  /**
   * Property organizationId
   *
   * @description
   * Organization of the details.
   *
   * @type {string}
   * @readonly
   */
  readonly organizationId: string;

  /**
   * Property details
   *
   * @description
   * The details after the change.
   *
   * @type {SubscriptionDetails}
   * @readonly
   */
  readonly details: SubscriptionDetails;
  // #endregion
}

/**
 * Interface BillingDetailsState
 *
 * @description
 * The change under way, the change of unknown outcome and the floor of the details shown.
 */
interface BillingDetailsState {
  // #region Properties
  /**
   * Property pending
   *
   * @description
   * The change waiting for Billing, or null.
   *
   * @type {DetailsAction | null}
   * @readonly
   */
  readonly pending: DetailsAction | null;

  /**
   * Property opening
   *
   * @description
   * The portal flow being opened, or null.
   *
   * @type {PortalFlow | null}
   * @readonly
   */
  readonly opening: PortalFlow | null;

  /**
   * Property _uncertain
   *
   * @description
   * The change whose answer was lost, until a read confirms it or a repetition settles it.
   *
   * @type {KeptWrite | null}
   * @readonly
   */
  readonly _uncertain: KeptWrite | null;

  /**
   * Property _applied
   *
   * @description
   * The details the last confirmed change left, or null.
   *
   * @type {AppliedDetails | null}
   * @readonly
   */
  readonly _applied: AppliedDetails | null;
  // #endregion
}

/**
 * Interface BillingDetailsStoreInstance
 *
 * @description
 * The subscription details of the organization shown, and the owner's changes to it.
 */
export interface BillingDetailsStoreInstance {
  // #region Properties
  /**
   * Property details
   *
   * @description
   * The details read, keyed by the organization shown; read for an owner only.
   *
   * @type {ResourceRef<SubscriptionDetails | undefined>}
   * @readonly
   */
  readonly details: ResourceRef<SubscriptionDetails | undefined>;

  /**
   * Property current
   *
   * @description
   * The details shown, or null.
   *
   * @type {Signal<SubscriptionDetails | null>}
   * @readonly
   */
  readonly current: Signal<SubscriptionDetails | null>;

  /**
   * Property loading
   *
   * @description
   * Whether the first read of the organization is under way.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly loading: Signal<boolean>;

  /**
   * Property unavailable
   *
   * @description
   * Whether the last read answered `503` (Billing or Stripe unavailable).
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly unavailable: Signal<boolean>;

  /**
   * Property retryAfter
   *
   * @description
   * Seconds the unavailable answer asked to wait (`Retry-After`), or null.
   *
   * @type {Signal<number | null>}
   * @readonly
   */
  readonly retryAfter: Signal<number | null>;

  /**
   * Property failed
   *
   * @description
   * Whether the last read failed otherwise.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly failed: Signal<boolean>;

  /**
   * Property pending
   *
   * @description
   * The change waiting for Billing, or null.
   *
   * @type {Signal<DetailsAction | null>}
   * @readonly
   */
  readonly pending: Signal<DetailsAction | null>;

  /**
   * Property opening
   *
   * @description
   * The portal flow being opened, or null.
   *
   * @type {Signal<PortalFlow | null>}
   * @readonly
   */
  readonly opening: Signal<PortalFlow | null>;

  /**
   * Property uncertain
   *
   * @description
   * The change of the organization shown whose answer was lost, or null.
   *
   * @type {Signal<DetailsAction | null>}
   * @readonly
   */
  readonly uncertain: Signal<DetailsAction | null>;

  /**
   * Property locked
   *
   * @description
   * Whether no other change may start: one is waiting for Billing or of unknown outcome.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly locked: Signal<boolean>;
  // #endregion

  // #region Methods
  /**
   * Method reload
   *
   * @description
   * Reads the details again; a read only confirms a change of unknown outcome, never sends one.
   */
  reload(): void;

  /**
   * Method changeSeats
   *
   * @description
   * Asks for a number of billed seats, from the version shown.
   *
   * @param {number} quantity - Seats to bill.
   * @returns {Promise<DetailsOutcome>} How the change ended.
   */
  changeSeats(quantity: number): Promise<DetailsOutcome>;

  /**
   * Method cancelSeatChange
   *
   * @description
   * Cancels the seat decrease scheduled for the renewal.
   *
   * @returns {Promise<DetailsOutcome>} How the change ended.
   */
  cancelSeatChange(): Promise<DetailsOutcome>;

  /**
   * Method downgrade
   *
   * @description
   * Schedules the return to the Free plan at the renewal.
   *
   * @returns {Promise<DetailsOutcome>} How the change ended.
   */
  downgrade(): Promise<DetailsOutcome>;

  /**
   * Method keepPlan
   *
   * @description
   * Cancels the scheduled return to the Free plan.
   *
   * @returns {Promise<DetailsOutcome>} How the change ended.
   */
  keepPlan(): Promise<DetailsOutcome>;

  /**
   * Method retryUncertain
   *
   * @description
   * Sends the change of unknown outcome again, with its body, version and key.
   *
   * @returns {Promise<DetailsOutcome>} How it ended; `skipped` when none is kept.
   */
  retryUncertain(): Promise<DetailsOutcome>;

  /**
   * Method openPortal
   *
   * @description
   * Opens the Stripe Billing Portal in the same tab, returning to this page.
   *
   * @param {PortalFlow} flow - Where the portal opens.
   * @returns {Promise<PortalOutcome>} How it ended.
   */
  openPortal(flow: PortalFlow): Promise<PortalOutcome>;
  // #endregion
}

/**
 * Constant SELF_SERVICE_STATUSES
 *
 * @description
 * Statuses of a paid subscription whose seats and plan the owner may change.
 *
 * @type {ReadonlySet<string>}
 */
export const SELF_SERVICE_STATUSES: ReadonlySet<string> = new Set(['active', 'trialing']);

/**
 * Function numberIn
 *
 * @description
 * A whole number member of a problem's details, or null.
 *
 * @param {ApiProblem | null} problem - The problem.
 * @param {string} name - Member name.
 * @returns {number | null} The number.
 */
function numberIn(problem: ApiProblem | null, name: string): number | null {
  const value: unknown = problem?.details?.[name];
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null;
}

/**
 * Function usageOf
 *
 * @description
 * The usage `409 billing.usage-exceeds-plan` reports, or null when its details are incomplete.
 *
 * @param {ApiProblem | null} problem - The problem.
 * @returns {UsageOverPlan | null} The usage.
 */
function usageOf(problem: ApiProblem | null): UsageOverPlan | null {
  const seatsInUse: number | null = numberIn(problem, 'seatsInUse');
  const seatLimit: number | null = numberIn(problem, 'seatLimit');
  const storageBytesUsed: number | null = numberIn(problem, 'storageBytesUsed');
  const storageByteLimit: number | null = numberIn(problem, 'storageByteLimit');
  return seatsInUse === null ||
    seatLimit === null ||
    storageBytesUsed === null ||
    storageByteLimit === null
    ? null
    : { seatsInUse, seatLimit, storageBytesUsed, storageByteLimit };
}

/**
 * Function reached
 *
 * @description
 * Whether details show what a change asked for, so a read confirms a change of unknown outcome.
 *
 * @param {SubscriptionDetails} details - Details read.
 * @param {KeptWrite} write - The change.
 * @returns {boolean} True when the change holds.
 */
function reached(details: SubscriptionDetails, write: KeptWrite): boolean {
  switch (write.action) {
    case 'seats': {
      const quantity: number = write.quantity ?? 0;
      const billed: number = write.billed ?? 0;
      if (quantity > billed) return (details.seats.quantity ?? 0) >= quantity;
      if (quantity < billed) return details.scheduledSeatChange?.requestedQuantity === quantity;
      return details.scheduledSeatChange === null;
    }
    case 'cancel-seats':
      return details.scheduledSeatChange === null;
    case 'downgrade':
      return details.scheduledPlanChange?.plan === 'free';
    case 'keep-plan':
      return details.scheduledPlanChange === null;
  }
}

/**
 * Function createBillingDetailsStore
 *
 * @description
 * Creates the subscription details store.
 *
 * @returns {Type<BillingDetailsStoreInstance>} Injectable store constructor.
 */
function createBillingDetailsStore(): Type<BillingDetailsStoreInstance> {
  return signalStore(
    withState<BillingDetailsState>({
      pending: null,
      opening: null,
      _uncertain: null,
      _applied: null,
    }),
    withProps((store) => {
      const api: BillingApi = inject(BillingApi);
      const workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT);
      return {
        _api: api,
        _workspace: workspace,
        details: resource({
          params: (): string | undefined =>
            workspace.role() === 'owner' ? workspace.organization().id : undefined,
          loader: async ({
            params: organizationId,
            abortSignal,
          }: {
            params: string;
            abortSignal: AbortSignal;
          }): Promise<SubscriptionDetails> => {
            const read: SubscriptionDetails = await api.details(abortSignal);
            // A read Billing served before the last confirmed change committed is older than
            // what that change left: the newer details stay shown.
            const applied: AppliedDetails | null = store._applied();
            return applied !== null &&
              applied.organizationId === organizationId &&
              applied.details.version > read.version
              ? applied.details
              : read;
          },
        }),
      };
    }),
    withComputed((store) => {
      const problem: Signal<ApiProblem | null> = computed((): ApiProblem | null => {
        if (store.details.status() !== 'error') return null;
        const error: Error | undefined = store.details.error();
        return error === undefined ? null : readProblem(error.cause ?? error);
      });
      const unavailable: Signal<boolean> = computed((): boolean => problem()?.status === 503);
      return {
        current: (): SubscriptionDetails | null =>
          store.details.hasValue() ? store.details.value() : null,
        loading: (): boolean => store.details.status() === 'loading',
        unavailable,
        retryAfter: (): number | null => {
          if (!unavailable()) return null;
          const error: Error | undefined = store.details.error();
          return error === undefined ? null : retryAfterSeconds(error.cause ?? error);
        },
        failed: (): boolean => store.details.status() === 'error' && !unavailable(),
        uncertain: (): DetailsAction | null => {
          const kept: KeptWrite | null = store._uncertain();
          return kept !== null && kept.organizationId === store._workspace.organization().id
            ? kept.action
            : null;
        },
      };
    }),
    withComputed((store) => ({
      locked: (): boolean => store.pending() !== null || store.uncertain() !== null,
    })),
    withMethods(
      (
        store,
        destroyRef: DestroyRef = inject(DestroyRef),
        redirect: CheckoutRedirect = inject(CHECKOUT_REDIRECT),
        locationStrategy: LocationStrategy = inject(LocationStrategy),
        subscriptions: InstanceType<typeof SubscriptionStore> | null = inject(SubscriptionStore, {
          optional: true,
        }),
      ) => {
        const workspace: WorkspaceContextPort = store._workspace;
        const api: BillingApi = store._api;
        const boundTo: (organizationId: string) => () => boolean =
          (organizationId: string): (() => boolean) =>
          (): boolean =>
            !destroyRef.destroyed && workspace.organization().id === organizationId;
        // Sends a change and classifies its end. `merge` puts its answer into the details shown.
        const send: (
          write: KeptWrite,
          merge: (shown: SubscriptionDetails) => Promise<SubscriptionDetails | null>,
        ) => Promise<DetailsOutcome> = async (
          write: KeptWrite,
          merge: (shown: SubscriptionDetails) => Promise<SubscriptionDetails | null>,
        ): Promise<DetailsOutcome> => {
          const shown: SubscriptionDetails | null = store.current();
          if (shown === null) return { kind: 'skipped' };
          const stillWanted: () => boolean = boundTo(write.organizationId);
          patchState(store, { pending: write.action });
          try {
            const next: SubscriptionDetails | null = await merge(shown);
            if (!stillWanted()) return { kind: 'dropped' };
            patchState(store, {
              _uncertain: null,
              _applied:
                next === null
                  ? store._applied()
                  : { organizationId: write.organizationId, details: next },
            });
            if (next !== null) store.details.set(next);
            // The answer names the seats or the plan change; the next invoice follows a read.
            store.details.reload();
            // The shell's plan line, Members and Quotas read the shared subscription's limits.
            void subscriptions?.refresh();
            return { kind: 'done' };
          } catch (error: unknown) {
            if (!stillWanted() || isDroppedOrganizationWrite(error)) return { kind: 'dropped' };
            if (isUnknownWriteOutcome(error)) {
              patchState(store, { _uncertain: write });
              store.details.reload();
              return { kind: 'uncertain' };
            }
            // A definite refusal of the kept change ends it: Billing never applied it.
            if (store._uncertain()?.key === write.key) patchState(store, { _uncertain: null });
            const problem: ApiProblem | null = readProblem(error);
            switch (problem?.code) {
              case 'request.version-mismatch':
                store.details.reload();
                return { kind: 'outdated' };
              case 'billing.subscription-change-in-progress':
                store.details.reload();
                return { kind: 'busy' };
              case 'billing.seats-below-usage':
                store.details.reload();
                return { kind: 'below-usage', seatsInUse: numberIn(problem, 'seatsInUse') };
              case 'billing.seats-not-adjustable':
                store.details.reload();
                return { kind: 'not-adjustable' };
              case 'billing.usage-exceeds-plan':
                return { kind: 'usage-exceeds', usage: usageOf(problem) };
              case 'billing.plan-change-unavailable':
                store.details.reload();
                return { kind: 'change-unavailable' };
              case 'rate-limit.exceeded':
                return { kind: 'rate-limited', retryAfter: retryAfterSeconds(error) };
              default:
                return problem?.status === 429
                  ? { kind: 'rate-limited', retryAfter: retryAfterSeconds(error) }
                  : { kind: 'failed' };
            }
          } finally {
            if (!destroyRef.destroyed) patchState(store, { pending: null });
          }
        };
        const merger: (
          write: KeptWrite,
        ) => (shown: SubscriptionDetails) => Promise<SubscriptionDetails | null> =
          (write: KeptWrite) =>
          async (shown: SubscriptionDetails): Promise<SubscriptionDetails | null> => {
            switch (write.action) {
              case 'seats': {
                const change: SeatChange = await api.updateSeats(
                  write.quantity ?? 0,
                  write.version,
                  write.key,
                );
                return {
                  ...shown,
                  version: change.version,
                  seats: change.seats,
                  scheduledSeatChange: change.scheduledSeatChange,
                };
              }
              case 'cancel-seats': {
                const version: number | null = await api.cancelSeatChange(write.version, write.key);
                return version === null ? null : { ...shown, version, scheduledSeatChange: null };
              }
              case 'downgrade': {
                const change: PlanChange = await api.scheduleDowngrade(write.version, write.key);
                return change.version === null
                  ? null
                  : {
                      ...shown,
                      version: change.version,
                      scheduledPlanChange: change.scheduledPlanChange,
                      scheduledSeatChange: null,
                    };
              }
              case 'keep-plan': {
                const change: PlanChange = await api.cancelDowngrade(write.version, write.key);
                return change.version === null
                  ? null
                  : { ...shown, version: change.version, scheduledPlanChange: null };
              }
            }
          };
        const start: (action: DetailsAction, quantity: number | null) => Promise<DetailsOutcome> = (
          action: DetailsAction,
          quantity: number | null,
        ): Promise<DetailsOutcome> => {
          const shown: SubscriptionDetails | null = store.current();
          if (store.locked() || shown === null || workspace.role() !== 'owner') {
            return Promise.resolve({ kind: 'skipped' });
          }
          // Each user action takes a new key; only its repetition sends it again.
          const write: KeptWrite = {
            organizationId: workspace.organization().id,
            action,
            quantity,
            billed: shown.seats.quantity,
            version: shown.version,
            key: crypto.randomUUID(),
          };
          return send(write, merger(write));
        };
        return {
          reload(): void {
            store.details.reload();
          },

          changeSeats(quantity: number): Promise<DetailsOutcome> {
            return start('seats', quantity);
          },

          cancelSeatChange(): Promise<DetailsOutcome> {
            return start('cancel-seats', null);
          },

          downgrade(): Promise<DetailsOutcome> {
            return start('downgrade', null);
          },

          keepPlan(): Promise<DetailsOutcome> {
            return start('keep-plan', null);
          },

          retryUncertain(): Promise<DetailsOutcome> {
            const kept: KeptWrite | null = store._uncertain();
            if (
              kept === null ||
              store.pending() !== null ||
              store.current() === null ||
              kept.organizationId !== workspace.organization().id
            ) {
              return Promise.resolve({ kind: 'skipped' });
            }
            return send(kept, merger(kept));
          },

          async openPortal(flow: PortalFlow): Promise<PortalOutcome> {
            if (store.opening() !== null) return 'skipped';
            const organization: { id: string; slug: string } = workspace.organization();
            const stillWanted: () => boolean = boundTo(organization.id);
            const returnPath: string = locationStrategy.prepareExternalUrl(
              `/${organization.slug}/organization/billing`,
            );
            patchState(store, { opening: flow });
            try {
              const url: string = await api.portal(flow, returnPath);
              if (!stillWanted()) return 'dropped';
              redirect(url);
              return 'redirected';
            } catch (error: unknown) {
              if (!stillWanted() || isDroppedOrganizationWrite(error)) return 'dropped';
              const problem: ApiProblem | null = readProblem(error);
              if (problem?.code === 'billing.customer-missing') return 'no-customer';
              if (problem?.status === 429) return 'rate-limited';
              return 'failed';
            } finally {
              if (!destroyRef.destroyed) patchState(store, { opening: null });
            }
          },

          _settle: signalMethod<SubscriptionDetails | null>(
            (details: SubscriptionDetails | null): void => {
              const kept: KeptWrite | null = store._uncertain();
              if (details === null || kept === null) return;
              if (kept.organizationId !== workspace.organization().id) return;
              if (reached(details, kept)) {
                patchState(store, { _uncertain: null });
                void subscriptions?.refresh();
              }
            },
          ),

          _forget: signalMethod<string>((organizationId: string): void => {
            // A change kept for another organization is never sent again from here.
            if (
              store._uncertain() !== null &&
              store._uncertain()?.organizationId !== organizationId
            ) {
              patchState(store, { _uncertain: null });
            }
          }),
        };
      },
    ),
    withHooks({
      onInit(store): void {
        store._settle(store.current);
        store._forget(computed((): string => store._workspace.organization().id));
      },
    }),
  );
}

/**
 * Constant BillingDetailsStore
 *
 * @description
 * The `Billing` section's subscription details and the owner's changes to them, provided by its
 * page. The details are read for an owner only, keyed by the organization shown; `503` shows as
 * unavailable with Billing's `Retry-After`, another failure as failed, both with `reload()`.
 *
 * Every change sends `If-Match` with the version shown and a new `Idempotency-Key`, and one runs
 * at a time. A change whose answer is lost (`isUnknownWriteOutcome`: no answer, `408`, `5xx`,
 * `409 idempotency.request-in-progress`) is kept with its body, version and key, the details are
 * read again, and no other change may start until it settles: a read showing what it asked for
 * confirms it (reads only confirm, they never send), `retryUncertain()` repeats it so Billing
 * replays its first answer, and a definite refusal of that repetition ends it. A confirmed change
 * merges its answer into the details shown, reads them again and refreshes the shared
 * `SubscriptionStore` of `/:org` (the plan line, Members and Quotas show its limits), as does a
 * read confirming a change of unknown outcome; a read answering an older
 * version than that change left is not shown over it. `412 request.version-mismatch` reads the
 * details again (`outdated`). Each change and the portal are bound to the organization and the
 * page they started on: after a switch, a `412 organization.context-changed` or once the page is
 * gone, they end `dropped` and show nothing.
 *
 * `openPortal()` asks for a Stripe Billing Portal session returning to this page (the localized
 * `/<slug>/organization/billing`) and opens it in the same tab through `CHECKOUT_REDIRECT`.
 *
 * @type {Type<BillingDetailsStoreInstance>}
 */
export const BillingDetailsStore: Type<BillingDetailsStoreInstance> = createBillingDetailsStore();
