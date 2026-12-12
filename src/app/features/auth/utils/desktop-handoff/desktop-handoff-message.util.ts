import type { DesktopHandoffFailure } from '../../models/desktop-handoff/desktop-handoff.interface';

/**
 * Function attemptsMessage
 *
 * @description
 * A refusal followed by the failures left, when the gateway gave them.
 *
 * @param {string} plain - The message without the count.
 * @param {string} counted - The message with the count.
 * @param {number | null} attempts - The failures left.
 * @returns {string} The message.
 */
function attemptsMessage(plain: string, counted: string, attempts: number | null): string {
  return attempts === null ? plain : counted;
}

/**
 * Function desktopFailureMessage
 *
 * @description
 * The message the desktop sign-in pages show for a failure: never the gateway's own text.
 *
 * @param {DesktopHandoffFailure} failure - Why no code was handed over.
 * @param {number | null} attempts - Failures left before a lockout, when given.
 * @param {number | null} retryAt - When a lockout ends, in milliseconds since the epoch.
 * @param {number} [now] - The current instant, in milliseconds since the epoch.
 * @returns {string} The localized message.
 */
export function desktopFailureMessage(
  failure: DesktopHandoffFailure,
  attempts: number | null,
  retryAt: number | null,
  now: number = Date.now(),
): string {
  const count: number = attempts ?? 0;
  switch (failure) {
    case 'password-incorrect':
      return attemptsMessage(
        $localize`:@@auth.desktop.failure.password-incorrect:Incorrect password.`,
        $localize`:@@auth.desktop.failure.password-incorrect-attempts:Incorrect password. Attempts left: ${count}:count:.`,
        attempts,
      );
    case 'code-incorrect':
      return attemptsMessage(
        $localize`:@@auth.desktop.failure.code-incorrect:Incorrect or already used code.`,
        $localize`:@@auth.desktop.failure.code-incorrect-attempts:Incorrect or already used code. Attempts left: ${count}:count:.`,
        attempts,
      );
    case 'email-code-incorrect':
      return $localize`:@@auth.desktop.failure.email-code-incorrect:Incorrect or already used email code.`;
    case 'email-code-expired':
      return $localize`:@@auth.desktop.failure.email-code-expired:This email code has expired. Request a new code.`;
    case 'email-code-throttled':
      return $localize`:@@auth.desktop.failure.email-code-throttled:A code was requested recently. Try again in a moment.`;
    case 'email-code-unconfirmed':
      return $localize`:@@auth.desktop.failure.email-code-unconfirmed:A new code may have been sent. Use the latest code you received.`;
    case 'locked': {
      if (retryAt === null || retryAt <= now) {
        return $localize`:@@auth.desktop.failure.locked:Too many attempts. Try again later.`;
      }
      const minutes: number = Math.max(1, Math.ceil((retryAt - now) / 60_000));
      return $localize`:@@auth.desktop.failure.locked-minutes:Too many attempts. Try again in ${minutes}:minutes: min.`;
    }
    case 'approval-expired':
      return $localize`:@@auth.desktop.failure.approval-expired:Your confirmation has expired. Confirm your identity again.`;
    case 'confirm-again':
      return $localize`:@@auth.desktop.failure.confirm-again:Cadenway Desktop could not be opened. Confirm your identity again.`;
    case 'sso-failed':
      return $localize`:@@auth.desktop.failure.sso-failed:The confirmation with your SSO failed. Try again later.`;
    case 'sso-expired':
      return $localize`:@@auth.desktop.failure.sso-expired:The confirmation with your SSO has expired. Start again.`;
    case 'sso-superseded':
      return $localize`:@@auth.desktop.failure.sso-superseded:The confirmation was started in another tab. Start again here to continue.`;
    case 'sso-code-incorrect':
      return attemptsMessage(
        $localize`:@@auth.desktop.failure.sso-code-incorrect:Incorrect or already used code. Confirm again with your SSO.`,
        $localize`:@@auth.desktop.failure.sso-code-incorrect-attempts:Incorrect or already used code. Attempts left: ${count}:count:. Confirm again with your SSO.`,
        attempts,
      );
    case 'storage-unavailable':
      return $localize`:@@auth.desktop.failure.storage-unavailable:This browser cannot keep the sign-in during the SSO confirmation. Allow storage for this site, then try again.`;
    case 'unavailable':
      return $localize`:@@auth.desktop.failure.unavailable:The confirmation could not be sent. Try again in a moment.`;
  }
}
