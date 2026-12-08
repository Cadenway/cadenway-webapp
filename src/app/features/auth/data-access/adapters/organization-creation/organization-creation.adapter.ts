import { type HttpErrorResponse, type HttpHeaders } from '@angular/common/http';
import type { OrganizationCreation } from '@cadenway/api-client';

import { type ApiProblem, readProblem } from '@core/api';

import type {
  CreationAnswer,
  OrganizationCreationBody,
} from '../../../models/organization-creation/organization-creation.interface';

/**
 * Constant KEYED_CREATION_OPERATION
 *
 * @description
 * The name `Idempotency-Key-Support` gives `POST /v1/organizations` (`components/http.yaml`).
 *
 * @type {string}
 */
const KEYED_CREATION_OPERATION: string = 'organization-creation';

/**
 * Function keyedCreationSupported
 *
 * @description
 * Whether `Idempotency-Key-Support` names `organization-creation`: names are compared exactly
 * after trimming spaces, unknown names are ignored, and a header sent several times counts as
 * one list.
 *
 * @param {HttpHeaders} headers - The headers of a `GET /v1/me` answer.
 * @returns {boolean} True when the operation is listed.
 */
export function keyedCreationSupported(headers: HttpHeaders): boolean {
  return (headers.getAll('Idempotency-Key-Support') ?? [])
    .flatMap((value: string) => value.split(','))
    .some((name: string) => name.trim() === KEYED_CREATION_OPERATION);
}

/**
 * Function retryAfterSeconds
 *
 * @description
 * Reads `Retry-After` as the whole seconds the contract sends; any other form reads as absent.
 *
 * @param {string | null} value - The header value.
 * @returns {number | null} The seconds, or null.
 */
export function retryAfterSeconds(value: string | null): number | null {
  const text: string | undefined = value?.trim();
  if (text === undefined || !/^\d{1,9}$/u.test(text)) return null;
  return Number.parseInt(text, 10);
}

/**
 * Function creationRequest
 *
 * @description
 * The request body of `createOrganization` for a stored body, without `inviteEmails` when absent.
 *
 * @param {OrganizationCreationBody} body - The body as first sent.
 * @returns {OrganizationCreation} The request body.
 */
export function creationRequest(body: OrganizationCreationBody): OrganizationCreation {
  return {
    name: body.name,
    teamSize: body.teamSize,
    primaryUse: body.primaryUse,
    ...(body.inviteEmails === undefined ? {} : { inviteEmails: [...body.inviteEmails] }),
  };
}

/**
 * Function creationRefusal
 *
 * @description
 * A creation's HTTP failure with its status, code, `Idempotency-Key-Status` and `Retry-After`,
 * or `no-answer` for a network failure (status 0), which carries none.
 *
 * @param {HttpErrorResponse} error - The failure.
 * @returns {CreationAnswer} The answer.
 */
export function creationRefusal(error: HttpErrorResponse): CreationAnswer {
  const problem: ApiProblem | null = readProblem(error);
  if (problem === null || problem.status === 0) return { kind: 'no-answer' };
  return {
    kind: 'refused',
    problem: { status: problem.status, code: problem.code, remainingAttempts: null },
    keyStatus: error.headers.get('Idempotency-Key-Status'),
    retryAfterSeconds: retryAfterSeconds(error.headers.get('Retry-After')),
  };
}
