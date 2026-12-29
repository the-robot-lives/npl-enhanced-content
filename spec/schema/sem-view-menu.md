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
  `button.sem-view-menu-item[role=menuitem]` actions (`data-action`).
  The panel carries `hidden` while closed.
- JS-off: the element renders nothing — no trigger, no panel, nothing
  that covers or obscures page content.

## Interaction

Opens on hover, focus or tap. Closes on Esc, on blur (focus leaving
the element), and on any click outside the element. Keyboard-open
(Enter/Space on the trigger) moves focus to the first item; Esc closes
and returns focus to the trigger. Hover-open leaves focus untouched.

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
