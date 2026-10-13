# Schema — `sem-question`

Tier-1 quiz element (conventions.md §5, flagship buildout): one quiz
question carrying the 7 TRP renderers inside `sem-facts` quiz views.
Spec'd with an authoring contract in conventions.md §5 and PRD.md; no Lit
component implements it yet — this file is the BDD source of truth for the
buildout. Changes here precede spec changes precede code.

## Authoring form

```html
<sem-question type="mc">
  <p data-kind="prompt">Which header carries the OIDC token?</p>
  <sem-option correct>Authorization</sem-option>
  <sem-option>Cookie</sem-option>
</sem-question>
```

- `type` (required): one of `mc`, `multi`, `blank`, `match`, `order`,
  `tf`, `short` — selects the renderer.
- `id`, `kind`, `tags` per the global attribute catalog.
- `<sem-option>`: the answer candidates; `correct` marks the right one
  (conventions.md §3 maps the `✅`/`✗` sugar to `sem-option`).
- `<p data-kind="prompt">` (or any child carrying `data-kind="prompt"`):
  the question text.

## Rendered form

- Spec'd (Tier 1): the quiz view renders the question with its options as
  selectable controls, a `retry` control and a results block
  (conventions.md §5). The machine view is an assertable Q/A.
- JS-off: authored children read as plain prose with the correct option
  spelled by the `correct` attribute / `✅` sugar.
