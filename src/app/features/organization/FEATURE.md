# Organization

## Purpose

The organization settings and their 7 sections with the least role of each, their settings
navigation (the identity row and `Organization` group of the organization settings, and the
`Organization · <name>` links of the account settings), and the shell's hints about the organization's plan
and usage: the `Team plan · 18 / 25 seats` line of the sidebar footer (`organization.plan-summary.label`) and
the `Storage nearly full` banner (`organization.storage-banner.title`), and the API usage strip
Account's `API tokens` renders (`organization.api-usage.*`). It also owns which colleagues' status messages are read and kept for the screens that show
members (`ColleagueStatusStore`), whose label Account draws. The organizations menu belongs to
Workspace; billing is served by Billing.

## Routes

Workspace mounts `ORGANIZATION_ROUTES` below `/:org/organization`, inside the settings shell. Each
section has `organizationSectionGuard(<section>)` (`http/guards/organization-section/`): Workspace's
`organizationRoleGuard` with the section's least role from `ORGANIZATION_SECTIONS`
(`constants/organization-sections/`) and `ORGANIZATION_SECTION_FALLBACKS`.

| Path           | Page (`ui/pages/…`)                        | Title                  | Least role | Other guards                         |
| -------------- | ------------------------------------------ | ---------------------- | ---------- | ------------------------------------ |
| `''`           | redirects to `general`                     |                        |            |                                      |
| `general`      | `general-page` (`GeneralPage`)             | `Organization profile` | admin      | `canDeactivate: unsavedChangesGuard` |
| `members`      | `members-page` (`MembersPage`)             | `Members`              | member     |                                      |
| `billing`      | `billing-page` (`BillingPage`)             | `Billing`              | owner      |                                      |
| `quotas`       | `quotas-page` (`QuotasPage`)               | `Quotas and usage`     | owner      |                                      |
| `security`     | `security-page` (`SecurityPage`)           | `Security and SSO`     | admin      | `canDeactivate: unsavedChangesGuard` |
| `integrations` | `integrations-page` (`IntegrationsPage`)   | `Integrations`         | admin      |                                      |
| `audit-log`    | `audit-log-page` (`AuditLogPage`)          | `Audit log`            | admin      |                                      |
| `**`           | Errors' `ERRORS_ROUTES` (404 in the shell) |                        |            |                                      |

- A person below a section's least role is redirected to the first section, in the navigation's
  order, their role may open (`/<slug>/organization/general` for an administrator,
  `/<slug>/organization/members` for a member), and a guest to `/<slug>`. Workspace's
  `organizationRoleGuard('member')` on the frame sends a guest away before it renders. Each section
  route sets `runGuardsAndResolvers: shouldRecheckOrganizationRole`, so a workspace recovery that
  finds a lower role (an owner demoted while Billing is shown) redirects off the section.
- General is administrator only: every control on it writes, and `updateCurrentOrganization` and
  the logo are owner or administrator. The navigation already hides those sections; the guard covers deep links.
- Billing and Quotas are owner only because `billing.yaml` answers the owner only
  (`Organisation.dc.html` line 321); Quotas reads the same `getBillingSubscription`.
- Each page is a stub (WP0 of steps 7 and 8) showing the mockup's section title in the
  organization column (`max-w-4xl`); packages O1 to O6 replace them. General (O1), Security (O5)
  and the Audit log (O6, on contracts 0.51.0) are built. Integrations stays a stub until its
  backend exists (B7): it shows the mockup's lead under its title and an outlined "not available
  yet" state (`organization.integrations.unavailable`). The stub reads no data, so it has no
  loading or error state yet.
- A failed primary read of a section renders the default error boundary in the shell, titled
  `Could not load this section` by the mounting route's `data`.

## Public entry points

| Entry point                     | Consumers |
| ------------------------------- | --------- |
| `organization.routes`           | workspace |
| `providers`                     | workspace |
| `utils/plan-label`              | workspace |
| `ports/plan-seats`              | spaces    |
| `ports/organization-logo`       | workspace |
| `colleague-status`              | spaces    |
| `ui/components/api-usage-strip` | account   |

- `providers` publishes `provideOrganizationUsage()` (the shared `SubscriptionStore` and
  `PLAN_SEATS`, on `/:org`),
  `withPlanSummary()` (`sidebarFooter`, order 10), `withStorageBanner()` (`banners`, order 0),
  and for the settings shell routes `withOrganizationSettingsNavigation()` (`settingsNavigation`,
  order 10, the organization settings) and `withOrganizationSettingsLinks()`
  (`settingsNavigation`, order 20, the account settings).
- `provideOrganizationProfile()` shares the profile read within `/:org` across General, the
  settings navigation, and the workspace rail. `ports/organization-logo` exposes
  `ORGANIZATION_LOGO_URL` for the workspace rail in both shells. This signal is null whenever
  the logo is unavailable.
- `ports/plan-seats` publishes `PLAN_SEATS` (`PlanSeatsPort`: `seats`, a signal of the plan key
  and the free seats, never below zero, or null while the `SubscriptionStore` shows no
  subscription, as for every role but owner), so other features reuse the one subscription read.
- `utils/plan-label` publishes `planName(plan)`: `Free`, `Team`, `Enterprise`, or the key
  itself for a later plan.
- `ui/components/api-usage-strip` publishes `ApiUsageStrip` (`cw-api-usage-strip`), the API usage
  strip of Account's `API tokens` (`Compte.dc.html` lines 535-540). It provides its own
  `BillingUsageStore` and needs `WORKSPACE_CONTEXT` and the router; it shows nothing to anyone but
  an owner (see API usage strip).
- `colleague-status` publishes `ColleagueStatusStore` (see Colleagues' status messages), its
  models (`ColleagueStatusMessage`, `MemberStatusRead`, `ColleagueStatusFence`). A consumer maps
  the members of its own reads to `MemberStatusRead` in its data access, since DTO adapters stay
  with their owner.

## Dependencies

- `@cadenway/api-client`: `BillingService.getBillingSubscription` and
  `AuthenticationPolicyService.getAuthenticationPolicy` / `updateAuthenticationPolicy` through
  `data-access/`.
- Quotas, largest files: Account's `ports/account-preferences` (`injectAccountDatePattern`) for
  the upload dates; `AttachmentsService.listLargestAttachments` through
  `data-access/services/largest-files-api` (pinned with `If-Organization-Match`); `@cadenway/ui`
  `alert`, `dialog`, `empty` and `skeleton`.
- General section: `OrganizationsService` (`getCurrentOrganization`, `updateCurrentOrganization`)
  and the logo operations of `ProfileMediaService` (`getOrganizationLogo`,
  `startOrganizationLogoUpload`, `setOrganizationLogo`, `deleteOrganizationLogo`) through
  `data-access/services/organization-api`, plus Angular's `HttpClient` for the signed storage
  transfer only (never the API); `@cadenway/ui` `card`, `input`, `input-group`, `select`,
  `skeleton`, `spinner`, `textarea` and `toast`.
- Workspace's `ports/workspace-context`, `ports/workspace-refresh` (General) and
  `http/guards/organization-role`, Errors' `errors.routes`,
  `@shared/unsaved-changes`, `@shared/initials` (the organization's initials),
  `@shared/batch-outcomes` (the invitation adapter matches each
  address sent to its own result), `@core/locale`'s `retryMomentOf` (when a batch refused by the replay
  record budget may be sent again).
- `@cadenway/ui` (`banner`, `button`) and `@cadenway/icons`.
- Colleagues' status messages: `MembersService.getMember` through `data-access/services/members-api`
  (`MembersApi.status`, passive and organization-pinned), `RealtimeConnection.memberStatusMessageChanges`
  and `reconnected` (optional), and Account's `ui/components/status-message-label`.
- Members section: `MembersService` (`listMembers`, `changeMemberRole`, `removeMember`) and
  `InvitationsService` (`listInvitations`, `inviteMembers`, `getInvitation`, `resendInvitation`,
  `revokeInvitation`) through `data-access/services/{members-api,invitations-api}`; Core's `OrganizationPin`
  (`organizationChanges`) and write classifiers (`isUnknownWriteOutcome`,
  `isDroppedOrganizationWrite`) for the invitation writes, `InvitationsStore`'s optional
  `MembersStore` and `SubscriptionStore` (read again when an invitee may have joined), and
  `RealtimeConnection.presences`
  (optional) for the presence dots and tabs; `@cadenway/ui` `alert-dialog`, `avatar`, `badge`,
  `dialog`, `empty`, `input-group`, `select`, `skeleton`, `table`, `tabs`, `textarea`, `toast` and
  `tooltip`.
- General section, transfer of ownership: `OwnershipTransferService` (`getOwnershipTransfer`,
  `requestOwnershipTransfer`, `cancelOwnershipTransfer`) through
  `data-access/services/ownership-transfer-api` (pinned), `MembersService.listMembers` through
  `MembersApi.all` for the candidates, Account's `reauthentication` entry
  (`ReauthenticationService`, `ReauthenticationCancelledError`); `@cadenway/ui` `dialog` and
  `select` (`cw-select-group`).
- General section, deletion of the organization: `OrganizationDeletionService`
  (`getOrganizationDeletionImpact`, `scheduleOrganizationDeletion`,
  `listOwnedOrganizationDeletions`) through `data-access/services/organization-deletion-api`
  (the impact and the scheduling pinned), Account's `reauthentication` entry, the router for
  Auth's picker (`/organizations`); `@cadenway/ui` `alert-dialog`, `button` and `skeleton`.
- Members section, invitation link: `InvitationLinkService` (`getInvitationLink`,
  `createInvitationLink`, `regenerateInvitationLink`, `disableInvitationLink`) through
  `data-access/services/invitation-link-api` (pinned), Core's `AppLinkService` for the address,
  Account's `ports/account-preferences` for the expiry date; `@cadenway/ui` `alert`, `checkbox`,
  `input-group`, `select`, `skeleton`, `switch` and `toast`.
- Quotas section: the shared `SubscriptionStore`, and `BillingService.getBillingUsage` through
  `BillingApi.usage` (pinned; `ORGANIZATION_PIN_OPERATIONS` lists it) for the page-scoped
  `BillingUsageStore`; `@cadenway/ui` `button`, `card`, `empty`, `meter`, `skeleton` and `toast`.
- API usage strip (`ui/components/api-usage-strip`, rendered by Account's `API tokens`): its own
  `BillingUsageStore`, Workspace's `ports/workspace-context` and the router; `@cadenway/ui`
  `button`, `meter` and `skeleton`.

- Billing section: `BillingService` (`listBillingInvoices`, `startBillingCheckout`,
  `listBillingPlans`, `getBillingSubscriptionDetails`, `updateBillingSeats`,
  `cancelBillingSeatChange`, `scheduleBillingPlanChange`, `cancelBillingPlanChange`,
  `openBillingPortal`, `submitBillingSalesRequest`) through `data-access/services/billing-api`;
  Angular's `LocationStrategy` for the portal's return path; `@cadenway/ui` `alert`,
  `alert-dialog`, `badge`, `button`, `dialog`, `empty`, `input`, `number-field` (the seat count),
  `skeleton`, `table`, `textarea`, `toast`, `toggle-group` and `tooltip`.
- Audit log section: `AuditLogService` (`listAuditLog`, `exportAuditLog`) through
  `data-access/services/audit-log-api` (both pinned with `If-Organization-Match`); Account's
  `ports/account-preferences` (`injectAccountDatePattern`) for the dates; `@shared/initials`;
  `@cadenway/ui` `alert`, `button`, `empty`, `select`, `skeleton`, `table` and `toast`.

## Invariants

- `SubscriptionStore` is provided once on `/:org` by `provideOrganizationUsage()` and shared by the
  plan line and the banner, so an owner's workspace sends one request. Billing answers an owner only,
  so nobody else sends it, and it is read again after an organization switch.
- A `403` or `404` shows nothing. Any other failure shows, in the plan line, `The plan could not be
loaded.` with `Retry`; the banner stays hidden until a retry succeeds.
- `SubscriptionStore.refresh()` reads the subscription again while the one shown stays (the
  quotas section, when it opens and before its export). It sends nothing for anyone but an owner
  or while the first read is under way, and shares a refresh under way only with the same
  organization. A generation of the subscription, moved by every read, `retry()`, `set()` (Billing's
  payment confirmation) and refresh, binds each refresh: its outcome is dropped once the
  subscription changed after it was sent, or the organization or the owner role did. A `403` or
  `404` clears the subscription shown for that organization (`current` null and `failed` false, as
  for a first read refused so, which hides the plan line, the banner and the quota alert) until a
  newer subscription; any other failure keeps it and sets `refreshFailed` until a newer one
  replaces it.
- The banner shows from 90 % of the storage quota, in gigabytes of 10^9 bytes. `Later` and the
  close button hide it for the tab's session and the organization (`sessionStorage`,
  `cadenway-storage-banner-dismissed:<organizationId>`). `Manage quotas` opens
  `/<slug>/organization/quotas`.
- Billing requests carry the workspace organization pin (see Core).
- `SubscriptionStore.quotaCritical` holds while the seats or the storage use at least 90 % of
  their limit (the mockup's critical zone, `Organisation.dc.html` lines 1636-1647). The
  `Quotas and usage` item then carries the red `Critical quota` alert. Only an owner reads the
  subscription, so only an owner, who alone sees that item, gets the alert.
- The identity row reads `<plan> plan · <n> members` with the subscription's used seats, as the
  mockup's `orgSubtitle` does (line 1738), and `<plan> plan` for whoever may not read billing.
  It shows the organization logo with initials as a fallback. It shares the same image read as
  General and the settings rail, so a confirmed replacement or removal updates all three.
- The navigation items and the account settings' links are filtered with `WORKSPACE_CONTEXT.can()`
  and the least role of `ORGANIZATION_SECTIONS`; a group without any section is not rendered, its
  heading included (a guest gets no `Organization · <name>` group).
  The settings shell has no `cw-sidebar`, so the items are links styled as the mockup draws them,
  not `cwSidebarItem`, which requires one.
- `general` keeps unsaved edits through `unsavedChangesGuard`; its page asks with Workspace's
  `cw-discard-changes-dialog` while its form differs from the saved organization (see General).
- A write the gateway guards with a recent authentication (`updateAuthenticationPolicy`, package
  O5) runs through Account's `ReauthenticationService` (`reauthentication` entry), which Workspace
  provides on the organization settings route with its dialog.
- Security shows only what the contract serves: the `Authentication policy` card with the two
  two-step switches and `Idle session timeout`. The SAML card, `Test connection`, `Enforce SSO`
  and the allowed sign-in methods (gap B13) are not rendered. The page-scoped
  `AuthenticationPolicyStore` reads the policy of the workspace organization (the primary read,
  keyed by its id, so a page reused for another organization reads and resets to that one's; a
  failure reaches the route's error boundary) and saves only the changed members from the version
  read (`If-Match`). A save is bound to the organization shown when it starts and to the page:
  after a switch or once the page is gone it sends nothing more, the retry after a
  reauthentication included, drops any late answer and toasts nothing. The card is a form with the
  `Unsaved changes` footer, `Cancel` and `Save`, where the mockup applies each control at once.
  The administrators' switch keeps its own choice; `everyone` shows it on and disabled without
  changing it, so turning `all members` on then off is clean, and the sent requirement is
  `everyone`, else `admins`, else `nobody`. A two-step requirement a later contract adds is not
  shown as `nobody`: a note says the current rule cannot be shown, both switches stay disabled
  until `Choose a new rule`, and only then is the requirement sent (`nobody` if both stay off). A
  timeout a later contract adds shows nothing selected and is sent only once another option is
  picked. Leaving while a change is on its way to the gateway, which may still apply it, never
  offers `Discard`: the page waits for it, then leaves once it is saved or asks once it is
  refused. A save waiting only for the reauthentication dialog sent nothing, so `Discard` is
  offered at once and cancels it. A save of the timeout toasts the mockup's
  `Session policy updated` with the new timeout; a save of the two-step requirement alone toasts
  `Two-step verification policy updated`. A `412 request.version-mismatch` reads the policy again
  and toasts the conflict, a `409 auth.two-step-not-enabled` toasts why, any other refusal toasts
  the failure and keeps the edits. A closed reauthentication dialog and a
  `412 organization.context-changed` (or a switch in progress), which the workspace recovery
  handles, keep them silently. A recovery reruns the route on the same URL, which
  `unsavedChangesGuard` lets through without asking.

### General (`general`, package O1)

- `GeneralPage` provides the page-scoped `OrganizationProfileStore`. It shows only the `Identity`
  card the contract serves: the logo, `Name`, `Address` (the page host, then the slug),
  `Description (optional)` with its `N / 280` count of the trimmed text, `Website` and
  `Default language` (Français, English, Deutsch with their flags), and the `Unsaved changes`
  footer with `Cancel` and `Save`, then, for the owner, the `Danger zone` with the transfer of
  ownership and the deletion of the organization (see below). The verified domains card (gap B10)
  is not rendered.
- The shared profile is General's primary read, keyed by the workspace organization. A switch
  reads the next one. Its failure reaches General's route error boundary and retry starts a new
  read. The logo image is keyed by `<organization id>:<logo id>`, so a save that keeps the logo
  reads no image. A replaced read is aborted, and the object URL is revoked once another is shown,
  as soon as the organization has no logo, or when the workspace is destroyed. When the image is
  unavailable, the tile shows the initials of the saved name, from
  `@shared/initials` (the first letters of its first and last words).
- The draft is kept apart from the saved organization it started from. When a read brings a newer
  organization (the reread after a logo change or after a stale version), each field the person
  changed keeps their edit and every other field takes the new value; when someone else changed a
  field the person also changed, to another value, the conflict is toasted (instead of the logo's
  success); the comparison uses the draft as it is when the read settles, so an edit made while
  the write ran counts. The draft starts over only after a successful save, `Cancel`, or for
  another organization.
- A reread after a write (a logo change, a stale version, a save whose answer was lost) that
  fails never reaches the error boundary: the last confirmed organization and the draft stay,
  no success is toasted, and the card shows `The latest version of the organization could not
be loaded.` with `Retry`, until a read or a save confirms the organization (another
  organization forgets it).
- `Save` sends only what changed (names and addresses trimmed, an empty description or website
  as `null`) from the version read (`If-Match`). The form checks the contract's rules before
  sending (a name of 1 to 120 characters, a slug of 2 to 63 lowercase letters, digits and single
  dashes, a description of 280 characters at most, an absolute `https` or `http` website); an
  invalid submit shows the errors and focuses the first. `409 organization.slug-taken`,
  `422 organization.slug-reserved` and a `400 request.invalid` issue on a form field show on that
  field. `412 request.version-mismatch` reads the organization again, merges it into the draft and
  toasts the conflict; any other refusal toasts the failure and keeps the edits; a
  `412 organization.context-changed` (or a switch in progress) keeps them silently for the
  workspace recovery. A save whose answer is lost (no status, `408` or `5xx`) reads the
  organization again before reporting: when it holds the change the save counts as done (a
  committed new slug is followed), otherwise it is a failure.
- A successful save asks Workspace to verify the organization again (`WORKSPACE_REFRESH`), so the
  settings identity row and the shells show a new name. Once a save or a reread shows an address
  other than the workspace's, the page opens it: a navigation the person started meanwhile goes on
  when it leaves for another organization, or is redirected below the new address; otherwise the
  page moves itself to `/<new slug>/organization/general`, replacing the old address in the history
  and keeping the query, without asking to discard (the page and its draft stay). The `/:org`
  guards then verify and commit the organization again.
- The logo applies at once, as the mockup does: a PNG or SVG of 1 byte to 5 MiB is reserved
  (`Idempotency-Key`), sent to its signed destination with its fields first and no credentials,
  then published with `If-Match`; `Remove` deletes it with `If-Match`. A transfer that ends
  without an answer (status 0) publishes the same upload once before failing; a
  `409 media.upload-not-ready` fails. Each change then reads the organization again for its
  reference and version. Another file type, an empty or too large file and an image storage
  refuses (`media.unsupported-type`, `media.file-too-large`, `media.invalid-image`) toast why; a
  stale version reads the organization again. Once a change ended, the file input takes the focus.
- One write runs at a time: `Save` is disabled while a logo change runs; the logo actions stay
  focusable with `aria-disabled="true"` and do nothing while a save or a logo change runs. Every
  write is bound to the organization shown when it starts and to the page: after a switch or once
  the page is gone it sends nothing more, drops any late answer and toasts nothing. Leaving while a
  save is on its way never offers `Discard`: the page waits for it, then leaves once it is saved or
  asks once it is refused.
- A default language a later contract adds shows `Choose a language` and is sent only once another
  option is picked.
- Below 768 px the fields take one column, the logo row and the footer wrap.

#### Transfer of ownership (gap B12, contracts 0.51.0)

- The owner (`WORKSPACE_CONTEXT.role()` `owner`) sees the `Danger zone` card
  (`Organisation.dc.html` lines 213-218) with its `Transfer ownership` row; nobody else sees it
  or reads the transfer. `GeneralPage` provides the page-scoped `OwnershipTransferStore`, whose
  read of the transfer (`getOwnershipTransfer`, keyed by the workspace organization) is
  secondary: a skeleton line while read, `The transfer of ownership could not be loaded.` with
  `Retry` on failure. `404 ownership-transfer.not-found` is no transfer: the row shows the
  mockup's `You will become an administrator. The new owner manages billing.` and `Transfer`.
  A pending transfer shows `Transfer request sent: <name> must accept it by <date>.` with
  `Cancel the request` (`cancelOwnershipTransfer`, `Transfer request cancelled`); an expired one
  says when it lapsed and offers `Transfer` again.
- Until organization-service enables the transfers, every route answers
  `503 upstream.unavailable`: the row says `The transfer of ownership is not available yet.` and
  `Transfer` stays disabled; a request answered so closes the dialog with the same message.
- `Transfer` opens `TransferOwnershipDialog` (lines 695-702): `Transfer ownership of <name>?`,
  the mockup's text, `New owner` grouped into `Administrators` then `Members` (read with
  `MembersApi.all`, roles `admin,member`, every page, so every eligible member can be chosen, again at each opening; guests and the
  owner are never offered), the first one chosen as the mockup does, its note, `Cancel` and
  `Transfer ownership`, disabled only when nobody can be chosen (the mockup's
  `transferBlocked`). A failed read of the candidates shows an inline error with `Retry`.
- `Transfer ownership` sends `requestOwnershipTransfer` with `If-Match` on the organization
  version shown and an `Idempotency-Key` per user action, through Account's
  `ReauthenticationService`: `403 auth.reauthentication-required` opens its dialog, then the same
  request is sent again with the same key and version; a closed dialog says nothing. A request
  of unknown outcome (`isUnknownWriteOutcome`) keeps the dialog open, reads the transfer again,
  warns `The transfer request may not have been sent` / `Sending it again to the same person is
safe.`, and a request to the same member sends the kept key, so the gateway replays the
  original transfer instead of replacing it. `409 ownership-transfer.replay-superseded` reads the
  transfer again; `412 request.version-mismatch` reads the organization again
  (`The organization changed meanwhile`); `422 ownership-transfer.recipient-ineligible` and
  `404 member.not-found` read the candidates again and ask for someone else. Success closes the
  dialog with the mockup's `Transfer request sent` / `<name> must accept it within 7 days.`. A
  request is bound to the organization and the page: after a switch, or once the page is gone,
  it sends nothing more (the retry after the reauthentication included) and says nothing; a
  switch closes the dialog.
- The proposed owner answers on Auth's chooser (`/organizations`, see Auth's `FEATURE.md`): the
  mockup has no page for them.

#### Deletion of the organization (gap B12, contracts 0.56.0)

- The owner, and nobody else, sees the `Delete organization` row below `Transfer ownership` in the
  `Danger zone` (`Organisation.dc.html` lines 219-222; `OrganizationDeletionRow`, projected into
  `OwnershipTransferCard`). `GeneralPage` provides the page-scoped `OrganizationDeletionStore`,
  whose read of `getOrganizationDeletionImpact` (keyed by the workspace organization, pinned with
  `If-Organization-Match`; `ORGANIZATION_PIN_OPERATIONS` lists it and the scheduling) is
  secondary: a skeleton line while read, `What the deletion removes could not be loaded.` with
  `Retry` in place of the button on failure. The row reads the mockup's
  `6 spaces, 1,284 tasks and 1.2 GB of files deleted after 30 days.` (gigabytes of 10^9 bytes);
  a part the gateway names in `partial` is left out, even if a number came with it:
  without `content`, `1.2 GB of files deleted after 30 days.`; without `storage`,
  `6 spaces and 1,284 tasks deleted after 30 days.`; without both, who loses access
  (`16 members and 2 guests lose access, everything is deleted after 30 days.`).
- Until organization-service enables the deletion, every route answers `503 upstream.unavailable`:
  the row says `The deletion of the organization is not available yet.` and `Delete organization`
  stays disabled (as it does while the impact is read). The gateway answers an outage alike, so
  a scheduling answered `503` reads the owner's pending deletions first: listed, it went through
  (the picker opens); not listed, the confirmation closes with the same message; unread, it is
  uncertain (see below), never reported as not done.
- `Delete organization` opens `DeleteOrganizationDialog` (lines 703-710, texts line 1828), a
  `cw-alert-dialog` (`destructive`): `Delete <name>?`, `<n> members and <n> guests will lose access
to <n> spaces and <n> tasks. Restoration possible for 30 days, then permanent deletion.`
  (without the spaces and tasks when they are partial), the name typed to confirm under
  `Type “Atelier Nord” to confirm` (`confirmText`, compared trimmed: the action stays
  `aria-disabled` until it matches; the label's `{text}` placeholder), `Cancel`, which holds the
  focus at opening (`initialFocus="cancel"`), and `Delete organization`. The action never closes
  the confirmation itself (`closeOnConfirm` off): the page closes it once scheduled, so a refusal,
  however fast, leaves it open.
- The confirmation sends `scheduleOrganizationDeletion` with the saved name as
  `confirmationName`, `If-Match` on the organization version shown and an `Idempotency-Key` per
  user action, through Account's `ReauthenticationService`: `403 auth.reauthentication-required`
  opens its dialog, then the same request is sent again with the same key and version; a closed
  dialog says nothing. `202` and `409 organization.deletion-scheduled` (already pending) open
  Auth's picker (`/organizations`, replacing the address) without asking about unsaved edits: the
  organization is gone for everyone. A request of unknown outcome (`isUnknownWriteOutcome`) and a
  refusal saying the organization left the session (`403 organization.not-selected`,
  `404 organization.not-found`, what a retry after the commit answers) read the owner's pending
  deletions (`listOwnedOrganizationDeletions`), as the contract asks: listed, it counts as
  scheduled; otherwise an unknown outcome, or any of them when the list cannot be read, keeps the
  confirmation open with `The deletion may not have been scheduled` /
  `Confirming it again is safe.`, and an unknown outcome or a `503` keeps the key, so the same
  organization and name replay the original scheduling; a refusal the readable list does not
  contradict is a failure. `422 organization.deletion-confirmation-mismatch` shows
  `Type the exact name of the organization to confirm.` in the confirmation and reads the
  organization again (its name changed); `412 request.version-mismatch` reads it again
  (`The organization changed meanwhile`); `409 organization.deletion-replay-superseded` drops the
  key and says the deletion was cancelled since; any other refusal toasts
  `The organization could not be deleted`. A scheduling is bound to the organization and the
  page: after a switch, or once the page is gone, it sends nothing more (the retry after the
  reauthentication included) and says nothing; a switch closes the confirmation.
- The owner cancels a pending deletion from Auth's picker (see Auth's `FEATURE.md`): the mockup
  has no screen for it.

### Members (`members`, package O2)

- `MembersPage` provides the page-scoped `MembersStore` and `InvitationsStore`. Everyone from a
  member up reads the list; the owner and administrators (`can('admin')`) also change roles,
  remove members (after `Remove <name> from the organization?`), invite, and see `Two-step`
  and `Pending invitations`, which the API answers them only. A member gets a read-only table. The
  owner's row and the person's own row are never editable.
- Both stores follow the workspace organization: a switch resets the filters, the pages, the
  writes and the section skeleton (the next organization's first read failing reaches the error
  boundary), and a write that settles after it changes nothing and shows no toast. The page binds
  the invite dialog and the removal confirmation to the organization they were opened for: a
  switch closes and empties them, and a submission for another organization sends nothing. Each
  opening (and each closing by the page) starts a new dialog generation: an invite's answer
  applies only to the dialog that submitted it while it is still open, so a dialog or removal
  confirmation opened while an older invite was pending keeps its state, whatever that invite
  ends with.
  `InvitationsStore` also hears `OrganizationPin.organizationChanges`: a commit resets its writes
  at once, and each invite, resend and cancellation listens to it while pending and stays moved
  once it fired, so a switch away and back (A, then B, then A) before the answer still drops it
  silently, which comparing the current organization ids alone would miss.
- `MembersStore` subscribes to `RealtimeConnection.presenceChanges` for its lifetime, which starts
  the connection on a direct visit; the presence dots and tabs read `presences`. A presence tab's
  page that live changes leave without rows goes back to the last page with rows. It reads the
  view shown again after every realtime reconnect, the rows staying meanwhile.
- Each row shows the member's status message next to the name (desktop and cards below 768 px),
  from the page's `ColleagueStatusStore`, which every read of the view feeds and which follows the
  rows shown (see Colleagues' status messages). A member a read after a notice finds gone
  (`404 member.not-found`) is hidden like a removal, counts included, and no later page brings
  them back.
- Search and the role filter go to `listMembers` (`Administrators` is `role=owner,admin`), 8 per page
  by cursor; the store keeps the cursor of each page reached for `Previous`. The search is sent
  250 ms after the last keystroke; `Clear filters` drops a search still waiting. A presence tab,
  which the API does not offer, reads every member of the role tab once (pages of 100, at most
  2,000, with a notice when the limit is reached), then searches and pages them in the browser
  against the live presence; an absent member is offline. The role tab counts come from `counts`,
  whatever the filters. While a read is under way the counts, the summary and the range keep
  their last values, and the rows of the same view stay.
- The first read shows the section skeleton; its failure throws into the route's error boundary
  (`Could not load this section`, Retry runs the route again). A later failed read shows the
  same panel in place with `Retry`; a completed read without rows shows `No member matches`, with
  `Clear filters` when filtered. A failed invitations read keeps an inline error with `Retry`.
  The invitations list reads every page.
- Role changes, removals, resends and cancellations are optimistic: the row changes at once and
  is marked busy while sent (the role select keeps its focus); a refusal restores the confirmed
  state with the failure toast. A confirmed write is applied to every read issued before it
  settled, until a read issued after it lands, so an in-flight read cannot bring the old state
  back. The current view is read again when its answer cannot hold the write: the member is not
  on it, a role change moved them out of the role tab, or a removal on a cursor page (whose later
  cursors are dropped). A removal that empties a page opens the previous one once that read
  settles. The focus moves to the next row's remove button, or to the search when no row is left.
- A role change sends `If-Match: "<version>"`; `412 request.version-mismatch` reads the view again
  with a warning. A resend or a cancellation answered `409 invitation.answered` or
  `invitation.revoked` drops the row and reads the list again. The server has no undo, so the
  removal and cancellation toasts have none. A confirmed role change or removal reads the
  subscription again for the owner's free seats.
- Invitation writes follow the app-wide write discipline (`isUnknownWriteOutcome` and
  `isDroppedOrganizationWrite`, `@core/api`): an unknown outcome (no answer, `408`, `5xx`,
  `409 idempotency.request-in-progress`, or a `2xx` the client could not read) is never reported
  as a failure, and one read right away is not taken as the answer, since the write may still be
  under way. A cancellation of unknown outcome keeps the row hidden and busy and is sent again
  after 2, 4 and 8 s (`INVITATION_SETTLE_DELAYS_MS`; revoking again answers `204`). A resend of
  unknown outcome is never sent again (a second one within the hour is throttled): the row stays
  shown as resent and busy while the invitation is read on its own (`getInvitation`, through
  `InvitationsApi.standing`) after each of those waits. A later resend answered
  `429 invitation.resend-throttled` proves nothing (the original invitation, or any resend within
  the hour, throttles too): the invitation is read once and settled the same way; otherwise the
  toast warns `The invitation may not have been resent`, saying the invitation was sent less than
  an hour ago so it cannot be resent yet (never that it was just resent). No expiry is shown that
  the API did not answer. Once a cancellation attempt was unknown, a later refusal (a `403` after
  a role change, say) is not reported as a failure either.
- A write of unknown outcome is settled from `getInvitation`, the invitation in any state of its
  lifecycle (`Cache-Control: private, no-store`, no `ETag`): each read asks the API again and no
  answer is kept. A cancellation whose attempts all stayed unknown, or that a later refusal
  followed, reads it once: `revoked` confirms it (`Invitation cancelled`), `accepted` or `refused`
  says the invitee answered first, as `409 invitation.answered` does. A resend counts as resent
  only when the invitation reads pending with another expiry than before the unknown resend: the
  contract says a resend moves `sentAt` (the expiry is `sentAt` plus 7 days) and adds one to
  `version`, so `pending` alone, which the invitation already was, proves nothing. Read
  `accepted`, `refused` or `revoked`, it leaves the list as `This invitation is no longer pending`
  (with the members read again when accepted), without claiming whether the resend happened.
  `404 invitation.not-found`, a state this version does not know (the enum is extensible), still
  pending (or expired) without that proof, and a failed read claim nothing.
- Outcomes are claimed only from the API's own answers: `Invitation cancelled` only when a revoke
  answers success or the invitation reads `revoked`; `The invitation was accepted before it could
be cancelled` / `<email> is now a member of the organization.` (with the page's `MembersStore`
  and, for the owner, the seats read again) or `The invitation was declined before it could be
cancelled` only from `409 invitation.answered` and its `details.status` (`accepted` or
  `refused`) or from the invitation read `accepted` or `refused`; `Invitation resent` from a resend
  that answered, or from the invitation read pending with another expiry. Absence from the list
  claims nothing: it is not read from one snapshot (see the gap below). So a write of unknown
  outcome that no answer settled ends with the warning (`The invitation may not have been
cancelled` / `...resent`) and
  `The pending invitations and the members show where the invitation to <email> stands.`, the
  row is restored, and the invitations, the members and, for the owner, the seats are read again.
  The waits, and the reads of the invitation between them (through an `AbortSignal` the write
  passes to `InvitationsApi.standing`), stop once the organization changes (a switch away and back
  included, `OrganizationPin.organizationChanges` keeps the write moved) or the page is gone, with
  nothing said and nothing claimed from a read answered after that; so does a resend or
  cancellation answered after that, success or refusal. A write dropped for another session
  organization (`OrganizationSwitchPendingError`, `412 organization.context-changed`) restores the
  row, or closes the invite dialog, with no toast: the workspace recovery takes over.
- `<n> free seats` (summary) and `<n> seats available on the <plan> plan.` (dialog) show to the
  owner only, who alone reads billing (gap Q1); the invite dialog then refuses more members than
  free seats.
- The `Activity` column (gap M1, contracts 0.58.0, `members.yaml` "Last activity";
  `Organisation.dc.html` lines 254 and 269) shows each member's `lastActiveAt`, the start of
  their last five-minute window of activity in the organization. The API tells it to the owner
  and administrators only, and only once the gateway runs that version: the column shows while a
  row of the page carries the field, and is left out otherwise (a member, an older gateway).
  `null` reads `Never`; the reader's own row and a window that started less than 5 minutes ago
  (or that the clock places ahead) read `Now`; then `<n> min ago` within the hour, `<n> h ago`
  the same local day, `Yesterday`, `<n> days ago` within the week, `<n> week(s) ago` within 30
  days and `<n> month(s) ago` beyond (`memberActivityLabel`, `models/member/`). The page's clock
  words them again every 30 s without a read; a newer value shows at the next read, since
  recording an activity sends no realtime notice and moves no member version. A confirmed role
  change laid over a read keeps the latest known activity of the two (a read that overlapped the
  change may hold a newer window than its answer), `Never` only when both say so, and the read's
  when the answer lacks the field. Below 768 px the activity follows the role
  and the two-step status in the card and wraps with them, as the mockup's cards do.
- Invite lets a member type or paste addresses and remove them before sending. With an unfinished
  address, Enter can complete a domain already added to this draft. Enter on a complete address
  adds it to the list. Sending also includes the address still in the field. The role options
  explain their permissions below each name, and the closed control shows the chosen name.
  The dialog splits addresses on whitespace, commas and semicolons, keeps each once, and checks them as
  the contract does (zod's `email()`, 254 characters at most); it refuses an invalid one, none, or
  more than 50, then reads the invitations again. A `400` whose `details.issues[].path` is
  `emails.<n>` names those addresses on the field until they change or the dialog opens again. The toast counts the addresses invited and
  those skipped (already a member or invited). The dialog stays open on a refusal.
- A refused batch toasts `The invitations could not be sent`, with
  `The daily invitation limit is reached: try again later.` for
  `429 invitation.daily-limit-reached`. `429 invitation.keyed-batch-limit-reached` (the
  organization holds too many recent keyed batches, the contract's replay record budget) is a definite refusal too, never an unknown outcome:
  nothing was created, sent or stored. The dialog keeps its addresses, its role stays free, and the
  toast says `Your organization sent many invitations recently: try again at <time>.` (or
  `try again tomorrow at <time>.`) from `details.nextAvailableAt`, read by `@core/locale`'s `retryMomentOf`
  and written with its `timeParts`, or `try again later.` when the field is missing,
  unreadable, not ahead or after tomorrow. Nothing is sent again by itself.
- An address the batch answered with another outcome (`InvitationResult.outcome` beyond `invited`,
  `already-member` and `already-invited`, which the contract counts as not sent; the adapter lists
  them in `notSent`) stays in the dialog. An address the `200` answer leaves out, or gives
  conflicting results, is never counted as sent or skipped: the adapter lists it in `unknown`, and
  the dialog keeps it as after a lost answer (the uncertain warning, the role locked). The dialog
  keeps only the addresses left and its role (both
  fields are disabled while the batch is sent, so they hold the submitted snapshot; after a batch
  of unknown outcome the role stays the one sent, disabled with the `invite-role-locked` hint,
  until the dialog closes: clearing or editing the addresses does not unlock it, since a second
  send of an address the lost batch reached answers `already-invited` and keeps that
  invitation's role, which the toast never restates (it counts such addresses as skipped, already
  a member or invited)), with
  `{n} address(es) could not be invited` / `The addresses stay in the list: press Invite to try again.`,
  after the invited ones' toast when some were invited, else with the skipped count first. A batch
  of unknown outcome keeps every address in the dialog, reads the list again and warns
  `The invitations may not have been sent` / `Sending again is safe.`. A batch with addresses of
  both kinds counts only the definite ones in `{n} address(es) could not be invited` and adds
  `Some may already have been sent: sending again is safe.`.
- Every `inviteMembers` batch carries an `Idempotency-Key` (`crypto.randomUUID()`, as the other
  keyed writes), one per batch body: the organization, the role and the addresses in order. The
  gateway scopes it to the organization, the person and the operation, and replays the original
  `200` for the same body for 24 hours without sending again. `InvitationsStore` keeps the key
  while the batch's outcome is unknown (no answer, an unreadable `2xx`, `408`, `5xx`,
  `503 upstream.unavailable` while the serving release cannot replay keyed batches,
  `409 idempotency.request-in-progress`) and after a `429` (nothing is stored), so sending the
  same addresses with the same role again sends the same body under the same key, which is why
  `Sending again is safe.` holds. `429 invitation.keyed-batch-limit-reached` keeps the key as
  well: the budget check does not reserve it, the contract lets the same key run again after
  `Retry-After`, and the body is unchanged, so a later send replays correctly. A key is renewed once the body changes (addresses edited,
  another role) and after any definite answer (a readable `200`, whatever its outcomes, or another
  refusal), and dropped with the organization. `422 idempotency.key-reused` (another body under
  the key) is a fault of this client, never a refusal of the addresses: the key is renewed and the
  batch is reported as of unknown outcome, with the same warning and the role locked.
- A batch answered once the Members page is gone, in the same organization, changes no state (the
  store is destroyed) and still says what it did, as Onboarding's invite dialog does: the sent
  count, then one toast counting the addresses left, `{n} address(es) could not be invited` /
  `Invite them again from the Members page.`, or, when any has an unknown outcome,
  `{n} address(es) may not have been invited` / `Sending them again from the Members page is safe.`.
  Once the organization changed too, it says nothing.
- Contract gap of the invitations (to raise in cadenway-api-contracts): `listInvitations` pages
  are not read from one snapshot, so one traversal of the list paged by cursor, most recent first,
  can miss an invitation another resend moved ahead of the cursor, and an invitation's absence
  from it proves nothing. Writes of unknown outcome are settled from `getInvitation` instead.
- Counts pick their singular or plural text with `Intl.PluralRules($localize.locale)`, so French
  reads `0 membre` as the mockup does.

#### Invitation link (gap B12, contracts 0.51.0)

- The `Invitation link` card (`Organisation.dc.html` lines 300-316) closes the section for the
  owner and administrators (`can('admin')`), with the page-scoped `InvitationLinkStore`; a member
  neither sees it nor reads it. Its read (`getInvitationLink`, keyed by the workspace
  organization; `404 invitation-link.not-found` is the switch off) is secondary: a skeleton line
  while read, an inline `The invitation link could not be loaded.` with `Retry` on failure.
- While on, the card shows the link `<page origin>/<locale>/invite/link#token=<token>` (built by
  Core's `AppLinkService`, the token in the fragment, which no server receives), read-only, with
  `Copy` (the mockup's `Link copied` with the link's days and domain, or `Copy failed`) and
  `Regenerate` (`New link generated` / `The old link no longer works.`). The hint states the
  link's settings as the mockup's (`Restricted to @ateliernord.fr addresses, Member role, valid
for 7 days.`, or `Anyone with the link, …`). An expired link says `Expired on <date>.` and that
  `Regenerate` makes it work again.
- While off, the card offers the settings of the link to create, which the mockup does not draw:
  `Valid for` 1, 7 (default) or 30 days and `Only addresses @<domain>` with the domain of the
  person's address, checked by default, as the contract has the application propose it; the role
  is `Member`, the only one a link grants. The switch turns it on with them (`createInvitationLink`)
  or off (`disableInvitationLink`), without a toast, as the mockup's switch. To change the
  settings of a link, it is turned off and on again.
- One write runs at a time; every control is disabled meanwhile, and the switch shows the state
  being sent, put back to the link's when a write is refused. Each user action sends a fresh
  `Idempotency-Key` (`crypto.randomUUID()`). A write of unknown outcome (`isUnknownWriteOutcome`)
  keeps its key; no write is ever sent in the background, and one write at a time may be uncertain: while one is, the switch, `Regenerate` and `Copy` are disabled and the store refuses any other write. The card says `The last change of the link is being confirmed: Copy is available once it is.`, and the link is only read after each of `INVITATION_SETTLE_DELAYS_MS` (2, 4 and 8 s): the first read showing a link other than the one the write started from (none included) is shown, settles the card and ends the kept key. When the waits are spent without such a read, `The last change could not be confirmed.` shows, whether a link is shown or not, with `Reload` (one read, with the same rule: an unchanged link keeps it unsettled) and `Try again`, which repeats the same action explicitly (the same body and key for a creation or a regeneration, a new disabling for a disabling); a refused repetition leaves the first attempt uncertain, still settling. A read answered after a newer read or repetition changes nothing (a generation); it warns
  `The invitation link may not have changed` / `Doing it again is safe.`: repeating the same
  action (the same settings, or any regeneration, whatever link a reread shows since: the key belongs to the user action) sends the same key, so the
  gateway replays the original token instead of rotating again. A success drops the key, as does a definite refusal of the kept action; a refusal of another action keeps it.
  `409 invitation-link.replay-superseded` reads the link again and says
  `The invitation link changed meanwhile` / `The current link is shown.`; another refusal toasts
  `The invitation link could not be changed`. A write is bound to the organization and the page
  it started on: after a switch, or a `412 organization.context-changed`, it says nothing, and
  the key is dropped with the organization.
- Screen readers hear a row's presence as `Status: Active | Away | Do not disturb | Offline`
  (`Organisation.dc.html` line 1843), then the name once; the avatar is hidden from them.
- Below 768 px both tables become cards (header hidden, member cell full width, actions right)
  and the remove button stays visible; the search takes the full width and the toolbar wraps.
- The mockup's two tab bars (`Filter by role`, `Filter by presence`) are replaced, at the user's
  request, by two filter buttons on the search row: `Role` and `Presence` open a menu of radio
  choices with their counts (named `Administrators, 2 members`) and close on a pick; an active
  filter reads `Role: Administrators` and is followed by a `Clear the role filter` button that
  resets it to `All` and focuses the filter button. On a phone they wrap below the search and the
  menus open as the menu brick's bottom sheet.
- From 768 px the members table needs 600 px (`Role` 10rem, `Two-step` and `Activity` 8rem each,
  on one line, actions 3rem, the member cell the rest, its name and email truncated), narrower than the
  mockup's 720 px grid, so it fits without a horizontal scrollbar from a 1019 px window (a laptop's
  1024 px included, with the rail and the settings navigation); narrower tablet widths scroll it
  sideways, as the mockup does.
- Below 640 px the card headers with an action (the quota limits and their alert threshold) stack
  the action under the title instead of beside it, and a text that shares its row with an action
  asks for room before it shrinks (the API usage strip 12rem, the largest files note and the page
  headers' text 16rem), so the action wraps under it rather than squeezing it.

### Colleagues' status messages

- Contracts 0.49.0 (`members.yaml`, "Status messages"): `GET` and `QUERY /v1/members` and
  `GET /v1/members/{memberId}` carry each member's `statusMessage` and `statusMessageVersion`,
  shown next to the name in Members and in `People with access` of Spaces' share dialog. The
  mockup draws no colleague's message (only the person's own, `App.dc.html` lines 97-103, whose
  dialog says it is visible next to the name in the organization); the label follows the own
  message's pictogram and text.
- `ColleagueStatusStore` (`state/colleague-status`) is provided by the screen that shows members
  (`MembersPage`, Spaces' `ShareDialog`) and bound to `WORKSPACE_CONTEXT`'s organization: another
  organization starts over, and an answer issued before is dropped (a fence taken when the read
  starts, checked when it is merged). It makes no list read: its host merges every member read it
  makes and names the members it shows, and reads them again after a realtime reconnect.
- Merges are monotonic by `statusMessageVersion`, whatever order answers and notices arrive in: an
  equal or greater version replaces the message held, a lower one never does. A member answer
  without the fields (a gateway before contracts 0.49.0, or an account identity-service no longer
  knows) tells nothing: it never overwrites the message held, as `realtime-gateway.yaml` asks
  (`member.status-message-changed.v1`, "Merge"); a member without a held message shows none. A
  role change's answer carries no status and is not merged.
- `member.status-message-changed.v1` (`RealtimeConnection.memberStatusMessageChanges`, owners,
  admins and members only) names a member and the version of the change. A version at or below
  the one held is ignored (a repeated delivery included); a greater one is remembered and, for a
  member shown, reads `GET /v1/members/{memberId}`. After any merge, a shown member still behind
  the version noticed is read again. A read that fails or answers behind the noticed version keeps
  the message held and is tried again after 2, 4 then 8 s (`COLLEAGUE_STATUS_RETRY_DELAYS_MS`, the
  convention of `INVITATION_SETTLE_DELAYS_MS`) while the member is shown and still behind; a
  notice meanwhile reads at once and starts the waits over. The retries stop once the version is
  reached, the member leaves the view or is gone (`404`), the organization changes, or the waits
  are spent, without any error shown; the next notice, merge or reconnect starts them again. An
  organization switch clears the reads under way and ends the waits at once, and a read of the
  previous organization changes nothing when it ends, so a notice of the next organization reads
  at once even while one of the previous organization is pending.
- `404 member.not-found` drops the member's message and leaves a tombstone (`removed`): no later
  answer, older or not, brings it back. The read is passive and pinned to the organization shown
  (`If-Organization-Match`), so a switch elsewhere answers `412`, never a false `404`.
- A message is hidden at its `clearsAt` by a local timer, without a request.

### Quotas (`quotas`, package O4)

- `QuotasPage` reads the shared `SubscriptionStore` and its page-scoped `BillingUsageStore`, and
  shows only what `getBillingSubscription` and `getBillingUsage` serve: the title with the cycle
  line, `Export usage (CSV)` and the `<plan> plan limits` card with, in the mockup's order,
  `Seats` (`<used> / <limit>`, `<n> free seats. Guests do not take a seat.`), `Storage`
  (attachments only, `<used> GB / <limit> GB` in gigabytes of 10^9 bytes, with the free room, the
  room left before refusal, or the refusal beyond the limit), `API calls (month)`,
  `Automation runs (month)` and `Guests` (the count and its note, without a gauge: the contract
  states no guest limit). The stat tiles, the webhooks meter, the storage split card with
  `Increase the quota`, and the alerts and overage card are not served and not rendered. The split
  card's last row (`Organisation.dc.html` lines 420-424) stands alone below the limits: a note and
  `See files`.
- The monthly counters (`GET /v1/billing/usage`, owner only, pinned with `If-Organization-Match`)
  are a secondary read of the page (`BillingUsageStore`, `state/billing-usage`), keyed by the
  workspace organization and sent for an owner only. While it runs, the two gauges show their
  skeletons under their labels; a `503` (Billing cannot read its counters or the plan) puts one
  alert in their place, `The monthly API calls and automation runs are unavailable right now.`
  with Billing's `Retry-After` (`Try again in 30 seconds.`) and `Retry`, and any other failure
  `… could not be loaded.` with `Try again in a moment.` and `Retry`; seats, storage, guests and the
  export stay. A `403`, `404` or `412` shows nothing (the workspace recovery takes over). An
  answer off the contract (an unknown allowance kind, a negative count, an empty period) fails
  like any other read.
- The counters are read again, by whoever provides the store, when the period shown ends (a
  timer set from `period.end`, the counters starting over at midnight UTC on the first of the
  month; cleared when the store goes or the organization changes; a period already over waits a
  minute before reading again), every 5 minutes after the last read while the tab is visible
  (stopped while it is hidden, when the store goes and while no counters show), and when the tab
  is shown again (`visibilitychange`) over counters received 5 minutes ago or more. The store's
  minute clock (`BillingUsageStore.now`, an interval cleared with the store, also moved at each
  read and when the tab is shown) dates the cycle line, so a page left open follows the days and
  the month boundary; the forecast's pace is measured at `observedAt`, when the counters shown
  were received, so it does not drift while the clock moves.
- Every read of the counters (first read, switch, period end, the 5-minute reread, the reread
  when the tab is shown, `retry()`, `refresh()`) takes a rank (a generation) in the order it
  started. An answer is shown only if no read of the same organization started later has been
  shown already, so an older answer never replaces newer counters, such as a refresh sent in
  November answering after the December read of the month boundary. `refresh()` waits for a
  later read under way before deciding, and resolves `fresh` when the counters shown were read
  after it started (its own answer or a later one), `failed`, `refused` (a `403` or `404`, which
  clears the counters shown as a refused first read does) or `dropped` (another organization or
  role, or a `412`).
- A `limited` counter shows `<used> / <limit>` in the same zones as seats and storage and, by
  zone (`High: ` / `Critical: ` before it), the day the limit will be reached at the current pace
  (`High: at the current pace, the limit will be reached on November 26.`), `the monthly limit is
reached`, or `<n> left this month.`. The pace is computed client side (`limitReachedAt`,
  `models/billing-usage`): the units counted since the later of the period's start and
  `measuredSince`, spread over the time elapsed since then, projected to the limit; no forecast
  below a day of measure (too short a pace), at or over the limit, or when the projection falls
  after the period's end. An `unlimited` counter (Free's automation runs) shows its count with
  `Unlimited.`, a `contract` one (Enterprise) its count with `Set by your contract.`, both without
  a gauge. A counter measured since after the period's start adds `Counted since <date>.`: its
  count leaves out the month before it.
- The cycle line reads `Cycle from November 1 to 30, 2026 · monthly counters reset in <n> days.`
  (`in 1 day`, `today` once the period has ended), in French the mockup's `Cycle du 1er au
30 novembre 2026 · remise à zéro des compteurs mensuels dans <n> jours.`: the UTC calendar month
  the counters measure (`[period.start, period.end)`, the last day being the one before
  `period.end`), not the billing period of a paid subscription. `cycleBounds`
  (`models/billing-usage`) takes the order of the ends and the month and year written once from
  the locale's own range (`Intl.DateTimeFormat.formatRangeToParts`), leaving its separator to the
  sentence, and writes the first day of a month `1er` in French (also in `Counted since`); without
  range parts it writes both dates in full. Every usage date is written in UTC with
  `Intl.DateTimeFormat`, as the period is.
- The monthly counters do not feed the navigation's `Critical quota` alert:
  `SubscriptionStore.quotaCritical`, shared on `/:org`, reads the seats and storage only, while
  the counters are read by the page (a shared read would make every owner's workspace send it).
- `See files` opens `LargestFilesDialog` (`ui/dialogs/largest-files-dialog`, lines 739-756,
  `lg`), which provides `LargestFilesStore` and reads `GET /v1/attachments/largest` (owner or
  admin, session only) from its first page at each opening. Pages of 20 are followed by their
  cursor until 20 files are gathered, the list ends (`nextCursor` null) or 10 pages were read;
  a page with fewer files, or none, never ends the list, so `No attachments` shows only once a
  page without a next cursor ended it empty, and `Show more` reads on while it has not. A cursor
  answered back unchanged fails the read. A failed first read (`503 task.visibility-unavailable`
  among others) shows the error panel with `Retry`, which reads from the first page again; a
  failed later read keeps the rows with an inline alert whose `Retry` reads that page again. A
  read answered after an organization switch or a reopening is dropped. The rows, the summary
  and a failure belong to the organization read: an organization switch hides them at once and,
  while the dialog is open, reads the new organization's list from its first page.
- Each row shows the icon of its media type, the name, `<task key> · Attachment · <date>` and
  the size (binary KB, MB or GB); the header counts the files read and their size. A redacted
  record (a task the reader cannot open) is `Private file` with a lock, its date and its size
  only, and the adapter keeps nothing else from it even if the gateway sent more. Differences
  from the mockup the contract states: attachments only, and the task key in place of the list.
  The mockup's per-row `Remove` (deletion with undo) is not offered: `deleteTaskAttachment` keeps
  its own rules on its task, and a private file cannot be deleted from here.
- A meter is high (balise) from 80 % of its limit and critical (grenat) from 90 %, the share the
  navigation's `Critical quota` alert uses (`quotaZone`, `ui/components/quota-meters`); the page
  forces that zone on `cw-meter`, whose own critical zone starts at 95 %. Each gauge draws the
  mockup's 80 % alert mark (`marker`, decorative), which the card's `alert threshold at 80%`
  legend explains next to the title with the same mark glyph.
- The store outlives the page, so the page calls `SubscriptionStore.refresh()` when it opens over
  figures read earlier. The section skeleton shows until the first answer; a failed read (not a
  `403` or `404`) shows the section's error panel in place, whose `Retry` calls
  `SubscriptionStore.retry()`; a reread keeps the meters shown; a failed refresh keeps them with the
  note `The latest usage could not be loaded. The figures shown may be out of date.` and its own
  `Retry`, which refreshes again. A `403` or `404`, on the first read or on a refresh, shows
  nothing (the figures go), and the workspace recovery leaves the section. A failed refresh of
  the monthly counters (`BillingUsageStore.refresh()`, not a `403`, `404` or `412`) shows the same
  note; its `Retry` refreshes the subscription and the counters.
- The export is built in the browser from the rows shown (`utils/usage-csv`): `Section`, `Metric`,
  `Value`, `Limit`, `Usage or change`, one row per meter (storage in gigabytes, guests and an
  unlimited or contract counter without a limit or share, a share above 100 % written as it is
  while the gauge stops at its end), with a UTF-8 byte order mark and CRLF rows, as the mockup's
  file. The subscription and the monthly counters of the organization shown are both refreshed
  first and awaited (a first read of the counters still under way is replaced by the refresh),
  and the file holds the counters shown once the counters' refresh is `fresh`: its own answer, or
  newer counters read after the export started (never an older period). When either refresh
  fails nothing is written and the refresh note shows with `Retry`; when Billing refuses the
  counters (`403`, `404`) they are cleared, nothing is written and `Export not possible` toasts
  `Billing no longer gives you the usage of this organization.`; when the organization changed
  meanwhile nothing is written and it toasts `The organization changed during the export. Try
again.`. Numbers use
  the locale's decimal separator without grouping; the cells are separated by `;` where that
  separator is a comma (French) and by `,` otherwise. The file is `<slug>-usage-<yyyy>-<mm>.csv`
  for the current month; `Export ready` with `<file> downloaded.`, or `Export not possible`, toasts
  the outcome.
- Below 768 px the header wraps the export button under the title.

### API usage strip (Account's `API tokens`)

- `ApiUsageStrip` (`Compte.dc.html` lines 535-540) provides its own `BillingUsageStore`, so it
  reads `getBillingUsage` for an owner only; anyone else, and a `403`, `404` or `412`, sees
  nothing. It shows `API calls for <organization> this month: <used> / <limit>`, a small gauge in
  the quotas zones (high from 80 %, critical from 90 %) named `API calls for <organization> this
month` with the value `<used> of <limit>, <share>`, and `See quotas`, a link to
  `/<slug>/organization/quotas`. A count without a limit (`unlimited`, `contract`) shows with
  `Unlimited.` or `Set by your contract.` and no gauge; a count measured since after the period's
  start adds `Counted since <date>.`, as the quotas section does. The strip's store reads again at
  the period's end, every 5 minutes while the tab is visible and when it is shown over counters
  5 minutes old, and never shows an older answer over newer counters (see Quotas). While the
  read runs a skeleton strip holds
  its place (`Loading the API usage`); a `503` shows `The API usage is unavailable right now.`
  with Billing's `Retry-After`, another failure `The API usage could not be loaded.`, both with
  `Retry`, as an inline alert that leaves the tokens alone.

### Billing (`billing`, package O3)

- `BillingPage` provides the page-scoped `InvoicesStore`, `BillingDetailsStore`
  (`getBillingSubscriptionDetails` and the changes), `BillingPlansStore` (`listBillingPlans`),
  `SalesRequestStore` and `BillingCheckoutStore` (contracts 0.52.1, gap B14 closed). The shared
  `SubscriptionStore` still serves the storage in use (the details have none) and the payment
  confirmation. The section is owner only (route guard); nobody else reads or sees billing.
- The plan card (`Organisation.dc.html` lines 323-340) reads the details: `<plan> plan` with the
  interval badge (`Annual`, `Monthly`), `<price> per seat per month, billed yearly · renews on
<date>` (the price per seat and per month Billing serves, never written here), `Manage seats`
  for an `active` or `trialing` Team subscription, the seats, the next invoice (`<amount>`,
  `<date> · seats added during the year` or `renewal`), the payment method (`Visa •••• 4242`,
  `SEPA Direct Debit`, `None`) with `Edit`, and the billing details (`Invoice delivery`,
  `Billing address`, `VAT number`) with `Edit billing details`. A part Billing could not read from
  Stripe in time (`partial`) says `Not available right now` in place; an absent one says `None`
  or is left out. On Free only the seats show. A status needing attention (`past-due`, `unpaid`,
  `incomplete`, `paused`) shows a warning, the first two with `Change the payment method`.
- `Change plan` (lines 343-360) lists the catalog in its order with the allowances and the
  features (each key's copy is the contract's French, `billing-plans.yaml`; unknown keys are left
  out; `saml-sso` with `scim-provisioning` and `unlimited-audit-log` with `siem-export` share a
  line). `Monthly` / `Annual` (from two prices of the self-service plan) chooses the Checkout
  `interval`, starting on `defaultCheckoutInterval`. The Free card is `€0` in the catalog's
  currency; a plan sold on quotation says `on quote`; a self-service plan without a price for the
  interval says `Price not available` and disables its upgrade. Buttons: `Current plan`
  (disabled), `Downgrade` on Free for an active Team subscription, `Upgrade to the Team plan`
  from Free, `Contact the sales team` on Enterprise.
- Every change of the subscription (`updateBillingSeats`, `cancelBillingSeatChange`,
  `scheduleBillingPlanChange`, `cancelBillingPlanChange`) sends `If-Match` with the version shown
  and a new `Idempotency-Key`; one runs at a time and the card's buttons are disabled meanwhile.
  A change of unknown outcome (`isUnknownWriteOutcome`) is kept with its body, version and key,
  the details are read again and `The last change is not confirmed yet` shows with `Reload` and
  `Try again`; no other change starts until it settles. Reads only confirm: a read showing what it
  asked for settles it; `Try again` sends the same request, which Billing replays; a definite
  refusal of it ends it. A confirmed change merges its answer (or the `ETag` of a `204`) into the
  details and reads them again, and refreshes the shared `SubscriptionStore`
  (`SubscriptionStore.refresh()`), so the plan line, Members and Quotas show the new limits; a
  read confirming a change of unknown outcome refreshes it too. A read older than the version a
  change left is not shown over it. `412 request.version-mismatch` reads again and toasts `The subscription changed meanwhile`;
  `409 billing.subscription-change-in-progress`, `billing.seats-not-adjustable`,
  `billing.plan-change-unavailable` and `429` toast why. Changes and the portal are bound to the
  organization and page they started on (after a switch or `412 organization.context-changed`
  they say nothing); the dialogs close on a switch.
- `Manage seats` (lines 672-687) counts in a `cw-number-field` (`Seats`, its step buttons named
  `Remove a seat` and `Add a seat`; it commits typing on blur or Enter, an emptied field then shows
  the last valid seats again, and `Update seats` sends exactly the seats displayed, disabled while
  the field is empty or holds seats typed outside the bounds, for which the hint says
  `Enter from <n> to 10,000 seats.` until the field clamps them on commit) from the billed seats, never below the seats in use (nor
  one) nor above 10,000, with `No change.`, `+<n> seats, billed pro rata from today.` or `<n> seats
removed at the next renewal.`; `Update seats` toasts `Seats updated` / `<n> seats on the <plan>
plan.` or `Seat change scheduled`. `409 billing.seats-below-usage` keeps the dialog open with
  `<n> seats are in use: keep at least <n>.`. A scheduled decrease shows `<n> seats from <date>`
  (with the seats in use when they exceed the request) and `Keep <n> seats`.
- `Downgrade` opens `Switch to the Free plan?` (lines 688-694): the Free allowances of the catalog
  against the seats in use and the shared store's storage, then `First, remove <n> members and
free up <x> GB.` with `Downgrade` disabled, or `The change takes effect at the renewal on
<date>.`. `409 billing.usage-exceeds-plan` keeps it open with Billing's figures. Once scheduled,
  the card shows `Switch to the Free plan scheduled` with `Keep <plan>`.
- `Edit` under the payment method opens the payment dialog (lines 724-738), whose `Change on the
secure page` opens the Stripe Billing Portal (`payment-method-update`); `Edit billing details`
  opens its home (`overview`). Both return to the localized `/<slug>/organization/billing`
  (`LocationStrategy`), open in the same tab through `CHECKOUT_REDIRECT`, and toast
  `Redirecting to the payment provider…`; `409 billing.customer-missing` toasts
  `No payment account yet`.
- `Contact the sales team` opens a dialog with the optional members of
  `BillingSalesRequestSubmission` (team size, address to answer, message); empty, it sends the
  mockup's one-click request. Fields are checked after touch or submit; `400 request.invalid`
  marks the fields its issues name and `409 billing.contact-email-required` asks for the address.
  A lost answer keeps the request with its key and locks the dialog to it: the fields show it
  disabled, `Try again` sends the same body and key, and another request needs the explicit
  `Discard and send a new request`, which unlocks the fields and lets the next send take a new
  key; the store refuses another body meanwhile (`locked`). A definite refusal of the kept key
  ends it. `202` toasts the mockup's `Request sent` / `The sales team answers you within one business
day.`.
- The section skeleton shows until the organization's first invoices page and its details
  answered. The first invoices read is the primary read: its failure reaches the route's error
  boundary, whose `Retry` runs the route again and recreates the page's stores. The details and
  the catalog are secondary reads, each with its own area: `503` shows `Billing is unavailable
right now` (or `The plans are unavailable right now`) with `Try again in <n> seconds.` from
  `Retry-After` and `Retry`; another failure shows the section's error panel with `Retry`. A later
  failed invoices page shows it in place of the table. A completed read without invoices shows
  `No invoices yet`.
- `listBillingInvoices` is read 10 per page by cursor, newest first; the store keeps the cursor of
  each page reached for `Previous`. The reads are keyed by the workspace organization: a switch
  starts at the next organization's first page, never with a cursor of the last one, and shows the
  section skeleton again, even back to an organization answered before, whose first read is then
  again the primary read. Once the person moved between pages, the pagination stays while the
  page opened is read, and the focus moves to the table's caption (`Invoices`), since the pressed
  button is disabled meanwhile. The period names its months in UTC (`November 2026`, `March 2026 –
February 2027`; the contract's end is the start of the next period) and the amount uses the
  currency's own decimals, both in `LOCALE_ID`. A status a later contract adds shows its key. A
  PDF or Checkout address that is not HTTPS is dropped at the boundary; the PDF opens in a new tab.
- A checkout is bound to the organization shown when it starts and to the page: after a switch,
  or once the page is gone, its answer opens nothing and toasts nothing, and the organization pin
  refuses it at the gateway for another session organization. One checkout runs at a time. A
  retry after an unknown outcome (no answer, `5xx`, `429`, `409 idempotency.request-in-progress`)
  sends the same `Idempotency-Key`, so Billing replays the session it may have created; a definite
  refusal drops the key. `409 billing.subscription-active` reads the subscription and the details
  again; `409 billing.price-unavailable` reads the catalog again and toasts `This price is no
longer available`. The
  Checkout opens in the same tab through `CHECKOUT_REDIRECT` (`state/billing-checkout`), which
  specs replace.
- Billing keeps a Checkout open for two hours and answers `409 billing.checkout-in-progress` to
  another key meanwhile, so the key outlives the page: `sessionStorage`
  (`cadenway-billing-checkout-key`) holds records `{ organizationId, slug, userId, key, createdAt,
interval }`, which survives the same-tab round trip to Stripe. A checkout of the same person,
  organization and interval within two hours sends that key again, so coming back from a
  cancelled Checkout replays the open session. The entry is a list with one record per
  organization, person and interval: another interval takes and keeps its own key (Billing
  replays a key with an equivalent body only) without replacing the first, so each interval
  replays its own key until its outcome is conclusive. A definite refusal drops that interval's
  key, `?checkout=success` the organization's keys, and two hours any key; a key of another person
  or organization is never sent; a single record stored before reads as a list of one. A paid plan observed also reads the details again. A browser that refuses the storage keeps the key for the page
  only. Follow-up (contract first, `cadenway-api-contracts` then Billing): the two-hour lifetime
  is Billing's behaviour, not yet stated in `startBillingCheckout`; once the contract states it
  (or answers the session's expiry), `CHECKOUT_KEY_LIFETIME_MS` follows it.
- Stripe returns to Billing's configured `BILLING_STRIPE_CHECKOUT_SUCCESS_URL` and
  `BILLING_STRIPE_CHECKOUT_CANCEL_URL`, which carry no organization. The page expects
  `/org/billing?checkout=success` and `/org/billing?checkout=cancel`, which Workspace's slug
  redirect sends to the session's organization, which another tab may have switched. So a
  successful return is matched against the key record: for the organization shown it toasts once,
  removes the parameter and starts the confirmation; for another organization of the same
  person, the page opens `/<recorded slug>/organization/billing?checkout=success` once, where
  the organization guard checks the membership and switches the session; with no record, another
  person's or an expired one, it toasts `This payment was for another organization` and removes
  the parameter. The key is never cleared nor a payment confirmed for an organization other than
  the one shown. A cancelled return toasts and removes the parameter.
- Settlement is asynchronous: after the successful return the page reads the subscription again
  2, 4 and 8 s later (`CHECKOUT_CONFIRM_DELAYS_MS`) until the plan is no longer Free, writing each
  answer into the shared `SubscriptionStore`. Meanwhile `Upgrade` is withheld and
  `Confirming the payment…` shows; a plan still Free after the last read shows
  `The payment is not confirmed yet` with `Retry`, which reads it once more. The wait is
  recorded per organization in `sessionStorage` (`cadenway-billing-payment-pending:<id>`,
  `{ since, unconfirmed }`) until a paid plan is observed or one hour passes, so a reload, a
  visit to another section or a switch back resumes it: the reads, or the note with `Retry`, and
  `Upgrade` stays withheld. A paid plan observed, by these reads or in the shared store, ends the
  wait and reloads the invoices once. The confirmation is bound to its organization and page.
- The page's toasts are dismissed when it is left or the organization changes.
- Below 768 px the invoices become cards (header hidden, number full width, link right) and the
  upgrade button wraps under the plan title.

### Audit log (`audit-log`, package O6, gap B11)

- `AuditLogPage` provides the page-scoped `AuditLogStore`. It shows what `listAuditLog` serves
  (`Organisation.dc.html` lines 630-652): the title, the lead with the retention of the answer
  (`retentionDays`: `the last 90 days`, `the last 2 years` on Enterprise), `Export (CSV)`, the
  table (`Date`, `Author` with initials, `Action` with its icon and muted target, `IP address`,
  an em dash when none was recorded) and `Show more`. Entries come the most recent first, 50 per
  page; `Show more` appends the next page by its cursor alone (a cursor carries its filters), each
  entry once, and a cursor answered back unchanged ends the list.
- Filters (a product decision: the mockup draws none, the contract serves them and the export's
  row limit asks for them): `Category` (all, organization, members, invitations, billing),
  `Period` (whole log, last 24 hours, last 7 or 30 days, counted back from the read and sent as
  `occurredFrom`) and the author: each author in the table is a button
  (`Show only the actions of <name>`) that narrows the log to their `actor.id`, shown as a
  removable `Author: <name>` chip. A filter change reads the first page again and drops the later
  pages and any page answered for an earlier request, even when the filters came back to the same ones meanwhile (each request, filter change, retry and switch moves a request counter). A switch to another organization clears
  the filters, which never reach another organization's read.
- The organization's first page is the primary read: the section skeleton until it answers, its
  failure reaches the route's error boundary. Afterwards a failed read of other filters shows the
  section's error panel in place with `Retry`, a completed read without entries shows
  `No action recorded yet` (or `No action matches these filters` with `Clear filters`), and a
  failed `Show more` keeps the rows with an inline alert and its own `Retry`.
- Each action the contract lists (`AuditAction`, contracts 0.51.0) has its wording, built from
  the target and the details (`changed the role of Inès Robert` / `Member → Administrator`,
  `sent a quota alert` / `Storage at 80%`, `invited` / the address, the link's domain and days);
  a quota alert names its metric like the `Quotas and usage` meters (`seats`, `storage`, and since
  contracts 0.55.0 the monthly `api-calls` and `automation-runs`: `API calls (month) at 80%`), then
  the month measured when `details.periodStart` is recorded, in UTC with the locale's `Intl`
  month and year (`API calls (month) at 80% · November 2026`); a metric a later contract adds
  shows its code (`<metric> at 80%`);
  an action a later contract adds keeps its row as `made a change` with its key, an author type
  a later contract adds shows its id, a deleted account shows `Deleted account`, and the system
  shows `Cadenway`.
- `Export (CSV)` downloads `exportAuditLog` with the filters of the page shown and the build's
  locale as `language` (headers and labels in French under `/fr/`) (the same
  `occurredFrom`), saved under the gateway's `Content-Disposition` name with the mockup's
  `Export ready` toast. `422 audit-log.export-row-limit-reached` toasts
  `Too many entries to export` with `details.maxRows` and how to narrow it; another refusal
  toasts `Export failed`; a browser that refuses the download toasts the mockup's
  `Export not possible`. An export answered after a switch, or once the page is gone, saves and
  says nothing.
- The mockup's sign-in, API token, two-step policy, SAML and invoice rows are not recorded by the
  contract yet (identity-service and billing-service publish no such organization facts); they
  appear once their producers publish them, with a label to add here then.
- Below 768 px the rows become cards and the filters wrap.

## Copy not taken word for word from the mockup

Audit log section (`organization.audit-log.*`):

| Unit                                                                                                                                                                                     | Reason                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `lead`, `lead-year`, `lead-years`                                                                                                                                                        | The mockup's lead with the retention the API answers, listing what the contract records (no sign-ins or tokens yet). |
| `filters`, `category*`, `period*`, `actor-chip`, `actor-clear`, `filter-author`, `select-*`                                                                                              | The mockup draws no filter.                                                                                          |
| `organization-created`, `organization-updated`, `logo-changed`, `transfer-*`, `ownership-transferred`, `member-joined`, `member-removed`, `invitation-revoked`, `link-*`, `plan-changed` | Actions of the contract the mockup's rows do not show; worded like its `a changé le rôle de`, `a invité` rows.       |
| `quota-seats`, `quota-other`, `unknown-action`, `deleted-account`, `actor-automation`, `actor-integration`                                                                               | Values the contract allows and the mockup does not draw.                                                             |
| `quota-api-calls`, `quota-automation-runs`                                                                                                                                               | Monthly alerts the mockup's log does not draw; metric names are its meters (`Organisation.dc.html` 1630-1631).       |
| `empty-title`, `empty-text`, `empty-filtered`, `clear-filters`, `more`, `more-failed`                                                                                                    | The mockup's eight rows fit one page and draw no empty log.                                                          |
| `export-too-large`, `export-too-large-text`, `export-too-large-text-generic`, `export-failed`, `export-failed-text`                                                                      | The mockup's export cannot be refused; the limit is the contract's.                                                  |
| `loading`, `failed-title`, `failed-text`, `retry`                                                                                                                                        | The mockup's section states (`Organisation.dc.html` lines 73-128), with this section's ids.                          |

| Unit                               | Reason                                                                       |
| ---------------------------------- | ---------------------------------------------------------------------------- |
| `organization.plan-summary.failed` | The mockup draws no failed billing read.                                     |
| `organization.retry`               | `Retry` is the mockup's word, used for a new state.                          |
| `organization.navigation.plan`     | The identity row without the member count, for whoever may not read billing. |

General section (`organization.general.*`):

| Unit                                                                                                            | Reason                                                                                  |
| --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `name-required`, `name-too-long`, `slug-invalid`, `description-too-long`, `website-invalid`, `language-invalid` | The mockup checks no field.                                                             |
| `slug-taken`, `slug-reserved`                                                                                   | Copy of the contract's problems (`organizations.yaml`); the mockup refuses no address.  |
| `conflict`, `conflict-text`, `logo-conflict-text`, `save-failed`                                                | The mockup draws no refused or overtaken save.                                          |
| `language-fr`, `language-de`                                                                                    | Autonyms, the same in every catalog: the English source keeps `Français` and `Deutsch`. |
| `logo-too-large`, `logo-too-large-text`, `logo-invalid`, `logo-invalid-text`, `logo-failed`, `logo-failed-text` | Limits of the contract (`profile-media.yaml`); the mockup draws no refused upload.      |
| `logo-removed-text`                                                                                             | The organization's own initials rather than the mockup's fixed `AN`.                    |
| `refresh-failed`, `refresh-retry`                                                                               | The mockup draws no failed reread after a write.                                        |
| `language-unknown`                                                                                              | A language a later contract adds needs its own state.                                   |
| `loading`                                                                                                       | The mockup's `Chargement de la section` (`Organisation.dc.html` line 74), with this id. |

Members section (`organization.members.*`):

| Unit                                                                                                                                                                                                    | Reason                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `role-failed`, `role-failed-seats`, `remove-failed`, `resend-failed`, `resend-failed-limit`, `cancel-failed`, `invite-failed`, `invite-failed-limit`                                                    | The mockup draws no refused write.                                                                              |
| `role-stale`, `role-stale-text`, `invitation-closed`                                                                                                                                                    | The mockup draws no write overtaken by another person's.                                                        |
| `invite-uncertain-part`, `invite-uncertain-count`, `invite-uncertain-count-one`, `invite-uncertain-later`, `invite-not-sent-later`                                                                      | The mockup draws no mixed batch, nor a batch answered once the page is gone.                                    |
| `cancel-accepted`, `cancel-accepted-text`, `cancel-refused`, `invitation-unsettled-text`, `invite-role-locked`                                                                                          | The mockup draws no cancellation overtaken by an answer, nor an unknown one.                                    |
| `invite-uncertain`, `invite-uncertain-text`, `invite-not-sent`, `invite-not-sent-one`, `invite-not-sent-text`, `resend-uncertain`, `cancel-uncertain`                                                   | The mockup draws no write of unknown outcome or address left unsent; the wording follows Onboarding's.          |
| `resend-throttled`                                                                                                                                                                                      | Copy of the contract (`resendInvitation`); the mockup draws no throttled resend.                                |
| `invite-failed-keyed-limit`, `invite-failed-keyed-limit-today`, `invite-failed-keyed-limit-tomorrow`, `invite-retry-hour`, `invite-retry-time`                                                          | The mockup has no wording for the replay record budget (`inviteMembers`); the French follows the daily limit's. |
| `invite-none`, `invite-skipped`, `invite-skipped-one`                                                                                                                                                   | The mockup draws no address already a member or invited.                                                        |
| `invite-invalid`, `invite-required`, `invite-too-many`, `invite-no-seats`                                                                                                                               | The mockup disables `Invite`; the forms rule keeps it enabled and shows an error.                               |
| `invite-seats-one`, `invite-valid-one`, `invite-only-one`, `invite-left-one`, `invite-sent-one`, `summary-member`, `summary-guest`, `summary-seat`, `summary-invitation`, `range-one`, `expires-in-one` | Singular forms of the mockup's `plural()` texts, with the count.                                                |
| `expires-in`, `expired-on`                                                                                                                                                                              | The mockup's fixed texts with the dates of the contract.                                                        |
| `tab-count-one`, `tab-count-other`, `filter-option`                                                                                                                                                     | Spoken counts of the role and presence choices, which the mockup shows as bare numbers.                         |
| `role-trigger`, `role-trigger-active`, `role-clear`, `presence-trigger`, `presence-trigger-active`, `presence-clear`                                                                                    | The filter buttons that replace the mockup's tab bars; the mockup has no wording for them.                      |
| `invitations-failed`                                                                                                                                                                                    | The mockup draws no failed invitations read.                                                                    |
| `activity-never`                                                                                                                                                                                        | Copy of the contract (`members.yaml`, "Last activity": "Jamais"); every member of the mockup has an activity.   |
| `activity-months`                                                                                                                                                                                       | Plural of the mockup's `Il y a 1 mois`, with the count.                                                         |
| `presence-truncated`                                                                                                                                                                                    | The mockup filters its 22 members; the read stops at 2,000.                                                     |
| `loading`, `failed-title`, `failed-text`, `retry`                                                                                                                                                       | The mockup's section states (`Organisation.dc.html` lines 73-128), with this section's ids.                     |
| `remove-text`                                                                                                                                                                                           | `de <organization>` rather than the mockup's `d’Atelier Nord`, for any name.                                    |
| `avatar-*`, `alert-*`, `dialog-close`, `select-*`                                                                                                                                                       | Texts of the bricks (the avatar's title, hidden from screen readers); the mockup draws none.                    |

General section, transfer of ownership (`organization.general.*`):

| Unit                                                                                                                                                                                                                                                  | Reason                                                                                             |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `transfer-lead`, `transfer-dialog-text`                                                                                                                                                                                                               | The mockup's `Administratrice` for Camille Martin; the English source says `administrator`.        |
| `transfer-dialog-title`                                                                                                                                                                                                                               | `de <organization>` rather than the mockup's `d'Atelier Nord`, for any name.                       |
| `transfer-pending`, `transfer-expired`, `transfer-cancel`, `transfer-cancelled`, `transfer-cancel-failed`, `transfer-deleted-account`                                                                                                                 | The mockup draws no pending or expired request; the contract keeps one, cancellable.               |
| `transfer-unavailable`, `transfer-unavailable-title`, `transfer-unavailable-text`                                                                                                                                                                     | The transfers are not served until organization-service enables them (`503 upstream.unavailable`). |
| `transfer-failed`, `transfer-retry`, `transfer-candidates-failed`, `transfer-no-candidate`                                                                                                                                                            | The mockup draws no failed read nor an organization without administrators or members.             |
| `transfer-uncertain`, `transfer-uncertain-text`, `transfer-superseded`, `transfer-superseded-text`, `transfer-outdated`, `transfer-outdated-text`, `transfer-ineligible`, `transfer-ineligible-text`, `transfer-failed-title`, `transfer-failed-text` | The mockup draws no refused or uncertain request.                                                  |
| `dialog-close`                                                                                                                                                                                                                                        | Text of the dialog brick.                                                                          |

General section, deletion of the organization (`organization.general.delete-*`):

| Unit                                                                                                                     | Reason                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `delete-row`, `delete-dialog-text`                                                                                       | The mockup's texts with the counts of `getOrganizationDeletionImpact` in place of its fixed `6 espaces` and `1 284 tâches`.     |
| `delete-members-*`, `delete-guests-*`, `delete-spaces-*`, `delete-tasks-*`                                               | Counted words of the mockup's `plural()` texts, singular and plural, joined by the sentences above.                             |
| `delete-row-content`, `delete-row-storage`, `delete-row-people`, `delete-dialog-text-people`, `delete-dialog-text-plain` | The impact may be partial (`partial: content`, `storage`); the mockup draws only the complete one.                              |
| `delete-dialog-title`                                                                                                    | `<organization>` rather than the mockup's `Atelier Nord`, for any name.                                                         |
| `delete-failed`, `delete-retry`, `delete-unavailable`, `delete-unavailable-title`                                        | The mockup draws no failed read; the deletion is not served until organization-service enables it (`503 upstream.unavailable`). |
| `delete-mismatch`                                                                                                        | The contract's `422 organization.deletion-confirmation-mismatch` title; the mockup cannot refuse a name it checked.             |
| `delete-uncertain`, `delete-uncertain-text`, `delete-superseded`, `delete-superseded-text`, `delete-failed-title`        | The mockup draws no refused or uncertain scheduling.                                                                            |

Members section, invitation link (`organization.members.link-*`):

| Unit                                                                                                   | Reason                                                                                                  |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `link-hint`, `link-hint-anyone`, `link-copied-text`, `link-copied-anyone`, `link-days`, `link-one-day` | The mockup's fixed `@ateliernord.fr` and `7 jours` with the link's own domain and days, or for anybody. |
| `link-validity`, `link-restrict`                                                                       | The mockup draws no setting of the link; the contract's creation takes them.                            |
| `link-expired`                                                                                         | The contract's `Expiré le {date}`, with how `Regenerate` makes it work again.                           |
| `link-failed`, `link-failed-write`, `link-failed-write-text`                                           | The mockup draws no failed read or write.                                                               |
| `link-uncertain`, `link-uncertain-text`, `link-superseded`, `link-superseded-text`                     | The mockup draws no write of unknown outcome nor a replay overtaken by another change.                  |

Quotas section (`organization.quotas.*`):

| Unit                                                                          | Reason                                                                                              |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `seats-note-one`                                                              | Singular form of the mockup's plural free seats note.                                               |
| `storage-value`, `storage-note`, `storage-note-high`, `storage-note-critical` | The mockup's texts with the contract's limit in place of its fixed 100 GB.                          |
| `loading`, `failed-title`, `failed-text`, `retry`                             | The mockup's section states (`Organisation.dc.html` lines 73-128), with this section's ids.         |
| `meter-free`, `meter-unmeasured`, `meter-threshold`                           | Texts of the `cw-meter` brick, never shown here; the French keeps the brick's defaults.             |
| `refresh-failed`, `refresh-retry`                                             | The mockup draws no failed reread of figures already shown.                                         |
| `files-note`                                                                  | The mockup's note counts the 20 largest files and their exports; the contract serves no such total. |
| `files-summary`, `files-summary-one`                                          | The mockup's `<n> fichiers · <size> Go, …` over the files read so far, with a singular form.        |
| `files-private`                                                               | Product decision: a redacted file shows as a private file with its size and date only.              |
| `files-kind`, `files-detail`                                                  | The task key where the mockup writes the list; attachments only, so one kind.                       |
| `files-kb`, `files-mb`, `files-gb`                                            | Attachments are at most 25 MB; the mockup's sizes are in gigabytes.                                 |
| `files-empty`, `files-empty-text`, `files-none-yet`                           | The mockup's empty state follows deletions this dialog does not offer.                              |
| `cycle`, `cycle-one`, `cycle-today`                                           | The mockup's cycle line with the period's dates and day count; singular and ended forms.            |
| `export-switched-text`                                                        | The mockup draws no organization switch during an export.                                           |
| `export-refused-text`                                                         | The mockup draws no usage refused by Billing during an export.                                      |
| `usage-forecast`, `usage-forecast-critical`                                   | The mockup's `Élevé` forecast note for the normal and critical zones.                               |
| `usage-left`, `usage-left-high`, `usage-left-critical`, `usage-reached`       | The mockup's API note splits calls by token, which the contract does not serve.                     |
| `usage-unlimited`, `usage-contract`, `usage-since`                            | The mockup draws only limited counters measured over the whole month.                               |
| `usage-unavailable`, `usage-failed`, `usage-retry`                            | The mockup draws no failed read of the monthly counters; `Réessayer` is the mockup's word.          |

API usage strip (`organization.api-usage.*`):

| Unit                                                                                                                       | Reason                                                                                     |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `label`, `lead`                                                                                                            | `de <organization>` rather than the mockup's `d'Atelier Nord`, for any name.               |
| `loading`, `unavailable`, `failed`, `retry`                                                                                | The mockup draws no loading or failed read of the strip; `Réessayer` is the mockup's word. |
| `files-failed`, `files-failed-text`, `files-more-failed`, `files-retry`, `files-more-retry`, `files-loading`, `files-more` | The mockup draws no failed, loading or paged read; `Réessayer` is the mockup's word.       |

| Unit                                                                                                                                                                                                          | Reason                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `organization.plan-summary.failed`                                                                                                                                                                            | The mockup draws no failed billing read.                                                                          |
| `organization.retry`                                                                                                                                                                                          | `Retry` is the mockup's word, used for a new state.                                                               |
| `organization.navigation.plan`                                                                                                                                                                                | The identity row without the member count, for whoever may not read billing.                                      |
| `organization.security.save-failed`, `organization.security.conflict`, `organization.security.conflict-text`, `organization.security.two-step-not-enabled`, `organization.security.two-step-not-enabled-text` | The mockup applies each control at once and draws no refused save.                                                |
| `organization.security.two-step-saved`                                                                                                                                                                        | The mockup's only policy toast names the session timeout; a two-step change alone needs its own title.            |
| `organization.security.two-step-unknown`, `organization.security.two-step-unknown-choose`                                                                                                                     | The mockup knows only `nobody`, `admins` and `everyone`; a requirement a later contract adds needs its own state. |

Billing section (`organization.billing.*`):

| Unit                                                                                                                                                                               | Reason                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `upgrade`                                                                                                                                                                          | The mockup draws the Team plan as current; the upgrade from Free has no button there.                                                            |
| `seats-free-one`                                                                                                                                                                   | Singular form of the mockup's `<n> disponibles`.                                                                                                 |
| `status-open`, `status-uncollectible`, `status-void`                                                                                                                               | The mockup draws paid invoices only; the contract has four statuses.                                                                             |
| `empty-title`, `empty-text`                                                                                                                                                        | The mockup draws no organization without invoices.                                                                                               |
| `pagination`, `previous`, `next`                                                                                                                                                   | The mockup's four invoices fit one page.                                                                                                         |
| `plan-loading`, `plan-failed`                                                                                                                                                      | The mockup draws no plan read apart from the section.                                                                                            |
| `loading`, `failed-title`, `failed-text`, `retry`                                                                                                                                  | The mockup's section states (`Organisation.dc.html` lines 73-128), with this section's ids.                                                      |
| `already-subscribed`, `already-subscribed-text`, `checkout-in-progress`, `checkout-in-progress-text`, `checkout-failed`, `checkout-failed-text`                                    | The mockup draws no refused checkout.                                                                                                            |
| `checkout-success`, `checkout-success-text`, `checkout-cancelled`, `checkout-cancelled-text`                                                                                       | The mockup draws no return from the payment provider.                                                                                            |
| `confirming`, `unconfirmed`, `unconfirmed-text`                                                                                                                                    | The mockup draws no payment awaiting Billing's confirmation.                                                                                     |
| `checkout-elsewhere`, `checkout-elsewhere-text`                                                                                                                                    | The mockup draws no return from the payment provider for another organization.                                                                   |
| `description`                                                                                                                                                                      | `de l’organisation <name>` for any name; the mockup elides `d'Atelier Nord`.                                                                     |
| `feature-*`, `limit-*`, `unit-gb`, `unit-tb`                                                                                                                                       | Copy of the contract's feature keys and allowances (`billing-plans.yaml`), which keep the more favorable value; the mockup's fixed lines differ. |
| `price-included`, `price-unavailable`, `unit-monthly`, `unit-per-seat`, `price-monthly`, `price-per-seat`, `interval-month`, `interval-label`                                      | The mockup draws the annual Team price only; the catalog serves a monthly price and may serve none.                                              |
| `part-unavailable`, `next-invoice-none`, `payment-none`, `payment-card`, `payment-sepa`, `payment-other`, `contact-title`, `contact-edit`                                          | The mockup draws complete details with a Visa card; the contract may name missing parts (`partial`) and other methods.                           |
| `status-*`                                                                                                                                                                         | The mockup draws an active subscription only.                                                                                                    |
| `seat-change-*`, `seats-scheduled*`, `seats-hint-*-one`, `seats-hint-bounds`, `seats-below-usage`, `seat-remove`, `seat-add`                                                       | The mockup applies seats at once; the contract schedules a decrease and refuses fewer seats than in use. Singular forms of the mockup's hints.   |
| `downgrade-scheduled-text`, `keep-plan`, `plan-kept*`, `downgrade-limits*`, `downgrade-first-*`, `downgrade-refused`, `downgrade-at-renewal`                                       | The mockup's texts with the contract's limits and dates; it draws no scheduled return to cancel.                                                 |
| `uncertain`, `uncertain-text`, `reload`, `try-again`, `outdated*`, `busy`, `not-adjustable*`, `change-unavailable*`, `change-failed`, `rate-limited`, `try-again-*`, `price-gone*` | The mockup draws no refused or uncertain change.                                                                                                 |
| `unavailable`, `plans-unavailable`, `plans-failed`, `plans-loading`                                                                                                                | The mockup draws no unavailable or failed read.                                                                                                  |
| `portal-*`, `payment-dialog-current`                                                                                                                                               | The mockup's payment dialog with the contract's next invoice date; it draws no organization without a payment account.                           |
| `sales-*` (but `sales-sent`, `sales-sent-text`)                                                                                                                                    | The mockup sends the sales request in one click; the dialog offers the contract's optional members.                                              |
