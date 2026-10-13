# Schema — `npl-example`

A labelled placeholder box proving the `npl-*` component pattern end to end - scheduled for deletion once real components cover the recipe.

`label` sets the rendered label (default `npl-example`); authored children survive beside it, and the element announces itself to the host app with an `npl-example-seen` event. Gotcha: do not build on this element - copy the recipe (`src/lit/npl/index.ts`, `spec/schema/npl/TEMPLATE.md`) instead.

## Authoring form

```html
<npl-example label="hello">authored children survive beside the label</npl-example>

<!-- variants -->
<npl-example>no label - falls back to npl-example</npl-example>
<npl-example label="status">a custom label</npl-example>
```

Class-form alias (conventions Appendix A, npl namespace):
`.npl-example[data-label]`.

- `label`: string — default `npl-example`. Displayed by
  `.npl-example-label` and mirrored to `data-label` (dual-form contract;
  the mirror is deferred past parse via afterParse so a sem-source
  snapshot never sees runtime writes).
- `id`, `kind`, `tags` per the global attribute catalog.

## Rendered form

- Enhanced: `<npl-example>` itself (Lit `NplExample` — light DOM, no
  shadow root): one `.npl-example-label` span rendering the resolved
  label; authored children stay untouched beside it.
- JS-off: block box from the npl section of `themes/_vocabulary.css`
  (`npl-example, .npl-example { display: block; }`). Nothing hidden,
  nothing generated.

## Events

- `npl-example-seen`: bubbles + composed; `detail`: `{ label: string }`
  (fired by `announce()`).
