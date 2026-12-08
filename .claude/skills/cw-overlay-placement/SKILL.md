---
name: cw-overlay-placement
description: "The placement, sizing and dismissal rules of every menu, popover and dialog in Cadenway, from the mockup and the guide. Load it before any overlay work."
---

# Overlay placement

- Open overlays on the side with room and keep the panel within the viewport. A menu never covers
  its trigger.
- Room cap: every menu is capped at the room left on the chosen side minus the 8 px viewport
  margin, never below 96 px, and the rest scrolls inside the panel. Do not set a height on a menu.
- `<cw-menu scrollable>` adds a 20 rem ceiling to long option pickers, such as status, priority,
  assignees and field values. It only shortens a picker that would fit: the room cap applies to
  every menu, scrollable or not. Action and context menus open at their natural height whenever it
  fits the viewport.
- Width follows content with a minimum and `max-w-sm` (384 px); check on the right of the selected
  option.
- Items stay on one line. A label that is cut carries a `title` with its full text; on coarse
  pointers (touch) the label wraps instead. `description` (`cwMenuItem`, `cwMenuItemCheckbox`,
  `cwMenuItemRadio`) is the opt-in for a second, multi-line text under the label: never put a hint
  inside the item content or in its `title`.
- Open animation: `menu-bloom` 300 ms from the trigger corner (`menu-from-tl/tr/bl/br`).
- Dismissal: outside click, Escape (closes the innermost first), focus back to the trigger.
