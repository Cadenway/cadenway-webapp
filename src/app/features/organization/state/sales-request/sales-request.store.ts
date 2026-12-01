import { DestroyRef, inject, type Signal, type Type } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';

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
 * `uncertain` when the answer was lost (sending the same request again is safe); `email-required`
 * when no address can be answered; `invalid` with the fields `400 request.invalid` names;
 * `rate-limited` with the seconds to wait; `failed`; `dropped` once the organization or the page
 * changed; `skipped` while a request is sent.
 *
 * @type {{ kind: 'sent' | 'uncertain' | 'email-required' | 'failed' | 'dropped' | 'skipped' } | { kind: 'invalid'; fields: readonly SalesRequestField[] } | { kind: 'rate-limited'; retryAfter: number | null }}
 */
export type SalesRequestOutcome =
  | { kind: 'sent' | 'uncertain' | 'email-required' | 'failed' | 'dropped' | 'skipped' }
  | { kind: 'invalid'; fields: readonly SalesRequestField[] }
  | { kind: 'rate-limited'; retryAfter: number | null };

/**
 * Interface KeptRequest
 *
 * @description
 * A request whose answer was lost: the same body for the same organization sends its key again.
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
   * Property body
   *
   * @description
   * The body sent, serialized, to compare an equivalent request.
   *
   * @type {string}
   * @readonly
   */
  readonly body: string;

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
  // #endregion

  // #region Methods
  /**
   * Method submit
   *
   * @description
   * Sends a request to the sales team.
   *
   * @param {SalesRequest} request - What the owner filled.
   * @returns {Promise<SalesRequestOutcome>} How it ended.
   */
  submit(request: SalesRequest): Promise<SalesRequestOutcome>;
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
    withMethods(
      (
        store,
        api: BillingApi = inject(BillingApi),
        workspace: WorkspaceContextPort = inject(WORKSPACE_CONTEXT),
        destroyRef: DestroyRef = inject(DestroyRef),
      ) => ({
        async submit(request: SalesRequest): Promise<SalesRequestOutcome> {
          if (store.sending()) return { kind: 'skipped' };
          const organizationId: string = workspace.organization().id;
          const stillWanted: () => boolean = (): boolean =>
            !destroyRef.destroyed && workspace.organization().id === organizationId;
          const body: string = JSON.stringify([
            request.teamSize,
            request.contactEmail.trim(),
            request.message.trim(),
          ]);
          const kept: KeptRequest | null = store._kept();
          // An equivalent request after a lost answer replays it; another one takes a new key.
          const key: string =
            kept !== null && kept.organizationId === organizationId && kept.body === body
              ? kept.key
              : crypto.randomUUID();
          patchState(store, { sending: true });
          try {
            await api.salesRequest(request, key);
            if (!stillWanted()) return { kind: 'dropped' };
            patchState(store, { _kept: null });
            return { kind: 'sent' };
          } catch (error: unknown) {
            if (!stillWanted() || isDroppedOrganizationWrite(error)) return { kind: 'dropped' };
            if (isUnknownWriteOutcome(error)) {
              patchState(store, { _kept: { organizationId, body, key } });
              return { kind: 'uncertain' };
            }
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
        },
      }),
    ),
  );
}

/**
 * Constant SalesRequestStore
 *
 * @description
 * The `Billing` section's request to the sales team (`Contact sales` on the Enterprise card),
 * provided by its page. Each request takes a new `Idempotency-Key`; after a lost answer
 * (`isUnknownWriteOutcome`) the key is kept, and the same body for the same organization sends it
 * again, so Billing replays the first answer instead of recording a second request. A definite
 * refusal of that key drops it. A request is bound to the organization and the page it started
 * on: after a switch, a `412 organization.context-changed` or once the page is gone, it ends
 * `dropped`.
 *
 * @type {Type<SalesRequestStoreInstance>}
 */
export const SalesRequestStore: Type<SalesRequestStoreInstance> = createSalesRequestStore();
