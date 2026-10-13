# Schema — `sem-enhanced-document`

The required root wrapper of every enhanced document (conventions.md §1):
the script's handlers scope to it and the Lit components register against
it. It is the document — it may carry the native landmark role (`main`);
the alias form `<main class="sem-enhanced-document">` trades the dedicated
tag for the native landmark, and the tag form states the landmark with
`role`. Contract per conventions.md §1. No Lit component wraps it — the
tag itself is the root.

## Authoring form

```html
<sem-enhanced-document id="doc" role="main">
  <!-- content: sem-* vocabulary + ordinary semantic HTML -->
</sem-enhanced-document>
```

Class-form alias (conventions Appendix A): `main.sem-enhanced-document`
for the native landmark.

- `role`: native landmark role — `main` marks the document as the page's
  main landmark. Optional; the alias form gets the landmark natively.
- `id`, `kind`, `tags` per the global attribute catalog.

## Rendered form

- Enhanced: unchanged — the element is the scope root, not a widget; no
  chrome, no generated classes. `<sem-reader>`, when used, is its first
  child (one per document).
- JS-off: an ordinary block; children render natively, and the
  `<main class="sem-enhanced-document">` spelling keeps the landmark
  without any script.
