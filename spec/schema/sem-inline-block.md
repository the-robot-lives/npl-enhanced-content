# Schema — `sem-inline-block`

Contract per conventions.md v0.6. BDD source of truth for
`test/unit/sem-inline-block.test.ts`. Changes here precede spec changes precede code.

## Scope semantics

A fenced code block — the Markdown ``` fence of the vocabulary. The
element renders as a slightly indented block with a background distinct
from the surrounding prose, holding a plain pre, a small copy bar, and
the shared snippet menu (Copy snippet, Copy as HTML). The listing is
verbatim: whitespace inside the pre is content, never normalised — the
same contract as sem-code. With no script it is a plain pre block: same
text, no bar, no menu.

## Authoring form

```html
<sem-inline-block>npm ci
npm run test:unit</sem-inline-block>
```

Authored with an explicit pre is equivalent:

```html
<sem-inline-block><pre><code>npm ci</code></pre></sem-inline-block>
```

- No component-specific parameters.
- `id`, `kind`, `tags` per the global attribute catalog.

Children are text only — the listing is the element's own text content
(verbatim, newlines kept), or the text of an authored pre.

## Rendered form

- Enhanced: `<sem-inline-block>` itself (Lit `SemInlineBlock` — light
  DOM, no shadow root). Authored children move once into a
  `<pre><code>` (byte-identical); an authored pre is used as-is. The
  copy bar (`.sem-inline-block-bar`, the element's first child) carries
  `button[data-act="copy"]` (labelled Copy) and a `.sem-inline-block-status`
  `role="status"` live region — the sem-code chrome's shape. The menu
  (`.sem-menu`, src/shared/context-menu.ts) offers
  `button[data-act="copy-snippet"]` (Copy snippet) and
  `button[data-act="copy-html"]` (Copy as HTML); the element carries
  `tabindex="0"` and `aria-haspopup="menu"` once wired. Open/close
  behaviour is the shared menu's (see sem-inline).
- Copy snippet writes the listing verbatim; Copy as HTML writes the
  listing as portable `<pre><code>` markup around the authored content,
  entities intact.
- JS-off: the `:is(sem-inline-block, .sem-inline-block)` base in
  `themes/_vocabulary.css` — the indented block box with the authored
  text pre-wrapped; no bar, no menu, nothing generated or hidden.

## Events

None.

## A11y contract

- The copy-bar button and the menu items are real `<button type="button">`
  elements with visible text labels; menu items carry `role="menuitem"`.
- Enter opens the menu and moves focus to the first item; Tab moves
  between items; ArrowDown/ArrowUp cycle inside the menu; Escape closes
  and returns focus to the block.
- The block becomes a tab stop (`tabindex="0"`) only when the menu exists.
- Copy results are announced through a `role="status"` region (the bar's
  for the button, the menu's for the menu items) without moving focus.
- An overflowing pre is horizontally scrollable (the base rule keeps
  `overflow-x: auto`).

## Machine contract

- `source` = the listing verbatim — the pre's text with its whitespace
  intact (the sem-code recorded exception: a listing whose indentation
  was collapsed would be a different program).
- `text` = the normalised single-line form of the source.
- `.sem-inline-block-bar`, `.sem-inline-block-status` and `.sem-menu` are
  chrome and never contribute text.
- `data-act` tokens are presentation; not extracted.
