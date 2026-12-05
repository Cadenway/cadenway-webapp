---
name: cw-overlay-placement
description: "The placement, sizing and dismissal rules of every menu, popover and dialog in Cadenway, from the mockup and the guide. Load it before any overlay work."
---

# Overlay placement

- Open overlays on the side with room and keep the panel within the viewport.
- Use `<cw-menu scrollable>` for option pickers, such as status, priority, assignees and
  field values. Action and context menus open at their natural height whenever it fits the
  viewport. The default viewport limit keeps actions reachable on short screens or at high zoom.
- Width follows content with a minimum and `max-w-sm` (384 px); check on the right of the selected
  option; options one line each.
- Open animation: `menu-bloom` 300 ms from the trigger corner (`menu-from-tl/tr/bl/br`).
- Dismissal: outside click, Escape (closes the innermost first), focus back to the trigger.
