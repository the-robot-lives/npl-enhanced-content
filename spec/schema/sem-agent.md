# Schema — `sem-agent`

Document-level metadata block aimed at agent consumers: who the document's
guide is, what it covers, and how an agent should behave in it. Extraction
record type `sem-agent` (`spec/extraction.md` § `sem-agent`); authored per
conventions.md §1 as the bare semantic tag `<agent>` — machine-facing and
unstyled — with the `sem-agent` spelling and the `.sem-agent` class form
accepted as aliases (conventions Appendix A; the demo and landing pages
author the class form). Contract per conventions.md §1 and
`src/extract/records.ts`; changes here precede spec changes precede code.

## Authoring form

```html
<agent>
  <name>Auth Guide</name>
  <bio>Answer questions about the sample auth facts in this document.</bio>
  <instructions>Cite sem-fact ids. Prefer conclusions verbatim.</instructions>
</agent>
```

Class-form alias (conventions Appendix A): `div.sem-agent` with the field
children spelled `.sem-agent-name`, `.sem-agent-bio`,
`.sem-agent-instructions`.

- `<name>`: the agent's display name.
- `<bio>`: one short paragraph — the agent's scope and subject.
- `<instructions>`: behavioral instructions for agent consumers (e.g. cite
  `sem-fact` ids; answer only from this document's records).
- `id`, `kind`, `tags` per the global attribute catalog.

## Rendered form

- No Lit component: the block is machine-facing metadata — conventions.md
  §1 styles it not at all. JS-off it reads as plain prose in document order.
- Pages that want a visible agent card style the `.sem-agent` class form
  with ordinary theme CSS (see `web/demo/index.html`,
  `web/site/index.html`).

## Machine contract

- Extraction: `fields: { name, bio, instructions }` from `.sem-agent-name`
  / `<name>`, `.sem-agent-bio` / `<bio>`, `.sem-agent-instructions` /
  `<instructions>` (`spec/extraction.md`; `src/extract/records.ts`
  `buildAgent`). The `.sem-agent-*` children are fields of their owning
  record, never entries of their own.
- Tag alias: `<agent>` normalizes to `sem-agent`
  (`TAG_ALIASES` in `src/extract/records.ts`; `tagAliases` in
  `src/validate/validate.js`).
