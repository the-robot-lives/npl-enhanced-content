# Schema — `sem-text`

Optional wrapper element for distribution and lazy loading (conventions.md
§7): the lazy loaders scan the document for their namespace's tags and a
`<sem-text>` wrapper is welcome, not required. When present it is a
tracked root of its own — an inserted `<sem-text>` becomes a new scan root
and only the component chunks its descendants need download
(`src/lazy/scan.ts`, `src/lazy/index.ts`;
`test/unit/lazy-loader.test.ts`). Contract per conventions.md §7. No Lit
component — the wrapper only scopes scanning.

## Authoring form

```html
<sem-text>
  <sem-note>…</sem-note>
  <sem-facts>…</sem-facts>
</sem-text>
```

- `id`, `kind`, `tags` per the global attribute catalog.

## Rendered form

- Enhanced: transparent — the wrapper carries no chrome, generates no
  classes, and components inside upgrade normally.
- JS-off: an ordinary block; children read as plain prose.
