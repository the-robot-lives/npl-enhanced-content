# Schema — `sem-note`

A callout: a short note set beside the main prose - info, warning, tip or danger - that can also start collapsed or float in the margin.

Authors use it for asides that help a reader but are not part of the argument. `variant` picks the accent and label, `collapsed` hides the body behind a short teaser that expands on click, and `view-as="margin"` floats the note beside the prose on wide viewports (inline on narrow viewports and in print). Gotcha: `view-as` is presentation only - a margin note and an inline note yield the same record.

Contract per conventions.md v0.6. BDD source of truth for
`test/e2e/sem-note.cy.js`. Changes here precede spec changes precede code.

## Scope semantics

A callout — prose set beside the main flow (`role="note"`, light DOM,
content searchable). The body is the element's content; `variant`
(`info` default | `warning` | `tip` | `danger`) selects the accent and
label, `collapsed` hides the body behind a ten-word teaser that expands
on click, and `view-as="margin"` floats the note as a right-gutter aside
on wide viewports (inline otherwise, and in print) — CSS-only.
`view-as` is never extracted: a margin note and an inline note yield the
same record.

## Authoring form

```html
<sem-note variant="warning">body HTML</sem-note>
<sem-note variant="tip" collapsed>body HTML</sem-note>

<!-- variants -->
<sem-note>an ordinary info note - every parameter at its default</sem-note>
<sem-note variant="danger">deleting the volume also drops its snapshots</sem-note>
<sem-note variant="tip" view-as="margin">floats beside the prose on wide viewports</sem-note>
```

Class-form alias (conventions Appendix A): `div.sem-note[data-variant]` › `div.sem-note-body`, same `collapsed`
attribute. In the tag form the body is the element's own content; the tier
that hides a collapsed body wraps it in `.sem-note-body` first.

- `variant`: `info` (default) | `warning` | `tip` | `danger`.
- `collapsed`: boolean attr — the body is hidden behind a ten-word teaser
  (`.sem-note-summary`) that expands on click.
- `view-as="margin"`: presentation only. On
  wide viewports the note floats right beside the prose that follows it
  (width `--sem-margin-width`, default 14rem), inside the container; a
  document whose column has a gutter pushes it out with
  `--sem-margin-offset`. On narrow viewports and in print it reads inline
  as an ordinary callout. CSS-only — no handler, no chrome, no record
  change.
- `id`, `kind`, `tags` per global attribute catalog.
- `[hint | reveal]` notation: this element hosts the first definition of the
  agent-instruction notation (conventions.md §3) — parse in v1 only if a
  handler ships it for free; otherwise defer.

## Rendered form

- Enhanced: `<sem-note>` itself (Lit `SemNote` — minimal: variant icon,
  collapsed behavior). No shadow root; light DOM, content searchable.
- JS-off: `:is(sem-note, .sem-note)` base in
  `themes/_vocabulary.css` — accent border + variant label via attribute
  selectors, both authoring forms from one rule (D10). The collapsed-body
  hide rule is gated on the `data-sem-upgraded` marker, so JS-off the body
  is readable.
- `view-as="margin"`: `float: right` at `min-width: 64rem`, right margin
  `--sem-margin-offset` (0 by default, negative to reach a gutter); inline
  otherwise and under `@media print`.
- `role="note"`: component sets on upgrade; docs author it pre-set so machine
  readers see the role without JS.

## Events

None.

## A11y contract

- `role="note"` present in DOM (authored or set on upgrade).
- Variant by accent + the `variant` attribute; no aria-live.
- Collapsed form: the teaser is a click target; the deep-link resolver
  opens it for a hash inside.

## Machine contract

- `variant` + `kind` read as qualified annotation; statement content is the
  assertion text.
- `view-as` is never extracted (extraction.md §5c): a margin note and an
  inline note yield the same record.
