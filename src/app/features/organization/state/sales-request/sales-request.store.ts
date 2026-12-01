import { DestroyRef, inject, type Signal, type Type } from '@angular/core';
import {
  patchState,
  signalStore,
  withComputed,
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
  retryAfterSeconds,
} from '../../data-access/services/billing-api/billing-api.service';
import type { SalesRequest } from '../../models/subscription-details/subscription-details.interface';

/**
 * Type SalesRequestField
 *
 * @description
 * A field of the sales request a refusal names.
 *
 * @type {'teamSize' | 'contactEmail' | 'message'}
 */
export type SalesRequestField = 'teamSize' | 'contactEmail' | 'message';

/**
 * Type SalesRequestOutcome
 *
 * @description
 * How a sales request ended: `sent` (recorded, or the open request of the last 7 days);
 * `uncertain` when the answer was lost (the request is kept to be sent again); `locked` when
 * another request was asked while one of unknown outcome is kept; `email-required` when no address
 * can be answered; `invalid` with the fields `400 request.invalid` names; `rate-limited` with the
 * seconds to wait; `failed`; `dropped` once the organization or the page changed; `skipped` while
 * a request is sent or when none is kept to send again.
 *
 * @type {{ kind: 'sent' | 'uncertain' | 'locked' | 'email-required' | 'failed' | 'dropped' | 'skipped' } | { kind: 'invalid'; fields: readonly SalesRequestField[] } | { kind: 'rate-limited'; retryAfter: number | null }}
 */
export type SalesRequestOutcome =
  | {
      kind: 'sent' | 'uncertain' | 'locked' | 'email-required' | 'failed' | 'dropped' | 'skipped';
    }
  | { kind: 'invalid'; fields: readonly SalesRequestField[] }
  | { kind: 'rate-limited'; retryAfter: number | null };

/**
 * Interface KeptRequest
 *
 * @description
 * A request whose answer was lost, kept with its key until it is settled or discarded.
 */
interface KeptRequest {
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
   * Property request
   *
   * @description
   * The request as sent.
   *
   * @type {SalesRequest}
   * @readonly
   */
  readonly request: SalesRequest;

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
 * Interface SalesRequestState
 *
 * @description
 * The request under way and the one of unknown outcome.
 */
interface SalesRequestState {
  // #region Properties
  /**
   * Property sending
   *
   * @description
   * Whether a request waits for Billing.
   *
   * @type {boolean}
   * @readonly
   */
  readonly sending: boolean;

  /**
   * Property _kept
   *
   * @description
   * The request whose answer was lost, or null.
   *
   * @type {KeptRequest | null}
   * @readonly
   */
  readonly _kept: KeptRequest | null;
  // #endregion
}

/**
 * Interface SalesRequestStoreInstance
 *
 * @description
 * The owner's request to the sales team about the Enterprise plan.
 */
export interface SalesRequestStoreInstance {
  // #region Properties
  /**
   * Property sending
   *
   * @description
   * Whether a request waits for Billing.
   *
   * @type {Signal<boolean>}
   * @readonly
   */
  readonly sending: Signal<boolean>;

  /**
   * Property kept
   *
   * @description
   * The request of the organization shown whose answer was lost, or null. While it is kept, only
   * the same request is sent (`retry()`), until `discard()`.
   *
   * @type {Signal<SalesRequest | null>}
   * @readonly
   */
  readonly kept: Signal<SalesRequest | null>;
  // #endregion

  // #region Methods
  /**
   * Method submit
   *
   * @description
   * Sends a new request to the sales team; refused (`locked`) while a request of unknown outcome
   * is kept, unless it is that same request.
   *
   * @param {SalesRequest} request - What the owner filled.
   * @returns {Promise<SalesRequestOutcome>} How it ended.
   */
  submit(request: SalesRequest): Promise<SalesRequestOutcome>;

  /**
   * Method retry
   *
   * @description
   * Sends the kept request again with its body and key.
   *
   * @returns {Promise<SalesRequestOutcome>} How it ended; `skipped` when none is kept.
   */
  retry(): Promise<SalesRequestOutcome>;

  /**
   * Method discard
   *
   * @description
   * Gives up the kept request on the owner's explicit choice, so the next one takes a new key.
   */
  discard(): void;
  // #endregion
}

/**
 * Constant FIELDS
 *
 * @description
 * Members of the body a `400 request.invalid` issue may name, as form fields.
 *
 * @type {ReadonlySet<string>}
 */
const FIELDS: ReadonlySet<string> = new Set<string>(['teamSize', 'contactEmail', 'message']);

/**
 * Function refusedFields
 *
 * @description
 * The fields the issues of a `400 request.invalid` name, each once, in their order; issues on
 * other members or on the body itself are left out.
 *
 * @param {ApiProblem | null} problem - The problem.
 * @returns {SalesRequestField[]} The fields.
 */
function refusedFields(problem: ApiProblem | null): SalesRequestField[] {
  const issues: unknown = problem?.details?.['issues'];
  if (!Array.isArray(issues)) return [];
  const fields: SalesRequestField[] = [];
  for (const issue of issues as unknown[]) {
    const path: unknown =
      typeof issue === 'object' && issue !== null
        ? (issue as Record<string, unknown>)['path']
        : undefined;
    const field: string | undefined =
      typeof path === 'string' ? path.replace(/^[/$.]+/u, '').split(/[./]/u)[0] : undefined;
    if (field !== undefined && FIELDS.has(field) && !fields.includes(field as SalesRequestField)) {
      fields.push(field as SalesRequestField);
    }
  }
  return fields;
}

/**
 * Function sameRequest
 *
 * @description
 * Whether two requests send an equivalent body (the same trimmed members).
 *
 * @param {SalesRequest} first - A request.
 * @param {SalesRequest} second - Another request.
 * @returns {boolean} True for an equivalent body.
 */
function sameRequest(first: SalesRequest, second: SalesRequest): boolean {
  return (
    first.teamSize === second.teamSize &&
    first.contactEmail.trim() === second.contactEmail.trim() &&
    first.message.trim() === second.message.trim()
  );
}

/**
 * Function createSalesRequestStore
 *
 * @description
 * Creates the sales request store.
 *
 * @returns {Type<SalesRequestStoreInstance>} Injectable store constructor.
 */
function createSalesRequestStore(): Type<SalesRequestStoreInstance> {
  return signalStore(
    withState<SalesRequestState>({ sending: false, _kept: null }),
    withProps(() => ({ _workspace: inject(WORKSPACE_CONTEXT) })),
    withComputed((store) => ({
      kept: (): SalesRequest | null => {
        const kept: KeptRequest | null = store._kept();
        return kept !== null && kept.organizationId === store._workspace.organization().id
          ? kept.request
          : null;
      },
    })),
    withMethods(
      (
        store,
        api: BillingApi = inject(BillingApi),
        destroyRef: DestroyRef = inject(DestroyRef),
      ) => {
        const workspace: WorkspaceContextPort = store._workspace;
        const send: (request: SalesRequest, key: string) => Promise<SalesRequestOutcome> = async (
          request: SalesRequest,
          key: string,
        ): Promise<SalesRequestOutcome> => {
          const organizationId: string = workspace.organization().id;
          const stillWanted: () => boolean = (): boolean =>
            !destroyRef.destroyed && workspace.organization().id === organizationId;
          patchState(store, { sending: true });
          try {
            await api.salesRequest(request, key);
            if (!stillWanted()) return { kind: 'dropped' };
            patchState(store, { _kept: null });
            return { kind: 'sent' };
          } catch (error: unknown) {
            if (!stillWanted() || isDroppedOrganizationWrite(error)) return { kind: 'dropped' };
            if (isUnknownWriteOutcome(error)) {
              patchState(store, { _kept: { organizationId, request, key } });
              return { kind: 'uncertain' };
            }
            // A definite refusal of the kept request ends it: Billing recorded nothing for it.
            if (store._kept()?.key === key) patchState(store, { _kept: null });
            const problem: ApiProblem | null = readProblem(error);
            if (problem?.code === 'billing.contact-email-required') {
              return { kind: 'email-required' };
            }
            if (problem?.status === 400) {
              const fields: SalesRequestField[] = refusedFields(problem);
              if (fields.length > 0) return { kind: 'invalid', fields };
            }
            if (problem?.status === 429) {
              return { kind: 'rate-limited', retryAfter: retryAfterSeconds(error) };
            }
            return { kind: 'failed' };
          } finally {
            if (!destroyRef.destroyed) patchState(store, { sending: false });
          }
        };
        return {
          submit(request: SalesRequest): Promise<SalesRequestOutcome> {
            if (store.sending()) return Promise.resolve({ kind: 'skipped' });
            const kept: KeptRequest | null = store._kept();
            if (kept !== null && kept.organizationId === workspace.organization().id) {
              // A request of unknown outcome is never replaced silently by another key.
              return sameRequest(kept.request, request)
                ? send(kept.request, kept.key)
                : Promise.resolve({ kind: 'locked' });
            }
            return send(request, crypto.randomUUID());
          },

          retry(): Promise<SalesRequestOutcome> {
            const kept: KeptRequest | null = store._kept();
            if (store.sending() || kept?.organizationId !== workspace.organization().id) {
              return Promise.resolve({ kind: 'skipped' });
            }
            return send(kept.request, kept.key);
          },

          discard(): void {
            if (!store.sending()) patchState(store, { _kept: null });
          },
        };
      },
    ),
  );
}

/**
 * Constant SalesRequestStore
 *
 * @description
 * The `Billing` section's request to the sales team (`Contact the sales team` on the Enterprise
 * card), provided by its page. Each new request takes a new `Idempotency-Key`. After a lost answer
 * (`isUnknownWriteOutcome`) the request is kept with its key: `retry()` (or the same request)
 * sends it again so Billing replays the first answer, another request is refused (`locked`) until
 * the owner discards the kept one explicitly (`discard()`), and a definite refusal of the kept key
 * ends it. A request is bound to the organization and the page it started on: after a switch, a
 * `412 organization.context-changed` or once the page is gone, it ends `dropped`.
 *
 * @type {Type<SalesRequestStoreInstance>}
 */
export const SalesRequestStore: Type<SalesRequestStoreInstance> = createSalesRequestStore();
