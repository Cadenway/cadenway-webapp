import { type ApiProblem, readProblem } from '@core/api';

/**
 * Function isUpstreamUnavailable
 *
 * @description
 * Whether a failed read answered `503 upstream.unavailable`: the gateway answers it both while
 * organization-service has a feature switched off (the transfers or the deletion rollout) and
 * while that service is down, so the caller cannot tell the two apart.
 *
 * @param {unknown} error - The failure, or a resource error whose `cause` is the failure.
 * @returns {boolean} Whether it is that answer.
 */
export function isUpstreamUnavailable(error: unknown): boolean {
  const cause: unknown = error instanceof Error && error.cause !== undefined ? error.cause : error;
  const problem: ApiProblem | null = readProblem(cause) ?? readProblem(error);
  return problem?.status === 503 && problem.code === 'upstream.unavailable';
}

/**
 * Function retryWhenUpstreamUnavailable
 *
 * @description
 * Runs a read, and runs it once more at once when it answered `503 upstream.unavailable`, so a
 * passing outage does not reach the person; a second such answer, or any other failure, rejects
 * as the read did.
 *
 * @param {() => Promise<T>} read - The read.
 * @returns {Promise<T>} The read's result.
 * @throws {unknown} The failure of the last attempt.
 */
export async function retryWhenUpstreamUnavailable<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error: unknown) {
    if (!isUpstreamUnavailable(error)) throw error;
    return read();
  }
}
