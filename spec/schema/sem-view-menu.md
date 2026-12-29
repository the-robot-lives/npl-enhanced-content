# Schema — `sem-view-menu`

Contract per conventions.md v0.7. BDD source of truth for the element
(SEMTEX-083). Changes here precede spec changes precede code.

## Scope semantics

A small floating header control that opens a menu of view actions.
The closed state is exactly one trigger — the menu is hidden/absent
until opened, so nothing covers page content. The element renders
nothing without JavaScript: trigger and panel are generated light-DOM
chrome, so a JS-off page shows no chrome at all (progressive
enhancement — the menu decorates the view, it never gates content).

## Authoring form

```html
<sem-view-menu></sem-view-menu>
```

Place inside a header region; the element itself carries no layout —
theme CSS positions it. No authored attributes beyond the globals
(`id`, `kind`, `tags`).

## Rendered form

- Tag form (Lit component, light DOM): generates a
  `button.sem-view-menu-trigger` (`aria-expanded`, `aria-controls`,
  `aria-haspopup="menu"`, label "View") and a
  `div.sem-view-menu-panel[role=menu]` with two
  `button.sem-view-menu-item` actions (`data-action`): full width is a
  checkbox item (`role=menuitemcheckbox`, `aria-checked` tracking the
  state), print view a plain `role=menuitem`. The panel carries
  `hidden` while closed.
- JS-off: the element renders nothing — no trigger, no panel, nothing
  that covers or obscures page content.

## Interaction

Opens on hover, focus or tap. Closes on Esc, on blur (focus leaving
the element), and on any click outside the element. Keyboard-open
(Enter/Space on the trigger) moves focus to the first item; Esc closes
and returns focus to the trigger. Hover-open leaves focus untouched.

## Full width (real, SEMTEX-083 review feedback)

Activating full width sets `data-full-width` on `<html>`. The element
SHIPS the widening CSS itself — an injected light-DOM
`style[data-sem-view-menu-css]`, one per document (sem-terminal
precedent) — so the widening works with no host page and from file://.
Hosts are never relied on, but may override the widened measure via the
`--sem-full-width-measure` custom property.

- Widening targets the SemText reading wrapper
  (`sem-enhanced-document` / `.sem-enhanced-document`) first and falls
  back to generic `body > main` / `body > article` containers.
- Tables and code blocks (`table`, `pre`, `sem-code`, `.sem-code`) may
  use the extra width while it is on.
- The entire block is `@media screen` only: print always keeps the
  normal reading width, whatever the toggle state.
- Persistence: the safe storage accessors (`src/shared/state.ts`);
  key `semtext.view.full-width` (repo `semtext.` key convention,
  `src/lit/bind.ts`), value `"1"` when on; toggling off removes the
  key. Storage failures are fail-open — the page still widens, it just
  does not remember. On upgrade the element restores the persisted
  state (attribute + `aria-checked`) before any user event.

## Events

Every action bubbles a composed `sem-view-menu-action` CustomEvent
with `detail.action` (`full-width` | `print`) so hosts can hook their
own behaviour.

## A11y contract

- Disclosure pattern, sem-reveal precedent: the trigger is a real
  `<button>` with visible `:focus-visible` outline, native
  Enter/Space, `aria-expanded`, `aria-controls`, `aria-haspopup="menu"`;
  the panel carries `hidden` while closed so assistive tech sees only
  the trigger until it is opened.
- Esc closes and returns focus to the trigger; keyboard-open moves
  focus to the first item; blur/outside-click close without stealing
  focus.
