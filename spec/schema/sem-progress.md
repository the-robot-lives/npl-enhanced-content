# Schema — `sem-progress`

A completion meter: one number between 0 and 1 shown as a labelled bar and a percentage.

`value` is required and canonical in 0..1 - out-of-range values render clamped while the attribute keeps what you wrote. `label` names the meter (default `progress`); `status="done"` by convention means value 1. Pre-set `role="meter"` and the `aria-value*` attributes as in the example so assistive tech works without JavaScript. Gotcha: JS-off the value reads as `label :: N%` text - no fake bar is drawn.

Contract per conventions.md v0.6. BDD source of truth for
`test/e2e/sem-progress.cy.js`. Changes here precede spec changes
precede code.

## Scope semantics

A completion meter — one scalar completion assertion. `value` is
required, canonical unit 0..1: out-of-range values clamp for rendering
while the raw attribute stays untouched; `label` is optional (default
`progress`). The Lit component builds a meter (track + fill +
`label :: N%`); JS-off the value reads as text via CSS `attr()` — no
fake bar. `status="done"` ⇔ value 1 by convention.

## Authoring form

```html
<sem-progress value="0.62" label="coverage"
     role="meter" aria-valuemin="0" aria-valuemax="1" aria-valuenow="0.62"></sem-progress>

<!-- variants -->
<sem-progress value="1" label="rollout" status="done" role="meter" aria-valuemin="0" aria-valuemax="1" aria-valuenow="1"></sem-progress>
<sem-progress value="0.05" role="meter" aria-valuemin="0" aria-valuemax="1" aria-valuenow="0.05"></sem-progress>
```

Class-form alias (conventions Appendix A): `div.sem-progress[data-value][data-label]`.

- `value`: **required, canonical unit 0..1.** Out-of-range values
  clamp for rendering; the raw attr stays untouched (machine readers
  see the author's value, the render shows the clamp).
- `label`: optional; default `progress`.
- `id`, `kind`, `tags` global.
- Status semantics pair naturally: `status="done"` renders the
  full/accent state (same catalog as `sem-step`).

## Rendered form

- The Lit component (`SemProgress`) builds a meter: track bar + fill width
  `value*100%` + text `label :: 62%` (percentage, rounded).
- JS-off: **text-only via CSS** — `content: attr(label) " :: "
  attr(value)` (either spelling) rendered in the element (no fake bar,
  no lie).
- Fill transitions may animate in a later milestone; static for now.

## Events

None.

## A11y contract

- `role="meter"` authored in markup with `aria-valuemin="0"`,
  `aria-valuemax="1"`, `aria-valuenow` = value, `aria-label` = label —
  pre-set so AT works JS-off.
- Percentage text is the accessible text alternative.

## Machine contract

- One scalar completion assertion: `label ∈ [0,1]`. Embedded docs use
  it for checklist/pipeline state (pairs with `sem-procedure`
  statuses); `status="done"` ⇔ value 1 by convention.
