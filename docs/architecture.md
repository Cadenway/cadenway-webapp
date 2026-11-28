# Architecture and ownership

[Documentation index](README.md) · [Repository instructions](../AGENTS.md)

## Status

The application is being rebuilt from the mockup and the backend, following the routing, layout,
error and localization patterns below. Step 1 is in place:

- Core: runtime configuration, the API client transport and problem readers, theme, shortcuts, and
  route titles and focus. Realtime is rebuilt in step 3.
- Layouts: the auth, app and settings shells with their route-bound slots.
- Routing: `APP_ROUTES` mounts Auth, then Workspace, then the 404. Workspace owns the slug-less
  e-mail links and `/:org`, whose guards verify the session and switch the session to the
  organization the slug names, and whose resolver commits `WORKSPACE_CONTEXT`. `/:org` loads the
  app shell with the organization switcher, the Home skeleton and the 404 inside the shell.
- Errors: the router runs with `withErrorBoundaries` and `RouteErrorBoundary`, which renders the not
  found, access denied, deleted task and unavailable states; Retry runs the route again with a
  same-URL reload navigation (`errors.routes.spec.ts`).
- Auth is being rebuilt on the same patterns. The earlier Spaces and Task screens were removed; they
  are rebuilt in steps 4a and 5.

## Purpose and target structure

cadenway-webapp is the whole application of the mockup, from the sign-in screens to the settings: Angular 22, Tailwind 4, Signal Forms, NgRx SignalStore, `@cadenway/ui`, `@cadenway/api-client`. It talks only to `cadenway-api-gateway` (REST) and `cadenway-realtime-gateway` (WebSocket), ships as a Docker image of static files behind Traefik on `app.<domain>`, and reads its required REST address and optional Realtime address from `public/config.json` at start-up.

```text
src/app/
├─ app.component.ts  app.component.html  app.component.spec.ts
├─ app.config.ts     app.routes.ts
├─ core/             # app-wide infrastructure, organized by concern
│  └─ config/
│     ├─ index.ts
│     └─ environment/ # source, validation, models and runtime config store
├─ features/         # auth, workspace, account, organization, spaces, task, intake, home,
│                    # my-tasks, inbox, search, onboarding, goals, docs, dashboards, trash,
│                    # archives and errors
├─ layouts/          # auth-layout, app-shell, settings-shell and their slots
└─ shared/           # generic non-visual helpers, when needed
```

## Architectural ownership

The application profile of the [Angular architecture checker](https://github.com/Cadenway/cadenway-tooling/tree/main/packages/angular-testing) checks authored source, file names and import boundaries using the application TypeScript config. Run `pnpm test:architecture` to run it on its own. Both `pnpm quality` and the CI quality gate run it.

- Business UI belongs to its owner under `features/`. `core` owns app-wide infrastructure (config, API client setup, realtime, theme and shortcuts). `layouts` owns shells and `shared` owns generic non-visual helpers.
- Pages orchestrate; presentational components only take inputs and emit outputs.
- Generic visual bricks belong to cadenway-design-system, never here.

## Boundaries

- `core` never imports a feature or a layout. Cross-feature imports use an entry and consumer declared in the owner's `FEATURE.md`.
- No `shared/ui`, no local copy of a `@cadenway/ui` brick, no other component library.
- No `HttpClient` to reach the API; no hand-built API URL.
- Signal Forms only: never `ReactiveFormsModule`, `FormBuilder`, `FormGroup`, `FormControl`.
- State is NgRx SignalStore (`@ngrx/signals`) only: never the global Store family (`@ngrx/store`, `@ngrx/effects`, `@ngrx/entity`, `@ngrx/store-devtools`) or a third-party store extension, never `protectedState: false`; a store reaches the API through its feature's `data-access/`.
- `docs/maquette/` is a read-only reference copy of the mockup.

## Feature structure

```text
features/<feature>/
  FEATURE.md
  <feature>.routes.ts
  ui/{pages,components,tables,dataviews,forms,dialogs,sheets}/
  data-access/{services/<concern>,adapters}/
  state/<slice>/
  models/<concept>/
  ports/<port-name>/
  http/{guards,resolvers,interceptors}/
```

Create folders when they have code. Other feature concerns use `services/`, `access/`, `setup/`,
`navigation/`, `providers/`, `utils/`, `validators/`, `constants/` and `options/`. A nested
feature owns its workflow under `features/` with its own `FEATURE.md`.

- `APP_ROUTES` owns prefixes, redirects and lazy feature entries. The feature route file owns its
  layout, guards and scoped providers. A layout never imports a feature: it declares slots,
  and the feature root routes bind the features' `with<Thing>()` contributions to them (see Layouts
  and slots).
- Cross-boundary imports use `@app`, `@core`, `@features`, `@layouts`, `@shared` or `@env`.
  An app-wide concern publishes its supported symbols through its `index.ts`. Keep private relative
  imports within their concern. Features list entry points and consumers in a
  `| Entry point | Consumers |` table under `## Public entry points`.
- `shared` stays non-visual and may import published ports. Generated API DTOs stay within
  `data-access/`, where adapters map them to display models. App-wide client configuration lives
  in `core/api/client/`.
- Name files in kebab-case with role suffixes, such as `task-row.component.ts` and
  `task-list.store.ts`. Classes use PascalCase without a `Component` suffix. Page directories and
  classes end in `-page` and `Page`, and route constants follow `<FEATURE>_ROUTES`.
- Place a unit spec, mock, fixture or harness directly beside its subject. Use
  `<subject>.spec.ts` and keep `testing/` folders out of the source and test trees. Browser
  scenarios live in `tests/e2e/`.

## Routing

- `APP_ROUTES` holds prefixes, redirects and `loadChildren` entries only. Each feature has exactly
  one `<feature>.routes.ts` with one `<FEATURE>_ROUTES` constant; a constant may be mounted twice (the
  404 under the root and under the workspace).
- Paths are English. Public entries belong to `auth` (`/login`, `/login/code`, `/signup`, `/forgot`,
  `/reset`, `/invite/:invitationId`, `/organizations`, `/auth/federated/continue`) and to `intake`
  (`/f/:publicKey`). The `workspace` feature owns `/:org` (the organization slug), its session and slug
  guards, the context resolver, and the redirects of slug-less e-mail links (`/home`, `/account`,
  `/account/:section`, `/org/:section`). Every fixed first segment is a reserved organization slug,
  listed once in `RESERVED_SLUGS` (`@core/routing`, checked against the route tables by
  `app.routes.spec.ts`); the application never navigates to `/<slug>` for one of them, and the
  organization service will refuse them. The other features mount below it: `/:org/t/:taskKey`, `/:org/l/:listId/<view>`,
  `/:org/d/:docId`, `/:org/account/:section`, `/:org/organization/:section`. These paths sit below
  the locale segment of the build (`/en/`, `/fr/`, see Localization), which is not a route.
- `provideRouter(APP_ROUTES, withComponentInputBinding(), withAutoCleanupInjectors(), withRouterConfig({ paramsInheritanceStrategy:
'always' }), withErrorBoundaries({ defaultErrorComponent, onError }))`: parameters, query parameters
  and `data` reach pages as signal inputs.
- Guards and resolvers are functional and live in `http/`. A resolver fills the owning store and
  publishes it through a port (`WORKSPACE_CONTEXT`); pages read the port, not a resolved input.

## Layouts and slots

Layouts never import features. Features fill them in three ways:

1. **Route-bound slots.** A layout declares one `InjectionToken<readonly SlotContribution[]>` per slot
   (`slots/*.slot.ts`) and a `provide<Layout>Slots({ ... })` factory in `providers/`, published as its
   own entry so the layout stays in its lazy chunk. A feature publishes `with<Thing>()` factories in its
   `providers/`. The feature's root route binds them. The layout injects each slot as optional, sorts
   by `order`, and renders with `NgComponentOutlet`.
2. **Page-to-shell services** in `core/`: breadcrumb, page actions (a `TemplateRef` registered with
   `connect()`), page tabs and page selection.
3. **Typed route `data`** (`satisfies`): `skeleton`, `mobileTitle`, `breadcrumb`.

## Errors and loading

- Reads use `rxResource` in the store's `withProps`. A page's primary read that fails (its resource loader rejects) is caught by the route's error
  boundary: `errorComponent` replaces the page content with the typed state, which is not found,
  access denied (with an access request), deleted task (with Restore) or unavailable (with Retry,
  `errors.unavailable.retry`, which runs the route again). A secondary or partial read (a shell widget,
  a popover, `TaskDetail.partial`) keeps an inline error whose Retry calls its `reload()`. Guards and
  resolvers never reach the boundary: they redirect with a `UrlTree` or a `RedirectCommand`.
  Page and view routes set `errorComponent`, so the shell and the page header stay.
- Writes are store methods with optimistic updates, `If-Match` versions and undo toasts. A feature that
  drives its feedback toasts through `@ngrx/signals/events` records that decision in its `FEATURE.md`.
- `withErrorBoundaries` is a developer preview in Angular 22.3; its retry and reset behavior is
  covered by route specs.

## Localization

- `@angular/localize` at compile time: `pnpm build` (`localize: true`, missing translations are
  errors) produces one application per locale, `dist/cadenway-webapp/browser/en/` from the English
  source and `browser/fr/` translated with `src/locale/messages.fr.json`. Each build sets
  `$localize.locale` (read by Angular's default `LOCALE_ID`), its locale data, `<html lang>` and
  its `<base href>`: `/en/` and `/fr/` (`i18n` in `angular.json`). Every string uses `$localize` or
  `i18n` and carries a stable `@@feature.area.key` id; the sources hold no French text.
  `src/locale/messages.json` is the extracted English catalog and `src/locale/messages.fr.json`
  (Angular's JSON format) holds the mockup's French wording, word for word. `pnpm i18n:check` fails
  on a stale source catalog and on a missing, empty, orphan or placeholder-mismatched French text.
- The router works below the base href, so every route keeps its path after the locale segment
  (`/fr/atelier-nord/t/CAD-482`); organization slugs follow the segment, so the locale codes need no
  reserved slug. Organizations whose slug is `en` or `fr` stay valid: their new links are
  `/fr/en/…` and `/en/fr/…`. Their old unprefixed links (`/fr/t/CAD-482`, `/fr/l/…`, `/fr/d/…`,
  from before the locale segments) reach that locale's build, which reads them without the slug
  (`/t/CAD-482`). `organizationGuard` recovers the workspace paths among them: when the first
  segment names none of the caller's organizations and one of them has the build's locale as its
  slug, it redirects within the build below that slug (`/fr/t/CAD-482` in the `fr` build), query
  and fragment kept (`localeSlugRedirect`), and the guard of that address then switches to the
  organization the old link named, which is what the link meant. A caller without such an
  organization gets the organization choice, as for any unknown slug. When the first segment is
  both one of the caller's organizations and a fixed workspace segment (`organization`, `spaces`,
  `docs`, `my-tasks`, `t`, `l`, `d`..., read from the `:org` route table, lazy feature routes
  included) and the build's locale is also one of the caller's organizations, the address is
  ambiguous (`/fr/organization/general` may be an old link of `fr` or a page of the organization
  named `organization`): the guard does not switch and opens the organization choice
  (`/organizations`, which takes no return address). An address of the current organization
  passes, since nothing switches; without an organization named like the locale, the slug opens
  as before.
- Only workspace paths that match no slug-less route are recovered (`t/…`, `l/…`, `d/…`,
  `organization/…`, `spaces/…`). The bare root (`/fr/`, `/en/`) and the slug-less routes (`home`,
  `account`, `account/:section`, `org/:section` and the other e-mail redirects) are user-scoped or
  always target the current organization, so they keep opening the current organization: an old
  `/fr/home` or `/fr/account/profile` link of an organization named `fr` opens the same user pages
  in the current organization, and never switches the session to the organization named like the
  locale.
- `LocaleService.use()` (`@core/locale`) always remembers a confirmed choice in the first-party
  `cw_locale` cookie (`Path=/; Max-Age=31536000; SameSite=Lax`, `Secure` over HTTPS, the code only)
  and, when it is not the locale shown, opens the same page below the other segment with a full
  navigation, query and fragment kept. `LocaleService.remember()` writes the cookie of this build
  before a provider sign-in leaves, so the gateway's unprefixed return
  (`/auth/federated/continue`) opens the same locale. Before bootstrap, `restoreLegacyLocale`
  carries over the choice the former single build kept in local storage (`cadenway-locale`):
  without a valid cookie it writes the cookie, and it removes the key. It never navigates: the
  segment of the load, an explicit choice, wins.
  An address the application gives to copy or share goes through `AppLinkService.absolute()`
  (`@core/routing`, the location strategy's `prepareExternalUrl`), so it carries the current
  segment; the segment is never written by hand.
- `deploy/nginx.conf` serves each build below its segment with a fallback to its own
  `index.html`, and answers any other path (the root and the slug-less links the backend sends,
  such as `/login/code`, `/reset#…`, `/invite/:invitationId`, `/home`, `/auth/federated/continue`)
  with a `302` to `/<locale>` plus the path and query, `Vary: Accept-Language, Cookie` and
  `Cache-Control: no-store`. The njs module `deploy/locale-redirect.mjs` (loaded by
  `deploy/nginx-main.conf`) chooses the locale: a supported `lang` query parameter (the former
  `?lang=` links; the redirect drops only that parameter and sets the `cw_locale` cookie to it, with
  the application's attributes, `Secure` when `X-Forwarded-Proto` or the scheme is `https`), else
  the `cw_locale` cookie when it names
  a built locale, else the built language (primary subtag) of `Accept-Language` with the highest
  non-zero `q` (`q=0` excludes, ties keep the header order), else English. An address already below
  a segment keeps its `?lang=`: the segment wins. `/en` and `/fr` redirect to `/en/` and `/fr/`.
  `config.json` stays at the site root, fetched as `/config.json`.
- Bricks with their own text receive English source labels through their labels providers, given by
  the layout or feature that renders them. Route titles use `$localize` and go through the
  application `TitleStrategy`.

The account menu uses `cw-avatar` presence indicators for the rail and menu header; their
localized labels describe the presence, while the avatars are decorative beside the account name.

## Cross-repository changes

Each checkout owns its implementation and release. Use published `@cadenway/*` packages instead of sibling source imports or local dependency links. For contract changes, make the contract and generated package available first, then update the producing service, gateways and listeners, and finally the webapp. Each step should remain deployable independently.
