# Onboarding

## Purpose

The person's first launch in an organization (`App.dc.html`, artboard prop `onboarding`): the
four-step assistant (`Space`, `Template`, `Team`, `Import`) that provisions the first space, then
the `Getting started` checklist that ticks itself off as the person creates a task, invites a
member and tries the `Board` view. Both are overlays of the application shell, over the page
shown. Creating the organization belongs to Auth, which opens `/<slug>?onboarding=start`
afterwards; the space, lists and tasks the assistant creates belong to Spaces and Task once they
exist; the invitations are organization invitations, which Organization manages. The `Import`
screen imports a Trello board JSON export, a Jira CSV export or a CSV file into the space the
assistant provisions (gap B18, `openapi/public/imports.yaml` of @cadenway/contracts 0.59.0): the
upload, the import's creation, analysis, member pairs, start, progress, cancellation and report,
and its resumption after a reload, a closed tab or a lost session from a record this browser
keeps; Task owns the imported lists and tasks once written. A visible mapping screen
(`remapImportColumns`, status and member choices) is not built: the contract lets the assistant
start with its own proposals.

The assistant: `OnboardingWizardHost` (`ui/components/onboarding-wizard-host/`), the window
`OnboardingWizard` (`ui/components/onboarding-wizard/`), its four screens
(`ui/components/onboarding-{space,preset,team,import}-step/`), the import's progress
(`ui/components/onboarding-import-run-panel/`), `OnboardingWizardStore`
(`state/onboarding-wizard/`), `OnboardingImportStore` (`state/onboarding-import/`), the import
API (`data-access/services/onboarding-import-api/`), the import record kept for a reload
(`OnboardingImportRecords`, `services/import-records/`), the file and member rules
(`utils/import-file/`, `utils/import-members/`) and the templates and import sources
(`constants/`).

`OnboardingInviteField` (`cw-onboarding-invite-field`, `ui/components/onboarding-invite-field/`) is
internal, not a public entry: the presentational invitation field (`App.dc.html` lines 2694-2695)
that both the assistant's `Team` step and the getting-started invite dialog render. It edits the
list of addresses (`[(emails)]`, `disabled`) and sends nothing; the screen that renders it calls
`inviteMembers`. Its copy (`@@onboarding.invite.*`) is in `messages.json` and `messages.fr.json`.

`GettingStartedPanel` (`cw-getting-started-panel`, `ui/components/getting-started-panel/`) and
`OnboardingInviteDialog` (`cw-onboarding-invite-dialog`, `ui/dialogs/onboarding-invite-dialog/`)
are internal and presentational; `GettingStartedHost` renders both from `GettingStartedStore`
(`state/getting-started/`), which it provides.

## Routes

None: overlays only. `provideOnboarding()` provides the state on `/:org`, and the hosts mount in
the application shell's `overlays` slot (not in the settings shells):

| Contribution             | Id                           | Order | Host                                                 |
| ------------------------ | ---------------------------- | ----- | ---------------------------------------------------- |
| `withGettingStarted()`   | `onboarding.getting-started` | 40    | `GettingStartedHost` (`cw-getting-started-host`)     |
| `withOnboardingWizard()` | `onboarding.wizard`          | 50    | `OnboardingWizardHost` (`cw-onboarding-wizard-host`) |

Both ids, and the invite dialog's `ShellOverlay` id `onboarding.invite-dialog`, are the constants
`ONBOARDING_WIZARD_OVERLAY` and `ONBOARDING_INVITE_DIALOG_OVERLAY` (`constants/overlays/`), which
the provider, the hosts and `GettingStartedStore` share.

`GettingStartedHost` renders the checklist, in its own chunk, and its invite dialog, in the
host's chunk so that a chunk failing to load never leaves its `ShellOverlay` held.
`OnboardingWizardHost` renders the assistant in its own chunk, only while it holds the
`onboarding.wizard` `ShellOverlay`.

## Public entry points

| Entry point | Consumers |
| ----------- | --------- |
| `providers` | workspace |

`providers` publishes `provideOnboarding()` (the route-scoped `OnboardingStore`, for the `/:org`
route), `withGettingStarted()` and `withOnboardingWizard()` (the `overlays` contributions above).

## Dependencies

- `@cadenway/api-client` through `data-access/` (`OnboardingApi`): `MyTasksService`
  (`getOnboarding`, `updateOnboarding`, `updateOnboardingChecklist` and `finishOnboarding`, each
  write with `If-Match: "<version>"`, `finishOnboarding` with an `Idempotency-Key` too) and
  `InvitationsService.inviteMembers` (role `member`, 50 addresses per call, each with the
  `Idempotency-Key` of its body; called by the assistant and the getting-started invite dialog). Core's `OrganizationPin` adds
  `If-Organization-Match` to the four onboarding operations and to `POST /v1/invitations`.
- `@cadenway/api-client` through `data-access/` (`OnboardingImportApi`): `ImportsService`
  (`startImportUpload` and `createImport` with an `Idempotency-Key`, `getImport`, `startImport`,
  `cancelImport`, `getImportReport`; not `listImports`, since an import is never looked up) and
  `MembersService.listMembers` (every page, guests left out) for the member pairs. Core's
  `OrganizationPin` adds `If-Organization-Match` to the eight import operations. The file goes to Storage's signed transfer through an `HttpClient` over
  Angular's `HttpXhrBackend`, outside the application's interceptors (no credentials, no pin):
  the application's fetch backend cannot report upload progress (NG02824).
- Spaces' `utils/file-download` (`saveTextFile`), which saves an import's report.
- `@core/api` (`readProblem`, `OrganizationSwitchPendingError`, `OrganizationPin`, which also
  fences the assistant's finish and dismissal).
- `@shared/batch-outcomes` (`matchBatchOutcomes`), with which the adapter matches each address
  sent to its own result of `inviteMembers`.
- `@core/locale` (`retryMomentOf`, `timeParts`), with which
  `utils/invite-limit` says when a batch refused by the replay record budget may be sent again,
  `LocaleService.current`, the build's locale the assistant's finish sends as `language`, and
  `APP_LOCALES`, the languages a kept finish may name.
- Workspace's `ports/workspace-context` (the current organization, which fences every write; its
  name in the assistant's welcome; `can('member')` for who sees the assistant; `can('admin')` for
  who may invite from the assistant and shows the checklist's invitation item).
- Spaces' `utils/space-look`: the `LookColor` type, `prefixFromName` for the first space's key
  prefix and `lookColorChoices` for the assistant's swatches and color names (`@@spaces.look.*`).
- Spaces' `ports/navigation-refresh` (`NAVIGATION_REFRESH.refresh()`, so the sidebar shows the
  space the assistant provisioned).
- Task's `.` entry: `TaskCreate`, whose `open({ listId })` the checklist's
  `Create your first task` calls on the first list, and whose `created` makes it read the
  progress again.
- `@shared/layout-slot` (`SlotContribution`, `SlotFeature`, `ShellOverlay`: the assistant holds
  `onboarding.wizard` while it shows, the invite dialog opens as `onboarding.invite-dialog`, and
  the checklist hides while `onboarding.wizard` is open; `ShellBottomInset`: the checklist claims
  the bottom-right corner it holds as `getting-started`, so the application shell lifts its toasts
  above it).
- `@angular/cdk/layout` (`BreakpointObserver`), for the checklist's phone presentation.
- `@cadenway/ui` (`button`, `dialog` with `size="screen"` and `closeOnNavigation` false,
  `input`, `logo`, `progress` with `variant="primary"`, `radio-group` cards without indicator,
  repeated with `@for`, `skeleton`, `stepper` with `variant="segments"` and `tone="primary"`,
  `toast`, `toggle-group`, including its `swatch` variant; for the import `dropzone`,
  `attachment`, `alert` and `progress`) and `@cadenway/icons`.

## Invariants

- Who sees the assistant: `getOnboarding` answers an `in-progress` state at version 1 for every
  member, so it does not tell (contract gap G1). `OnboardingWizardHost` opens it when the address
  carries `?onboarding=start` (Auth's creation): it reads the progress and shows the window at
  once, with a skeleton card until the progress is known, then keeps it while the assistant is
  `in-progress`. The parameter stays in the address until the launch is durable: at version 1
  `OnboardingWizardStore.saveStart()` saves the initial draft (the screen, the default name, its
  prefix, the color and the template), and once the progress is past version 1 or shows the
  assistant closed, the host removes the parameter with `replaceUrl` (never while a navigation is
  under way, whose end settles it again), keeping the path and the other parameters (`notice=`
  included). A reload before that save reopens the assistant from the
  parameter; a failed first save keeps it, the assistant stays usable, and the next draft save
  makes the launch durable; a dropped one does nothing. Otherwise the assistant opens by itself
  only on the workspace root (`/<slug>`, without `?task=`) once the progress shows `in-progress`
  past version 1, so it never covers a deep link; it reads the progress only there. Never for a
  guest (`can('member')`; `finishOnboarding` refuses one), whose parameter is removed at once.
  The one exception: an import the assistant submitted and this browser kept a record of reopens
  it on any page of the organization (see the import invariants below).
- The window (`OnboardingWizard`) is an edge-to-edge `cw-dialog` (`size="screen"`) without a close
  button that Escape and a click outside do not close: only `Set up later` dismisses, since
  dismissal is final. A history move (Back, Forward) or a router navigation within the
  workspace does not close it either: it sets `closeOnNavigation` to false (`@cadenway/ui`
  0.12.0), so the same window stays open, focused where it was.
  It is named by the card's `h1` (`cwDialogTitle` imposes an `h2`), which takes the focus on open,
  after each screen change and after a Retry removes its alert; a screen change is announced as
  `Step n of 4: <name>`. The step bar is `cw-stepper variant="segments"` (not clickable), with
  every `provideCwStepperLabels` key given in English, and the `Step n of 4` line is the
  assistant's own.
- While the assistant should show, the host holds `onboarding.wizard` in `ShellOverlay`, taken as
  soon as no other shell overlay is open, and renders the window only while it holds it: it never
  shows over the palette or the shortcuts, which cannot open over it either. It releases the hold
  when the assistant closes or the host is destroyed. The getting-started checklist stays hidden
  under the assistant because it honours that hold, which only the host owns.
- `OnboardingWizardStore` is provided by `OnboardingWizardHost`, so a finish keeps running while
  the window shows its result; an organization switch starts it over. It takes the draft from the
  progress once (a null name reads as `Product`, the field's placeholder; a `gris` color, which
  has no swatch, shows and is sent as `violet`, the first swatch and the contract's default), and
  later reads never overwrite the edits. `Continue` and `Back` change the screen locally, then
  save the whole draft (`step`, `name`, `prefix` derived with `prefixFromName`, `color`,
  `preset`) without waiting; a failed save keeps the screen, and the next save sends everything
  again. After `409 onboarding.wizard-closed` it closes, and opens the first list when a space
  exists. The `Space` screen cannot continue while the name is blank (`aria-invalid`), as in the
  mockup. The invitation addresses and the import choice stay in memory (gap G6).
- Every step of a finish or a dismissal is fenced like `OnboardingStore`'s writes: once the store
  is destroyed, or the workspace or `OrganizationPin` shows another organization than the one it
  started in, nothing more is sent, applied, refreshed, navigated or toasted.
- `Set up later` closes at once, then sends the dismissal; a read in flight is awaited first (the
  shared store reads before it writes). When the read fails, already failed at the click or
  failing while awaited, nothing is written: it shows `Your choice could not be saved` /
  `The setup assistant may come back on your next visit.`, and `?onboarding=start` stays, since
  at version 1 the resume rule never reopens the assistant: a reload reopens it, as the toast
  says. When the read in flight succeeds, the dismissal is sent and the parameter goes once the
  progress shows it. A definite refusal, or an unknown outcome after which the
  progress still shows the assistant `in-progress`, shows the same failure toast; a dropped write
  or `409 onboarding.wizard-closed` shows none. Once settled, when a space exists (a finish whose
  outcome was unknown did create it), it refreshes the navigation and opens the first list. A
  failed read shows an inline error in the card whose Retry calls `reload()`.
- The `Team` screen shows no invitation form to a person who may not invite, and offers `Skip`.
  Its primary button reads `Continue` once an address is added or typed; moving on first commits
  the typed address (`commitPending()`), and an invalid one keeps the screen with the field's
  error, so a typed address is never lost. The `Import` screen offers `Trello`, `Jira`,
  `CSV file` and `Later` (checked by default, as in the mockup); see the import invariants below.
- Invitations go out on the `Team` screen, then the finish provisions the space. `Continue` on
  `Team` commits the typed address, then invites the addresses not sent yet as members, in
  batches of 50 (the `inviteMembers` limit), when the person is an owner or an administrator
  (`OnboardingApi.invite`), and only then saves the step and moves on; it shows its loading state
  meanwhile, with `Back`, `Set up later` and the field disabled. Organization invitations hold on
  their own and the draft does not keep the addresses (gap G6), so sending them there means a
  reload resuming at `Import` loses none, and the finish invites no one (nor invents any).
- Within a batch, an address answered `invited`, `already-invited` or `already-member` is done
  and never sent again: going back to `Team` keeps it as a pill, and `Continue` sends only the
  others. Any other outcome (one a later contract adds counts as not sent; the adapter lists
  them in `notSent`) leaves the address unsent for a later `Continue`, and shows
  `{n} address(es) could not be invited`; the screen still changes. An address the answer
  leaves out, or gives conflicting results, is no proof (the adapter lists it in `unknown`): it
  counts as a batch of unknown outcome. A batch whose outcome is unknown keeps its addresses
  unsent, keeps the screen and shows
  `The invitations may not have been sent` / `Press Continue to send them again: it is safe.`
  (the same body goes out under the same key, which replays the lost answer; an address the lost
  batch reached answers `already-invited` in another body); a refused batch (a `429` daily limit
  included) shows `The invitations could not be sent` / `You can invite your team later.` and the
  screen still changes. `429 invitation.keyed-batch-limit-reached` (the organization holds too
  many recent keyed batches, the contract's replay record budget) is such a definite refusal,
  never an unknown outcome: nothing was created, sent or stored, the batch's addresses stay
  unsent, and the toast's description says
  `Your organization sent many invitations recently: try again at <time>.` (or
  `try again tomorrow at <time>.`) from `details.nextAvailableAt`, or `try again later.` without a
  moment that can be said (`utils/invite-limit`, see the invite dialog below). The other batches
  of the send keep their handling, and nothing is sent again by itself. When another batch of the
  same `Continue` has an unknown outcome, the screen stays and the unknown-outcome warning starts
  with that line (`… try again at <time>. Press Continue to send them again: it is safe.`), since
  the failure toast is not shown then; the invite dialog already puts it before
  `Some may already have been sent: sending again is safe.` in its refusal summary.
- Every `inviteMembers` batch, from the assistant and from the getting-started invite dialog,
  carries an `Idempotency-Key` (`crypto.randomUUID()`, as `finishOnboarding`), one per batch body:
  the organization and the 50 addresses at most of that batch, in order. The gateway scopes it to
  the organization, the person and the operation, and replays the original `200` for the same body
  for 24 hours. Each store keeps every batch sent whose outcome is unknown (no answer, an
  unreadable `2xx`, `408`, `5xx`, `503 upstream.unavailable` while the serving release cannot
  replay keyed batches, `409 idempotency.request-in-progress`), or which a `429` refused (nothing
  is stored), with its exact body and key. That includes
  `429 invitation.keyed-batch-limit-reached`: the budget check does not reserve the key, the
  contract lets the same key run again after `Retry-After`, and the body is unchanged, so the key
  is not renewed and a later send replays correctly. The next send (`Continue`, `Invite`) is cut by
  `utils/invite-batches` (`planInviteBatches`): each kept batch whose addresses are all still to
  send goes out first, unchanged and under its own key, whatever became of the other addresses (an
  address an earlier batch left unsent never joins it); the remaining addresses are cut into new
  batches of 50 under new keys. A kept batch one of whose addresses was edited or removed has
  another body: its key is dropped and its other addresses join the new batches, while the other
  kept batches still replay. A key is also dropped after any definite answer (a readable `200`,
  whatever its outcomes, or another refusal); the dialog's batches are dropped with the
  organization, and the assistant's are kept per organization. `422 idempotency.key-reused`
  (another body under the key) is a fault of this client, never a refusal of the addresses: the
  key is dropped and the batch counts as of unknown outcome, with the same warning.
- The invitation marker: once a batch invited an address or found one `already-invited`, the
  assistant records `invitationSent` at once (`recordInvitation`), which the contract allows
  during the assistant (`updateOnboardingChecklist`: "the caller can record an invitation outcome
  during the wizard or afterwards"). A failed marker write stays owed in the route's
  `OnboardingStore` (`owesInvitation`); the finish sends it again (`retryOwedInvitation`), and so
  does the getting-started checklist on its occasions, so leaving after `Set up later` throws
  nothing and keeps the debt. A full page reload before the marker is recorded forgets the debt,
  as for the checklist; the next batch that reaches an address records it again.
- `Create the space` (`App.dc.html` lines 5276-5298), with `Back` and `Set up later` disabled and a
  second click ignored while it runs:
  1. sends `finishOnboarding` with the trimmed name, the derived prefix, the template, the
     color and the build's locale as `language` (`en`, or `fr` under `/fr/`; contracts 0.61.0),
     so the template's lists and example tasks are named in the language the preview shows. The
     language goes into the body (`OnboardingSpace.language`) only when a new finish is created:
     a finish whose outcome is unknown is always sent again with its own body and key, whatever
     the locale of the build that sends it (one kept by the other build, or before the body
     carried a language, goes out exactly as kept; the gateway names the content in English
     without one). A replay with a file to import answered `409 onboarding.wizard-closed`
     settles the held import from the progress that refusal read again, as a reload does: a
     provisioned space (its first send did create it) receives the import; a progress that could
     not be read again keeps the file and the finish as sent, with the unknown-outcome error; only
     a closed assistant without a space drops the file. Rollout: this ships only
     once the gateway that forwards `language` unchanged (Cadenway/cadenway-api-gateway#78) is
     deployed, since `OnboardingFinish` is a closed body.
     After `409 space.prefix-taken` it tries the first two letters followed by `A` to `Z`,
     each prefix once (a fallback equal to the base is skipped) and each with a new key, silently,
     then asks for another name. An unknown outcome (`isUnknownWriteOutcome` from `@core/api`) shows an inline
     error whose Retry sends the same body with the same `Idempotency-Key`; a new key is taken
     only after a definite refusal or a changed body. A stale version is retried once with a new
     key; `403 organization.role-forbidden` and other refusals show an inline error. A dropped
     write (`OnboardingWriteDroppedError`) shows nothing;
  2. once provisioned, sends an owed invitation marker again (`retryOwedInvitation`), refreshes
     the navigation, opens `/<slug>/l/<firstListId>`, then shows the toast
     `Space “<name>” created` with `<n> lists` and `<n> invitations sent` (this session's invited
     outcomes only), and closes; with a file to import, the import follows instead (below).
- The import (`OnboardingImportStore`, provided by the host with the assistant's store, so it
  outlives the window and its report stays downloadable from the toast):
  - Checking a tool shows how to export the file from it and a drop zone for one file: `.json`
    for Trello, `.csv` for Jira and a CSV file, 1 byte to 20 MiB, a name of 5 to 255 characters
    (`utils/import-file`). A file breaking a rule, or refused by the gateway
    (`422 import.file-too-large`, `422 import.file-type-unsupported`,
    `409 import.upload-limit-reached`), shows the drop zone again with the reason. Checking
    another source drops the file (an unused reservation lapses by itself after an hour).
  - The chosen file is uploaded at once: `startImportUpload` under an `Idempotency-Key` (kept
    while its outcome is unknown, so Retry replays the same reservation), then a multipart POST
    of the signed fields and the file, typed as declared, as the last part `file`. The attachment
    shows the percentage sent and a cancel button; a failed transfer offers Retry, which sends
    to the same transfer while it lasts (30 seconds of margin), else reserves again.
  - `Create the space` is disabled while a checked tool has no uploaded file. Pressing it takes
    the uploaded file for the import at once (`OnboardingImportStore.hold`): until the space is
    provisioned, the source cards, the drop zone and the file's remove and retry are disabled and
    the store refuses any change, so the import submitted is the one that follows; a finish that
    provisions nothing (a refusal, an unknown outcome, a dropped write, a closed assistant) gives
    the file back (`release`), keeping its record only while the finish's outcome is unknown. Once
    `finishOnboarding` provisioned the space, the assistant stays open (`importing`; the host keeps
    it), `Back` and `Set up later` go, and the import begins: `createImport` with the person's time
    zone under an `Idempotency-Key` (the same key after an unknown outcome), then `getImport`
    every 2 seconds until `ready`, then `startImport` with the member pairs only. Each source
    person is paired with the member of the same e-mail address (its `email`, else a `value` that
    is an address, without regard to case), else with the only member whose name equals its
    `displayName` (else its `value`) exactly once trimmed (`utils/import-members`); guests are
    left out. The statuses are not sent: an omitted status takes the analysis's
    `suggestedStatus`, the assistant's proposal, and a suggestion hidden since the analysis falls
    back to `todo` instead of refusing the start (`422 import.status-hidden`). After
    `422 import.member-invalid` the refused accounts are left out and the start is sent once more.
  - When the start is accepted, the creation toast shows with `<tool> import started` (the
    mockup's `import <tool> lancé`), then `getImport` every 2 seconds follows `queued` and
    `running` with `<done> of <total> tasks prepared` and `Cancel the import`. Once `completed`
    it opens the first imported list (else the space's first list), closes, and toasts
    `Import finished` with `<n> tasks imported`, `<n> skipped`, `<n> adjusted`, and
    `Download the report` (`getImportReport`, saved as `import-<id>.csv`) when items were skipped
    or adjusted.
  - An unknown outcome (of the creation, the start, the member read, or three failed reads in a
    row) shows a warning whose Retry resumes the same request, which the contract makes safe.
    A stopped import (`failed` with its failure code, `cancelled`, `expired`,
    `409 import.already-active`, a lost upload, `403`) says nothing was imported and offers
    `Choose another file` (back to the cards with the tool kept; `Start the import` then imports
    into the same space, with no second finish; `Later` makes it `Open the space`) and
    `Open the space without importing`, which shows the creation toast if the import never
    started. `409 import.not-cancellable` and a failed cancellation toast; the import goes on.
  - Every stretch is fenced like the other writes (organization, pin, store life); an
    organization switch starts over and the import goes on on the gateway, followed again from its
    record when the person comes back to that organization. The focus moves to the title when the
    screen swaps the cards for the progress, when the import stops, when the cards come back and
    when a resumed import's `ready` question comes or goes.
  - The record (`OnboardingImportRecords`): the store keeps in `localStorage`, under
    `cadenway-onboarding-import:<userId>:<organizationId>` (try/catch: inaccessible storage keeps
    nothing and the import simply cannot be resumed), the tool, the file name as declared and its
    size, the upload, and the step, written before each write and once an answer moves the import
    on:
    - before each `finishOnboarding` of `Create the space` with a file to import (prefix fallbacks
      included), `finishing` with that finish's body (name, prefix, template, color, language;
      one kept before the body carried a language is read and sent again as kept), its
      `Idempotency-Key` and its prefix rank, and the creation's `Idempotency-Key` and time zone,
      minted once there and kept for every later send of that creation;
    - before `createImport`, `creating` with the target space and first list, the creation's key
      and its exact body's time zone; once created, `analyzing` with the import id; before
      `startImport`, `starting`; once started, `running`.

    Never the file's contents or anything else personal. A corrupt record, or one that could not
    resume its step, reads as none. It is forgotten once the import completes, stops (failed,
    cancelled, expired, refused, upload lost, unconfirmed), is discarded, or reads
    `404 import.not-found`; a `finishing` record also goes after a definite refusal of the finish,
    a change or removal of the file, a `Create the space` without a file, and `Set up later`. An
    unknown finish outcome, an organization switch or a destroyed store keeps it. Every clear reads
    the record again just before and clears it only while it is still this store's operation (the
    same upload, and the same import once known, else the same creation key), and no write steps
    back a record that already names an import of the same upload: two tabs resuming the same
    record send the same creation under the same key (the gateway replays one import), and the
    tab that loses never erases the record of the import that goes on. Auth's sign-out exposes no
    hook or event a feature may subscribe to, so a sign-out does not forget it (a lost session
    resumes after signing in again).

  - Resuming: when the assistant's store starts in an organization (a reload, a new tab, a new
    session, a switch back), `OnboardingImportStore.restore` reads the person's record, and the
    assistant reopens (`restored`) on the `Import` screen, on any page of the organization, over a
    deep link too, since the person submitted it there.
    - `finishing` (the space's provisioning was not confirmed): the assistant opens at once, the
      uploaded file shown again and held, and reconciles the finish with the progress
      (`getOnboarding`; until the read answers the card shows its skeleton, and a failed read its
      error and Retry, the record kept), which names the one space a person may provision in an
      organization. Provisioned: the import of the kept upload goes on into it under the kept
      creation key, with the creation toast and its `<tool> import started` part; still in
      progress: the file is given back with `The space may not have been created`, whose Retry
      sends the same body under the same key (a finish that landed meanwhile replays its answer);
      closed without a space: the file and the record are dropped and the assistant closes.
    - Later steps (`importing`, `Back` and `Set up later` gone, no creation toast again): `recover`
      reads the import (`getImport`); without an import id (the creation's answer was lost) it
      sends `createImport` again with the record's key and exact body (upload, space, time zone),
      which replays the original answer or creates it once. An import is never looked up by its
      file name or space (`listImports` is not used): an earlier import of the same file into the
      same space is never adopted. A creation the gateway cannot confirm stops as
      `The import could not be confirmed`, which asks to open the space before choosing the file
      again: `422 idempotency.key-reused` (another body under the key), or
      `409 import.upload-used` (an import already came from the upload, under the key once its
      24 hours passed, or elsewhere). From there it goes on as before: an
      import `analyzing` is followed and started when `ready`, as the person is watching; `queued`
      or `running` is followed to its end; a terminal one shows its outcome (`completed` opens the
      imported list with `Import finished`, the others the stopped panel). An import found already
      `ready` asks instead (the chosen behaviour: it sat analysed while nobody watched, so it is not
      started behind the person's back): `Your import is ready to start` with `Start the import`
      (the member pairs are proposed then) and `Discard`, which cancels it (`cancelImport`, allowed
      before the write begins, so it neither waits 24 hours nor blocks another import with
      `409 import.already-active`), then opens the space's first list; a failed discard toasts and
      keeps the question. A read that fails pauses with the usual Retry; `404 import.not-found`
      stops as `The import can no longer be found`.
- The contract reports no seat outcome for an invitation (`InvitationResult.outcome` is
  `invited`, `already-member` or `already-invited`; "sending an invitation does not consume a
  seat", `members.yaml`), so the assistant has no seat-limit message; any other outcome counts
  as not sent.
- The template cards and the import cards are repeated with `@for` over their choices, in
  their order, with the same values and names. A checked card other than the first (the draft
  preset `agency`, the import card `Later`) renders without `NG0950` since `@cadenway/ui` 0.12.0,
  whose `cw-radio-group` skips the items whose `value` is not bound yet.
- Accents, as in the mockup: the checked template and import cards' icon (and the import card's
  name) are `text-primary`, and the checked cards take the radio card's violet border and tint;
  the done and current segments of the step bar are violet (`cw-stepper tone="primary"`), as is
  the getting-started bar (`cw-progress variant="primary"`). The colors are a `swatch` toggle
  group: 32 px circles, the checked one ringed `ring-primary/60` (a ring, not a fill). The space name field and the `Back` / `Continue`
  buttons are `size="lg"` (`h-9`), as the mockup draws them.
- `OnboardingStore` is route-scoped on `/:org` (`provideOnboarding()`) and shared by both hosts;
  leaving `/:org` destroys it. It reads nothing until a screen calls `load()`, then holds the
  latest progress the gateway answered (`progress`, null while unread or when the first read
  failed; `loading`, `failed`, `reload()`). A later failed read keeps the progress shown, and an
  answer older than the version shown is dropped. The reads are hand-written rather than a
  `resource()`: they share the writes' version and queue, and a failed refresh keeps the
  progress shown.
- Every write and every answer is fenced on the organization it started in: the store compares
  its organization with the workspace's and with `OrganizationPin`'s (both committed
  synchronously by the resolver; the pin's organization stamps the requests), checks its own
  generation, which an organization switch moves, and that it is not destroyed. Once any of them
  differs, nothing more is sent or applied for the previous organization, and the caller gets
  `OnboardingWriteDroppedError`, never a stale result. Leaving `/:org` destroys the store: its
  reads are aborted, its queue is reset, and its queued or unanswered writes, a reread or a resend
  after a `412` included, are dropped, so none goes out under the next organization's pin.
  The same error answers a write the organization pin blocked (`OrganizationSwitchPendingError`)
  or the gateway refused for another session organization (`412 organization.context-changed`);
  such a write is neither retried nor rolled back in the next organization. A switch drops the
  progress, aborts the reads, starts a new write queue (the next organization's writes never wait
  behind the previous one's) and reads the new organization's progress when a screen had asked.
- Writes (`saveDraft`, `dismiss`, `finish`, `setPresentation`, `recordInvitation`,
  `recordBoardTried`) are sent one after the other, each with the version the previous one
  answered. Their outcomes are classified:
  - after `412 request.version-mismatch` a draft or checklist write reads the progress and sends
    once more, unless the read shows the change, a closed assistant or a dismissed checklist; a
    failed read keeps the `412`;
  - an uncertain outcome (`isUnknownWriteOutcome` from `@core/api`: no answer, an unreadable `2xx`, `408`, `5xx`,
    `409 idempotency.request-in-progress`) reads the progress and resolves when it shows the
    change, else rejects with the original failure;
  - a definite refusal rejects, after a read for `409 onboarding.wizard-closed`,
    `409 onboarding.checklist-unavailable` or a second `412`.
- `finish` never sends twice and never reads by itself after an uncertain outcome: its caller
  sends again with the same `Idempotency-Key`, which replays the original answer. After a `412`
  or a `409` it reads the progress and rejects, and the caller chooses a new key for a new body.
- `setPresentation` shows the presentation at once, keeps it when the read after an uncertain
  outcome shows it, and restores the confirmed one after a refusal, rejecting for the caller's
  toast. Only the latest call clears what it showed.
  Presentation and `boardTried` are sent only once a space is provisioned; a marker already
  recorded is not sent again, nor a write queued behind another once the progress shows its
  change (any write but `finish`). `invitationSent` is to be recorded only once `inviteMembers`
  answered `invited` or `already-invited` for at least one address; any other outcome, an unknown
  one included, counts as not sent.
- A draft color a later contract adds reads as `gris`, as `LookColorValue` says; the assistant
  draws no `gris` swatch and shows such a draft with the first swatch (`violet`) checked.
- `OnboardingInviteField` is its own `<form>`, so a host never nests it in another form. Any text,
  blank text included, must match the mockup's pattern once trimmed
  (`^[^\s@]+@[^\s@]+\.[^\s@]{2,}$`, line 5258); only an empty field is valid, and `Add` then adds
  nothing. Once the field is touched (blurred, or submitted with `Add`), an invalid address shows
  the error under the field, which describes it, and `CwInput` sets `aria-invalid` from the same
  field state. A valid address is added once, compared without regard to case (the mockup
  compares it as typed), and the field empties and is untouched again. The focus returns to
  the field after an add, and after a removal goes to the remove button now at that place, else
  the last one, else the field. The mockup's guest badge (line 2695) is not drawn (gap G5).
  A host with its own submit button reads `hasText` (text typed and not added) and calls
  `commitPending()` before sending, which does what `Add` does: an empty field commits nothing,
  a valid address is added, and an invalid one marks the field touched, shows its error, takes
  the focus and returns false, so the host sends nothing. A typed address is never dropped
  silently.
- `GettingStartedStore` is component-scoped: `GettingStartedHost` provides it, so it lives with
  the application shell (a settings shell destroys it) and reads the route's `OnboardingStore`.
  Its invite dialog, toasts and listeners end with it: destroying it closes the dialog's
  `ShellOverlay` and dismisses the toasts it showed.
- While the assistant covers the shell, its host holds the `ShellOverlay` id `onboarding.wizard`;
  the checklist reads that id to stay hidden under it.
- The `Getting started` checklist (`App.dc.html` lines 2712-2727, behaviour 5299-5319) shows
  when the assistant finished (`wizard.status` `finished`) and provisioned the first space, the
  presentation is not `dismissed`, and the assistant is not the open `ShellOverlay`
  (`onboarding.wizard`). Nothing shows while the progress is unread, nor when its first read
  failed; a later failed read keeps it. A failed first read is read again when the tab becomes
  visible and after a `TaskCreate.created`. Showing nothing is a deliberate, accepted product
  exception to the secondary-read rule of `docs/architecture.md` (Errors and loading: a shell
  widget keeps an inline error with Retry): the checklist applies to almost nobody, so an error
  card for every member would be noise.
- It has the three items the contract records, in the mockup's order: `Create your first task`
  (`firstTaskCreated`, set by the gateway when the person creates a task in the space),
  `Invite a team member` (`invitationSent`; shown to an owner or administrator only, since
  `inviteMembers` refuses the others) and `Try the Board view` (`boardTried`). The counter reads
  `{done} of {total}` over the items shown. The mockup's reminder and mobile items have no marker
  (gaps G2 and G3) and are not shipped. A done item stays pressable, as in the mockup.
- `Create your first task` opens `TaskCreate` on `provisioning.firstListId`; `Try the Board view`
  opens `/<slug>/l/<firstListId>/board`; `Invite a team member` opens the invite dialog, not the
  list's share dialog the mockup opens (sharing a list sends no organization invitation, so it
  could not record the marker).
- The collapse toggle and `Hide “Getting started”` change the presentation at once through
  `setPresentation`. A refusal restores the confirmed one with a failure toast
  (`The list could not be updated`, `“Getting started” could not be hidden`); an unknown outcome
  the store's read did not settle shows
  `Your change to “Getting started” may not have been saved`; a write dropped for a changed
  organization (`OnboardingWriteDroppedError`) shows nothing. None of these toasts is in the mockup. The dismissal is final; once the panel leaves,
  the focus moves to the page's `main` landmark (given `tabindex="-1"` when it has none).
- Below 768 px the panel sits above the tab bar (`max-md:bottom-[4.5rem]`, as in the mockup) and
  shows its header alone, whatever the saved presentation, so it never covers half the screen; its
  toggle opens and closes the list for the visit only and saves nothing. From 768 px it follows the
  saved presentation. The mockup draws one presentation for every width.
- While it shows, the panel reports how high it reaches from the bottom of the viewport (`insetChanged`,
  measured again when it or the viewport resizes), and `GettingStartedHost` claims that height in
  `ShellBottomInset`; the application shell lifts its toasts 8 px above it, so a toast never covers
  the panel (the mockup draws the toast over it). The claim is released when the panel leaves.
- The board watcher records `boardTried` on each `NavigationEnd` (keyed by the navigation, so
  board to board counts) whose address is a list's `Board` view (`/<slug>/l/<id>/board`, any
  list), and for the address shown when the progress arrives, only while the checklist applies
  and the marker is not recorded. Its write stays silent: a navigation into another
  organization's board is dropped by the store's organization fence, and a refusal is sent again
  on the next board navigation.
- With no realtime fact for onboarding (gap G8), the checklist reads the progress again after
  each `TaskCreate.created`, when the tab becomes visible and when the host is created over a
  progress already read (a task created from a settings shell), while `firstTaskCreated` is not
  set. While the checklist applies (finished, provisioned, not dismissed), the tab becoming visible
  also reads it once `firstTaskCreated` is set, at most once every 30 seconds (`performance.now()`),
  so a dismissal, an invitation or a board visit made in another tab shows. A visible tab inside
  the interval is not lost: it schedules one read at the interval's end, made only if the tab is
  still visible and the checklist still applies then; destruction and an organization change
  clear it. It does not poll.
- The invite dialog (titled `Invite a team member`, with `Cancel` and `Invite`) belongs to the
  organization it was opened in: an organization change (the workspace's, or
  `OrganizationPin.organizationChanges`) closes it, which empties its addresses, and dismisses
  the toasts the checklist showed; `Invite` sends nothing once the workspace or the pin shows
  another organization. It follows the assistant's invitation rules: it invites the addresses as
  members in batches of 50 (the `inviteMembers` limit), and an address a batch answered `invited`,
  `already-invited` or `already-member` is done. The batches go on while the organization is the
  one the dialog was opened in, even once its host is destroyed; an organization change stops
  them for good (a switch away and back included, heard until the last batch answers), and so does a definite refusal (a `429 invitation.daily-limit-reached` or `invitation.keyed-batch-limit-reached`, a `403`), which
  would refuse the next ones too, so its addresses and the later ones stay unsent. When every
  address is done, it toasts the outcome (`{n} invitation(s) sent`, the addresses already members
  or invited as the description, or `No invitation sent` when none was invited) and closes.
  Otherwise it stays open with only the addresses left unsent (`inviteKept`, which replaces the
  dialog's list), so `Invite` sends only them again, and shows at most two toasts: the invited
  ones when there are some, then one failure summary, which counts the addresses already members
  or invited when none was invited, so no address leaves the list unsaid. The summary is
  `The invitations could not be sent` after a refusal (with the daily-limit line for
  `429 invitation.daily-limit-reached`, or, for `429 invitation.keyed-batch-limit-reached`,
  `Your organization sent many invitations recently: try again at <time>.`,
  `try again tomorrow at <time>.` or `try again later.`: `utils/invite-limit` reads `details.nextAvailableAt` through
  `@core/locale`'s `retryMomentOf` and writes the time with its `timeParts`, and says later
  when the field is missing, unreadable, not ahead or after tomorrow; the detached failure toast
  carries the same line), else `{n} address(es) could not be invited` /
  `The addresses stay in the list: press Invite to try again.` for the addresses a batch answered
  with another outcome (`notSent`), either of which adds
  `Some may already have been sent: sending again is safe.` when other batches or addresses have
  an unknown outcome, else `The invitations may not have been sent` /
  `Sending again is safe.` for batches whose outcome is unknown (`isUnknownWriteOutcome` from
  `@core/api`, or `422 idempotency.key-reused`), since the same batch body goes out again under
  the same key and another body answers `already-invited` for an address the first one reached. A batch
  the organization pin dropped (`OrganizationSwitchPendingError`, `412 organization.context-changed`)
  stops the sending and closes the dialog with no toast. When the host was destroyed while the
  batches went on (a settings shell opened), the send still ends with its toasts, which outlive
  the store: the sent count, and, since no dialog can keep the addresses left unsent, a failure
  toast counting them (`{n} address(es) could not be invited`) with
  `Invite them again from “Getting started” or the Members page.`, or, when any of them has an
  unknown outcome (a lost batch, or an address an answer left out), a warning
  `{n} address(es) may not have been invited` with
  `Sending them again from “Getting started” or the Members page is safe.` An organization change
  still says nothing. The addresses themselves are not kept once the host is gone, in memory or
  in storage: the person types them again, and those already invited answer `already-invited`. A `400 request.invalid` naming addresses
  is not mapped back to them: the field has no error input. The addresses empty each time it
  opens or closes. `Invite`, enabled once an address is added or typed, first commits the typed one
  (`commitPending()`); an invalid typed address blocks the batch with the field's error.
- Each opening of the invite dialog has its own generation, which closing it, an organization
  change and the store's destruction move on. A batch's answer closes the dialog, empties it or
  toasts only while the dialog that sent it is still the one shown, in its organization, and its
  store alive: an earlier batch answering after the dialog was closed and opened again, after a
  switch to another organization, or after a new host replaced its own, leaves the dialog shown
  and its addresses alone, and shows no toast, except the outcome toasts of a send whose own host
  was destroyed (above). Its `Invite` is not busy with that earlier batch.
  Recording the marker does not depend on the dialog: it follows the batch, for the organization
  the batch went to only.
- The checklist records `invitationSent` once per send, right after the first batch that invited
  an address or found one `already-invited` (an invitation is out for it, perhaps from a batch
  whose answer was lost), without waiting for that write: a slow marker never holds the next
  batches back.
  When that marker write fails other than by a drop, `OnboardingStore` keeps it owed
  (`owesInvitation`): being route-scoped on `/:org`, it survives a change to a settings shell and
  back. `GettingStartedStore` calls `retryOwedInvitation()` on its refresh occasions (the tab
  shown again, a task created), when its host is created and when the panel shows again, until
  the progress shows `invitationSent`. An organization change or leaving `/:org` clears the debt.
  A full page reload forgets it, which is accepted: the next batch that invites an address, or
  finds it `already-invited`, records the marker again.

## Copy not taken word for word from the mockup

These assistant and checklist units have no mockup wording, pending product approval.

| Unit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Reason                                                                                                                                                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `onboarding.wizard.load-failed`, `onboarding.wizard.retry`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | The progress read failed; the mockup has no read.                                                                                                                                                |
| `onboarding.wizard.finish-unknown`, `onboarding.wizard.finish-failed`, `onboarding.wizard.finish-forbidden`, `onboarding.wizard.finish-prefix`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `finishOnboarding` failures the mockup does not draw.                                                                                                                                            |
| `onboarding.wizard.toast.invitations-failed`, `onboarding.wizard.toast.invitations-failed-text`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | A refused `inviteMembers` on leaving the `Team` screen.                                                                                                                                          |
| `onboarding.wizard.toast.invitations-unknown`, `onboarding.wizard.toast.invitations-unknown-text`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | An `inviteMembers` whose outcome is unknown on leaving the `Team` screen.                                                                                                                        |
| `onboarding.wizard.toast.not-invited-one`, `onboarding.wizard.toast.not-invited-other`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Addresses a batch answered with an outcome other than invited, already invited or already a member, on the `Team` screen.                                                                        |
| `onboarding.wizard.toast.skip-failed`, `onboarding.wizard.toast.skip-failed-text`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | A refused or unconfirmed `Set up later`, or one after a failed progress read.                                                                                                                    |
| `onboarding.wizard.announcement`, `onboarding.wizard.stepper.*`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Screen reader text of the step change and of the step bar.                                                                                                                                       |
| `onboarding.wizard.preset.*.lists` (English)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | The contract's English template names; `finishOnboarding` sends the build's `language`, so the space gets the names its build previews.                                                          |
| `onboarding.getting-started.item-done`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Screen reader name of a done item.                                                                                                                                                               |
| `onboarding.getting-started.toggle-failed`, `onboarding.getting-started.dismiss-failed`, `onboarding.getting-started.presentation-uncertain`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | A refused or unconfirmed collapse, expansion or dismissal of the checklist.                                                                                                                      |
| `onboarding.getting-started.invite-title`, `onboarding.getting-started.invite-cancel`, `onboarding.getting-started.invite-close`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | The invite dialog, which replaces the mockup's list share dialog (`Invite` is the share dialog's word).                                                                                          |
| `onboarding.getting-started.invite-sent-one`, `onboarding.getting-started.invite-sent`, `onboarding.getting-started.invite-none`, `onboarding.getting-started.invite-skipped-one`, `onboarding.getting-started.invite-skipped`                                                                                                                                                                                                                                                                                                                                                                                                            | The outcome of the invite dialog's batches.                                                                                                                                                      |
| `onboarding.getting-started.invite-failed`, `onboarding.getting-started.invite-failed-limit`, `onboarding.getting-started.invite-uncertain`, `onboarding.getting-started.invite-uncertain-text`, `onboarding.getting-started.invite-uncertain-part`, `onboarding.getting-started.invite-uncertain-count-one`, `onboarding.getting-started.invite-uncertain-count-other`, `onboarding.getting-started.invite-uncertain-later`, `onboarding.getting-started.invite-not-sent-one`, `onboarding.getting-started.invite-not-sent-other`, `onboarding.getting-started.invite-not-sent-text`, `onboarding.getting-started.invite-not-sent-later` | A refused, unknown or partial send of the invite dialog, whose unsent addresses stay in the list.                                                                                                |
| `onboarding.import.*` (all but the units below), `onboarding.import.toast.*`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | The mockup draws only the four source cards and the `import <tool> lancé` part of the creation toast; the file pick, upload, progress, failures, cancellation and report have no mockup wording. |
| `onboarding.wizard.toast.import-started`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Taken from the mockup (`import <tool> lancé`); the English follows it.                                                                                                                           |
| `onboarding.invite-limit.keyed`, `onboarding.invite-limit.keyed-today`, `onboarding.invite-limit.keyed-tomorrow`, `onboarding.invite-limit.hour`, `onboarding.invite-limit.time`                                                                                                                                                                                                                                                                                                                                                                                                                                                          | The mockup has no wording for the replay record budget (`429 invitation.keyed-batch-limit-reached`), said by the assistant and the invite dialog; the French follows the daily limit's.          |
