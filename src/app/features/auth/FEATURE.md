# Auth

## Purpose

The public entry screens of the mockup (`Main`, `Otp`, `Mfa`, `Inscription`, `MotDePasseOublie`,
`Reinitialisation`, `Deconnexion`, `Organisations` and `Bureau`): sign-in by password, provider,
company SSO or e-mail code, the two-step challenge, sign-up and its address verification, the
forgotten and reset password, the signed-out screen with the accounts remembered on the device,
the choice or creation of an organization, and the Cadenway Desktop sign-in through the browser
(the desktop variant of `/login`, the browser confirmation and the completion in the window). Auth owns the `AuthLayout` slot contributions it binds
(theme button, creation `Sign out`, legal links). Its ownership ends once a session has an
organization: `/:org` and everything below it belong to `workspace`.

## Routes

`AUTH_ROUTES`, mounted at `''` by `APP_ROUTES`. Two branches of its root route load `AuthLayout`
and bind its slots: `/organizations/new` and every other screen. A path neither branch matches
falls through to the next application route.

| Path                                      | Screen                                                            | Guard                                        |
| ----------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------- |
| `/login`                                  | Desktop variant in a Cadenway Desktop window (see below)          | `matchDesktopSignIn` (`canMatch`)            |
| `/login`                                  | Configured providers, company SSO entry, password, e-mail code    |                                              |
| `/login/sso`                              | Work address checked with `discoverSignInMethods`                 | `leaveDesktopWindow`                         |
| `/login/code`                             | E-mail code sign-in (`Otp`, sign-in usage)                        | `leaveDesktopWindow`                         |
| `/login/two-step`                         | Two-step challenge: app, security key, backup code                | `leaveDesktopWindow`                         |
| `/signup`                                 | Account creation                                                  | `leaveDesktopWindow`                         |
| `/signup/verify`                          | Address verification (`Otp`, verification usage)                  | `leaveDesktopWindow`                         |
| `/forgot`                                 | Reset link request                                                |                                              |
| `/reset#token=…`                          | New password from the e-mail link                                 |                                              |
| `/logged-out?reason=`                     | `signed-out` (default), `expired` or `all-devices`                |                                              |
| `/organizations`                          | Organizations and received invitations; `?invitation=` stands out | `requireSession`                             |
| `/organizations/new`                      | Organization creation; `?first=true` hides the way back           | `requireSession`, `leaveWhenCreationSettled` |
| `/invite/link#token=…`                    | Join page of a reusable invitation link                           |                                              |
| `/invite/:invitationId`                   | E-mail invitation link; renders nothing                           | `openInvitation`                             |
| `/auth/federated/continue`                | Provider return imposed by the gateway                            |                                              |
| `/auth/desktop/sign-in?challenge=&state=` | Browser confirmation of a desktop sign-in                         | `stayInBrowser`, `requireSession`            |
| `/auth/desktop/approve/continue`          | Company SSO return of that confirmation                           | `stayInBrowser`, `requireSession`            |
| `/auth/desktop/complete#code=…`           | Completion in the Cadenway Desktop window                         |                                              |

`/login?next=<path>` keeps an application path (checked by `safeReturnUrl`) to open after sign-in.
`invite/link` is declared before `invite/:invitationId`: an invitation id is a UUID, `link` never is
(`members.yaml`, "Invitation link").

In a Cadenway Desktop window whose shell offers `auth.begin-sign-in`, `auth.take-verifier` and
`shell.open-external` (`@core/desktop`; a shell missing one keeps the usual screens),
`/login` matches `DesktopLoginPage`. It keeps or forgets `?next=` as the regular `/login` does
(`AuthFlowStore.setReturnUrl`), so the completion opens the protected link and never an older one.
`Continue in the browser` asks the shell for a challenge and state (`beginSignIn()`), opens
`/auth/desktop/sign-in?challenge=&state=` in the person's browser (`AppLinkService.absolute`,
`openExternal`) and shows the confirmation code while it waits (`Reopen the page in the browser`,
`Cancel`). `Cancel` calls `beginSignIn()` again and discards the answer: a new attempt replaces the
pending one in the shell, so a browser that finishes the cancelled sign-in late hands over a state
the shell no longer knows (a refusal is ignored). Account creation opens `/signup` in the browser
too. The other sign-in and sign-up steps
need WebAuthn or an identity provider, which the window's webview lacks: `leaveDesktopWindow`
redirects them to `/login`, and `stayInBrowser` does the same for the browser confirmation pages
(`/auth/desktop/sign-in`, `/auth/desktop/approve/continue`) in any desktop window, whose
`DESKTOP_PAGE_EXIT` navigates nowhere, so the window never shows an identity provider nor assigns
`cadenway://` itself. A browser keeps the usual screens. The browser page compares the
confirmation code, confirms the person (`DesktopHandoffStore`) and hands a single-use code to the
window through `<scheme>://auth/callback?code=&state=`, where `<scheme>` is the desktop build
paired with the environment (`desktopScheme` of `config.json`: `cadenway` when absent,
`cadenway-staging` in staging, `cadenway-dev` with the local stack); the shell then opens
`/auth/desktop/complete#code=…` in the window, which redeems the code with the verifier the shell
holds and opens the session as any sign-in does (`AuthFlowStore.redeemDesktopHandoff`).

## Public entry points

| Entry point   | Consumers                  |
| ------------- | -------------------------- |
| `auth.routes` | app                        |
| `.`           | workspace, account, search |

`.` exports `withSessionLock`, the cross-tab session lock that serializes organization switches with
the session cookie; `underLock`, which sends a request inside a locked operation so the lock's end
cancels it; `WriteOutcomeUnknownError`, the failure of an exclusive operation the lock's bound cut
short; `SessionMutation`, which runs a session mutation under that lock behind the uncertainty
fence, and `SessionUnconfirmedError`, the fence's refusal; and `SignOut`, which closes the session under that lock and opens
`/logged-out?reason=signed-out` with a replacing navigation (the account menu and the command
palette use it; a refusal resolves `false` and leaves the page as it was). `SignOut.leaveLocally()`
does the same on the device without the request: it forgets the person's device data and, given the
account whose session closed, that account's creation records in the tab, and opens the
signed-out screen; Account calls it when the sign-out request fails after the account's deletion
was scheduled, whose session the gateway already ended.

## Dependencies

- `@cadenway/api-client` (`AuthService`, `OrganizationsService`, `InvitationsService`,
  `InvitationLinkService` (`inspectInvitationLink`, `acceptInvitationLink`), `OwnershipTransferService`
  (`listReceivedOwnershipTransfers`, `acceptOwnershipTransfer`, `declineOwnershipTransfer`),
  `OrganizationDeletionService` (`listOwnedOrganizationDeletions`, `cancelOrganizationDeletion`),
  `ProfileMediaService`, `SignInProvidersService.listEnabledSignInProviders`)
  through `data-access/`; `@simplewebauthn/browser` for the security key. From api-client 1.26.0
  (contracts 0.68.0), `OrganizationApi.sendCreationChecked` reads `getCurrentUser` with its
  response headers (`Idempotency-Key-Support`), then calls `createOrganization` with an
  `Idempotency-Key` and reads `Idempotency-Key-Status` and `Retry-After`, both under the
  exclusive session lock.
- `@layouts/auth-layout` and `@layouts/auth-layout/providers` (`auth.routes` only), `@core/theme`,
  `@core/config` (`siteUrl`), `@core/api` (`readProblem`), `@core/locale`
  (`LocaleService.remember()` before the login and SSO pages hand the browser to a
  provider, so the return to `/auth/federated/continue` keeps the locale; `LocaleService.current`,
  the build's locale `signUp` sends as `language`), `@core/ui-labels`
  (`provideCadenwayUiLabels`, on the root route), `@shared/initials` (`initialsOf`, the
  organization marks of `/organizations` and `/organizations/new`), `@core/routing`
  (`AppLinkService.absolute`, the browser address the desktop sign-in opens) and `@core/desktop`
  (`DESKTOP_BRIDGE`: `supports`, `beginSignIn`, `openExternal` and `takeVerifier`, for the desktop
  variant of `/login`, its guards and `/auth/desktop/complete`).
- The desktop handoff operations of `AuthService` (api-client 1.31.0): `issueDesktopHandoff`,
  `approveDesktopHandoff`, `startDesktopHandoffSsoApproval`, `finishDesktopHandoffSsoApproval`
  and `requestReauthenticationEmailCode` through `DesktopHandoffApi`, and `redeemDesktopHandoff`
  through `AuthApi`, under the exclusive session lock like every sign-in step.

## Invariants

- The gateway cookie is the only session credential. Passwords stay in page memory, and the
  pending sign-up password in `AuthFlowStore` memory, never in storage; leaving `/signup/verify`
  without verifying forgets it.
- `signUp` sends the locale of the build as `language` (`en`, or `fr` under `/fr/`; contracts
  0.61.0): it becomes the language of the account, of the email that carries the code and of
  the later emails, until the person changes it in Account › Preferences. No other auth call sends
  it. Rollout: this ships only once the gateway that forwards `language` unchanged
  (Cadenway/cadenway-api-gateway#78) is deployed.
- Desktop sign-in (`auth.yaml`, "Desktop application sign-in"): the browser page checks the
  link's challenge (`^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$`) and state
  (`^[A-Za-z0-9_-]{16,128}$`) and sends nothing for a malformed link or when the person says the
  confirmation codes differ. The confirmation code is the first 6 characters of the base32
  (RFC 4648, upper case) of the SHA-256 of the challenge, the value both windows show. `Yes` sends
  the issue without an approval to read `details.methods` of its `403`, then asks the first known
  method (password, authenticator code, e-mail code, both codes, or the company SSO); a code that
  probe would issue is discarded. The security key is not offered: the approval takes no WebAuthn
  proof (`DesktopHandoffApprovalRequest`), and an unknown method of `details.methods` is ignored.
  The proof goes to the approval, then the approval id to the issue; the issue is never sent again
  on its own. An issued value that is not a handoff code (43 base64url characters encoding 32
  bytes) never reaches a `cadenway://` address: the person confirms again. Only `429` or a `503`
  that issued nothing (`organization.unavailable`, `upstream.unavailable`, `upstream.unreachable`,
  `upstream.circuit-open`, `upstream.unauthorized`) shows `Try again`, which reuses the unused
  approval until its `expiresAt` and asks to confirm again after it;
  `403 auth.reauthentication-required` and any other outcome ask the person to confirm again. `401`
  opens `/login?next=` back to the page.
- The `/auth/desktop/` pages carry the challenge and state of a pending sign-in in their address:
  the image serves them with `Referrer-Policy: no-referrer` (`deploy/nginx.conf`), and they load
  no third-party script.
- The handoff code exists only in the `<scheme>://auth/callback` address the page assigns: never in
  storage, an application URL, a log or the page's state. The approval id stays in page memory.
  The completion page reads `#code=`, removes the fragment from the address and the history with a
  replacing navigation before any request (when that navigation does not succeed, it shows the
  expired state and takes and sends nothing), takes the verifier from the shell (`takeVerifier()`,
  never stored) and redeems once; only `429 rate-limit.exceeded` (waited out, `Retry-After` up to
  60 s, three times at most) or one `403 auth.csrf-rejected` sends the same code and verifier
  again. `422 auth.desktop-handoff-refused`, no shell, no verifier or a malformed code show the
  expired state; any other outcome, or none, shows the unavailable one. Both offer
  `Restart sign-in` (`/login`).
- Before leaving for the company SSO, the browser page keeps
  `{challenge, state, methods, startedAt}` under `cadenway-desktop-sso-return` in the tab's
  `sessionStorage` (written and read back; a refused write keeps the page) and remembers the
  locale; `startedAt` is the `attemptSequence` it sent, `Date.now()` raised above the last one
  this tab sent. `/auth/desktop/approve/continue` reads the record (absent, malformed or older
  than 10 minutes reads as expired), clears it before the finish (when the removal fails, nothing is
  sent and `Try again` reads the record again once storage works), asks the authenticator code
  first for `sso-and-authenticator-app`, and sends the finish once only.
- Only a `200` with a session means signed in; a `202` is a two-step challenge. Its token lives in
  the flow store and the tab's `sessionStorage` (read again after a reload), never in a URL.
  Leaving `/login/two-step` without answering drops the challenge; an expired one keeps the
  screen with `Sign in again` (`auth.two-step.sign-in-again`).
- The federated continuation is redeemed once per flow store, with an empty body; the gateway
  clears the cookie on every outcome.
- The sign-in screen offers only the social providers the deployment configures
  (`listEnabledSignInProviders`, contracts 0.60.0, read once per page; only GitHub for now), in
  the mockup's order, since the gateway refuses a provider it does not configure. Nothing shows
  while the list is read or when it is empty. A read that fails, or that takes more than 8 s
  (`PROVIDERS_READ_TIMEOUT`, which cancels its request, as leaving the page does), is tried once
  more after 2 s (`PROVIDERS_RETRY_DELAY`); when that fails too, a compact warning where the buttons go says
  `The other sign-in methods could not be loaded.` with `Retry`, which reads the list again,
  since a person whose only method is a linked provider could not sign in otherwise. The
  password form, the e-mail code and company SSO stay usable throughout. A provider signs
  in only to an account that linked it from Account › Security (`Sign-in providers`, owned by
  Account).
- The sign-up screen reads `listEnabledSignUpProviders` separately and offers GitHub only when
  available. A failed discovery leaves email sign-up usable. Before handing the browser to GitHub,
  it requires the shared terms checkbox and remembers the locale. The browser-bound sign-up uses
  the ordinary federated continuation and retains a pending invitation destination.
- Sign-in, its second step, the address verification, the federated continuation, sign-out and
  the session's organization switch run under the exclusive `withSessionLock`. After a creation,
  the switch to the new organization, the check that it is current and the logo upload run under
  one exclusive lock, so another tab cannot redirect the logo.
- `withSessionLock` bounds every operation once the lock is granted, so a gateway connection that
  stays open without answering cannot block sign-in, sign-out and the other tabs: a shared read
  8 s (rxjs `TimeoutError`), an exclusive operation `SESSION_WRITE_BOUND_MS` (20 s: an account
  write is an 8 s account check plus the write, and a normal write answers in well under a
  second), the entry into a created organization with a logo 60 s (`LOGO_ENTRY_BOUND_MS`, a 5 MiB
  upload on a slow connection). Past its bound the operation's requests are cancelled, its signal
  aborts, the lock is released and an exclusive operation fails with `WriteOutcomeUnknownError`:
  the gateway may still apply it, so it is never shown as a refusal.
- A sign-in step (password, code, second step, address verification, federated continuation)
  reads under the same lock, right before it is sent, which account the session holds. Cut short,
  it counts as answered only when the session read again afterwards (`checkSession`, 8 s,
  cancelled past it) proves it: an account of the step's address (the challenge's for a second
  step; any for the continuation) that is not the account the session held before, since a
  session already there proves nothing. Otherwise, a read before or after that tells nothing
  included, the problem carries `outcomeUnknown`, which the screens show as
  `Sign-in is unavailable` or, on the continuation, as `auth.federated.unconfirmed` (the sign-in
  could not be confirmed), never as a refused key or method. A sign-out cut short counts as done
  once the session reads `401`; a switch cut short (`OrganizationApi.choose`) once the current
  organization reads as the chosen one; each of these reads is bounded to 8 s, and one that
  tells nothing leaves the failure as when the gateway is unavailable. An entry into a created
  organization cut short opens `/organizations`, which reads the organizations again.
- Uncertainty fence (`SessionMutation`): every exclusive session mutation (the sign-in steps,
  sign-out, `OrganizationApi.choose` and `enterCreated`, Workspace's organization guard) runs
  through it. When one's bound expires, `withSessionLock` records, still under the lock and
  whether or not the page still waits for it, a marker every tab reads (`localStorage`
  `cadenway-session-uncertain`). It lasts `SESSION_UNCERTAINTY_MS`, 60 s from the expiry (so from
  later than the dispatch): six times the 10 s budget the gateway and the services give a public
  request (`DEFAULT_REQUEST_BUDGET_MS` of `@cadenway/nest-common`), past which they abandon it.
  Nothing clears it before: no read proves an unanswered mutation will not commit. While it
  runs, every mutation of a page shown to a signed-in person (all but the sign-in steps, which
  replace the session whatever it holds) first reads the session under the same lock, within
  8 s: still signed in, the mutation goes and the marker stays; signed out (`401`), the mutation
  is refused with `SessionUnconfirmedError` (`signed-out`) without being sent, which a sign-out
  takes as done and the other callers show as unavailable, to be tried again; no answer, it is
  refused (`unread`). Organization-scoped writes are also fenced by the gateway: the organization
  pin makes it refuse a write for another session organization (`412 organization.context-changed`).
- Residual risk: the fence only sees what a read shows when the next mutation starts. A mutation
  the gateway commits after its 20 s bound can still win over a later one that read the session
  first or was applied before it (a late organization switch moves the session back, until the
  next workspace navigation's guard reads and switches again; a late sign-out closes a session a
  later step relied on). Closing the gap fully needs ordering on the gateway: a session version
  that every session mutation sends in `If-Match` and the gateway refuses when stale. The
  contract offers none; this is proposed as a contracts follow-up (`auth.yaml`, the session
  mutations).
- A session that opens remembers its account (name and address only) in `localStorage` only when
  `Stay signed in for 30 days` (`auth.login.remember`) is ticked, then opens `?next=`, else `/<slug>` of the
  session's organization, else (a verified sign-up only) the first organization form, else
  `/organizations`. A reserved slug (`RESERVED_SLUGS` of
  `@core/routing`) always opens `/organizations`.
- The reset token is read from the URL fragment, then removed with a replacing navigation to
  `/reset`, so neither the address bar nor `router.url` keeps it; it is sent in bodies only.
- `AuthFlowStore` is provided by the auth root route and destroyed by the router when the person
  leaves the auth screens (`withAutoCleanupInjectors`), which also clears the tab's challenge
  token. `OrganizationChoiceStore` is provided by its page. A
  refused invitation waits 6 seconds for `Undo` (`auth.undo`) and is sent when the page closes.
- A failed organization list or invitation list shows its own inline error with `Retry` (`auth.retry`),
  never an empty list.
- The chooser never opens the creation on its own. A verified sign-up (`/signup/verify`) that no
  `?next=` path, organization or pending invitation claims opens `/organizations/new?first=true`,
  whose form hides the link back to the chooser; a failed invitations read opens `/organizations`
  instead. Any other session without an organization opens the chooser, whose successful empty read
  shows `auth.organizations.empty-title` and `auth.organizations.empty-text` above `Create an
organization`. `Organisations.dc.html` draws no empty chooser: this state reuses the page's own
  `cw-empty` brick, without a second action.
- When a creation succeeds but the session cannot move to the new organization, the creation page
  keeps, in the tab's `sessionStorage` through `AuthStorageService`, a recovery record
  (`cadenway-created-organization:<accountId>`, one per account: the signed-in account's id, the creation time and the
  organization fields its chooser row needs) and, when a chosen logo could not be uploaded, a lost
  logo record (`cadenway-created-logo-lost:<accountId>`: a list with one record per creation,
  each with the account id, creation time, organization id and name, at most `LOST_LOGOS_MAX` (20)
  per account, the oldest going first; never the file). A new creation adds or replaces only its
  own record, and a successful upload clears only its own; a single record an earlier version kept
  is read as a list of one. Records the previous version kept under the unsuffixed keys
  (`cadenway-created-organization`, `cadenway-created-logo-lost`) move, when first read, to the key
  of the account they name (read back; a record already kept for that account wins), and one naming
  no account is dropped. It then opens `/organizations` with the organization, the creating account's id
  and the logo flag in the router navigation state, never in the address. The chooser takes what is
  handed over only when `requireSession` confirmed, on that navigation, that the session is the
  creating account, else the stored records when they belong to that confirmed account and are
  less than 24 hours old (another account's handover and records are ignored and left for it,
  expired or unreadable records forgotten; nothing is shown while the session read failed, since
  the guard then records no account), so a reload or a later visit still offers the organization. It rewrites the history entry without the navigation state
  (back and forward cannot replay it).
- The organization is a transient `OrganizationChoiceStore.recovery`, never merged into `joined`,
  shown with `auth.organizations.created-not-opened`: its card shows above the list, also above a
  failed list and its `Retry`, until a successful organizations read lists it, which forgets its
  record; from then on only the listed record shows, its scheduled deletion and `Cancel deletion`
  included. A recovered organization whose deletion the owner's pending deletions list (scheduled
  from another session) shows as that scheduled row, with `Cancel deletion` and no way to open
  it, and is left out of the deletions shown after the list. Opening the card retries the switch's `404` like a joined organization. The mockup has
  no dismissal for it, so there is none.
- The lost logos (`OrganizationChoiceStore.lostLogos`, one per creation) do not depend on the
  recovery nor the reads: `auth.organizations.created-logo-lost` names each organization even when
  the first read already lists it. Each is a dismissible alert, dismissed on its own: it stays, across reloads and once the workspace opened, until
  the person dismisses it, which forgets its record (it does not expire; the recovery record still
  does after 24 hours, and the page clears only the recovery once the workspace opened). Each
  per-account record kind keeps, besides the signed-in account's own, at most the five most recent
  records of other accounts (unreadable ones dropped).
- A sign-out never drops a creation that may exist silently
  (`AuthStorageService.settleSignedOutCreations`, for the account whose session closed only): its
  pending entry goes at once when it was never sent; one sent at least once is first recorded as an
  `unknown` outcome (read back) and stays when that record cannot be kept. Its proof of replay
  protection goes; its created organization, lost logo and unresolved outcome records stay, bound to
  it, so the chooser and the creation page warn it when it signs in again, before it creates again.
  `AuthApi.signOut` reads `GET /v1/me` under the sign-out's lock to name that account; when that
  read fails, no creation is touched. Another account's pending creation survives, so it resumes and
  replays its key when that account signs in again.
- The creation page shows, above the form, each unresolved outcome of the signed-in account (then of
  the account a submission's read confirmed, `recovery`)
  (`auth.organization-create.unresolved`, naming the organization) with a link to the chooser
  (`auth.organization-create.unresolved-check`); another account's never shows. It is dismissed on
  the chooser only.
- While a creation runs (its pauses included) or the header's `Sign out` runs, `My organizations`
  is disabled. While a request of the creation is on its way (`OrganizationCreateStore.sending`:
  the creation itself, then the move of the session and the logo upload) or the sign-out runs,
  the route's `leaveWhenCreationSettled` (`canDeactivate`) refuses any navigation away from the
  form (the logo, Back, a typed address), and the store refuses the sign-out. Leaving would drop
  the route's `OrganizationCreateStore` while the first request may still move the session. A
  creation that only waits to be sent again can be left: its entry stays in the tab, and the page
  resumes it when it opens again.
- Keyed creation (contracts 0.68.0, `organizations.yaml` `POST /v1/organizations`, "Retries" to
  "Deployment barrier"): every sending, the first and each resend, runs under the exclusive
  session lock (`OrganizationApi.sendCreationChecked`, `withSessionLock`, at most 29 s): it reads
  `GET /v1/me` (bounded to 8 s), then the store decides synchronously, under the lock, and sends
  (bounded to 20 s); the lock is released once the creation settles, so no sign-in, sign-out or
  organization switch of any tab runs between the read and the creation. The store sends only
  while the page is open, no sign-out of the page has started, the read names the entry's account
  and the 1-hour deadline has not passed, all checked after the read; it writes neither the proof
  nor an entry otherwise. A submission whose read names an account the tab keeps a creation pending
  for (the page could not read the account when it opened) sends neither the draft nor that
  creation: the page shows the pending body on the last step instead of the draft and resumes it.
  Every new key (a submission, the renewal after `user.not-synchronized`, an entry never sent) is
  admitted, under the lock and for the account the read confirmed, only once the page has shown that
  account's recovery state: an organization it created but has not opened (the result `recovery`
  opens the chooser, which offers it) or unresolved outcome records the page does not show for that
  account yet (they appear above the form, which counts as seen: the next submission sends). Nothing
  is sent meanwhile, and an entry never sent goes, its body still in the form. An entry already sent
  keeps its key, which never creates a second organization, and resumes whatever that state. A submission gets a new UUIDv7 (`uuidV7`) as `Idempotency-Key`, and its
  entry is written only then, right before its first sending. Every write of an entry before a
  sending is read back (`AuthStorageService.keepPendingCreation`): when the tab's storage cannot
  keep it (unavailable, full, refused), nothing is sent, since the contract keeps every pending
  creation there so that a reload does not lose it; a first sending then shows
  `auth.organization-create.storage-unavailable`, a resend ends with the unknown outcome. The logo
  chosen on the page stays in the running store's memory for its key, so a resend on the same page
  still uploads it; only a creation resumed after a reload has no file. `OrganizationCreateStore` keeps one
  pending entry per account in the tab's `sessionStorage`, each entry under its own key
  (`cadenway-pending-creation:<Idempotency-Key>`, `AuthStorageService`): the key, the body
  exactly as sent, the first submission instant, the submitting account id, the number of
  sendings, whether replay protection was proven, the instant before which it is not sent again,
  the next fallback pause, whether a logo was chosen (never the file) and whether the key replaced
  one refused with `user.not-synchronized`. Writing an entry rewrites no other one, and deleting it
  removes its own key, which frees space and needs no write, so no failure of one entry's update or
  removal touches another entry. A renewed key counts as kept only once every refused entry of its
  account is removed by its own key and read back as gone: until then it is never sent, and the
  creation ends with `auth.organization-create.storage-unavailable`, nothing sent, the draft kept
  (the most recently submitted entry of an account is its current one meanwhile). The shared list
  an unreleased development build kept (`cadenway-organization-creations`) is removed when read,
  never migrated. An entry whose key has a settling outcome record for its account
  (`cadenway-creation-outcomes`, `creationOutcomeSettles`) reads as gone, its own key is removed,
  and neither a resume nor the admission ever sends it again: every outcome settles, but a
  `duplicate` one only when it carries the created organization. The visit of another account never deletes an entry,
  even past its deadline: an entry is ended with the unknown outcome only once the read under the
  lock names its own account (a failed read is retried, another account holds it unsent), so its
  own account gets that outcome when it opens the page. The
  entries stay bounded (`keptPendingCreations`): entries older than 24 hours, past any replay
  record of the server, are dropped, and at most five entries of other accounts are kept, the
  oldest going first, each evicted entry removed by its own key; one sent at least once is first
  recorded as an `unknown` outcome for its account (`evictedPendingCreations`), and stays when
  that record cannot be kept. Once created, `OrganizationApi.enterCreated` reads `GET /v1/me` again under
  its own exclusive session lock before moving the session: when another account signed in
  meanwhile, the session is left as it is, nothing is shown to that account, and the organization
  is kept for the chooser of the creating account (`cadenway-created-organization:<accountId>`).
  The handover is bound to the page's lifetime (the store's destroy signal): a page left before the
  switch is sent (still waiting for the lock, or during that read) withdraws it and leaves the
  shared session as it is; a switch already sent completes, logo included, and the page, gone,
  opens nothing. The recovery record stays in both cases.
  On a `201` the store first writes that account-bound record (and `cadenway-created-logo-lost:<accountId>`
  while a chosen logo is still to upload) and reads it back, and only then deletes the pending
  entry; when the record cannot be kept, the entry stays, resendable at once, until the page's
  navigation actually landed on the organization (or the chooser) once the session moved (the
  result's `pendingKey`, which the page forgets then, as it does an entry whose deletion after the
  record could not be read back); a failed switch, another account signed in, a page left, a
  cancelled navigation or one a guard redirected elsewhere (the router's address after it is not the
  requested path) keeps it, and the recovery record too,
  so a reload or the next visit of its account resends its key, which replays the creation. When
  the `201` did not carry `Idempotency-Key-Status`, the kept entry loses its replay protection, so
  that visit ends it with the unknown outcome instead of resending a key the gateway ignored. The
  logo-pending record goes once the logo uploaded; the page clears the recovery record only once
  its navigation to the workspace (or the chooser) actually happened, and a lost logo stays for the chooser until dismissed. A reload of `/organizations/new` while the tab records an organization the signed-in
  account created but has not opened opens `/organizations`, which offers it (and says when its
  logo was not uploaded), never a form that could create it again.
  The proof of replay protection
  (`cadenway-organization-creation-proof`: account id, `supported`, `keyStatusSeen`) holds when
  the latest `GET /v1/me` of the account listed `organization-creation` in
  `Idempotency-Key-Support`, or an answer to a keyed creation carried `Idempotency-Key-Status`;
  a `201` without the header clears both. An entry records whether the proof held at its
  submission (or since, from a keyed answer); a later `GET /v1/me` without the signal changes
  only later submissions.
- Resolution (`resolveCreationAnswer`): `201` (any status header) deletes the entry and opens the
  workspace; `refused` or `replayed` final refusals delete it and show as a first answer
  (`user.not-synchronized` submits once more after 1 s with a new key, bound to the same account,
  body and chosen logo flag, written to the tab at once in place of the refused one so a reload
  during the wait resumes it, and which the admission holds, kept unsent, when another account
  signed in meanwhile);
  `422 idempotency.key-reused`
  and every terminal condition whose outcome stays unknown (the 1-hour client deadline, a resend
  without proven protection, `422 idempotency.key-expired` on a resend, a `400`, `403`, `5xx` or
  other status without the header, on the first sending as on a resend, since only an answer
  carrying the header resolves a key) open `/organizations` with
  `auth.organizations.creation-may-exist` or `auth.organizations.creation-unknown`, so the person
  checks the list before submitting again with a new key. The store first writes an unresolved
  outcome record (`cadenway-creation-outcomes`, one record per creation key: key, account id,
  organization name, outcome, time, and for a `duplicate` the created organization's id, slug and
  chooser row fields; an account may have several; the tab keeps the 20 most recent
  of every account together, `CREATION_OUTCOMES_MAX`, the oldest going first) and reads it back,
  and only then deletes the entry; when the record cannot be kept the entry stays, so the next
  visit of its account ends it again. A `201` without
  `Idempotency-Key-Status` to a resend means the key was ignored and an earlier unanswered sending
  may have created the organization too: the success stands, but the store records the
  `duplicate` outcome the same way and opens `/organizations` (not the workspace) with
  `auth.organizations.creation-duplicate`. The outcome is handed over in the navigation state with
  its account and key, and the chooser shows each, as a dismissible alert above the list, only for the
  account `requireSession` confirmed, from the handover or else from that account's record, so a
  reload or a later visit still shows it; another account never sees it. It is forgotten only when
  the person dismisses it (or the tab's bound drops the oldest record): an organization of the same
  name in the list resolves nothing, since it may be another one or the duplicate. It does not
  expire. When the `duplicate` record (with its organization, read back) is kept but the created
  organization's record is not, the entry kept beside it is settled by that record, never sent
  again, and the chooser offers that organization from it the way it offers a recovery record
  (the most recent one within the recovery's 24 hours, while the list does not show it). When the `duplicate` record cannot be kept, the entry, never proven honoured, stays even
  once the session moved to the organization; the chooser
  (`AuthStorageService.settleUnresolvedCreation`) and the creation page both end such an entry of
  the confirmed account with the `unknown` outcome, recorded and read back before the entry goes,
  without sending it again; when that record cannot be kept either, the chooser still warns from the
  entry. Dismissing a warning removes the entry of its key first (a warning always ends it), then
  its record; while the entry cannot be removed, the record stays, so the entry stays settled.
  Dismissing a `duplicate` warning whose organization the list does not show yet first keeps that
  organization as the account's recovery record (read back, never in place of another
  organization's), so the chooser still offers it after a reload; when that cannot be kept, the
  warning is hidden in memory only and its record stays.
  `422 idempotency.key-expired` and `429 organization.keyed-creation-limit-reached` on the first
  sending show `auth.organization-create.clock-wrong` and `auth.organization-create.creation-limit`.
  Temporary conditions keep the entry and resend the same key and stored body, never a body
  rebuilt from the form, only while the proof holds, the deadline has not passed and `GET /v1/me`,
  read again under the lock after every wait, names the entry's account: no answer (20 s,
  `CREATION_ANSWER_BOUND_MS`) waits 2 s; `409 idempotency.request-in-progress` waits `Retry-After`
  or 5 s; `429`/`503` without the header and the keyed limit on a resend wait `Retry-After`, or
  30 s doubling up to 5 minutes; a `401` waits for the same account to sign in again (the session
  is read every 30 s, and `Sign in again` returns to the page), shown as
  `auth.organization-create.sign-in-again-text`; the other pauses show
  `auth.organization-create.retrying`. No pause runs past the deadline. Another account signed in
  holds the entry unsent (`auth.organization-create.held`) and lets that account create its own;
  its own account resumes it. A reload, or coming back to the page, shows the pending body again on
  the last step and resumes it within the deadline; when the session read of that resume fails, the
  form stays pending and the read runs again while the page lives (after 2 s, shown as
  `auth.organization-create.retrying`, or every 30 s after a `401`, shown as the sign-in state).
  Every entry is stored before its sending with
  the longest fallback pause already set (5 minutes from the sending, `FALLBACK_PAUSE_MAX_MS`, the
  contract's ceiling); the pause an answer asks for then replaces it, read back, and a reload follows
  that confirmed pause. When that write fails, it is tried once more; if it still fails and the
  stored pause is shorter than the pause asked for (a long `Retry-After`), the creation ends with the
  unknown outcome, never sent again, once that outcome is recorded (two attempts, read back): only
  then its own key is removed, and when that removal fails the record settles it. Decision: when the
  storage refuses both the longer pause and the outcome record, the entry stays, the last durable
  evidence of its key, since preventing a silent duplicate takes priority over honouring a long
  `Retry-After` across a reload; this page follows the pause in its memory, and a reload resends
  the same key no earlier than 5 minutes after its sending, which the server replays or answers as in
  progress, never as a second organization. Otherwise this page keeps following the pause in its
  memory, and a page opened later (a reload) waits the stored pause (5 minutes from the sending,
  unless an answer's shorter pause was stored since) before its first resend: a resumed entry is
  resent at once only when its stored pause proves it is due. An explicit
  sign-out settles only the entry of the account whose session closed (see the chooser above); a
  creation paused during the header's sign-out sends nothing until it
  settles, and the sign-out waits for a sending under way to release the session lock. Rollout: this ships only after the gateway that honours the key
  (Cadenway/cadenway-api-gateway#89) and organization-service (Cadenway/cadenway-organization-service#67)
  are deployed, and after the contract's integration check of the deployment barrier.
- `Sign out` (`auth.organizations.sign-out`), which `Organisations.dc.html` draws in the header before
  the theme button, is a header action of `/organizations/new`: that route binds its own layout
  slots and provides `OrganizationCreateStore`, which the page and `Sign out` share. The store
  refuses a sign-out during a creation and a creation during a sign-out, and the person cannot
  leave the form while either runs. A successful sign-out forgets the device data and opens the
  signed-out screen; a failed one shows `auth.organizations.sign-out-failed` on the form and is gone when
  the form opens again. The chooser shares the other screens' slots, so its `Sign out` sits at the
  top of its card. It behaves the same way: success forgets the device data and opens the
  signed-out screen even if the chooser closed meanwhile; failure keeps the person on the chooser
  with `auth.organizations.sign-out-failed`.
- A sign-up replaced by a newer one (`auth.sign-up-replaced`) returns to
  `/signup?reason=sign-up-replaced`.
- Organization creation keeps a single draft across Organization, Team and Invitations. The
  optional invitations are validated and deduplicated as they are added. Domain suggestions use
  only addresses already in the draft. The last step submits the organization and optional Member
  invitations together; the API may skip individual addresses. Address conflicts return to the
  organization name and preserve the draft. The step layout is not drawn by `Organisations.dc.html`,
  which shows one form; the fields, copy and team size cards follow it.
- A creation opens `/<slug>?onboarding=start`, which asks Onboarding's assistant to open
  (`OrganizationCreateStore` builds it); a reserved slug opens `/organizations` without the
  parameter. A creation whose logo could not be uploaded adds `notice=logo-upload-failed` to the
  destination's query (built as a `UrlTree`, so it joins `onboarding=start`), which the home screen
  explains.

- The join page (`/invite/link`, contracts 0.51.0, gap B12) is not in the mockup; it follows the
  chooser's invitation row and the invitation e-mail's `Join <organization>`. `JoinLinkStore` is
  provided by the page. The token is read from the URL fragment (`#token=<token>`), which no
  server receives, kept in the tab's `sessionStorage` (`cadenway-invitation-link-token`) and
  removed from the address bar with a replacing navigation to `/invite/link`; it reaches the API
  in bodies only (`inspectInvitationLink`, `acceptInvitationLink`), never in a URL or a query.
  The link is read without a session; the session is read on its own (`401` is signed out).
  Signed out, `Sign in to join` and `Create an account` keep `/invite/link` as the path to open
  once the session opens (`cadenway-sign-in-return`), where the kept token is found again; the sign-up screen's link to the sign-in screen passes that path as `?next=` (`AuthFlowStore.returnUrl()`), since the sign-in screen replaces the kept path with its query.
  Signed in, it names the account and warns, before trying, an address outside the domain the
  link is kept to. `Join <organization>` joins (retrying `404 user.not-synchronized` for a few
  seconds; a person already a member gets their membership as it is), then moves the session to
  the organization (`choose`, retried while the membership propagates) and opens `/<slug>`, or
  `/organizations` when the move fails. A link that does not work (`404`, or a page without
  token), expired (`409 invitation-link.expired`, with its date), is kept to another domain
  (`403 invitation-link.email-domain-mismatch`, naming it) or whose organization has no seat left
  (`409 organization.seat-quota-exceeded`) says why; `429` and an unavailable gateway offer
  `Retry`. A successful join, and a link that no longer works or expired, forget the kept token, only while it is still the one that join sent (a link opened in the tab since keeps its own). Leaving the page abandons the join: an acceptance answered later neither switches the session nor opens anything, and a session switch already asked for is withdrawn while it waits for the session lock or for a retry (`OrganizationApi.choose` takes an `AbortSignal` aborted with the page), and checked again right before its request.

- The transfers of ownership proposed to the person (contracts 0.51.0, gap B12) are answered on
  the chooser, next to the invitations: the mockup has no page for the proposed owner, and
  notification-service tells them of it. This is the minimal place proposed for it, to confirm
  with design. `ReceivedTransfersStore` (provided by the page) reads every page of
  `listReceivedOwnershipTransfers`. A read answered `503 upstream.unavailable` is read once more at
  once; answered so again, it means organization-service has the transfers switched off
  (`organizations.yaml`, Rollout of the transfer: the gateway answers that `503` and the web
  application keeps the action unavailable) or is down, which cannot be told apart. Since a
  transfer may then be pending unseen, the chooser never hides it: a muted status line says
  `Pending ownership transfers could not be checked.` with a ghost `Retry`, without the alert.
  Any other failed read (another status, another `503`, no answer) shows the inline alert with
  `Retry`, never an empty list (`The transfers of ownership could not be loaded`). Each row reads, as the
  contract words it, `<owner> offers you to become the owner of <organization>`, with its expiry,
  `Decline` and `Accept`; one answer runs at a time. An acceptance reads the organizations again,
  which then show the person as owner, and says `You are now the owner of <organization>.`; a
  transfer no longer pending (`404 ownership-transfer.not-found`,
  `409 ownership-transfer.not-pending`) leaves the list with
  `This transfer of <organization> is no longer pending.`, followed, for an acceptance, by the
  role the organizations read again show (`Your role in <organization>: Owner.`); a failed read of the organizations proves no membership, so the notice then says the role could not be confirmed and offers `Retry`, never `You are not a member`; a definite
  refusal keeps it with `Your answer could not be sent. Try again.`.
- An answer of unknown outcome (`isUnknownWriteOutcome`: no answer, `408`, `5xx`,
  `409 idempotency.request-in-progress`) is never called a failure nor followed by a blind
  `Try again`: the transfers are read again, and only that read settles it. Still listed, the
  row stays with `Your answer about <organization> may not be recorded yet: the transfer still
shows as pending.`; no longer listed, it leaves as above, an acceptance adding the role the
  organizations read again show; a failed reread says the answer may not have been recorded and
  reads the transfers (and, for an acceptance, the organizations) again.

- The deletions the owner scheduled (contracts 0.56.0, gap B12) are cancelled on the chooser,
  where Organization's `Delete organization` leads: the mockup draws no picker state for them,
  so this is the minimal place proposed for it, to confirm with design. An owned organization
  whose deletion is pending (its `deletion` in `listMyOrganizations`, or listed by
  `listOwnedOrganizationDeletions`, read by `OwnedDeletionsStore`, provided by the page) cannot
  be opened: its row, not a button, with a muted mark and no role line, says
  `Deletion scheduled for <date>` and offers `Cancel deletion`. A pending deletion of an
  organization the list does not show is added after it. A read of the deletions answered
  `503 upstream.unavailable` is read once more at once; answered so again (the deletion switched
  off or an outage, which cannot be told apart), it shows no alert but a muted status line,
  `Scheduled deletions could not be checked.`, with a ghost `Retry`; any other failed read
  (another status, no answer) shows its own inline alert with `Retry`
  (`The scheduled deletions could not be loaded`). Either way the deletions the
  organizations' own `deletion` knows still show. Nobody else
  sees the organization: the gateway no longer lists it to them. One cancellation runs at a time;
  once cancelled (`Deletion of <organization> cancelled.`), or no longer cancellable
  (`404 organization-deletion.not-found`, `The deletion of <organization> can no longer be
cancelled.`), the organizations and the deletions are read again. An ambiguous answer (no
  answer, `408`, `5xx`, a `503` included) is never reported on its own: the deletions are read
  again, and a deletion no longer listed is looked for in the organizations read again, since it
  may have been carried out: listed again without a deletion, it is cancelled; no longer listed,
  `<organization> was deleted for good`; still pending after a `503`, the cancellation is
  unavailable right now; otherwise (still pending after a lost answer, a failed read, or lists
  that disagree) the cancellation may not be recorded yet. Any other refusal says it could not be
  cancelled.

## Known gaps

- The desktop sign-in does not offer the security key in the browser confirmation (see the
  invariants); a confirmation whose `details.methods` lists no method this version knows shows the
  unavailable state.
- `openExternal` accepts `https:` and `mailto:` only, so a local `http://localhost` build cannot
  open the browser page from a desktop window; local checks of that step need HTTPS.
- When the creation succeeds but moving the session to the new organization fails, the page opens
  `/organizations`: the person reaches the workspace from the chooser, without
  `?onboarding=start`, so the assistant never opens for that
  organization. Contract gap G1 (Onboarding's `FEATURE.md`: `getOnboarding` cannot tell who was
  offered the assistant) keeps the client from offering it there.

## Copy not taken word for word from the mockup

These units have no mockup wording, or adapt it to the contract.

| Unit                                                                                                                                                                                                                                                                                                                        | Reason                                                                                                                                                          |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth.login.unverified`, `auth.login.unavailable`, `auth.login.password-required`                                                                                                                                                                                                                                           | States the mockup does not draw: unverified address, unavailable gateway, empty password.                                                                       |
| `auth.federated.refused`, `auth.federated.unconfirmed`, `auth.federated.title`, `auth.federated.heading`, `auth.federated.pending`                                                                                                                                                                                          | The provider return screen is not in the mockup.                                                                                                                |
| `auth.two-step.code-invalid`, `auth.two-step.key-refused`, `auth.two-step.locked`, `auth.two-step.expired`                                                                                                                                                                                                                  | `Mfa.dc.html` draws no refused answer.                                                                                                                          |
| `auth.two-step.key-one`, `auth.two-step.backup-left-one`, `auth.reset.device-one`, `auth.reset.done-closed-one`, `auth.login.invalid-attempt-one`                                                                                                                                                                           | Singular forms of mockup sentences written for several.                                                                                                         |
| `auth.signup.name-required`, `auth.signup.password-short`, `auth.signup.password-compromised`, `auth.signup.replaced`                                                                                                                                                                                                       | Sign-up refusals of the contract the mockup does not draw.                                                                                                      |
| `auth.forgot.unavailable`, `auth.reset.unavailable`, `auth.reset.loading`                                                                                                                                                                                                                                                   | Failure and loading states the mockup does not draw.                                                                                                            |
| `auth.forgot.once`                                                                                                                                                                                                                                                                                                          | The mockup says the link works from this browser only; the contract lets any browser use it.                                                                    |
| `auth.reset.devices`, `auth.reset.done-closed`                                                                                                                                                                                                                                                                              | The mockup's "except this one" does not apply: the reset runs without a session.                                                                                |
| `auth.organization-create.slug-invalid`, `auth.organization-create.slug-reserved`, `auth.organization-create.slug-taken`, `auth.organization-create.invites-invalid`, `auth.organization-create.invites-limit`, `auth.organization-create.name-required`                                                                    | Creation refusals the mockup does not draw.                                                                                                                     |
| `auth.organization-create.logo-error`                                                                                                                                                                                                                                                                                       | The contract accepts PNG and SVG only; the mockup also names JPEG.                                                                                              |
| `auth.organizations.mfa-required`, `auth.organizations.gone`, `auth.organizations.action-failed`, `auth.organizations.sign-out-failed`, `auth.organizations.loading`                                                                                                                                                        | Chooser failures and loading the mockup does not draw.                                                                                                          |
| `auth.organizations.invitations-failed`                                                                                                                                                                                                                                                                                     | Wording of the section error of `Organisation.dc.html`.                                                                                                         |
| `auth.logged-out.expired-body`, `auth.logged-out.all-body`                                                                                                                                                                                                                                                                  | The mockup names the organization, its inactivity policy and the session count, which the signed-out screen does not know.                                      |
| `auth.logged-out.route-title`, `auth.two-step.sign-in-again`                                                                                                                                                                                                                                                                | `Signed out` and `Sign in again` reuse mockup words in new places.                                                                                              |
| `auth.code.help`, `auth.code.help-plain`                                                                                                                                                                                                                                                                                    | The mockup names the sender `no-reply@cadenway.example`, an address the runtime configuration does not provide.                                                 |
| `auth.signup-verify.unavailable`                                                                                                                                                                                                                                                                                            | A verification failure the mockup does not draw; the sign-in wording does not fit sign-up.                                                                      |
| `auth.signup.email-invalid`                                                                                                                                                                                                                                                                                                 | `Inscription.dc.html` draws no invalid address; the sign-in wording names "your account".                                                                       |
| `auth.sso.email-hint`                                                                                                                                                                                                                                                                                                       | The mockup lists the recognized domains, which the contract does not expose; email fields propose no example address.                                           |
| `auth.organizations.transfer*`                                                                                                                                                                                                                                                                                              | The mockup has no screen for the proposed owner; the line follows the contract's description of `ReceivedOwnershipTransfer`.                                    |
| `auth.organizations.deletion-*`, `auth.organizations.deletions-*`                                                                                                                                                                                                                                                           | The mockup draws no picker state for a scheduled deletion; `Suppression programmée le`, `Annuler la suppression` and the not-found wording follow the contract. |
| `auth.join-link.*`                                                                                                                                                                                                                                                                                                          | The mockup draws no join page for an invitation link; `Join <organization>` is the invitation e-mail's button.                                                  |
| `auth.login.providers-failed`                                                                                                                                                                                                                                                                                               | The mockup draws no failed read of the configured providers.                                                                                                    |
| `auth.two-step.key-recognized-generic`                                                                                                                                                                                                                                                                                      | The key name is known only when the account has a single key.                                                                                                   |
| `auth.organization-create.clock-wrong`, `auth.organization-create.creation-limit`, `auth.organization-create.retrying`, `auth.organization-create.sign-in-again-text`, `auth.organization-create.sign-in-again`, `auth.organization-create.held`, `auth.organization-create.storage-unavailable`                            | States of the keyed creation (contracts 0.68.0) the mockup does not draw.                                                                                       |
| `auth.organizations.creation-may-exist`, `auth.organizations.creation-unknown`, `auth.organizations.creation-duplicate`, `auth.organization-create.unresolved`, `auth.organization-create.unresolved-check`                                                                                                                 | A creation whose outcome stays unknown, or that may have a duplicate; the mockup does not draw it.                                                              |
| `auth.desktop.title`, `auth.desktop.sign-in.invalid*`, `auth.desktop.sign-in.checking`, `auth.desktop.sign-in.unavailable*`, `auth.desktop.sign-in.retry`, `auth.desktop.approve.*`                                                                                                                                         | States of the desktop sign-in the `Bureau` mockup does not draw: malformed link, methods being read, nothing issued, SSO return.                                |
| `auth.desktop.sign-in.code-description`, `auth.desktop.sign-in.email-description`, `auth.desktop.sign-in.sso-description`, `auth.desktop.sign-in.sso-two-step-description`, `auth.desktop.sign-in.email-*`, `auth.desktop.sign-in.app-code`, `auth.desktop.sign-in.code-required`, `auth.desktop.sign-in.password-required` | The mockup draws the password confirmation only; the other methods follow its wording and the re-authentication dialog's.                                       |
| `auth.desktop.failure.*`                                                                                                                                                                                                                                                                                                    | Refusals of the approval, the issue and the company SSO the mockup does not draw; they follow the re-authentication dialog.                                     |
| `auth.desktop.login.start-failed`, `auth.desktop.login.browser-failed`                                                                                                                                                                                                                                                      | A shell that cannot start the sign-in or open the browser; the mockup does not draw it.                                                                         |
