/**
 * Function uuidV7
 *
 * @description
 * A UUIDv7 (RFC 9562, section 5.7): the first 48 bits are the Unix time in milliseconds, then the
 * version `7`, 12 random bits, the variant `10` and 62 random bits, written in lowercase hex as
 * `xxxxxxxx-xxxx-7xxx-yxxx-xxxxxxxxxxxx`. It matches the pattern `POST /v1/organizations` requires
 * of its `Idempotency-Key`, whose retry window organization-service reads from those 48 bits.
 *
 * @param {number} [now] - The instant to encode, in milliseconds since the epoch; a whole number
 * from 0 to 2^48 - 1.
 * @param {(bytes: Uint8Array<ArrayBuffer>) => void} [fill] - Fills bytes with cryptographically
 * secure random values.
 * @returns {string} The UUID.
 * @throws {RangeError} When `now` cannot be written on 48 bits.
 */
export function uuidV7(
  now: number = Date.now(),
  fill: (bytes: Uint8Array<ArrayBuffer>) => void = (bytes: Uint8Array<ArrayBuffer>): void => {
    crypto.getRandomValues(bytes);
  },
): string {
  if (!Number.isSafeInteger(now) || now < 0 || now >= 2 ** 48) {
    throw new RangeError('A UUIDv7 encodes a time from 0 to 2^48 - 1 milliseconds.');
  }
  const bytes: Uint8Array<ArrayBuffer> = new Uint8Array(16);
  fill(bytes);
  let time: number = now;
  for (let index: number = 5; index >= 0; index -= 1) {
    bytes[index] = time % 256;
    time = Math.floor(time / 256);
  }
  bytes[6] = 0x70 | (bytes[6] & 0x0f);
  bytes[8] = 0x80 | (bytes[8] & 0x3f);
  const hex: string = Array.from(bytes, (byte: number) => byte.toString(16).padStart(2, '0')).join(
    '',
  );
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
