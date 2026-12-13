# Core

## Purpose

App-wide infrastructure organized by concern. Runtime configuration lives in
`config/environment/` with its source, validator, model and state. The generated API client is
configured in `api/client/`. The shell belongs to
`layouts/`, and session workflows belong to their owning feature. Realtime connections live in
`realtime/` and are provided by the workspace route.

## Public entry points

| Entry point       | Responsibility                                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `@core/config`    | The root `RuntimeConfigStore` and the `RuntimeConfig` model.                                                            |
| `@core/api`       | Transport, `OrganizationPin`, validated problem readers and write-outcome classifiers.                                  |
| `@core/realtime`  | Workspace-scoped connection, rooms, presence, and notices.                                                              |
| `@core/theme`     | Theme preference, reduced motion (`MotionService`) and document synchronization.                                        |
| `@core/shortcuts` | Scoped keyboard shortcut registration.                                                                                  |
| `@core/routing`   | Route title, focus, reserved first segments, the slug rule and shareable addresses.                                     |
| `@core/locale`    | Locale of the build, the switch to another one, its time parts and retry moments.                                       |
| `@core/ui-labels` | The English texts of the `@cadenway/ui` bricks.                                                                         |
| `@core/desktop`   | The Cadenway Desktop port (`DESKTOP_BRIDGE`), external links, the URL filter, the shell settings and the update notice. |

## Dependencies

The root transport provides Angular HTTP to the generated `@cadenway/api-client` services.

## Invariants

- The application initializer loads `/config.json`, mounted at the site root beside the locale
  builds, once through the concern's private source service. Its optional `desktopScheme` names the
  desktop build paired with the environment, one of `DESKTOP_SCHEMES` (`cadenway`,
  `cadenway-staging`, `cadenway-dev`; `DEFAULT_DESKTOP_SCHEME`, `cadenway`, when absent); any
  other value fails the start-up like any invalid key. The store fails an early read explicitly and retains the configuration across
  session and organization changes.
- The API transport resolves generated relative paths against the configured gateway origin and
  uses the browser's session cookie there.
- `OrganizationPin` attaches the expected organization to supported gateway operations and reports
  `organization.context-changed`; the guard may explicitly read the actual session organization
  without the pin to recover. The operation list follows the installed public contracts and a drift
  spec checks it in both directions. Member avatars and organization logos rendered via an `img`,
  and CSV exports fetched via a direct download link, bypass HttpClient and remain unpinned. The
  current account avatar uses initials; the list CSV export uses the generated client and is pinned
  before its content is saved through an object URL.
- A context mismatch from the current pin revision marks the pin stale, fencing passive pinned
  requests until verification. Mismatches from an older verified revision are ignored. Recovery runs
  only while the document is visible and focused, immediately or after a running navigation ends;
  otherwise it waits for focus or visibility. Failed recovery retries with bounded backoff. A rejected
  realtime ticket waits for a verified commit before reconnecting.
- Pinned cross-origin GETs are not CORS-simple: each distinct URL requires a preflight, including
  search-as-you-type and cursor pages. The gateway caches preflight results for 600 seconds. Deploy a
  gateway release including `cadenway-api-gateway#57` before shipping this image.
- Realtime uses one lazy connection per workspace, fresh tickets on reconnect and ref-counted rooms.
  The route-scoped connection survives an in-place slug change and reconnects for the new organization.
  The gateway envelope does not identify the delivering room, so validated deduplicated changes are
  broadcast to every watch; consumers filter or refetch. A future contract should include the room.
- Presence starts unknown until the paginated snapshot returns the saved preference. An
  unacknowledged choice in this tab takes precedence and is retried after reconnection. The
  snapshot reconciles concurrent notices, and an absent member is offline. Whether guests should see presence remains a product
  question; the gateway currently sends both snapshots and notices to them.
- Socket acknowledgement types are local: generated `@cadenway/contracts` 0.42.0
  `events/realtime-gateway.ts` describes producer facts, not socket acknowledgements.
- Personal `notification.created.v1` and `reminder.due.v1` notices are validated and deduplicated
  by their envelope ID. They are invalidations, not replayed data; consumers refetch after reconnect.
  Delivery requires `REALTIME_PERSONAL_NOTICES_ENABLED` on the gateway.
- The locale is the build's: each locale is a separate application compiled by `pnpm build` and
  served below its own segment (`/en/`, `/fr/`, its `<base href>`), which sets `$localize.locale`,
  read by Angular's default `LOCALE_ID`, its locale data and `<html lang>`. `LocaleService` reads
  the locale and `use()` switches it: it always writes the first-party `cw_locale` cookie
  (`Path=/; Max-Age=31536000; SameSite=Lax`, `Secure` over HTTPS, the locale code only), which the
  web server reads for an address without a segment, then, for another locale, opens the same page
  below its segment with a full navigation, query and fragment kept. The account preference calls
  it once a language is saved, even when that locale is already shown. `remember()` writes the
  cookie of this build only; Auth calls it before a provider sign-in leaves, since the gateway
  returns to `/auth/federated/continue` without a segment, and Account before it opens the window
  of a confirmation at the company SSO, which returns to `/auth/reauthentication/continue`.
- `@core/desktop` detects the Cadenway Desktop shell once per application, from
  `window.cadenwayDesktop = { version, capabilities, beginSignIn, takeVerifier, openExternal, notify,
setBadge, getPreferences, setPreferences, onUpdateReady, restartToUpdate, checkForUpdates }`:
  `version` must match `^\d+\.\d+\.\d+$` and `capabilities` must be an array of strings, or the
  application runs as a browser. A method counts only when its capability is listed and the
  property is a function: `beginSignIn()` (`auth.begin-sign-in`) resolves
  `{ codeChallenge, state }` of a new attempt that replaces any pending one (the shell forgets the
  earlier verifier and state, so calling it and discarding the answer cancels a sign-in),
  `takeVerifier()` (`auth.take-verifier`) resolves the PKCE verifier
  once or null, `openExternal(url)` (`shell.open-external`) opens an address in the person's
  browser. The functions are read once at startup and called with the shell as `this`; answers are
  checked (strings only), a throwing `takeVerifier` reads as null, and an unsupported capability
  rejects. `DESKTOP_BRIDGE` falls back to a browser port: `beginSignIn` rejects, `takeVerifier`
  resolves null and `openExternal` opens a `noopener,noreferrer` tab. `externalUrlOf` lets only
  absolute `https:` and `mailto:` addresses without credentials through, at most 8,192 characters
  before and after normalization, and keeps only the `to`, `cc`, `bcc`, `subject` and `body` fields
  of a `mailto:` (names in any case; `attach` and any other field are dropped), so `openExternal`
  never forwards another scheme or field to the shell. `provideDesktopExternalLinks()` (in
  `app.config.ts`) listens in the capture phase, when the shell offers `shell.open-external`, to
  main-button `click` and middle-button `auxclick` (a right click keeps the context menu): an HTML
  or SVG link to another origin, to `mailto:`, or whose target, its own or the document's
  `<base target>`, is `_blank` in any case opens in the browser through the shell, and its default
  navigation is cancelled even when its scheme is refused. Nothing depends
  on `@tauri-apps`; the shell owns its own bridge.
- The shell may also offer its native features, each a method of `window.cadenwayDesktop` behind
  one capability (`DESKTOP_CAPABILITY_METHODS`): `notify({ title, body, path })` (`notify.show`),
  `setBadge(count)` (`badge.set`), `getPreferences()` (`preferences.read`),
  `setPreferences(patch)` (`preferences.write`), `onUpdateReady(listener)` (`update.on-ready`),
  `restartToUpdate()` (`update.restart`) and `checkForUpdates()` (`update.check`). The port checks
  both ways and calls nothing it refuses: a notification carries a title of 1 to 256 characters
  without control characters, a body of at most 1,024 whose only control character is the line
  feed, and an application `path` below the base without its locale segment (`/atelier-nord?task=CAD-482`:
  one leading `/`, never `//`, no `\`, no control character, at most 2,048 characters); a badge
  count is a non-negative safe integer and 0 clears it. The settings are
  `{ notifications, badge, closeToTray, launchAtLogin?, globalShortcut? }`, all booleans: an
  optional key the shell leaves out is a switch it does not offer; any other key is dropped, a
  malformed answer rejects, and a patch names at least one known key. `setPreferences` resolves the
  settings after the write. `onUpdateReady` returns its unsubscribe, which is safe to call twice
  and never throws, and relays only `{ version }` with a `MAJOR.MINOR.PATCH` version.
  `checkForUpdates` resolves `up-to-date`, `downloading`, `ready` or `unavailable`; any other answer,
  or a throw, reads as `unavailable`. Without its capability each method rejects, except
  `onUpdateReady`, which listens to nothing. `DesktopPreferencesStore` (root) reads the settings
  on demand and sends its reads and writes to the shell one at a time, in the order asked (a read
  asked for while another waits joins it), so an older answer never replaces a newer one. A
  change shows at once; each answer replaces the settings, the setting's latest change still
  shown until its own answer. A refused write, which may still have landed, puts the previous
  value back and reads the settings again. The store is never reset on sign-out (they are the
  device's). Its
  `notifications` and `badge` read as on when the shell offers no settings.
  `provideDesktopUpdateNotice()` (in `app.config.ts`) listens once for `update.on-ready` for the
  application's lifetime and shows the "Update ready" toast, whose Restart calls
  `restartToUpdate()` when `update.restart` is offered; a later update replaces the toast. The
  toast never expires, so the toaster of the screen shown renders it: the application shell's, the
  settings shell's or the sign-in layout's (`AuthLayout`); a screen without one (the public intake
  form, the top-level not-found page) keeps it in `CwToastService` until a layout with a toaster
  opens. The
  `@cadenway/ui` toast holds one action, so its close button stands in for the mockup's `Later`
  until the brick offers a second one.
- Before bootstrap, `main.ts` calls `restoreLegacyLocale`: without a valid `cw_locale` cookie, a
  supported locale the former single build kept in local storage (`cadenway-locale`) is written to
  the cookie, and the key is removed either way. It never navigates: the segment of this load wins,
  so an explicit `?lang=` (which the web server turns into the cookie) or a prefixed link is never
  overridden. Inaccessible storage changes nothing.
- `timeParts` cuts a clock time as the locale writes it (`Intl.DateTimeFormat`, hour and minutes),
  the application's one time format, for messages to word. `retryMomentOf` reads the instant a
  refusal gives for sending again (an unvalidated `details.nextAvailableAt`), rounded up to the
  minute, as `today` or `tomorrow` with its `timeParts`; it returns null for a missing, unreadable
  or past instant or one after tomorrow, so the caller says to try again later. Neither holds copy.
- `AppLinkService.absolute()` builds every address given to copy or share (task, list, document,
  public form) from a router path through the location strategy's `prepareExternalUrl`, so it
  carries the base href, the current locale segment, on the page origin. No code writes a locale
  segment by hand.
- `isUnknownWriteOutcome` calls a failed write uncertain when it may still have been applied (no
  answer, an unreadable `2xx`, `408`, `5xx`, `409 idempotency.request-in-progress`); `isDroppedOrganizationWrite` calls
  it dropped when the pin blocked it during a switch or the gateway answered
  `412 organization.context-changed`. Features never report either as a definite failure.
- `provideCadenwayUiLabels()` gives English texts, with `@@core.ui-labels.*` ids, to the
  `@cadenway/ui` bricks every area renders and no feature names (key names, the close buttons of
  alerts, banners, sheets and dialogs, the alert dialog's list count and typed confirmation, the
  select's placeholder and empty text, the calendar of date pickers, the avatar names, the
  sidebar defaults, the spinner, the split button menu, the number field's step buttons, the
  priority words). Since `@cadenway/ui` 0.31 the bricks' built-in texts are English and the
  design system ships no French, so every brick text the `/fr/` build shows needs an id here or
  in a feature, which the French catalog translates. The auth, intake, errors and `/:org` routes
  provide it from its own concern, `@core/ui-labels`, because its brick entry points would add
  about 330 kB to the shell bundle from the root providers. A feature's own labels provider below
  it still wins.
- `provideCadenwayToastLabels()` gives the toasts' English texts (`@@core.ui-labels.toast.*`: Undo,
  the close button, the region name, the older count) from the root providers of `app.config.ts`.
  `CwToastService` is provided in the root injector and reads its labels there, so a shell or route
  provision never reaches it and its Undo kept the brick's default. The shells' toasters
  read the same root labels.
- The resolved theme is reflected in `data-theme` on the document element.
- After a path change, focus moves to the innermost route focus target or `main` without scrolling;
  initial and query-only navigation leave focus alone. While an `aria-modal` window holds the focus
  (one kept open across the navigation, or one still closing), the move waits until no modal window
  is left, then runs after the window restored its focus.
- Shortcuts ignore editable targets unless allowed, repeated and composing events; single-key
  shortcuts can be disabled in memory. Registrations end with their owning scope.
