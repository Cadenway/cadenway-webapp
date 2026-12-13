# Account

## Purpose

The account settings and their 5 sections, their settings navigation (the `My account` group of
the account settings and the `Profile and security` link of the organization settings), the
reauthentication every guarded operation of the settings goes through, and the account menu of
the application shell: the rail's account button with the person's presence, the status message
and its dialog, the `Status` and `Theme` submenus, the links to the account sections and
`Sign out`. It owns the person's own presence port (`PRESENCE`), status message
(`StatusMessageStore`) and account preferences (`AccountPreferencesStore`, published as
`ACCOUNT_PREFERENCES`), and the label that draws a colleague's status message; which colleagues'
messages are read and shown belongs to Organization, and applying a preference belongs to the
screen that formats dates, starts weeks, sets a list's density or animates. Sign-out itself belongs to Auth; the realtime connection belongs to
`core`; the settings shell and its back link belong to the layout and Workspace.

## Routes

Workspace mounts `ACCOUNT_ROUTES` below `/:org/account`, inside the settings shell. A componentless
parent provides the English texts of `cw-password-strength` and `cw-input-otp` to the sections.
The reauthentication, e-mail change and authenticator setup dialogs use full-width OTP slots.

| Path                                  | Page (`ui/pages/…`)                                     | Title                      | Guards                               |
| ------------------------------------- | ------------------------------------------------------- | -------------------------- | ------------------------------------ |
| `''`                                  | redirects to `profile`                                  |                            |                                      |
| `profile`                             | `profile-page` (`ProfilePage`)                          | `Profile`                  | `canDeactivate: unsavedChangesGuard` |
| `security`                            | `security-page` (`SecurityPage`)                        | `Security and sign-in`     | `canDeactivate: unsavedChangesGuard` |
| `security/sign-in-providers/continue` | `sign-in-provider-link-page` (`SignInProviderLinkPage`) | `Linking a provider`       |                                      |
| `reauthentication/continue`           | `sso-reauthentication-page` (`SsoReauthenticationPage`) | `Confirming your identity` |                                      |
| `notifications`                       | `notifications-page` (`NotificationsPage`)              | `Notifications`            |                                      |
| `preferences`                         | `preferences-page` (`PreferencesPage`)                  | `Preferences`              |                                      |
| `api-tokens`                          | `api-tokens-page` (`ApiTokensPage`)                     | `API tokens`               | `canDeactivate: unsavedChangesGuard` |
| `**`                                  | Errors' `ERRORS_ROUTES` (404 in the shell)              |                            |                                      |

- Each page is a stub (WP0 of steps 7 and 8) showing the mockup's section title in the account
  column (`max-w-3xl`); packages A1 to A5 replace them. The stubs read no data, so they have no
  loading, error or empty state yet.
- `notifications` is built (package A3): `NotificationsPage` reads the preferences through its
  page-scoped `NotificationPreferencesStore`, a view over the session-scoped
  `NotificationPreferencesSync`, shows the section skeleton while they load, and its failed read
  reaches the error boundary below.
- A failed primary read of a section renders the default error boundary in the shell, titled
  `Could not load this section` by the mounting route's `data`.
- `profile` (package A1) replaces its stub: the page provides `ProfileStore` and reads the
  account of the session, with the section skeleton while loading and the route's error boundary
  for a failed read.
- `api-tokens` (package A5) replaces its stub: the page provides `ApiTokensStore` and reads the
  person's tokens of the current organization, with the section skeleton while loading, the
  route's error boundary for a failed read and `No active token` for an empty list.
- `preferences` (package A4) replaces its stub: the page reads the account's language through
  the root-scoped `AccountLanguageSync`, with the section skeleton while loading and the route's
  error boundary for a failed read.

- `security` (package A2) replaces its stub: `SecurityPage` provides `SecurityStore`, reads the
  account, its two-step verification and its sessions at once, shows the section skeleton while
  loading and lets a failed read reach the error boundary. `unsavedChangesGuard` waits for a
  write on its way and keeps backup codes shown once.
- `security/sign-in-providers/continue` is the return from a provider after `Link` (see
  Sign-in providers). The gateway redirects the browser to the slug-less
  `/account/security/sign-in-providers/continue` (`auth.yaml`, `FederatedSignInContinuation`),
  which Workspace sends to this path in the session's organization. The componentless parent
  provides `SignInProviderLinkOutcome`, which this page and `SecurityPage` share.
- `reauthentication/continue` is the return from the company SSO after a confirmation of identity
  (see Reauthentication at the company SSO). The gateway redirects the provider's window to the
  fixed, slug-less `/auth/reauthentication/continue` (`auth.yaml`, "Re-authentication through the
  company SSO"), which Workspace sends to this path in the session's organization.

## Public entry points

| Entry point                          | Consumers                  |
| ------------------------------------ | -------------------------- |
| `account.routes`                     | workspace                  |
| `providers`                          | workspace                  |
| `ports/presence`                     | inbox                      |
| `reauthentication`                   | organization               |
| `ui/components/status-message-label` | organization, spaces       |
| `ports/account-preferences`          | organization, spaces, task |

- `providers` publishes `withUserMenu()` (the `railFooter` contribution, order 20),
  `providePresence()`, which provides `PRESENCE` on the `/:org` route, `provideStatusMessage()`,
  which provides `StatusMessageStore` on the same route, after the workspace context, and for the
  settings
  shell routes `withAccountSettingsNavigation()` (`settingsNavigation`, order 10, the account
  settings), `withAccountSettingsLink()` (`settingsNavigation`, order 20, the organization
  settings), `provideReauthentication()` and `withReauthenticationDialog()` (`overlays`, order 30).
- `reauthentication` publishes `ReauthenticationService` and `ReauthenticationCancelledError`.
  `run(operation)` calls a guarded operation; when it rejects with
  `403 auth.reauthentication-required`, the dialog asks for the proof in `details.methods`.
  An email challenge requests a code at the address Identity has verified. The combined challenge
  requires both that code and the authenticator code. Unknown methods are ignored.
  `AuthService.reauthenticate` opens the 10-minute window, and the operation runs once
  more, whose result or rejection `run` returns. Closing the dialog rejects with
  `ReauthenticationCancelledError`, which the caller shows nothing for. The service is provided by
  `provideReauthentication()` on the settings route, so the pages below it and the dialog share it.

- `ui/components/status-message-label` publishes `StatusMessageLabel`, which draws a colleague's
  status message from its contract pictogram and text (see Status message).
- `providers` also publishes `provideAccountPreferences()`, which provides
  `AccountPreferencesStore` and `ACCOUNT_PREFERENCES` on the `/:org` route, after
  `provideStatusMessage()`, and creates the store with the route's injector (an environment
  initializer), so the preferences are read and the single-key shortcuts applied when the
  workspace starts, without the Preferences page. The store reads nothing until the workspace
  resolver commits the person.
- `ports/account-preferences` publishes `ACCOUNT_PREFERENCES` (`AccountPreferencesPort`:
  `preferences`, a signal of the five preferences, the contract's defaults while unknown or not
  served, and `supported`), their types, and the helpers its consumers apply them with. The
  token's own factory answers the defaults, not supported, outside `/:org`. While `supported`
  is false every helper keeps the screen's own presentation, so an older server changes
  nothing:
  - `AccountDatePipe` (`cwAccountDate: '<own pattern>'`), `injectAccountDatePattern(fallback)` and
    `ACCOUNT_DATE_PATTERNS` write dates as `numeric` (`dd/MM/y`, `08/11/2026`), `abbreviated`
    (`d MMM y`, `8 Nov 2026`, `8 nov. 2026` in French) or `iso` (`y-MM-dd`).
  - `injectCalendarFirstDay()` gives the calendars' first day, as `Date.getDay()` numbers it:
    Sunday (0), Monday (1) or Saturday (6), which the bricks (`cw-calendar`, `cw-calendar-view`,
    `cw-date-picker`) take in `weekStartsOn` since `@cadenway/ui` 0.16.0. The mockup's
    `Week start` select has no hint line, so the page does not mention it.
  - `injectListDensity()` gives the List view's and the cards' density.
  - The single-key shortcuts and reduced motion are applied by the store itself, through Core's
    `ShortcutsService` and `MotionService`.
- `ports/presence` publishes `PRESENCE` (`PresencePort`: `ownStatus`, `setPresence`) and
  `PresenceStatus` (re-exported from `@core/realtime`), the subset of `RealtimeConnection` the
  shell needs.

### Reauthentication at the company SSO

- An account that signs in only through its company SSO answers `sso`, or
  `sso-and-authenticator-app` with two-step verification, in `details.methods`. The dialog then
  shows no field but `Continue with SSO`. The person confirms in a window of its own
  (`SsoReauthenticationWindows`), so the page whose action waits never unloads: the operation, its
  arguments and the drafts it sends stay in memory, and `run` repeats it once, as for any proof.
- The click opens the window at once on `about:blank` (opened later, after an answer, the browser
  would block it), remembers the locale (the return address has no locale segment), then calls
  `startSsoReauthentication` and sends the window to `authorizationUrl`. A blocked window keeps the
  dialog open asking to allow pop-ups, ready to try again.
- While it waits, the dialog says to finish in the SSO window. It never reads whether the window
  looks closed: identity providers that send `Cross-Origin-Opener-Policy` (Microsoft, Google, many
  SAML providers) sever the reference, which then reads as closed while the person signs in. The
  wait ends only with the return of its attempt, `Cancel` (which closes the window if the
  reference still works), another attempt (see below) or the 10-minute flow lifetime, which brings back `Continue with SSO` as expired. `Open the
window again` is an explicit new attempt in a new window; the dialog says the earlier window will
  then no longer work.
- Starts are serialized across tabs under Auth's exclusive `withSessionLock` (bounded to 20 s; the
  start request goes through `underLock`). An attempt is announced and its start sent only once
  the lock is granted, which every earlier start, of any tab, held until it settled: two tabs
  starting within the same moment can no longer have their starts reach the gateway in another
  order than their announcements, where the late one would replace the flow and binding cookie of
  the attempt every tab takes for the latest.
- A start the lock's bound cut short can still be applied later at the gateway. So each start
  sends an `attemptSequence`, taken under the lock: the current time in milliseconds, raised above
  the last value this browser sent (the `cw_sso_reauth_sequence` cookie, `Max-Age=900`, kept after
  the attempt ends) if the clock went back. identity-service refuses a start lower than a flow of
  the session it still keeps with `409 auth.sso-reauthentication-superseded`, without replacing
  that newer flow; a dialog whose own start gets that refusal reads it as `superseded`.
- Each attempt has a random id (`crypto.randomUUID`). Just before its start, it writes the id to
  the `cw_sso_reauth_attempt` cookie (`Path=/`, `Max-Age=600`, `SameSite=Lax`, `Secure` over
  HTTPS) and announces `{ type: 'sso-reauthentication-started', attempt }` on the same-origin
  `BroadcastChannel` `cadenway-sso-reauthentication`. The gateway lets only the latest start
  finish (each start replaces its flow), so the cookie always names the only attempt that can.
  A dialog that hears another attempt start, in another tab or after its own `Open the window
again`, steps aside (`superseded`): it says the confirmation was started in another window,
  closes its window if the reference still works, stays cancellable, never finishes and offers
  `Continue with SSO` to start again here. The cookie is cleared when the attempt ends (finish,
  `Cancel`, expiry, refusal), only while it still names that attempt. A start that answers after
  its attempt was superseded, retried or cancelled is dropped, failure and `401` included.
  The server, not the cookie, stops a superseded window: Identity replaces the session's flow on
  each start, so the earlier flow's RelayState and receipt stop working and the gateway refuses
  that window's SAML callback without redirecting it to the continuation page.
- A cookie rather than storage, because the return must reach the right attempt without relying
  on the window: `sessionStorage` is per tab and lost when a provider's
  `Cross-Origin-Opener-Policy` moves the window to a new browsing context, `localStorage` may be
  unavailable, and the window reference is severed. A cookie survives that switch and is shared by
  every tab of the origin. It is no secret: the finish is checked against the HttpOnly receipt.
  `SameSite=Lax` rather than `Strict` keeps it readable however the continuation page was reached;
  it is never needed in a request.
- In the window, `SsoReauthenticationPage` reads the cookie, posts
  `{ type: 'sso-reauthentication-returned', attempt }` on the channel and closes the window when
  the browser lets it; otherwise it says the window can be closed and links to `Security and
sign-in`. It never finishes and uses no storage. Without the cookie (cookies blocked, expired) it
  posts nothing, and the waiting dialog ends with the expiry or `Cancel`. A dialog takes a return
  of this origin only for its own attempt and only while it waits. A direct visit to the page
  while an attempt waits posts that attempt's return although no provider callback happened; the
  finish then tells (see below).
- The opener then calls `finishSsoReauthentication`, which redeems the HttpOnly continuation
  cookie the gateway set in the window: at once for `sso`; for `sso-and-authenticator-app` the
  dialog first asks for the authenticator code. The attempt (cookie, channel, window, expiry)
  stays open until the finish answers. Success closes the dialog and repeats the waiting
  operations. Without the continuation cookie the gateway answers
  `422 auth.sso-reauthentication-expired` before calling identity-service and leaves the flow and
  its binding cookie alone, and a receipt the callback set is valid for two minutes; so that
  refusal within two minutes of the return, while the flow's 10 minutes last, means no callback
  came with the return (a direct visit), or the receipt expired while this page or the
  continuation page was suspended for more than two minutes. The dialog keeps waiting for the real
  return but shows the expiry with `Open the window again` at once, since in the second case no
  return will come; a later return clears it and finishes. It finishes again at once, with the
  same code, if a return was heard during the finish or while the code was asked (that code never
  reached identity-service). This needs no marker in the gateway's redirect: nothing
  the page itself can observe survives the provider's round trip (the opener and `window.name` are
  severed or reset, the callback sends no referrer), and the finish already is the gateway's
  answer. For `sso-and-authenticator-app` such a return still asks for the code first, since a
  finish without it would spend a real receipt. A finish that answers once its attempt is no
  longer current (superseded, cancelled, replaced) is dropped, success included, so it never
  closes a newer window nor settles a newer confirmation. Otherwise the gateway spent the receipt, so a
  refusal brings back `Continue
with SSO` with its reason by problem `code`: `auth.sso-reauthentication-expired`,
  `auth.reauthentication-required` for the same method and `auth.two-step-not-enabled` say that it
  expired, `auth.sso-reauthentication-failed` that the SSO did not confirm (also for a refused
  start), `auth.two-step-code-invalid` a wrong code with the attempts left, `auth.two-step-locked`
  the lockout, anything else that the service is unavailable. A new method from Identity replaces
  the challenge and a `401` opens sign-in.

## Dependencies

- `@cadenway/api-client`: `AuthService.reauthenticate` through `data-access/`.
- API tokens: Organization's `ui/components/api-usage-strip` (`ApiUsageStrip`) for the API usage
  strip.
- `@cadenway/api-client`: `NotificationPreferencesService.getNotificationPreferences` and
  `updateNotificationPreferences`, each after `AuthService.getCurrentUser` under Auth's
  `withSessionLock` (`notifications`), through `data-access/`; `@cadenway/ui` `card`,
  `checkbox`, `radio-group`, `skeleton`, `switch` and `table` for that section.
- Status message: `@cadenway/api-client` `AuthService` (`getStatusMessage`, `setStatusMessage`,
  `clearStatusMessage`), each after `getCurrentUser` under Auth's `withSessionLock`, through
  `data-access/`, with the `CurrentStatusMessage`, `StatusMessage` and `StatusMessageInput` types
  `@cadenway/api-client` exports since 1.8.0; `@core/realtime`'s `ownStatusMessageChanges` and
  `reconnected`. `@cadenway/ui` `alert`,
  `dialog`, `icon-picker` (the message's pictogram, its English texts through
  `provideCwIconPickerLabels`), `input-group` and `toggle-group`.
- Auth's `.` entry (`SignOut`, `withSessionLock`, `underLock`, `WriteOutcomeUnknownError`), Workspace's `ports/workspace-context`, Errors' `errors.routes`,
  `@core/api` (problem reader), `@core/realtime`, `@core/theme`, `@shared/unsaved-changes`.
- `@cadenway/ui` (`app-rail`, `avatar`, `button`, `dialog`, `input`, `input-otp`, `menu`,
  `password-strength`, `toast`) and `@cadenway/icons`.
- API tokens: `@cadenway/api-client` `ApiTokensService` (`listApiTokens`, `createApiToken`,
  `revokeApiToken`) through `data-access/`, and `@cadenway/ui` `alert-dialog`, `badge`,
  `checkbox`, `empty`, `field`, `input-group`, `select`, `skeleton` and `table`.
- Preferences: `@cadenway/api-client` `AuthService.getCurrentUser` and `updateCurrentUser`
  (`language`, and one of `dateFormat`, `weekStart`, `listDensity`, `reducedMotion`,
  `singleKeyShortcuts` per change) under Auth's `withSessionLock`, through `data-access/`;
  `@core/locale` (`LocaleService`); `@core/shortcuts` (`ShortcutsService`); `@core/desktop`
  (`DESKTOP_BRIDGE`, `DesktopPreferencesStore`) for the `Desktop app` card; `@cadenway/ui`
  `alert`, `button`, `card`, `kbd`, `radio-group`, `select`, `skeleton`, `switch`, `toast` and
  `toggle-group`.

- Security: `@cadenway/api-client` `AuthService.getCurrentUser`, `AccountService.changePassword`,
  `TwoStepVerificationService` (read, disable, authenticator setup and confirmation, backup
  codes, security key registration, addition and removal) and `SessionsService`
  (`listSessions`, `revokeSession`, `revokeOtherSessions`), each after `getCurrentUser` under
  Auth's `withSessionLock`, through `data-access/`; `@simplewebauthn/browser` for the key
  ceremony; `@cadenway/ui` `alert`, `alert-dialog`, `badge`, `card`, `dialog`, `input`,
  `input-otp`, `password-strength`, `qr-code` and `skeleton`.
- Sign-in providers: `@cadenway/api-client` `SignInProvidersService` (`listEnabledSignInProviders`,
  `listLinkedSignInProviders`, `startSignInProviderLink`, `finishSignInProviderLink`,
  `unlinkSignInProvider`, contracts 0.60.0), each after `getCurrentUser` under Auth's
  `withSessionLock`, through `data-access/`; `@core/locale` (`LocaleService.remember()` before
  the browser leaves for a provider); `@cadenway/ui` `alert`, `badge`, `button`, `card`,
  `skeleton`, `spinner`; the svgl brand icons of `@cadenway/icons`.

- Profile: `AuthService` (`getCurrentUser`, `updateCurrentUser`), `AccountService`
  (`requestEmailChange`, `confirmEmailChange`, `scheduleAccountDeletion`), the avatar operations
  of `ProfileMediaService` (`getAvatar`, `startAvatarUpload`, `setAvatar`, `deleteAvatar`) and
  `OrganizationsService.listMyOrganizations`, through `data-access/`; Workspace's
  `ports/workspace-refresh`; Auth's `SignOut`; `@cadenway/ui` `alert`, `alert-dialog`, `card`,
  `combobox`, `dialog`, `input-group`, `input-otp`, `radio-group`, `skeleton`, `spinner` and `stepper`.

## Invariants

- Every account data-access service (`NotificationPreferencesApi`, `LanguageApi`, `ProfileApi`,
  `SecurityApi`, `StatusMessageApi`) checks the session's account through `SessionAccount`
  (`data-access/services/session-account`) under Auth's session lock before each request. The
  check (`getCurrentUser`) is bounded to 8 s (`ACCOUNT_CHECK_TIMEOUT_MS`): a check that never
  answers rejects inside the lock callback, which releases the cross-tab lock (exclusive before a
  write) instead of blocking sign-in, sign-out and the other tabs. Nothing was sent then: the
  writes reject with `WriteNotSentError` (notification preferences, language, profile, security,
  status message), which their stores report as a plain failure, never read again: a profile save,
  photo change, address change or deletion whose account check timed out fails instead of being
  left unconfirmed.
- Every account write runs through `SessionAccount.write`: the account check and the write under
  one exclusive session lock, which Auth bounds to 20 s (`withSessionLock`). A write the gateway
  has not answered by then is cancelled (its requests go through `underLock`, so nothing is sent
  once the lock is released) and rejects with `WriteOutcomeUnknownError`: the gateway may still
  apply it, so no store reports it as a refusal. The status message, the preferences, the
  language and the notification preferences read again or fence as for any lost answer; the
  profile save, photo change, address confirmation and the security and sign-in provider writes
  read the account or the section again (at once, then 2, 4 and 8 s later); a deletion stays
  unconfirmed; a code request warns `The code may not have been sent`
  (`account.profile.code-send-unconfirmed`) and still opens the code step for that address,
  headed `A code may have been sent to <address>` (`account.profile.code-maybe-sent-to`), which
  takes a code that arrives and resends under the gateway's throttling (`429 auth.code-throttled`
  sets the countdown); a link finish is `unconfirmed` and the card's read tells. The starts that
  apply nothing a person sees (a provider link, an authenticator setup, a key registration, a
  photo reservation) end as their other failures, to be tried again.
- Every account read runs through `SessionAccount.read`: the account check and the read under
  one shared session lock, bounded to 8 s. The check and each request of the read (every page of
  the sessions or of the organizations included) go through the lock's signal (`underLock`), so
  the bound, or the page's abort, cancels the request under way and nothing more is read once the
  lock is released; an aborted read rejects with the signal's reason.
- `providePresence()` binds `PRESENCE` to the workspace's `RealtimeConnection` (provided by
  Workspace's runtime on `/:org`). `ownStatus` is null until the presence snapshot returns the
  saved preference or the person chooses a presence in this tab. Until then the rail button names the person only, the presence dots are hidden and `Status` checks nothing.
- Choosing a presence closes the menu and confirms with the toast `Status: <presence>` (`account.user-menu.status-toast`). When the
  gateway refuses it and `ownStatus` returns to the confirmed value, an error toast says so.
- When realtime is disabled (`status()` is `disabled`, no `realtimeUrl`), `Status` is disabled with
  `Unavailable` (`account.user-menu.status-unavailable`) and nothing is set or confirmed.
- The menu is a slot contribution acting as a container: it injects `WORKSPACE_CONTEXT`, `PRESENCE`,
  the router and the toasts; `PresenceDot` stays presentational.
- The rail's account button has no tooltip (mockup lines 63-66); its accessible name names the
  person and their presence. Its avatar's presence dot is ringed with the rail's canvas
  (`ring="canvas"`), the menu header's with the popover (`ring="popover"`, lines 66 and 95).
- `Status` and `Theme` show their current value in `cw-menu-item-value`, next to the submenu
  chevron (lines 106 and 121).
- The theme submenu drives `ThemeService`; the transition spreads from the account button.
- A refused sign-out keeps the page and shows an error toast.
- The account settings navigation lists the 5 sections in the mockup's order
  (`Compte.dc.html` lines 1455-1461); the current one carries `aria-current="page"`, the violet
  tint and the Fill icon (lines 1518-1524). The links wrap in rows below 768 px. The settings
  shell has no `cw-sidebar`, so the items are links styled as the mockup draws them, not
  `cwSidebarItem`, which requires one.
- The reauthentication dialog submits with Submit enabled while invalid (the field error shows and
  the field takes focus), cannot be closed while its answer is checked, and keeps the reason of a
  refused answer: `Incorrect password.` (with the attempts left when known),
  `Incorrect or already used code.` (with the attempts left when known), the 15-minute lockout or
  an unavailable gateway, and takes focus back to the field that was refused; Confirm shows its
  spinner (`loading`) while the answer is checked and keeps focus. Only the refused field is
  emptied: with the email code and the authenticator code together, a wrong authenticator code
  keeps the email code (Identity keeps it valid) and a wrong email code keeps the authenticator
  code. `Resend code` is disabled, with `Resend code in m:ss` (the clock of `utils/resend-countdown`, shared with the email-change dialog), until the latest `resendAvailableAt` the gateway gave: the receipt's, or the `details.resendAvailableAt` of a throttled request (`429 auth.code-throttled`), which also holds `Send code`. An expired code does not lift that wait. The dialog shows one message, by precedence: the lockout, then the throttling (announced once as `A code was requested recently.`, its countdown `Try again in m:ss.` sitting beside the live region; generic when the gateway gave none, and then kept until the next accepted request or a method change; not shown once a known wait is over), then `This email code has expired. Request a new code.` (the code's `expiresAt` passed, or Identity refused it as expired, which is remembered until a new receipt arrives or the method changes), then the validation message of a touched field (`Enter the 6 digits of the code.`), then the refusal of the last answer (wrong password or code, unavailable gateway, or a resend that got no answer: `A new code may have been sent. Use the latest code you receive.`, which also empties the email code typed, since a new code may have replaced it; the delivery then stays uncertain until a receipt arrives: the email code field and `Confirm` show even without a receipt so a code that may have arrived can be submitted, Identity deciding, and the expiry of an earlier receipt no longer speaks for it), then nothing. A `401` on `reauthenticate` cancels the waiting
  operations and opens `/login?next=<current address>`. A `403` with
  other methods (a password sent for an account with two-step verification) or
  `409 auth.two-step-not-enabled` switches what it asks for. Operations refused while it is open
  wait for the same confirmation.
- `profile` keeps unsaved edits through `unsavedChangesGuard`; its page asks with Workspace's
  `cw-discard-changes-dialog` while its form differs from the saved account (see Profile).
- API tokens, list: it follows the cursor and is read again after an organization switch; a
  cursor that does not end within 20 pages, or repeats, fails the read (error boundary and
  `Retry`) rather than show part of the list. The store keeps its own confirmed writes over the
  read list until a read issued after them lands, so neither a reload in progress (an A, B, A
  switch) nor an older read hides them, and a write never sends the page to the error boundary.
- API tokens, organization: a creation or a revocation acts in the organization the workspace
  showed when it started. Before each send, the retry after a reauthentication included, the
  store checks that the workspace still shows it and otherwise stops silently; the requests
  carry `If-Organization-Match` (`ORGANIZATION_PIN_OPERATIONS` lists the 3 operations), and a
  refusal of the pin (`412 organization.context-changed`, a switch in progress) stops silently
  too. A `404` counts as revoked only for `api-token.not-found` while the organization is
  unchanged.
- API tokens, creation: `Create the token` stays enabled while the form is invalid (blank name,
  more than 100 characters, no scope) and runs through `ReauthenticationService.run`; a closed
  reauthentication dialog creates nothing and shows nothing. The secret is held only in the
  store's memory, shown once read-only with `Copy the token`, never logged, persisted or put in
  a toast. Focus moves to it when the step appears; a backdrop click no longer closes the dialog
  then. The step stays on screen during the exit animation and the secret is cleared once the
  dialog has left. A creation whose answer is lost (no status, a timeout, a `5xx`) may have
  created the token: the list is read again; a new token of that name is highlighted, the dialog
  closes and a warning asks to revoke it, since its secret is gone; otherwise a warning says the
  token may not have been created. A refusal (`4xx`) shows the failure toast. The contract
  declares no `Idempotency-Key` for `createApiToken`, so none is sent. Leaving the page waits for
  a creation in progress (`unsavedChangesGuard`); once it settles the person leaves, unless it
  brought a secret, which keeps the page until `I have copied the token`; the browser asks before
  closing the tab meanwhile.
- API tokens, revocation: `Revoke` asks through `cw-alert-dialog`, typing the token's name. The
  action never closes the confirmation itself (`closeOnConfirm` off): a refusal that keeps the
  token listed leaves it open, however fast, with the failure toast. Once
  the row left and the confirmation closed, focus moves to the `Revoke` now at its place (or the
  one before it), or to the header's `Create a token` when no token is left.
- API tokens, wording: the last use reads in minutes, hours, then days up to 60, then a date. The
  expiry reads `In n days` up to 90 days (the longest day option), `In n years` when it falls on
  today's calendar date a whole number of years ahead (the `1 year` option), and a date
  otherwise; within 7 days it shows in grenat. Below 768 px the table becomes cards and keeps its
  explicit table, row, column header and cell roles; its header row stays for screen readers only
  (`sr-only`).
- API tokens, usage: under the header, Organization's `ApiUsageStrip`
  (`ui/components/api-usage-strip`, `Compte.dc.html` lines 535-540) shows the organization's API
  calls this month to an owner, with `See quotas`; it reads Billing's monthly counters itself and
  shows nothing to anyone else, since Billing answers an owner only. Its loading and failure stay
  in the strip and never reach the page's error boundary.

- `notifications` (`Compte.dc.html` lines 355-403): the `Events` matrix (7 events × in the app,
  email, mobile, each box named `<event> in the app | by email | on mobile`), `Email summary`
  and `Do not disturb`. Every change shows at once and saves with no Save and no success toast.
  The mention hint names the display name, or the first name without one, as a mention does.
  Below 768 px the matrix becomes cards (the mockup's `.cw-cards` rule), each box followed by its
  channel's name as a `label` of the box, so tapping the name toggles it.
- `NotificationPreferencesSync` (`services/notification-preferences-sync`, root-scoped
  `@Service()`) holds the notification preferences for the browser session: the newest confirmed
  preferences, the pending changes and the write queue, shared by every instance of the page.
  `NotificationPreferencesStore` (page-scoped on `NotificationsPage`) is a view over it, bound
  to `WORKSPACE_CONTEXT`'s user: its read starts from the sync's confirmed preferences while
  writes are pending, so a reopened page shows the pending choices, and the writes still queued
  when the page closes are sent.
  - Binding another account resets the sync: unsent changes are dropped and late answers are
    ignored. Each read and write first checks the session's account (`getCurrentUser`) under the
    exclusive or shared session lock that sign-in and sign-out take; a session held by another
    account or none (`401`) stops the sync the same way, so nothing is sent to another account
    and no `412` is retried there.
  - Writes run in the order of the changes, one at a time, each a merge patch of one setting
    with `If-Match` on the newest confirmed version; a later change of a setting replaces a
    pending one, and a setting turned back to its confirmed value sends nothing.
  - `412 request.version-mismatch` adopts the preferences read again as the confirmed ones and
    resends the setting once against them, unless they already hold it.
  - A write without a known outcome (no answer, a timeout, a `5xx`) reads the preferences again:
    when they hold the change it counts as saved; otherwise the write itself is resent once
    against the version read, since the first one may still land after that read (a `412` on
    the resend is settled by a last read).
  - Only a refused write, or a resend that still fails, restores the confirmed value of its
    setting (unless it was changed again since) and shows `Could not save`, replacing the
    previous failure toast; when the outcome stays unknown, the next write reads first.
- Status message (`App.dc.html` lines 97-103 and 3192-3218, `Compte.dc.html` lines 226-258),
  `GET`, `PUT` and `DELETE /v1/me/status-message`:
  - The profile and account menu use the same icon picker, with seven columns or six below 360 px.
    It keeps the mockup's icons in place and appends the newer choices from the status message contract.
  - `StatusMessageStore` (`state/status-message`) is provided on `/:org` by
    `provideStatusMessage()`, so the account menu of both shells and the profile share one copy
    across organization switches; `withAutoCleanupInjectors()` destroys it with that route when
    the person signs out. It binds to `WORKSPACE_CONTEXT`'s user: another account resets it and
    reads again, late answers of the previous one are dropped and `message` shows nothing held for
    another account. The API also checks the session's account under the session lock before
    every call (`AccountChangedError`), which stops a write silently; a check that does not answer
    within 8 s (`SessionAccount`) ends the write as never sent, a plain failure. Organization pins do not apply: the message belongs to the account.
  - It reads once bound, when the account menu opens, when the dialog opens and when the profile
    shows. A read never replaces a newer version (the version never goes back), and a read started
    before a write started, or before that write's own answer was applied, is dropped, so a read
    under way cannot bring back a message a clear removed (even one whose `204` exposes no
    `ETag`, which leaves the editors locked until a read after it tells the version). The failure
    of a read is hidden only by a read or a write that started after it and established the
    message shown: reads and writes take a start sequence number, and the alert with `Retry`
    shows while the latest failed read started after the latest answer applied, whatever order
    the answers come in (an older read answering before or after it, or a write started meanwhile
    that failed, leaves it shown). The message is
    hidden at `clearsAt` by a local timer, without a request. A pictogram this version does not
    know shows as `chat`; a `clearAfter` it does not know shows `clearsAt` (`cleared on <date>`)
    and checks no `Clear after` choice, which a save then requires.
  - Each draft (the dialog's, the profile's) keeps the version it started from: it follows a newer
    read, message and version, only while the person changed nothing. Writes run one at a time
    with that version as `If-Match` (the menu's clear: the version of the message it shows), never
    the latest one read, so a message read meanwhile is never overwritten or cleared unseen: the
    write answers `412`. Nothing is written before a read or a write confirmed a version: until
    then the editor is read-only and `Save` and `Clear` are disabled, a failed read showing its
    alert with `Retry`. A clear whose `204` exposes no `ETag` reads again to learn the version. An
    empty text sends `DELETE`. The editor is read-only while a write is on its way, since its
    settling may start the draft over.
    The text is checked as the contract does before it is sent: 80 UTF-16 code units at most
    (`maxlength` and the `n / 80` counter), no control, separator or bidirectional character, one
    visible character.
  - `412 request.version-mismatch` reads again, shows the current message (the dialog's or the
    profile's draft starts over from it) and toasts `Your status message changed in the meantime`.
    A write without a known outcome (no answer, a 10 s timeout, `408`, `5xx`) is never sent again:
    the message is read at once, then 2, 4 and 8 s later (`STATUS_MESSAGE_SETTLE_DELAYS_MS`, as
    Members settles an invitation), the write staying on its way meanwhile (`Save` spinning, the
    editor read-only). A read can only confirm it, with a version past the draft's and the message
    sent (none for a clear); the same content at the same version proves nothing, since a renewal
    of a timed message saves the same message, and a read showing something else proves nothing, since the write may still land after it, and is
    only shown as the last known message. When no read confirms it, the outcome stays unknown:
    the draft and its version are kept and a warning says it may still apply; the next save, with
    the draft's version, answers `412` if anything landed. A refusal toasts the failure and keeps
    the draft. The store toasts every outcome.
  - The store hears `RealtimeConnection.ownStatusMessageChanges` (`user.status-message-changed.v1`
    of the personal room, with the version of the change) for its lifetime: a notice whose version
    is not above the one held is ignored (a repeated delivery, or this tab's own write), a greater
    one reads the message again. While the version held stays below the latest notice's (the read
    failed, answered below it, or was dropped because a save or clear overlapped it), it reads
    again after 2, 4 then 8 s (`STATUS_MESSAGE_SETTLE_DELAYS_MS`); a notice meanwhile reads at once
    and starts the waits over. It stops once the version is reached (a local write included, whose
    newer version a read never undoes), for another account, or once the waits are spent; the next
    notice or reconnect reads again. The notices are followed per account binding (the latest
    version noticed, the reads under way, the wait): binding another account ends the previous
    binding's follow, whose end never touches the new one, so a notice for the new account starts
    its own reads even while a read or a wait of the previous one is pending. It reads again after
    every realtime reconnect (`reconnected`), since notices are not replayed.
  - `ui/components/status-message-label` (`StatusMessageLabel`, `cw-status-message-label`) draws a
    colleague's message for Organization and Spaces: its pictogram (`chat` for an unknown one),
    then its text on one truncated line, muted, with the full text as the title; screen readers
    hear `Status message: <text>`. The caller decides whether a message exists and is valid.
  - The menu's header shows the message (pictogram and text, which opens the dialog) and
    `Clear the status message`, then `Set a status message`; the rail button's name ends with
    the message (`Account of Camille Martin, status: Active — In a meeting`). Both header
    controls are menu items, so the menu closes after them, unlike the mockup's, and a clear
    from the header toasts like the profile's.
- `preferences` (`Compte.dc.html` lines 405-505): the `Theme` cards drive `ThemeService` at once,
  the transition spreading from the chosen card, and stay per device. `Language` is the account's
  (`updateCurrentUser` with `If-Match` on the account version, after the same account check under
  the session lock as the notification preferences).
  - `AccountLanguageSync` (`services/account-language-sync`, root-scoped `@Service()`, bound to
    `WORKSPACE_CONTEXT`'s user through the page's read) holds the confirmed language, the latest
    pick and the save run, so a save outlives the page: once confirmed, `LocaleService.use`
    always writes the pick's locale to the `cw_locale` cookie and, when that locale is not the one
    shown (German and Spanish show English), opens the same page below the `/en/` or `/fr/`
    segment with a full navigation, even after the page closed; otherwise it confirms with
    `Preference saved`. Binding another account, or a session held by another account or none,
    resets it silently. Each run belongs to its binding and writes for that binding's account
    only, so a pick on a new account is saved even while the old account's run is still pending.
  - Picks save one at a time, the latest winning, with `If-Match` on the confirmed version.
  - A write without a known outcome may still land, so no read settles it, whatever it shows: the
    state turns uncertain and is fenced. The account is read for its current version and the
    latest pick is sent again with `If-Match` on it, even when the read already shows it, so a
    late earlier write fails on its stale version. A fencing write refused with `412` reads and
    fences again, at most 3 attempts, after 2, 4 and 8 s when the previous one got no answer; a
    first write refused with `412` is fenced the same way. Only a `2xx` on a fencing write
    settles the state; otherwise a neutral `Could not confirm the language` note with `Retry`
    shows, and the cached language is never taken as confirmed.
  - Only a first write refused for certain (a `4xx` other than `412`, while the state is certain)
    puts the confirmed language back with `Could not save`; when an earlier pick of the same run
    was saved, that pick's locale is applied.
  - Known gap: the application does not apply the account's language on load.
  - `Date format` and `Week start` (selects beside `Language`) and the `Display and
accessibility` card (`List density` as a welded toggle group, `Reduce motion` and
    `Single-key shortcuts` as switches) are a view over `AccountPreferencesStore`
    (`state/account-preferences`), provided on `/:org` by `provideAccountPreferences()` and bound
    to `WORKSPACE_CONTEXT`'s user: another account resets it and reads again, and late answers of
    the previous one are dropped. The page reads it again when it opens over a copy read earlier.
  - Fail-closed (`updateCurrentUser` of `auth.yaml`): the controls show only while the newest read
    or answer carries all five preferences; an older gateway or identity-service neither returns
    nor saves them, and the section then shows the theme and the language only, with the
    previous lead. A failed read of them shows `Your display settings could not be loaded.` with
    `Retry`, the rest of the section staying usable. A format, day or density a later version
    adds reads as the contract's default.
  - Each control saves alone as the person picks it and shows the pick at once: `PATCH /v1/me`
    holding that preference, with `If-Match` on the newest account version known, one write at a
    time in the order of the picks; a pick turned back to the saved value before its turn sends
    nothing. A read or an answer of an older version never replaces a newer one, so the version
    never goes back. `Date format` and `Week start` confirm with `Preference saved` and the
    mockup's `<setting>: <value>. Applied on all your devices.`; the other controls, as in the
    mockup, toast nothing.
  - A `200` counts as saved only when the answer carries the value sent; an answer without the
    preferences (which also hides the controls) or with another value, a refusal and a write
    never sent put the saved value back with `Could not save`. `412 request.version-mismatch`
    reads again: a read holding the value counts as saved, otherwise the pick is sent once more
    against the version read. The patch runs under the exclusive session lock and waits 10 s at
    most for its answer (`WRITE_TIMEOUT`, as the status message's writes), so a stalled
    connection releases the lock for sign-in, sign-out and organization switches. A write
    without a known outcome (no answer, that timeout, `408`, `5xx`) is never sent again: the
    account is read at once, then 2, 4 and 8 s later
    (`ACCOUNT_PREFERENCES_SETTLE_DELAYS_MS`), and only a read past the version sent holding the
    value confirms it; otherwise the last read value shows with `Could not confirm the
preference`. A session held by another account stops the write silently, the saved value
    back.
  - Applied (each at once, the shown value):
    - `singleKeyShortcuts` drives `ShortcutsService.setSingleKeyShortcutsEnabled`, back to on when
      the store is destroyed.
    - `reducedMotion` drives Core's `MotionService.setReducedMotion`: on, `<html>` carries
      `data-reduced-motion`, which `styles.css` honors as `prefers-reduced-motion: reduce` (the
      `motion-reduce:` and `motion-safe:` variants, and every animation and transition stopped),
      and the script checks (the theme's circle transition, Spaces' delayed row moves) read
      `MotionService.reduced()`; off, the device's setting applies again.
    - `listDensity`: Spaces' List view rows (`compact` 32 px, `standard` 36 px, `comfortable`
      44 px) and the Board cards (`compact`, else `detailed`).
    - `weekStart` (Sunday, Monday or Saturday): Spaces' Calendar view grid and the window it
      reads, the list dialog's sprint date pickers and the form view preview's due date picker,
      and the task's due date calendar and the create dialog's due date picker.
    - `dateFormat`: the task's due date (rows and properties panel), the detail's activity,
      comments, approval round, attachment preview and development links past today, and the
      largest files of Organization › Quotas.
  - Not wired yet: the timesheet and workload weeks stay Monday-first, since their reads take
    the Monday of the window (`ReportWeekStart` of the contracts); Intake's public form, outside
    the workspace and without an account, keeps Monday; the other dates keep their own formats
    (see the owning features' notes).
  - `Desktop app` (`Bureau.dc.html`, "Préférences" and "Mise à jour"): a card after `Display and
accessibility` (`DesktopAppCard`), shown only in Cadenway Desktop when the shell offers
    `preferences.read`. It is a view over Core's root `DesktopPreferencesStore`, read when the
    page opens: skeleton rows while reading, `The desktop app settings could not be read.` with
    `Retry` after a failure, above the switches when settings were read before (they stay usable).
    The switches, in the mockup's order, are `System notifications`,
    `Badge on the icon`, `Launch when the computer starts`, `Close to the system tray` and
    `Global shortcut`; the launch and shortcut switches show only when the shell returns their
    keys. Each switch writes alone through `setPreferences` and shows the change at once; they are
    disabled without `preferences.write`. Writes reach the shell one at a time, after the page-open
    read when it runs. A refused write puts the previous value back, reads the settings again, and toasts
    `Could not save` and `The previous setting is back. Try again in a moment.`. The shortcut
    reads `Ctrl Shift Space` (the application exposes no platform detection, so no `Cmd`). The
    version row shows `Cadenway Desktop <version>` from the port, and `Check for updates`
    (only with `update.check`) shows the outcome on that line: checking, latest version,
    downloading, ready at the next restart, or could not be checked.
  - The settings are the device's, so the card keeps no account state and sign-out leaves them.

### Profile (`profile`, package A1)

- `ProfilePage` provides the page-scoped `ProfileStore` and shows the parts the contract serves
  (`Compte.dc.html` lines 139-265): `Photo`, `Personal information`, `Status and availability`
  and `Delete my account`. Below the presence cards, the status message editor (lines 226-258)
  with `Shown: <message>`, the `Unsaved message` mark, `Clear` and `Save` (see Status message
  above); an unsaved message counts for `unsavedChangesGuard`, which first waits for a status
  message write on its way to settle (`StatusMessageStore.settled()`), as it does for the
  profile's own writes, and a failed read shows an inline
  alert with `Retry`.
- The read of the account is the primary read, keyed by `WORKSPACE_CONTEXT`'s user; its failure
  reaches the route's error boundary. It checks, under Auth's shared session lock, that the
  session still holds that account; so do the photo and the organizations reads. The photo is a
  secondary read keyed by `<account id>:<avatar id>`; its object URL is revoked once replaced, as
  soon as the account has no photo, and with the page; without a photo, or when its image cannot
  be read, the round tile shows the initials of the saved name, and a failed read shows
  `The photo could not be loaded.` with `Retry`, which reads it again.
- The draft is kept apart from the saved account it started from. When a read brings a newer
  account (after a photo change, a stale version, a confirmed address), each field the person
  changed keeps their edit and every other field takes the new value; a field someone else
  changed to another value toasts the conflict (instead of the photo's success). The draft starts
  over only after a successful save, `Cancel`, or for another account. A reread after a write that
  fails never reaches the error boundary: the last confirmed account and the draft stay, and an
  alert says the profile could not be refreshed, with `Retry`.
- `Save` sends only what changed (the name trimmed, an empty display name or job title as `null`)
  from the version read (`If-Match`). The form checks the contract's rules first (a name of 1 to
  120 characters, a display name of 60 at most, a job title of 120 at most, a time zone); an
  invalid submit shows the errors and focuses the first. A `400 request.invalid` issue on a field
  shows on it; `412 request.version-mismatch` reads the account again, merges and toasts the
  conflict. A successful save, like a confirmed address, asks Workspace to verify the person again
  (`WORKSPACE_REFRESH`), so the shell shows the new name.
- A write whose answer is lost (no status, `408`, `5xx`: a save, the photo's publication or
  removal, the address confirmation) may still land after a first reread, so the account is read
  at once, then 2, 4 and 8 s later, and the write counts as done once the account holds it. For
  the photo that is the reference this write sets, never another one a concurrent change brought:
  a publication sets the reserved upload's id, which the contract reuses for the published asset
  (`ProfileMediaId`), and a removal sets none. When none of the rereads holds it, the outcome stays
  unconfirmed: a save keeps the draft unsaved with `Your change could not be confirmed.`, a photo
  change and an address confirmation toast that they could not be confirmed; nothing reports a
  failure. When no reread succeeds, the refresh alert shows.
- `Time zone` is a searchable `cw-combobox` of every IANA zone the browser knows (plus the saved
  one, and `UTC`, which some browsers leave out), each labelled with its current offset as the
  mockup writes it (`Europe/Paris (UTC+1)`).
  The address shows read-only with a static `Verified` badge: the contract has no verification
  flag, and an unverified address cannot sign in.
- The photo applies at once: a PNG, JPEG or WebP of 1 byte to 5 MiB is reserved
  (`Idempotency-Key`), sent to its signed destination with its fields first, then published with
  `If-Match`; a transfer that ends without telling its outcome (no status, `408`, `5xx`) publishes
  the same upload once before failing. `Remove` deletes it with `If-Match`. Each change then reads the account again. Other
  types, an empty or too large file and an image storage refuses toast why; once a change ended,
  the file input takes the focus.
- One write runs at a time (a save, a photo change, the deletion). Every write is bound to the
  account shown when it starts and to the page: once either changes it sends nothing more and
  drops any late answer. The data access also checks, under the exclusive session lock, that the
  session still holds the account before each write (`AccountChangedError` otherwise). Leaving
  while a save or a photo change is on its way waits for it (a photo change the page left would be
  dropped), then leaves once nothing is unsaved or asks otherwise.
- `Status and availability`: four radio cards (`Active`, `Do not disturb`, `Away`, `Invisible`)
  follow `PRESENCE.ownStatus` (nothing checked while unknown). A pick applies at once and toasts
  `Status: <presence>`. `PRESENCE` reports no acknowledgement of the gateway, so a refusal is
  inferred: only when `ownStatus` returns to the presence before a pick made on this page within
  10 s does an error toast say the gateway refused it; any other change, or one after that window
  (another tab, the presence snapshot), ends the watch silently. While realtime is off the cards
  are disabled with a hint.
- `Change the address` opens `EmailChangeDialog` (lines 593-635), two steps drawn by `cw-stepper` in
  its `segments` variant (a named list marking the current step, not clickable). The
  address is checked as the mockup does (format, not the current address), then the code request
  runs through `ReauthenticationService` (a closed reauthentication keeps the step). The gateway's
  refusals show on the field: the current address, an address another account uses (kept until
  it changes) and a throttled address; a throttled address the dialog's code already went to
  shows the second step again, counting down to the gateway's `details.resendAvailableAt`. The second step takes the 3 + 3 code, counts down to the
  gateway's `resendAvailableAt` before `Resend the code` (which asks again for the same address),
  and goes back with `Use another address`. A wrong or expired code shows on the field; an address
  taken meanwhile goes back to the first step with that error. Closing the dialog forgets the code
  typed.
- `Delete the account` first reads the person's organizations (every page; a failed read toasts
  and opens nothing), then asks through `cw-alert-dialog`: `You will leave <n> organizations.` and
  `<names> must first have another owner.` for those owned, typing the saved name under
  `Type your name, Camille Martin, to confirm` (the brick's `{text}` placeholder). A refusal
  (`The account could not be deleted`) leaves the confirmation open (`closeOnConfirm` off). The deletion
  runs through the reauthentication. Only the gateway's answer decides it: a deletion whose answer
  is lost stays unconfirmed, without a reread, since it may still commit after any reread and a
  session that no longer reads the account (`401 auth.session-expired`) may have ended for another
  reason. The confirmation closes and a warning says how to know: a scheduled deletion ends this
  session and sends an email, and signing in again cancels it. Once scheduled, the page lets the
  navigation go without asking and signs out through Auth's `SignOut`, which opens the signed-out screen (`/logged-out?reason=signed-out`,
  and when the sign-out request fails, `SignOut.leaveLocally()` forgets the person's device data
  and opens it all the same, the gateway having ended the session already).
  `409 account.organization-owner` closes the
  confirmation and toasts the organizations to hand over, named from `details.organizationIds`.
  The mockup's count of the API tokens revoked (line 1543) is left out: tokens are listed per
  organization, so the page cannot count them all.
- Below 768 px the fields and the status cards take one column; the photo row, the address row
  and the footer wrap.

### Security (`security`, package A2)

- `security` (`Compte.dc.html` lines 267-353, dialogs 578-591, 637-693) shows the `Password`
  card, `TwoStepCard`, `SignInProvidersCard` and `SessionsList`. Sessions show the address only:
  the contract derives no place from it.
- `SecurityStore` (page-scoped on `SecurityPage`) reads the section as one primary read keyed
  by `WORKSPACE_CONTEXT`'s user, so a page reused for another account reads that one's. Its
  writes run one at a time through `ReauthenticationService.run`; each is bound to the account
  shown when it starts and to the page: once either changes, nothing more is sent (the retry
  after a reauthentication included), the answer is dropped and nothing is toasted.
  `SecurityApi` also checks the session's account (`getCurrentUser`) under the session lock
  before every read and write, so nothing reaches another account signed in from another tab.
  A confirmed write applies its answer to the read: the password date, two-step verification
  on or off, the keys, the backup codes left, the sessions. A key or session already gone
  (`404`) counts as removed.
- A write whose answer was lost (no status, `408`, `5xx`) may have been applied, or may still
  be, so it is never sent again: the section is read again as a secondary read (never through
  the error boundary) at once, then 2, 4 and 8 seconds later (`SECURITY_REREAD_DELAYS`), until a
  read shows the write; each read that answers replaces the one shown. A newer password date
  means the password changed; two-step verification now on means the setup committed, its codes
  unseen; now off means it was turned off; a newer generation date means the codes were
  replaced unseen; the key or session gone means it was removed; a key not shown before means
  it was registered; no other session left means they were closed. When no read shows it, the
  write is unconfirmed, never failed: a warning says so and stays until closed, with
  `Generate new codes` when backup codes may have changed (also when they were replaced
  unseen); the password dialog closes so the old current password is not sent again. A failure
  before the write was sent (the session lock, the account check, the start of a key
  registration) is a plain failure, with no read again.
- Leaving waits for a write on its way (`sending`, which lasts until its result is settled, the
  reread of a lost answer included; not a write waiting only for the reauthentication dialog),
  then for the page's own generation or confirmation to receive its codes, then leaves unless
  backup codes show; the browser asks before closing the tab meanwhile.
- Once a removed key or a revoked session left and the confirmation closed, focus moves to the
  `Remove` or `Revoke` now at its place (or the one before it), otherwise to `Add a key` or the
  two-step card's button, or to `Sign out the others` (the sessions card's title when it is
  disabled).
- Secrets: passwords live in the password form only and are cleared at each opening and once
  the dialog has left; the authenticator key and the backup codes are returned by the store to
  the page, held in page signals while their dialog shows, and forgotten once it has left.
  None reaches the store's state, a toast or a log; the `otpauth` address the setup's QR code
  holds is handled as the key (a page signal while its dialog shows).
- Password: `Change password` stays enabled while the form is invalid (no current password,
  fewer than 12 characters, `The two passwords do not match.`); the strength meter is advisory,
  since the contract sets no composition rule. `auth.password-incorrect` (with the attempts
  left), `auth.account-locked`, `auth.password-too-short` and `auth.password-compromised` show
  under their field until it changes; another failure toasts and keeps the dialog.
- Two-step verification: the setup's step 1 shows the `otpauth://` address as a QR code
  (`cw-qr-code`, 144 px, named `QR code`), the mockup's `Scan this code with your app, or enter the
key:`, then the key grouped by 4 with `Copy the key` (copied without spaces). Step 3 shows the
  first backup codes with `Copy` and `Download`; a reconfiguration, which keeps the codes,
  closes the dialog with its own toast. A refused code stays inline until the code changes; an
  expired setup closes the dialog. While an organization requires two-step verification,
  `Turn off` is disabled and described by the requirement line; the workspace organization is
  named, other organizations are counted. `Turn off`, `Remove` and both session revocations ask
  through one `cw-alert-dialog`, which the action never closes itself (`closeOnConfirm` off): a
  refused or unanswered write leaves it open with its toast, any other end closes it. Requirements, primary methods and device types a later contract
  adds are shown without a role, without `primary method` and as an unknown device.
- Security keys need WebAuthn to be added: without it (`browserSupportsWebAuthn()`), only
  `Add a key` is left out, so registered keys stay listed and removable, and the row shows only
  when keys exist. `Add a key` asks for the name the contract requires (not drawn by the
  mockup), then the gateway's options, the browser's prompt and the registration; a closed
  prompt keeps the name dialog silently.
- Backup codes download as `cadenway-backup-codes.txt` (`cadenway-codes-de-secours.txt` in
  French) with the mockup's header naming the account and the generation date, through a
  temporary object URL revoked a second later.
- Below 768 px the rows wrap (`flex-wrap`), as the mockup draws them; dialogs take the brick's
  phone width. The text column of each row (password, authenticator app, security keys and each
  key, backup codes, providers, sessions) asks for 12rem before it shrinks (`flex-[1_1_12rem]`), so
  on a phone the row's action (`Change password`, `Reconfigure`, `Generate new codes`, a
  session's activity and `Revoke`) wraps under the text instead of squeezing it to a word per line.
  Below 640 px the card headers with an action (`Two-step verification` with `Turn on` or
  `Turn off`, `Active sessions` with `Sign out the others`) stack the action under the title and
  its description. The API tokens header's text asks for 16rem before `Create a token` wraps.

### Sign-in providers (gap B8, contracts 0.60.0)

- `SignInProvidersCard` (`Compte.dc.html` lines 316-327 and 1632-1640) follows the two-step card:
  the lead `Keep at least one method: password or linked provider.`, then one row per provider
  the deployment configures (`listEnabledSignInProviders`, in its order; only GitHub for now),
  with its brand icon, `Linked · <account>` (`Linked` when the provider named no account) or
  `Not linked`, and `Unlink` (destructive) or `Link` (outlined), named `Unlink GitHub` and
  `Link GitHub` for screen readers. A link whose provider is no longer configured
  (`enabled: false`) stays listed after them with a `No longer available` badge and only
  `Unlink`. A provider this version does not know is left out.
- `SignInProvidersStore` (page-scoped on `SecurityPage`) reads both lists at once, keyed by
  `WORKSPACE_CONTEXT`'s user, as a secondary read: skeleton rows while it loads, an inline
  `The sign-in providers could not be loaded.` with `Retry` when it fails (the rest of the
  section stays usable, also while the gateway answers `503` before identity-service serves the
  routes), and `No sign-in provider is available.` for no configured provider and no link.
  `SignInProvidersApi` checks the session's account under the session lock before each call, as
  `SecurityApi` does. The read runs under the shared lock, which ends after 8 s: an account check
  that answers later reads nothing, and the reads under way are cancelled when the lock ends, so
  the card never shows the links of an account another tab signed in meanwhile. The page's own
  abort (leaving, another account) withdraws a read still waiting for the lock and cancels one
  under way. One write runs at a time; it is bound to the account shown when it starts
  and to the page, and a closed reauthentication shows nothing.
- `Link` runs `startSignInProviderLink` through `ReauthenticationService.run`, accepts only an
  HTTPS authorization address without credentials, remembers the locale
  (`LocaleService.remember()`) and hands the browser to the provider. A refusal
  (`auth.provider-not-enabled`, `auth.provider-already-linked`, another failure) toasts
  `<Provider> could not be linked` with its reason.
- The provider returns through the gateway to `security/sign-in-providers/continue`.
  `SignInProviderLinkPage` says `Linking the provider…` and finishes the link once
  (`finishSignInProviderLink`, an empty body that redeems the HttpOnly continuation cookie),
  publishes the outcome in `SignInProviderLinkOutcome` (a signal), then opens `security` in its
  place. The security page watches it and takes the outcome once, also when it arrives after the
  page opened (the person left the continuation page while the finish was on its way); the card
  is then read again, since its read may predate the link: a link made toasts the mockup's `<Provider> linked`,
  `You can now sign in with <Provider>.`; a refusal shows as a notice in the card, closable,
  until the next link or unlink: `auth.provider-link-expired`, `auth.provider-link-cancelled`,
  `auth.provider-link-failed`, `auth.provider-account-linked-elsewhere` (naming the provider,
  never the other account), `auth.provider-already-linked`, `auth.provider-not-enabled`. A
  lost answer (no status, `408`, `5xx`, or a `2xx` whose body could not be read) may have
  linked it: the notice says the link could not
  be confirmed, and the card's own read shows whether it was. A session held by another account
  sends nothing and keeps no outcome.
- `Unlink` runs `unlinkSignInProvider` through `ReauthenticationService.run`, without a
  confirmation, as the mockup does, and shows the row `Not linked` (a link no longer configured
  leaves the card) with the mockup's `<Provider> unlinked`, `You will no longer be able to sign
in with this provider.`; a link already gone (`404 sign-in-provider.not-found`) counts as
  removed. `409 auth.last-sign-in-method` toasts `<Provider> could not be unlinked` with
  `Keep at least one method: password or linked provider.`; `503 upstream.unavailable` (the
  company SSO membership could not be checked, or identity-service does not serve the route
  yet) is a refusal that keeps the link. Any other lost answer reads the card again at once,
  then 2, 4 and 8 s later (`SECURITY_REREAD_DELAYS`), until a read shows the link gone;
  otherwise a warning that stays until closed says the removal could not be confirmed. Leaving
  the page waits for a removal on its way (`unsavedChangesGuard`).

## Copy not taken word for word from the mockup

| Unit                                                                                                                                                                                                                                                                                                                                   | Reason                                                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `account.user-menu.label-no-status`                                                                                                                                                                                                                                                                                                    | The mockup always knows the presence; here it is unknown until the snapshot or a local choice.                               |
| `account.user-menu.status-unavailable`                                                                                                                                                                                                                                                                                                 | The mockup has no state without realtime.                                                                                    |
| `account.user-menu.status-failed`, `account.user-menu.status-failed-text`                                                                                                                                                                                                                                                              | The mockup draws no refused presence.                                                                                        |
| `account.user-menu.sign-out-failed`, `account.user-menu.sign-out-failed-text`                                                                                                                                                                                                                                                          | The mockup draws no refused sign-out.                                                                                        |
| `account.reauthentication.*`                                                                                                                                                                                                                                                                                                           | The mockup draws no reauthentication dialog (`auth.yaml` "Recent authentication").                                           |
| `account.labels.*`                                                                                                                                                                                                                                                                                                                     | Texts of the password strength and one-time code bricks, worded as Auth's.                                                   |
| `account.sso-reauthentication.*`, `account.route.sso-reauthentication`                                                                                                                                                                                                                                                                 | The mockup draws no return from a confirmation at the company SSO (`auth.yaml` "Re-authentication through the company SSO"). |
| `account.api-tokens.name-required`, `account.api-tokens.name-too-long`, `account.api-tokens.scopes-required`                                                                                                                                                                                                                           | The mockup disables `Create the token` instead of showing field errors.                                                      |
| `account.api-tokens.create-failed`, `account.api-tokens.create-failed-text`, `account.api-tokens.create-unknown`, `account.api-tokens.create-unknown-text`, `account.api-tokens.created-without-secret`, `account.api-tokens.created-without-secret-text`, `account.api-tokens.revoke-failed`, `account.api-tokens.revoke-failed-text` | The mockup draws no refused creation or revocation.                                                                          |
| `account.api-tokens.revoke-label`                                                                                                                                                                                                                                                                                                      | Accessible name of each row's `Revoke`, naming its token.                                                                    |
| `account.api-tokens.used-days`, `account.api-tokens.expires-days`, `account.api-tokens.expires-years`, `account.api-tokens.used-minutes`, `account.api-tokens.used-hours`                                                                                                                                                              | The mockup shows fixed samples; the singular and generic forms follow its wording.                                           |
| `account.user-menu.avatar-unknown`, `account.user-menu.avatar-online`, `account.user-menu.avatar-away`, `account.user-menu.avatar-dnd`, `account.user-menu.avatar-invisible`, `account.user-menu.avatar-disabled`                                                                                                                      | Texts of the avatar brick, taken from its defaults.                                                                          |

| Unit                                                                                                                                                                                                                                          | Reason                                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `account.user-menu.label-no-status`                                                                                                                                                                                                           | The mockup always knows the presence; here it is unknown until the snapshot or a local choice.             |
| `account.user-menu.status-unavailable`                                                                                                                                                                                                        | The mockup has no state without realtime.                                                                  |
| `account.user-menu.status-failed`, `account.user-menu.status-failed-text`                                                                                                                                                                     | The mockup draws no refused presence.                                                                      |
| `account.user-menu.sign-out-failed`, `account.user-menu.sign-out-failed-text`                                                                                                                                                                 | The mockup draws no refused sign-out.                                                                      |
| `account.reauthentication.*`                                                                                                                                                                                                                  | The mockup draws no reauthentication dialog (`auth.yaml` "Recent authentication").                         |
| `account.labels.*`                                                                                                                                                                                                                            | Texts of the password strength and one-time code bricks, worded as Auth's.                                 |
| `account.notifications.save-failed`, `account.notifications.save-failed-text`                                                                                                                                                                 | The mockup draws no refused save; the section saves at once.                                               |
| `account.preferences.lead`, `account.preferences.saved-text`                                                                                                                                                                                  | The theme stays per device; the lead shows while the server serves no account preferences.                 |
| `account.preferences.language-unknown`, `account.preferences.save-failed`, `account.preferences.save-failed-text`                                                                                                                             | The mockup draws no unknown language and no refused save.                                                  |
| `account.preferences.unconfirmed`, `account.preferences.unconfirmed-text`, `account.preferences.unconfirmed-retry`                                                                                                                            | The mockup draws no save whose outcome stays unknown.                                                      |
| `account.preferences.lead-account`                                                                                                                                                                                                            | The mockup's lead says every setting follows the account; the theme stays per device.                      |
| `account.preferences.read-failed`, `account.preferences.read-retry`                                                                                                                                                                           | The mockup draws no failed read; `Retry` is the mockup's word.                                             |
| `account.preferences.preference-failed-text`, `account.preferences.preference-unconfirmed`, `account.preferences.preference-unconfirmed-text`                                                                                                 | The mockup draws no refused or unconfirmed save; worded as the notifications' and the language's.          |
| `account.preferences.desktop.read-failed`, `account.preferences.desktop.loading`                                                                                                                                                              | The mockup draws no failed or pending read of the desktop app settings.                                    |
| `account.preferences.desktop.version-checking`, `account.preferences.desktop.version-downloading`, `account.preferences.desktop.version-ready`, `account.preferences.desktop.version-unavailable`, `account.preferences.desktop.version-line` | The mockup draws only the latest-version line; the other outcomes of `checkForUpdates` follow its wording. |     | `account.user-menu.avatar-unknown`, `account.user-menu.avatar-online`, `account.user-menu.avatar-away`, `account.user-menu.avatar-dnd`, `account.user-menu.avatar-invisible`, `account.user-menu.avatar-disabled` | Texts of the avatar brick, taken from its defaults. |

Status message (`account.status-message.*`, the mockup's French elsewhere):

| Unit                                                                           | Reason                                                                                                     |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `outdated`, `outdated-text`                                                    | The mockup draws no message changed elsewhere (`412`); worded as the profile's conflict.                   |
| `unconfirmed`, `unconfirmed-text`                                              | The mockup draws no lost answer; the warning follows the reads again that did not confirm it.              |
| `failed`, `clear-failed`, `failed-text`                                        | The mockup draws no refused save or clear.                                                                 |
| `read-failed`, `retry`                                                         | The mockup draws no failed read; `Retry` is the mockup's word.                                             |
| `text-control`, `text-invisible`, `text-too-long`, `clear-after-required`      | The contract's rules (`StatusMessageText`); the mockup checks nothing.                                     |
| `cleared-on`                                                                   | A `clearAfter` a later contract adds, shown by its `clearsAt`.                                             |
| `cleared-text`                                                                 | `Compte.dc.html`'s sentence, also used after a clear from the menu, which toasts nothing in `App.dc.html`. |
| `close`                                                                        | Name of the dialog's close button, the brick's text.                                                       |
| `count`, `summary`, `shown`, `cleared-after`, `after-*-inline`                 | The mockup's concatenations (`n / 80`, `Affiché : …`, `… · effacé après 1 h`) as placeholders.             |
| `account.user-menu.label-message`, `account.user-menu.label-no-status-message` | The mockup's rail name with the message; the second without a known presence.                              |
| `colleague-label`                                                              | The mockup draws no colleague's message; `Message de statut`, its field label, as the spoken prefix.       |

Profile section (`account.profile.*`):

| Unit                                                                                                                                                                                                                                                         | Reason                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `name-required`, `name-too-long`, `display-name-too-long`, `job-title-too-long`, `time-zone-invalid`                                                                                                                                                         | The mockup checks no field.                                                                                                   |
| `time-zone-placeholder`, `time-zone-search`, `time-zone-empty`, `time-zone-results`                                                                                                                                                                          | Texts of the combobox brick; the mockup's select has 4 options and no search.                                                 |
| `save-failed`, `save-failed-text`, `conflict`, `conflict-text`, `photo-conflict-text`                                                                                                                                                                        | The mockup draws no refused or overtaken save.                                                                                |
| `photo-too-large`, `photo-too-large-text`, `photo-invalid`, `photo-invalid-text`, `photo-failed`, `photo-failed-text`                                                                                                                                        | Limits of the contract (`profile-media.yaml`); the mockup draws no refused upload.                                            |
| `refresh-failed`, `refresh-retry`                                                                                                                                                                                                                            | The mockup draws no failed reread after a write.                                                                              |
| `status-failed`, `status-failed-text`, `status-unavailable`                                                                                                                                                                                                  | The mockup draws no refused presence and no state without realtime.                                                           |
| `save-unconfirmed`, `photo-unconfirmed`, `photo-unconfirmed-text`, `email-change-unconfirmed`, `email-change-unconfirmed-text`, `code-send-unconfirmed`, `code-send-unconfirmed-text`, `code-maybe-sent-to`, `delete-unconfirmed`, `delete-unconfirmed-text` | The mockup draws no write whose answer was lost.                                                                              |
| `photo-load-failed`, `photo-retry`                                                                                                                                                                                                                           | The mockup draws no failed read of the photo; `Retry` is the mockup's word.                                                   |
| `email-taken`, `email-throttled`, `code-required`, `code-wrong`, `code-send-failed`, `code-send-failed-text`, `email-change-failed`, `email-change-failed-text`                                                                                              | Refusals of the contract (`auth.yaml`); `code-wrong` is Auth's wording of the same refusal, `email-throttled` the contract's. |
| `email-back`                                                                                                                                                                                                                                                 | The mockup's line 626 wording, with an English source distinct from `email-change`.                                           |
| `delete-leave-one`, `delete-owner-other`                                                                                                                                                                                                                     | The mockup's sentences for one organization left and several owned.                                                           |
| `delete-check-failed`, `delete-check-failed-text`, `delete-owner-failed`, `delete-owner-failed-text`, `delete-owner-failed-any`, `delete-failed`, `delete-failed-text`                                                                                       | The mockup draws no refused deletion.                                                                                         |
| `loading`                                                                                                                                                                                                                                                    | The mockup's skeleton label (`Compte.dc.html` line 83), with this id.                                                         |

Security section (`account.security.*`):

| Unit                                                                                                                                                                                                                                                                                                                   | Reason                                                                                                                                                         |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `keys-list`, `key-added-used`, `key-added-unused`, `key-remove`, `key-remove-label`, `remove-key-title`, `remove-key-description`, `key-removed`, `key-removed-text`, `key-remove-failed`                                                                                                                              | The mockup draws no list of keys and no removal; the contract has both.                                                                                        |
| `key-name-title`, `key-name-description`, `key-name-label`, `key-name-placeholder`, `key-name-required`, `key-name-too-long`                                                                                                                                                                                           | The contract requires a key name the mockup does not ask for (`auth.yaml` "Nom de la clé").                                                                    |
| `key-failed`, `key-refused`, `key-expired`, `key-limit`                                                                                                                                                                                                                                                                | The mockup draws no refused key.                                                                                                                               |
| `keys-summary` (`=0`, `=1`)                                                                                                                                                                                                                                                                                            | Singular and empty forms of the mockup's `N clés : …`.                                                                                                         |
| `session-active-minutes`, `session-active-days` (`=1`), `sessions-timeout-*`                                                                                                                                                                                                                                           | The mockup shows fixed samples; the other units follow its wording.                                                                                            |
| `sessions-empty`, `session-unknown-device`, `session-revoke-label`                                                                                                                                                                                                                                                     | States and accessible names the mockup does not draw.                                                                                                          |
| `sessions-closed-one`, `session-revoke-failed`, `sessions-close-failed`                                                                                                                                                                                                                                                | Singular form, and refusals the mockup does not draw.                                                                                                          |
| `two-step-required-everyone`, `two-step-required-unknown`, `two-step-required-others`                                                                                                                                                                                                                                  | The mockup knows only the workspace organization's requirement for administrators.                                                                             |
| `app-configured`                                                                                                                                                                                                                                                                                                       | The mockup's line without ` · méthode principale`, for another primary method.                                                                                 |
| `setup-qr`                                                                                                                                                                                                                                                                                                             | The QR code's accessible name, which the mockup's placeholder (`QR code généré`) does not give.                                                                |
| `setup-code-invalid`, `setup-code-required`, `setup-expired`, `setup-expired-text`, `setup-failed`, `setup-confirm-failed`                                                                                                                                                                                             | The mockup draws no refused or expired setup.                                                                                                                  |
| `app-replaced`, `app-replaced-text`                                                                                                                                                                                                                                                                                    | The mockup draws no reconfiguration, which keeps the backup codes.                                                                                             |
| `backup-download`                                                                                                                                                                                                                                                                                                      | The mockup offers no download at the setup's step 3; the codes must be saved there too.                                                                        |
| `backup-dialog-description` (`=0`, `=1`)                                                                                                                                                                                                                                                                               | Singular and generic forms of `Les 7 codes précédents ne fonctionnent plus.`                                                                                   |
| `codes-failed`, `password-failed`, `two-step-disable-failed`, `try-again`                                                                                                                                                                                                                                              | The mockup draws no failed write.                                                                                                                              |
| `codes-file`                                                                                                                                                                                                                                                                                                           | English source file name; the French one is the mockup's.                                                                                                      |
| `password-current-required`, `password-too-short`, `password-compromised`, `password-incorrect`, `password-incorrect-attempts`, `password-locked`                                                                                                                                                                      | The mockup disables `Modifier le mot de passe` and draws no refusal; the wording follows the reauthentication dialog.                                          |
| `disable-title`, `disable-description`, `disable-confirm`, `two-step-disabled`, `two-step-disabled-text`, `two-step-still-required`, `two-step-still-required-text`                                                                                                                                                    | The mockup turns two-step verification off with no confirmation, toast or refusal.                                                                             |
| `password-unconfirmed`, `password-unconfirmed-text`, `setup-unconfirmed`, `setup-unconfirmed-text`, `two-step-enabled-unseen`, `two-step-enabled-unseen-text`, `codes-unseen`, `codes-unseen-text`, `codes-unconfirmed`, `codes-unconfirmed-text`, `two-step-disable-unconfirmed`, `two-step-disable-unconfirmed-text` | The mockup draws no lost answer; these warnings follow the read again of the section.                                                                          |
| `key-unconfirmed`, `key-unconfirmed-text`, `key-remove-unconfirmed`, `key-remove-unconfirmed-text`, `session-revoke-unconfirmed`, `session-revoke-unconfirmed-text`, `sessions-close-unconfirmed`, `sessions-close-unconfirmed-text`                                                                                   | The mockup draws no lost answer; these neutral warnings follow the reads again of the section.                                                                 |
| `provider-linked-plain`, `provider-unavailable`, `providers-empty`, `providers-failed`, `providers-retry`, `providers-loading`, `provider-link-label`, `provider-unlink-label`                                                                                                                                         | States and accessible names of the providers card the mockup does not draw (no account name, a provider no longer configured, none configured, a failed read). |
| `provider-expired`, `provider-cancelled`, `provider-failed`, `provider-linked-elsewhere`, `provider-linked-elsewhere-any`, `provider-already-linked`, `provider-not-enabled`, `provider-link-failed`, `provider-link-failed-any`, `provider-unlink-failed`                                                             | Refusals of the contract (`auth.yaml`, tag `sign-in-providers`), worded after its problem titles.                                                              |
| `provider-last-method`                                                                                                                                                                                                                                                                                                 | The card's lead, as the contract's `auth.last-sign-in-method` title words the refusal.                                                                         |
| `provider-link-unconfirmed`, `provider-link-unconfirmed-text`, `provider-unlink-unconfirmed`, `provider-unlink-unconfirmed-text`                                                                                                                                                                                       | The mockup draws no lost answer.                                                                                                                               |
| `provider-continue-heading`, `provider-continue-pending`, `account.route.provider-continue`                                                                                                                                                                                                                            | The link continuation page is not in the mockup.                                                                                                               |
