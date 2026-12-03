import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it, type Mock, vi } from 'vitest';

import { isUpstreamUnavailable, retryWhenUpstreamUnavailable } from './upstream-unavailable.util';

/**
 * Function problem
 *
 * @description
 * A problem answer of the gateway.
 *
 * @param {number} status - HTTP status.
 * @param {string} code - Problem code.
 * @returns {HttpErrorResponse} The error.
 */
function problem(status: number, code: string): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: { code } });
}

describe('isUpstreamUnavailable', () => {
  it('recognizes a 503 upstream.unavailable, also as the cause of a resource error', () => {
    expect(isUpstreamUnavailable(problem(503, 'upstream.unavailable'))).toBe(true);
    expect(
      isUpstreamUnavailable(new Error('failed', { cause: problem(503, 'upstream.unavailable') })),
    ).toBe(true);
    expect(isUpstreamUnavailable(problem(503, 'upstream.timeout'))).toBe(false);
    expect(isUpstreamUnavailable(problem(500, 'upstream.unavailable'))).toBe(false);
    expect(isUpstreamUnavailable(new HttpErrorResponse({ status: 0 }))).toBe(false);
  });
});

describe('retryWhenUpstreamUnavailable', () => {
  it('reads once more after a 503 upstream.unavailable and returns that answer', async () => {
    const read: Mock<() => Promise<string>> = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(problem(503, 'upstream.unavailable'))
      .mockResolvedValueOnce('listed');

    await expect(retryWhenUpstreamUnavailable(read)).resolves.toBe('listed');
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('rejects after a second 503 upstream.unavailable, and at once on another failure', async () => {
    const twice: Mock<() => Promise<string>> = vi
      .fn<() => Promise<string>>()
      .mockRejectedValue(problem(503, 'upstream.unavailable'));
    await expect(retryWhenUpstreamUnavailable(twice)).rejects.toBeInstanceOf(HttpErrorResponse);
    expect(twice).toHaveBeenCalledTimes(2);

    const other: Mock<() => Promise<string>> = vi
      .fn<() => Promise<string>>()
      .mockRejectedValue(new HttpErrorResponse({ status: 500 }));
    await expect(retryWhenUpstreamUnavailable(other)).rejects.toBeInstanceOf(HttpErrorResponse);
    expect(other).toHaveBeenCalledTimes(1);
  });
});
