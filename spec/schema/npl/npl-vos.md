# Schema — `npl-vos`

A vector-of-self bracket: the persona's inner state - impulse, reality-tested approach, mood, standards, and an optional system-level observation - around each substantive response.

Each child element carries its part name as `data-vos="<part>"` (the bare `vos="<part>"` spelling also reads): `id`, `ego`, `mood`, `super-ego`, `collective`. `phase` (`entry` or `exit`) marks which half of the bracket this is. Gotchas: rows render in canonical order whatever the authored order; vector-of-self subsumes the standalone mood chip - do not author both.

Contract per conventions.md v0.6 and the namespace recipe in
`src/lit/npl/index.ts`.

## Authoring form

```html
<npl-vos phase="entry">
  <p data-vos="id">raw impulse — what the first instinct wants to do</p>
  <p data-vos="ego">reality-tested approach — what is actually done and why</p>
  <p data-vos="mood">🔥 — energized by the profiling work</p>
  <p data-vos="super-ego">internalized standards — what should be upheld here</p>
  <p data-vos="collective">system-level observation from outside the persona</p>
</npl-vos>

<!-- variants -->
<npl-vos phase="exit">
  <p data-vos="mood">🙂 - tension resolved</p>
  <p vos="collective">fleet-wide the same pattern holds</p>
</npl-vos>
<npl-vos phase="entry">
  <p data-vos="id">ship it now</p>
  <p data-vos="ego">ship behind a flag instead</p>
</npl-vos>
```

Each direct child element carries its part name — `data-vos="<part>"`,
with the bare `vos="<part>"` spelling also read (`data-` wins when both
are present, the shared dual-form rule). Parts mirror the NPL `vos`
child tags: `id`, `ego`, `mood`, `super-ego`, `collective` (collective
optional — include it only when the system-level perspective has
something the persona cannot see).

Class-form alias (conventions Appendix A, npl namespace):
`.npl-vos[data-phase]` — same dual-form contract as the sem-* tier.

- `phase`: string — default none. `entry` or `exit`; rendered as the
  bracket label (`.npl-vos-phase`) and mirrored to `data-phase`
  (dual-form contract; the mirror is deferred past parse via afterParse
  so a sem-source snapshot never sees runtime writes).
- `id`, `kind`, `tags` per the global attribute catalog.

## Rendered form

- Enhanced: `<npl-vos>` itself (Lit `NplVos` — light DOM, no shadow
  root): the phase label when a phase is authored, then one
  `.npl-vos-row` per authored part — `.npl-vos-row-label` (the part
  name) and `.npl-vos-row-body` (the authored element, moved in whole).
  Rows render in the canonical order id, ego, mood, super-ego,
  collective regardless of authored order; parts outside that catalog
  still display, trailing the known five. No events.
- JS-off: block box from the npl section of `themes/_vocabulary.css`
  (`npl-vos, .npl-vos { display: block; }`). Nothing hidden, nothing
  generated — the authored parts read as plain prose.
