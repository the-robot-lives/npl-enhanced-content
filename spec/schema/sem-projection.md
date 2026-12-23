# Schema — `sem-projection` (v0.8 projection)

Contract for the client-side dimension switcher (spec/conventions §8).
Changes here precede spec changes precede code.

## Scope semantics

One element, authored once per document:

```html
<sem-projection></sem-projection>
```

It renders a control per dimension declared in the root `sem-dims`
JSON (a select for `enum` dimensions, a text field for `semver` /
`loose`), and re-projects the document IN PLACE on every change:

- every variant stays in the DOM — non-matching blocks/elements are
  hidden (`display: none`), matching ones shown;
- the evaluation is the SAME one the projector uses (projectDisplay
  shares evaluateGuard / selectBranch with projectDoc in
  src/project-core.js) — the switcher is a VIEW of the projection, not
  a second implementation;
- each change emits `ctxchange` with `{ ctx, log, errors }`, mirroring
  the projection log's shape.

Empty ctx (every control blank) is the identity view: everything shown.

## Attributes

- `dims` — optional comma/space list restricting the controls to those
  dimension names (default: every declared dimension). Names not in
  `sem-dims` are warned and skipped.

## Chrome

The controls render into a `.sem-projection-chrome` div; that class is
in the validator/extraction chrome list (`sem-projection-chrome`), so
JS-on extraction equals JS-off: the chrome is never content. The
variants themselves are authored vocabulary — the projector never
touches them structurally in the display lane.

## Not a transform

This element never prunes the DOM. Documents destined for a consumer
(mallm and friends) are projected SERVER-SIDE (or at build time) with
`projectDoc`; `sem-projection` serves the human reader exploring the
one source document. It therefore also carries no extraction record.
