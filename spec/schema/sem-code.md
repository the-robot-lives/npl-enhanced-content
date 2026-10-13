# Schema — `sem-code`

Contract per conventions.md v0.6. BDD source of truth for
`test/e2e/sem-code.cy.js`. Changes here precede spec changes precede code.

## Scope semantics

A source listing with provenance. The element exists because plain
`<pre><code>` cannot carry a filename, a language, or a set of emphasised
lines that a machine can read back, and because copy / paste / render /
save / wrap are reading affordances that need JS. The listing itself is
**verbatim**: whitespace inside `<code>` is content, never normalised.

## CDATA content

The listing may be authored inside a CDATA section —
`<pre><code><![CDATA[ … ]]></code></pre>`. Its content is the listing
**verbatim**: no entity escaping is applied on read and whitespace is
kept exactly (`<`, `&` and runs of spaces are content, never markup or
character references). `]]>` cannot appear inside (it ends the section,
per XML). XHTML documents expose this as a CDATA section, read at full
fidelity whatever the content; a document parsed as HTML arrives as a
comment, which ends at the first `>` — HTML-parsed documents recover
the listing verbatim only while it carries no `>`. Both forms are
unwrapped to the same verbatim source. A listing with no CDATA
section behaves exactly as before.

## Authoring form

```html
<sem-code id="c-rotate" lang="ts" filename="src/rotate.ts" mark="2,4-5" controls="copy,wrap">
<pre><code>export function rotate(pair: Pair): Pair {
  const next = mint();
  retire(pair.refresh);
  return next;
}</code></pre>
</sem-code>
```

Class-form alias (conventions Appendix A): `div.sem-code[data-lang][data-filename][data-mark][data-wrap][data-controls][data-options]`
with the same `<pre><code>` child. Parameters are read as `data-<name>`
first, then bare `<name>`.

```html
<sem-code id="c-snippet" lang="html" options="copy,paste,render,save">
<pre><code><![CDATA[<p class="hi">  two  spaces  kept  </p>]]></code></pre>
</sem-code>
```

The second example's listing is a CDATA section: the source reads back
as `<p class="hi">  two  spaces  kept  </p>` verbatim — no entity
decoding, whitespace intact.

- Child: **exactly one `<pre>`**, conventionally wrapping one `<code>`. The
  listing is the `<code>`'s text (the `<pre>`'s when no `<code>` is
  authored).
- `lang` (optional): language token, rendered as a badge.
- `filename` (optional): provenance label.
- `mark` (optional): emphasised lines, 1-based, comma list of numbers
  and `a-b` ranges (`2,4-5`). Out-of-range entries are ignored.
- `wrap` (boolean, optional): start with soft-wrapped lines.
- `controls` (optional): comma flags from `copy`, `wrap`; default
  `copy`. Unknown flags are ignored.
- `options` (optional): comma flags from `copy`, `paste`, `render`,
  `save` — the card controls, one button per enabled flag in the order
  written, e.g. `options="copy,render,save"`. `paste` replaces the
  listing with the clipboard text (announces `Pasted`; an empty
  clipboard announces `Clipboard empty` and replaces nothing; reading
  that fails or is unavailable announces `Paste failed` — without
  Clipboard `readText` the button is not rendered, as with `copy`).
  `render` toggles a rendered view of the listing (`.sem-code-render`
  panel; the listing is treated as HTML — authored content, shown only
  on click, reflected through `aria-pressed` and `data-render`).
  `save` downloads the listing as `code.<lang>` (`code.txt` when there
  is no usable `lang`). `options` and `controls` may both be set: both
  button sets appear, `options` first, flags deduplicated. Unknown
  flags are ignored.
- `id`, `kind`, `tags`, `audience` per the global catalog.

## Rendered form

### Enhanced (reading handler, `src/reading/code.ts`; the Lit
component `SemCode` claims `data-sem-upgraded` at connect and runs the
same function once its `<pre>` child exists)

- `.sem-code-chrome` is inserted as the element's **first child**: filename
  (`.sem-code-filename`), language badge (`.sem-code-lang`), then the
  control buttons — `options` order first, then any `controls` extras
  (`button[data-act="copy"]`, `button[data-act="paste"]`,
  `button[data-act="render"][aria-pressed]`,
  `button[data-act="save"]`, `button[data-act="wrap"][aria-pressed]`) —
  and a `.sem-code-status` live region.
- Lines are wrapped: every line of the listing becomes
  `span.sem-code-line`; a marked line becomes `mark.sem-code-line`. Line
  wrapping keeps the `<code>` text **byte-identical** (`\n` text nodes
  between spans) so the listing reads back unchanged. A `<code>` that
  already contains element children (author-side highlighting) is left as
  authored and only the chrome is added.
- Copy writes the listing to the clipboard (Clipboard API, falling back to
  `execCommand('copy')` on a selection); the status region announces
  `Copied`. When neither mechanism exists the copy button is not rendered.
- Paste reads the clipboard (`readText`) and replaces the listing with it
  — lines re-wrapped, marks re-parsed, the render panel refreshed if it
  is showing; the status region announces `Pasted`. An empty clipboard
  announces `Clipboard empty` and replaces nothing; an unavailable or
  denied read announces `Paste failed`. Without Clipboard `readText` the
  paste button is not rendered.
- Render toggles the rendered view: the listing is shown inside a
  `.sem-code-render` panel (after the `<pre>`, treated as HTML — authored
  content, populated only on click) while the `<pre>` is hidden through
  `data-render`; the button reflects the state through `aria-pressed`.
- Save downloads the listing as `code.<lang>` — the file name from the
  `lang` attribute (`code.txt` without a usable `lang`); the status
  region announces `Saved`.
- Wrap toggles `data-wrap` on the element; the button reflects it through
  `aria-pressed`.
- The `<pre>` receives `tabindex="0"` when it overflows horizontally, so a
  keyboard reader can scroll it.
- The element carries `data-sem-upgraded` once wired (the enhance
  function is idempotent — chrome already present means nothing is added
  twice).

### JS-off

- Plain `<pre>`; the filename renders as a caption through
  `::before { content: attr(filename) }` (either spelling); the language badge likewise.
- No chrome, no options buttons, no render panel, no line marks (they are
  runtime spans), nothing hidden.
- Print: `white-space: pre-wrap` so long lines do not clip.

## Events

None.

## A11y contract

- Control buttons are real `<button type="button">` elements with visible
  text labels; the wrap and render toggles carry `aria-pressed`.
- `.sem-code-status` is `role="status"` (`aria-live="polite"`), so a copy
  is announced without moving focus.
- An overflowing `<pre>` is focusable (`tabindex="0"`) and labelled with
  the filename (or `code`) via `aria-label`, so keyboard users can reach
  and scroll it.
- Marked lines use `<mark>` — an announced, semantic emphasis, not colour
  alone.

## Machine contract

- `fields: { lang, filename, marks: number[], source }`.
  - `lang` / `filename`: attribute strings, `""` when absent.
  - `marks`: the parsed, expanded, ascending line numbers.
  - `source`: the listing **verbatim** — the `<code>` text content with
    its whitespace intact; a CDATA section (or its HTML-parsed comment
    form) is unwrapped raw, so entities are never decoded and whitespace
    survives. This is a recorded exception to the "text is
    normalised" rule (like `sem-progress`'s derived text): a listing whose
    indentation was collapsed would be a different program.
- `text` = the normalised single-line form of the source (whitespace runs
  collapsed), so consumers that only read `text` still get the content.
- The annotated-text renderer emits `source` as an indented block under
  the record head instead of repeating the normalised text.
- `.sem-code-chrome`, `.sem-code-status`, `.sem-code-render` are chrome
  and never contribute text; `.sem-code-line` spans and `<mark>` are read
  through.
- `data-wrap` is presentation; not extracted.
