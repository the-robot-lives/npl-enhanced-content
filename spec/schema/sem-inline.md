# Schema — `sem-inline`

Contract per conventions.md v0.6. BDD source of truth for
`test/unit/sem-inline.test.ts`. Changes here precede spec changes precede code.

## Scope semantics

Inline code — the backtick span of the vocabulary. The element itself is
the code span: light DOM, inline with the prose around it, monospace in
the theme's accent colour (the `--sem-accent` token, whatever the theme
resolves it to), never a block box, and its text is never rewritten in
any tier. With script it carries the shared snippet menu — opened by a
right click, by hover, or from the keyboard — whose Copy snippet writes
the span's text verbatim. With no script it is an ordinary code span:
same text, no menu, nothing hidden.

## Authoring form

```html
<sem-inline>make rotate</sem-inline>
<p>Run <sem-inline>semtext validate</sem-inline> before you commit.</p>
```

- No component-specific parameters.
- `id`, `kind`, `tags` per the global attribute catalog.

Children are text only — the snippet's source is the element's own text
content, read verbatim (no normalisation, no trim).

## Rendered form

- Enhanced: `<sem-inline>` itself (Lit `SemInline` — light DOM, no shadow
  root; content untouched). The menu (`.sem-menu`, `role="menu"`,
  src/shared/context-menu.ts) is appended inside and stays `hidden` until
  opened; the span carries `tabindex="0"` and `aria-haspopup="menu"` once
  wired, and only then (a non-interactive element is not a tab stop).
  Generated chrome uses `.sem-menu` classes only.
- Menu: opens on `contextmenu` (claimed with `preventDefault`), on
  `pointerenter`, or with Enter/Space on the focused span (focus moves to
  the first item); closes on Escape (focus returns to the span), on
  `pointerleave`, or on a press outside the element. One item,
  `button[data-act="copy-snippet"]`, labelled Copy snippet; copy
  announcements go through the menu's `role="status"` live region.
- JS-off: the `:is(sem-inline, .sem-inline)` base in
  `themes/_vocabulary.css` — monospace accent span, both authoring forms
  from one rule. No menu exists in the DOM at all, so nothing is hidden
  and nothing is generated.

## Events

None.

## A11y contract

- Menu items are real `<button type="button" role="menuitem">` elements
  with visible text labels; Tab moves between them, ArrowDown/ArrowUp
  cycle focus inside the menu.
- Enter opens the menu and moves focus to the first item; Escape closes
  it and returns focus to the span.
- The span becomes a tab stop (`tabindex="0"`) only when the menu exists.
- Copy results are announced through the menu's `role="status"`
  (`aria-live="polite"`) region without moving focus.

## Machine contract

- `text` = the span's text content, verbatim.
- `.sem-menu` is chrome and never contributes: the component strips it
  before copying, and extraction reads the authored text.
