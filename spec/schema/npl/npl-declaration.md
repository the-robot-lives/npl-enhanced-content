# Schema — `npl-declaration`

A rules-document banner: states the NPL contract version a document is written against - or which document it extends.

`version` is required and shown in the banner mark; `type="extension"` switches the mark to the extend form and `extend-target` names the extended document. The rules content stays as authored children beneath the banner. Gotcha: any `type` other than `definition`/`extension` falls back to `definition`.

## Authoring form

```html
<npl-declaration version="0.6">rules content…</npl-declaration>
<npl-declaration version="0.6" type="extension" extend-target="npl-core">extending rules…</npl-declaration>

<npl-declaration version="0.6" type="definition">explicit definition banner</npl-declaration>
```

Class-form alias (conventions Appendix A, npl namespace):
`.npl-declaration[data-version]`.

- `version`: string — default `` (required; missing warns). Rendered in
  the banner mark (`⌜NPL@<version>⌝`) and mirrored to `data-version`
  (dual-form contract; the mirror is deferred past parse via afterParse
  so a sem-source snapshot never sees runtime writes).
- `type`: `definition` | `extension` — default `definition`. Selects the
  banner mark (`⌜NPL@…⌝` vs `⌜extend:NPL@…⌝`) and mirrors the resolved
  kind to `data-type`. Any other value falls back to `definition`.
- `extend-target`: string — default `` (optional, extensions only).
  Rendered by `.npl-declaration-target` beside the mark and mirrored to
  `data-extend-target` (absent when unauthored).
- `id`, `kind`, `tags` per the global attribute catalog.

## Rendered form

- Enhanced: `<npl-declaration>` itself (Lit `NplDeclaration` — light
  DOM, no shadow root): one `.npl-declaration-banner` header — a
  `.npl-declaration-mark` span with the banner text, plus a
  `.npl-declaration-target` span when an extend-target is authored —
  hoisted above the authored rules content, which stays untouched as
  the body.
- JS-off: block box from the npl section of `themes/_vocabulary.css`
  (`npl-declaration, .npl-declaration { display: block; }`). Nothing
  hidden, nothing generated — the authored rules read as plain prose.
