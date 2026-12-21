# Settings shell

**Reading guide:** [Architecture](../../../../docs/architecture.md#layouts-and-slots) · [Layout slots](../../shared/layout-slot/README.md).

The settings frame of mockups `Compte.dc.html` and `Organisation.dc.html`. The simplified 56 px applications rail (`nav[cwAppRail]`) comes first, then the panel with the 240 px settings navigation and the `main` landmark holding the routed section. As in the application shell, the panel is flush with the rail behind a left border and shares its canvas (`Compte.dc.html` line 57): it sets `--background` and `--sidebar` to the canvas and keeps the theme’s opaque muted surface for inset content, with no inset card.

- **Below 768 px**, the panel fills the screen above the tab bar (`max-md:mb-14`, no border, as in the application shell), the navigation stacks above the content and the whole panel scrolls.
- **From 768 px**, the panel stops wrapping (`md:flex-nowrap`), so the main area shrinks beside the navigation and each column scrolls on its own.

## Navigation name

The route that loads `SettingsShell` names the settings navigation through its `data`, typed with `satisfies`. The routes supply the English source strings with `$localize`. They read `Settings` for the account and `Organization settings` for the organization; their French translations live in `src/locale/messages.fr.json`.

```ts
data: { settingsNavigationLabel: $localize`:@@<feature>.<area>.<key>:…` } satisfies SettingsShellRouteData,
```

Without a label, the navigation has no `aria-label`.

## Slots

| Slot                 | Token                                     | Rendered                                                                     |
| -------------------- | ----------------------------------------- | ---------------------------------------------------------------------------- |
| `railNavigation`     | `SETTINGS_SHELL_RAIL_NAVIGATION_SLOT`     | The rail; each contribution renders its own `cw-app-rail-group`              |
| `railFooter`         | `SETTINGS_SHELL_RAIL_FOOTER_SLOT`         | `cw-app-rail-footer` (search, theme, account avatar)                         |
| `settingsNavigation` | `SETTINGS_SHELL_SETTINGS_NAVIGATION_SLOT` | The settings `nav` (back link, account and organization groups)              |
| `overlays`           | `SETTINGS_SHELL_OVERLAYS_SLOT`            | After the panel (command palette, shortcuts dialog, reauthentication dialog) |

The shell renders one `cw-toaster` after the overlays, where the settings sections show their toasts (with Undo) through `CwToastService`; its texts come from `provideCadenwayToastLabels()` in the root providers (`@@core.ui-labels.toast.*` ids). Every toast carries the close button (`closeButton`, `Close the notification`) as in the mockup's toast, so an error toast, which stays until closed, can always be dismissed. The rail's `Search` opens the command palette of the `overlays` slot, as in `Compte.dc.html` (lines 41-44).

- Contributions render in ascending `order` through `NgComponentOutlet` with their `inputs`.
- An empty slot renders nothing: without contributions there is no settings navigation landmark.
- Every contribution goes in the `providers` of the route that loads `SettingsShell`, and a child route cannot add to a slot (see the [slot contract](../../shared/layout-slot/README.md#contract)).
- A rail contribution gives its host `class: 'contents'`, so its items join the brick's flex layout.
- Workspace binds the account and organization contributions on its `/:org/account` and `/:org/organization` routes (see its `FEATURE.md`).
- The routed section owns its centred column: `max-w-3xl` for the account, `max-w-4xl` for the organization.

## Phones

Below 768 px the rail is the same 56 px bottom tab bar as the application shell's (the brick's default `phoneLayout`), so the settings pages keep the application's phone navigation. `Compte.dc.html` keeps the rail a column on every width; the product chose the tab bar on phones. Desktop-only items leave the bar: the Cadenway logo (its settings navigation keeps `Back to the application`), the theme item and the favorite spaces. The toaster sits in a zero-height frame fixed to the bottom of the viewport (`data-testid="settings-shell-toasts"`) that rises above the tab bar, as the toasts of `App.dc.html` do (`max-md:bottom-[4.5rem]`).

## Public entries

| Entry point                         | Consumers                                                             |
| ----------------------------------- | --------------------------------------------------------------------- |
| `@layouts/settings-shell`           | Owner-root feature routes (`SettingsShell`, `SettingsShellRouteData`) |
| `@layouts/settings-shell/providers` | Owner-root feature routes (slot providers)                            |

The provider-only entry keeps the component behind the route's dynamic import. The slot tokens stay private to the layout.

## Rules

The layout provides `provideCwLocale(() => inject(LOCALE_ID))` and `provideCwPhoneSheets()` to its subtree, so `@cadenway/ui/core` stays out of the initial bundle. Its copy uses the `@@layouts.settings-shell.*` ids. It never calls the API or reads a feature store.
