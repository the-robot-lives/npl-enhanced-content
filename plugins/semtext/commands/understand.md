---
description: Explain what a SemText document is, its element families, and the semtext.js / semtext.css / theme surface.
argument-hint: "[file or question]"
---

You are explaining SemText. If `$ARGUMENTS` names a file, read it and explain that document in these terms; otherwise answer the question in `$ARGUMENTS`, or give the overview below.

## What a SemText document is

SemText is XHTML-first semantic markup. One source file reads three ways:

1. **Browser:** a styled, interactive page (Lit custom elements).
2. **LLM / agent:** a structural record. Each `sem-*` block is a typed record with stable ids, extracted by `SemText.extractRecords` / `SemText.extractText`.
3. **Terminal / plain text:** a graceful reduction. With JavaScript off, the page still reads as plain prose.

The root wrapper is `<sem-enhanced-document>`. The vocabulary is custom elements with bare attributes (`view-as`, `status`, `kind`, `key`). Record parts such as `<statement>` and `<conclusion>` are unprefixed children that only appear inside a `sem-*` record. The older `div.sem-*` + `data-*` spelling is still accepted as a compatibility alias.

## Element families (spec 0.6, 49 tags)

**`sem-*` — content records**

| Job | Elements |
|---|---|
| Claims and recall | `sem-facts` / `sem-fact` (`view-as="list|flashcards|quiz"`), `sem-reveal` (Q→A disclosure) |
| Callouts | `sem-note` (`variant="info|warning|tip|danger"`, `collapsed`) |
| Steps and time | `sem-procedure` / `sem-step` (`status="done|current|todo|blocked"`), `sem-chronology` / `sem-event` (`when`, `until`), `sem-progress` (`value`, `label`) |
| Definitions | `sem-properties` / `sem-property` (`key`) |
| Occludable prose | `sem-details` / `sem-detail`, `highlight` |
| Code and data | `sem-code` (`lang`, `filename`, `mark`), `sem-table`, `sem-md` (Markdown body) |
| Data visualizer | `sem-data-visualizer`, `sem-data-source`, `sem-data-join`, `sem-data-query` |
| Reading chrome | `sem-reader`, `sem-views` / `sem-view` (tabs), `sem-source` (rendered vs. markup flip), `sem-references` / `sem-reference` |
| Audience | `sem-audiences`, `sem-profile` |

**`npl-*` — Noizu Prompt Lingua blocks (mostly display-only)**

`npl-declaration`, `npl-agent`, `npl-intent`, `npl-directive`, `npl-section`, `npl-cot`, `npl-poa`, `npl-thought`, `npl-mindread`, `npl-mode`, `npl-mood`, `npl-vos`, `npl-hormones`, `npl-flags` / `npl-flag`, `npl-critique`, `npl-rubric`, `npl-ref`, `npl-artifact`, `npl-example`.

The full attribute table for each element is in the bundled `semtext-prompt-engineer` skill (`references/semtext-element-reference.md`).

## The three-file surface

| File | Role | Required |
|---|---|---|
| `semtext.js` (`dist/semtext.js`) | One classic IIFE bundle (global `SemText`). Registers the custom elements, runs the vanilla handlers, and exposes extraction. Load with `<script src>`. | Yes, for the interactive page |
| `semtext.css` (`dist/semtext.css`) | The base stylesheet. | Yes, for styling |
| A theme (`themes/*.css`, e.g. `minimal-tech-light.css`) | Extra raw CSS that restyles through variables. | Optional |

```html
<link rel="stylesheet" href="semtext.css">
<link rel="stylesheet" href="themes/minimal-tech-light.css"> <!-- optional -->
<script src="semtext.js"></script>
```

Remove all three and the document is still readable HTML prose. That is the design goal.

Keep the answer short. Name only elements listed above; if asked about one that is not listed, say it is not in the SemText element index.
