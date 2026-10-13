# Schema — `npl-critique`

A structured critique: one subject viewed from one perspective, with strengths, weaknesses and a closing verdict.

Author any subset of the five children - `subject`, `perspective`, `strengths`, `weaknesses`, `verdict` - and the component labels them, renders the two lists, and highlights the verdict. Gotcha: a list part authored as plain prose (no `item` children) is left as authored, never rewritten.

Contract per conventions.md v0.6 and the namespace recipe in
`src/lit/npl/index.ts`.

## Authoring form

```html
<npl-critique id="c1">
  <subject>the launch prompt</subject>
  <perspective>security reviewer</perspective>
  <strengths><item>explicit failure modes</item><item>bounded output</item></strengths>
  <weaknesses><item>no examples</item></weaknesses>
  <verdict>ship after one revision</verdict>
</npl-critique>

<!-- variants -->
<npl-critique id="c2">
  <subject>the deploy script</subject>
  <verdict>hold - no rollback path</verdict>
</npl-critique>
<npl-critique id="c3">
  <subject>the spec</subject>
  <strengths>plain prose strength list - left as authored</strengths>
  <weaknesses><item>none noted</item></weaknesses>
  <verdict>ship</verdict>
</npl-critique>
```

Class-form alias (conventions Appendix A, npl namespace):
`.npl-critique` on a block container, children as `.npl-subject`,
`.npl-perspective`, `.npl-strengths`, `.npl-weaknesses`, `.npl-verdict`
(same dual-form contract as the sem-* tier: `data-*` wins for parameters;
here, the bare part tag and the `.npl-` class alias are equivalent).

- `id`: per the global attribute catalog — optional, the native HTML `id`;
  the only attribute parameter. No component-specific parameters exist;
  all content rides the five authored children.

Children (all optional; missing parts are simply absent in the render):

- `subject` — the thing under critique (one block of content).
- `perspective` — the lens the critique is written from (one block).
- `strengths` — a list: repeated `item` children (or `li`, or `.npl-item`).
- `weaknesses` — a list, same item contract as `strengths`.
- `verdict` — the closing judgement (one block; rendered as the
  highlighted line).

## Rendered form

- Enhanced: `<npl-critique>` itself (Lit `NplCritique` — light DOM, no
  shadow root; content stays searchable/copyable). Once any child part
  exists (`whenChildrenReady` covers the pre-parse upgrade), the
  component:
  - adds the part classes `.npl-critique-subject`, `.npl-critique-perspective`
    and `.npl-critique-verdict` — the verdict's class is the theme hook
    for the highlighted line; the authored block is otherwise untouched;
  - rewrites each of `strengths` / `weaknesses` (classed
    `.npl-critique-strengths` / `.npl-critique-weaknesses`) into
    `<ul class="npl-critique-list">` with one
    `<li class="npl-critique-item">` per authored item — item content
    moved verbatim, so inner markup (`<em>`, links) survives;
  - a list part authored as plain prose (no `item`/`li` children) is left
    as authored — classed, never rewritten.
- JS-off: the block box from the npl section of `themes/_vocabulary.css`
  (`npl-critique, .npl-critique { display: block; }`). Nothing hidden,
  nothing generated — authored text reads as plain prose.

## Events

_None — display-only._
