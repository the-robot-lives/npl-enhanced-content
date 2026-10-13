# Schema — `sem-reveal`

A question-and-answer disclosure: the answer is folded under a summary the reader clicks open.

`summary` labels the closed state - omit it and the first body line (max 60 characters) becomes the label. `collapsed` starts the reveal hidden; without it the answer shows immediately. The component wraps the element in native `<details>`, so click and keyboard toggling work and, without JavaScript, the content is simply fully visible. Gotcha: a reveal is exposition, not an assertion - for citable claim pairs use `sem-fact`.

Contract per conventions.md v0.6. BDD source of truth for
`test/e2e/sem-reveal.cy.js`. Changes here precede spec changes
precede code.

## Scope semantics

A Q→A disclosure, `<details>`-backed — the non-assertive counterpart to
the `sem-fact` Q/A shape (a reveal is exposition, not an assertion).
`summary` labels the closed state; when absent the first body line (max
60 chars) derives it, by the one rule in `src/shared/summary.ts` that
render and extraction share. `collapsed` starts hidden; without it the
reveal starts open. The Lit component wraps the element in native
`<details>/<summary>` — click/keyboard toggling is native; JS-off the
content is fully visible (summary as a small-caps heading).

## Authoring form

```html
<sem-reveal summary="Why not localStorage?" collapsed>
  Tokens in localStorage are readable by any script on the page…
</sem-reveal>

<!-- variants -->
<sem-reveal collapsed>
  No summary authored - the first body line (max 60 chars) becomes the label.
</sem-reveal>
<sem-reveal summary="Open by default">
  No collapsed attribute - the answer shows immediately.
</sem-reveal>
```

Class-form alias (conventions Appendix A): `div.sem-reveal[data-summary]`, same `collapsed` attribute.

- `summary`: optional label. **Default: first line of body (max
  60 chars) acts as summary when absent.**
- `collapsed`: boolean attr — starts hidden (the `sem-note[collapsed]`
  convention carries over). Without it the reveal starts **open**.
- `id`, `kind`, `tags` global.

## Rendered form

- The Lit component (`SemReveal`) wraps the element in a native
  `<details>`/`<summary>` — summary text from `summary` or first-line
  derivation; `open` preset unless `collapsed`. Click/keyboard toggling
  is then native.
- JS-off: **content fully visible**; `summary`, when present,
  renders as a small-caps heading via CSS `::before` (either spelling).
  JS-off + no `summary`: plain prose, nothing hidden.
- `sem-note[collapsed]` vs `sem-reveal[collapsed]`: note = annotation
  tone (variant border); reveal = neutral Q→A disclosure. Same
  mechanism, different semantic — machines distinguish intent.

## Events

None (native `<details>` `toggle` event is the upgrade-time signal).

## A11y contract

- Native `<details>`/`<summary>` after the component wraps it — keyboard
  operable, `aria-expanded` implied by the platform.
- JS-off: nothing is hidden, so no disclosure hazard.

## Machine contract

- `summary` (or derived first line) = the question/label; body =
  the answer. Extractable as a Q/A pair, same shape as `sem-fact`
  statement/conclusion but *non-assertive* (a reveal is exposition,
  not an assertion).
