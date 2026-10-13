# Markdown → SemText Conversion

Companion to playbook workflow W3. The mapping preserves **meaning, not
syntax**; anything with no faithful target is reported, never dropped.

## Mapping table

| Markdown | SemText | Notes |
|---|---|---|
| `# Title` (H1) | `<h1 data-kind="title">` | Inside `sem-enhanced-document`; title metadata also in `<head><title>` |
| `##`–`####` sections | `h2`–`h4` with `data-kind="section"` (bare `data-*` on standard HTML) | Group into `<section>` wrappers when the source has clear part structure |
| YAML front matter | `<head>` meta + `<agent>` (`<name>`, `<bio>`, `<instructions>`) | `title` → `<title>`/`h1`; `description` → `<bio>`; standing rules → `<instructions>` |
| Bulleted list of **assertions** | `sem-facts` › `sem-fact` › `<statement>` + `<conclusion>` | Split "X is true / therefore Y" pairs; if only assertions exist, conclusion restates or the fact carries compact `term :: value` |
| Bulleted list of **actions/steps** | `sem-procedure` › `sem-step` | DOM order = execution order; no explicit numbers authored |
| Numbered list | `sem-procedure` (if order is semantic) or plain `<ol>` (if just a list) | Order-is-meaning ⇒ procedure |
| Fenced code block | `sem-code` with one `<pre><code>` | `lang` from fence info string; filename from preceding bold/italic line if present; verbatim content |
| Inline code | `<code>` | No wrapper element needed |
| `> **Warning**` / `> **Note**` / `> **Tip**` blockquote admonition | `sem-note variant="warning\|info\|tip\|danger"` | GFM `> [!WARNING]` maps the same; danger for "never/critical" |
| Plain blockquote | `<blockquote>` | Only admonition-labeled ones become `sem-note` |
| GFM/pipe table | `sem-table` containing the authored `<table>` | The `<table>` is the contract; keep `<th>` scope |
| Task list `- [ ]` / `- [x]` | `sem-procedure` steps with `status="todo"` / `status="done"` | Blocked state only when the source says why it can't proceed |
| `==highlight==` / `**emphasis as recall**` (docs meant for study) | `<highlight>` | Only when the doc is study/recall material; plain emphasis stays `<em>` |
| `[[cloze]]` patterns | `[[cloze]]` sugar or `<highlight>` | `sem-detail`/`sem-fact` contexts |
| Key–value / config lists (`key: value` bullets) | `sem-properties` › `sem-property` (`term :: value`) | Glossary-style sources → `view-as="glossary"` |
| Definition list / glossary | `sem-properties view-as="glossary"` | |
| Dates/timeline sections | `sem-chronology` › `sem-event when="…"` | |
| Images (meaningful) | `<figure>` + `<img>` + `<figcaption>` | **Report**: images are out of the three-file surface — flag for the caller |
| Footnotes | `sem-references` › `sem-reference` | Keep anchor ids; report if footnote graph is complex |
| Ad-hoc HTML blobs / embedded widgets | keep as ordinary HTML inside the body | **Report**: unvalidated by the SemText schema |
| Anything else unmappable | ordinary semantic HTML + `data-kind` qualifier | **Report** with reason |

## Priority rules when two mappings fit

1. **Order is meaning → procedure; assertions → facts.** A mixed list gets
   split: steps into `sem-procedure`, assertions into `sem-facts`, in source
   order. Note the split in the unmapped report (it is a restructuring).
2. **Native element beats `sem-md`.** `sem-md` is for genuinely-Markdown chunks
   (dense prose with heavy inline syntax), not a lazy fallback.
3. **Ordinary HTML beats invented tags.** No `sem-*`/`npl-*` tag exists for the
   chunk → plain HTML with `data-kind`; never invent.
4. **Verbatim wording.** Rewrite only what the target element's contract forces
   (e.g. separating a statement from its consequence). Prose is copied, not
   paraphrased.

## Unmapped-content report (REQUIRED artifact of every conversion)

Format — append to the delivery message, or write `<name>.unmapped.md` beside
the output when the caller asked for a file:

```markdown
## Unmapped content (source: <file.md>)

1. **Lines 42–51 — Mermaid diagram.** No SemText element renders graphs; kept
   as a fenced ``` block inside ordinary HTML. Consider a follow-up image.
2. **Line 88 — `>[!CAUTION]` admonition.** Variant `danger` used; flagging in
   case the author meant a distinct severity.
```

Every entry: source location, verbatim-enough quote, what was done, why. An
empty report is stated as "no unmapped content" — silence is never an outcome.

## Worked example

See `worked-example-md-conversion.md` for a full source → output walkthrough
including validator runs.
