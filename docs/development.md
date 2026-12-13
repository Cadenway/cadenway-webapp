# Development and verification

[Documentation index](README.md) · [Repository overview](../.github/README.md) · [Repository instructions](../AGENTS.md)

## Status

The scripts below are defined in `package.json`. Run Git, pnpm, build, and test commands with this repository as the working directory, never from the parent workspace, and report any check that could not run.

## Before making a change

- The `FEATURE.md` of the feature you touch.
- The mockup screen you implement (`docs/maquette/source/*.dc.html`, or the live mockup) and its section in the [integration guide](https://claude.ai/artifact/CpJHVCiFfF9j3KbHQ2S1Et).
- The [repositories document](https://claude.ai/artifact/BPinmYxoF3mbK8w9BMB43N), section "cadenway-webapp".
- `package.json` for versions and scripts once the repository is bootstrapped. Do not restate
  versions elsewhere: a copy goes stale.

## Planned setup

Requirements: Node.js LTS and pnpm (versions in `package.json`), and Docker.

1. Clone this repository next to the other Cadenway repositories, flat, in one folder.
2. To run it with the rest of Cadenway, start the stack from `cadenway-ops`; it builds the sibling
   folders. The planned `core` profile provides the core backend. Start this frontend
   separately as shown below:

   ```bash
   cd ../cadenway-ops/compose
   docker compose -f compose.yaml -f compose.local.yaml --profile core up -d
   ```

3. To work on this repository alone:

   ```bash
   pnpm install
   pnpm start                  # English, http://localhost:4200/en/
   pnpm serve:fr               # French, http://localhost:4201/fr/
   ```

## Minimum checks by change

The scripts below are this repository's contract. While the repository is being bootstrapped,
create them with these exact names; afterwards, use them and never an ad-hoc equivalent. Run the
narrowest check that covers the change first, then widen:

| Changed                         | Minimum check                                                                |
| ------------------------------- | ---------------------------------------------------------------------------- |
| Components, templates           | `pnpm test --include <area>`, `pnpm lint`, `pnpm build` (strict templates)   |
| State, services                 | `pnpm test --include <area>`, then `pnpm test:coverage`                      |
| Routes, guards                  | `pnpm build`                                                                 |
| Browser flows                   | `pnpm e2e <spec>`                                                            |
| Copy                            | `pnpm i18n:extract`, the French texts in `src/locale/messages.fr.json`, then |
|                                 | `pnpm i18n:check` and `cw-web-copy-reviewer` against the mockup              |
| Deploy workflow, its gate       | `pnpm test:deploy`                                                           |
| Docs or agent instructions only | Scoped formatting and link review                                            |

Report the commands you actually ran and their results; a check you did not run is reported as not
run.

## Full local quality gate

Run the commands below from this repository, in order, and stop at the first failure.
`pnpm quality` runs the same checks. Keep the build in the gate for strict template checking.

```bash
pnpm format:check
pnpm test:lint
pnpm lint
pnpm typecheck
pnpm test:architecture
pnpm test:deploy
pnpm i18n:check
pnpm test:coverage
pnpm build
```

`pnpm build` produces one application per locale, `dist/cadenway-webapp/browser/en/` and
`browser/fr/`, each with its `<base href>` (`/en/`, `/fr/`); a missing French translation fails
the build. A dev server serves one locale: `pnpm start` serves English at
`http://localhost:4200/en/` and `pnpm serve:fr` serves French at `http://localhost:4201/fr/`.
Each one forwards the other locale's prefix to the other server (`dev-proxy.en.json` sends `/fr` to
4201, `dev-proxy.fr.json` sends `/en` to 4200), so with both running, one origin serves both
locales and the language switch works in development; with only one running, the other prefix
fails. Both serve `/config.json` from the site root, as the image does: the Angular dev server's
assets middleware answers a `public/` file at its own path when the request is outside the serve
path, so `public/config.json` is served at `/config.json` as well as at `/en/config.json`. The
`smoke.spec.ts` and `smoke.fr.spec.ts` e2e specs load each build without a `config.json` stub and
require a `200` at `/config.json`, so this cannot regress unnoticed. `public/config.json` sets
`desktopScheme` to `cadenway-dev`, the scheme of the desktop shell's `pnpm dev`, so a desktop
sign-in started from it returns to that build. Neither redirects an address
without a locale segment, which only the image's nginx does (see the
[architecture](architecture.md#localization)).
`pnpm i18n:check` compares the extracted English catalog with `src/locale/messages.json`, then runs
`src/locale/messages.spec.ts`, which fails on a missing, empty, orphan or placeholder-mismatched
French text. Unit specs run in English, without translations.

`pnpm e2e` (`tests/e2e/playwright.config.ts`) runs four Playwright projects: `en` runs every spec
but the `*.fr.spec.ts` ones below `http://localhost:4200/en/`, and `fr` runs the `*.fr.spec.ts`
specs, which assert the French build, below `http://localhost:4201/fr/`. `en-webkit` and
`fr-webkit` run the same specs in WebKit, the engine of Safari and of the desktop application's
webviews on macOS and Linux; `pnpm e2e --project en` keeps a run to one of them. The CI job
Browser scenarios runs all four and, when one fails, keeps the report, traces and screenshots as
its `playwright-report` artifact. It starts `pnpm start`
and `pnpm serve:fr`, or reuses those already running. A spec that needs the nginx redirects of
an address without a locale segment skips itself without `E2E_BASE_URL` (one in
`locale.spec.ts`), and one that holds a finger on a touch screen runs in Chromium only, the one
engine whose input protocol can send a held touch (`list-rows.spec.ts`). Specs navigate to relative paths (`page.goto('login')`) so they stay below
the locale base. With `E2E_BASE_URL` set to the origin of an application that serves both locales
(the image, or `cadenway-ops`), both projects run there without a dev server, for example
`E2E_BASE_URL=http://localhost:8080 pnpm e2e`.

For a focused check, run `pnpm test --include "<glob>"` with one spec glob.

Report each command as passed, failed, not run or unavailable. When a test command runs,
include the executed count. Report `0 tests executed` as unverified even if the process exits
successfully. If a required dependency is unavailable, state what it prevented you from checking.

Run the browser checks separately once the stack is available. Pass the actual spec path to
`pnpm e2e --` for a targeted run.

When building the container locally, pass an npm configuration with GitHub Packages read access as
a BuildKit secret with `docker build --secret id=npmrc,src=/path/to/user/.npmrc .`.

## Collaboration and release

- Trunk-based: work branches come from `main`, named `<type>/<lowercase-kebab-description>` with a
  type among `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`,
  `revert`; put the Cadenway task id first when there is one (`feat/cad-482-sso-screen`). Never an
  agent name as a prefix. Validate with `git check-ref-format --branch <name>`.
- Commits and PR titles follow Conventional Commits: `type(scope): subject`, English, imperative,
  lowercase subject, no trailing period, at most 100 characters; `!` only for a breaking change.
- Pull requests target `main` and are squash-merged after review and green CI. release-please opens the release pull request; its merge tags and publishes the image, and deploys nothing. To deploy, run the deploy workflow by hand with a released version and an environment (staging, or production after approval); it writes that version into cadenway-ops. Run it with an older version to roll back.
- Stage only the files of your task; preserve other people's changes in the working tree.
- **Webapp floor of the website.** The website needs a minimum webapp in its environment: its sign-in
  links open `<app>/<locale>/login`, routes of webapp 0.2.0 and later. It declares the floor in its
  own `deploy/compose.yaml` with a line `# cadenway.requires-webapp: 0.2.0`, and its deploy workflow
  copies the file into cadenway-ops as `environments/<env>/services/website.yaml`. Before writing
  `WEBAPP_VERSION`, the deploy workflow (a deploy or a rollback) runs
  `.github/workflows/deploy-website-gate.mjs` on the snapshot of cadenway-ops it is about to commit,
  after each fetch of the retry loop, and refuses a version below the floor of the website copied
  there. No website file or no such line means no requirement. The script is dependency-free, takes
  semver order (a prerelease is older than its release), prints versions only and is read from the
  workflow's own commit, so a rollback to a version that predates it is gated too. To roll back
  below the floor, deploy a website release that does not need it first. `pnpm test:deploy` runs its
  tests (`tests/deploy/`); `pnpm quality` and the CI quality gate run them.

Keep credentials, private keys, decrypted environment files and Terraform state out of documentation and logs. Follow the hard limits in [AGENTS.md](../AGENTS.md); setup instructions do not authorize deployments or changes to real infrastructure.
