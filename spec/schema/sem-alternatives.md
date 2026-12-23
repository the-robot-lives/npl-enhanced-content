# Schema — `sem-alternatives` (v0.8 projection)

Contract for the v0.8 variant projection block (spec/conventions §8).
Changes here precede spec changes precede code.

## Scope semantics

A `sem-alternatives` block carries VARIANTS of one passage — the same
content, authored once per context — and names the dimension that
chooses between them:

```html
<article sem-dims='[{"name":"os","type":"enum","values":["macos","linux","windows"]}]'>
  <sem-alternatives for="os">
    <sem-variant is="macos">Press Cmd+Q.</sem-variant>
    <sem-variant is="linux,windows">Use the taskbar menu.</sem-variant>
    <sem-variant>Press the close button.</sem-variant>
  </sem-alternatives>
</article>
```

Projection (`project(D, ctx)`, src/project-core.js) keeps ONE child,
unwrapped in place — the wrappers mint nothing in the projected copy:

1. `is` expressions are evaluated in AUTHOR ORDER (author order is
   priority); the first match wins.
2. If nothing matches, the bare default child (no `is`) fires.
3. If nothing matches and no default exists, the block is DROPPED and
   the projection reports a warning (`--ctx` surfaces it as
   `projection-no-match`).
4. Under an EMPTY ctx (or no `--ctx` at all) the document is the
   identity: the block is untouched (display shows every variant).

## Structural contract

- `for` is REQUIRED and must name a dimension declared in the root
  `sem-dims` JSON (undeclared dimension = projection error, not a drop).
- At least 2 `sem-variant` children (`childRules` `minChildren`; the
  validator also reports it structurally, without any ctx).
- At most ONE bare default child (a second one = projection error).
- Guard errors (`is` on an undeclared dimension, malformed range)
  keep the block AS AUTHORED — the projector never silently deletes on
  an authoring bug; it reports `projection-undeclared-dimension` /
  `projection-malformed-range`.

## Guard grammar (shared with `sem-variant`)

One grammar, one implementation (src/project-core.js `parseRangeExpr`):
comparators `>= <= > < == !=`, space = AND, comma = OR, `*`/`x`
wildcards, enum literal matching, npm-style semver, loose numeric
prefix (`"15"` ≡ `>=15 <16`; 15.1 matches `"15"`). Full table:
`test/unit/project-range-grammar.test.ts`.

## Extraction

Projection runs FIRST (pipeline order: project → audience visibility →
render/extract); extraction of a projected copy is ordinary extraction.
The invariant ∀ctx `E(P(D,ctx)) = E(R(P(D,ctx)))` holds because the
projected DOM is a plain pruned clone.

## Interaction with `sem-views` / `sem-audiences`

Different layers. `sem-audiences` is display-only visibility (never
suppressing, never extraction); `sem-views` switches RENDERINGS of the
same data. Projection DISCARDS: the projected copy is what a consumer
(mallm and friends) receives for one context, and it is the same copy
the md renderer would have written.
