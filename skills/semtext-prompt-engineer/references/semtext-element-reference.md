# SemText Element Reference — v0.6

Mirror of the conventions spec (`spec/conventions.md`, v0.6) and the per-element
contracts (`spec/schema/*.md`) in `npl-enhanced-content` @ `feat/semtext-prompt`.
Canonical online: `https://cdn.semtext.dev/semtext-prompt.sem.html` (+ per-tag
pages under `/prompts/`). **36 tags; if this file disagrees with the live spec,
the spec wins.**

## Document skeleton

```html
<!doctype html>
<html lang="en" data-sem-theme="minimal-tech-light">
<head>
  <meta charset="utf-8">
  <title>Document Title</title>
  <link rel="stylesheet" href="semtext/semtext.css">
  <link rel="stylesheet" href="semtext/themes/semtext-theme-minimal-tech-light.css">
  <script defer src="semtext/semtext.js"></script>
</head>
<body>
<sem-enhanced-document>
  <sem-reader controls="outline,progress,focus,type,color,print,audience"></sem-reader>

  <agent>
    <name>Prompt name</name>
    <bio>What this prompt is for</bio>
    <instructions>Standing instructions to the reading agent.</instructions>
  </agent>

  <h1 data-kind="title">Document Title</h1>
  <!-- sem-* vocabulary + ordinary semantic HTML -->
</sem-enhanced-document>
</body>
</html>
```

- `<sem-enhanced-document>` — required root; handlers scope to it. Alias:
  `<main class="sem-enhanced-document">`.
- `<sem-reader>` — optional, first child, at most one.
- `<agent>` and part children (`<name>`, `<bio>`, `<instructions>`,
  `<statement>`, `<conclusion>`, `<highlight>`) are **bare semantic tags** —
  machine-facing, unstyled.

## Global attribute catalog (any `sem-*` element)

| Attribute | Values | Meaning |
|---|---|---|
| `kind` | free token (`concept`, `caveat`, `runbook`, …) | what the data IS |
| `tags` | comma list | classification |
| `view-as` | element-defined (`list`, `flashcards`, `quiz`, `margin`, …) | presentation only — identity unchanged |
| `status` | `done`, `current`, `todo`, `blocked`, `pass`, `fail` | lifecycle/verdict |
| `controls` | comma flags (`shuffle`, `filter`, `retry`, `picker`) | which controls render |
| `collapsed` | boolean | pre-collapse state |
| `audience` | profile spec: `a`, `a, b`, `!a` | who the datum is for (from `sem-audiences`) |
| `id` | doc-unique | stable anchor, cite target (`#id`, `#container/child`) |
| `data-*` | free | extension point + alias spelling |

- Bare spelling canonical on custom elements; **standard HTML carries `data-*`**
  (`<h2 data-kind="section">`). Every tier reads both; both spellings on one
  element is an authoring error.
- Runtime state the script writes is always `data-*` (`data-sem-upgraded`,
  `data-active`) — authored attributes are never overwritten.

## NPL notation sugar (inside element text; attributes stay canonical)

| Notation | Meaning | Where |
|---|---|---|
| `<highlight>…</highlight>` | recall target — occludes in quiz/flashcard views | any prose element |
| `[[cloze]]` | inline occlusion sugar = `<highlight>` | `sem-detail`, `sem-fact` |
| `term :: value` | pair | `sem-property` text, compact `sem-fact` |
| `✅ …` / `✗ …` | correct / distractor sugar | `sem-option` |
| `→ …` | current-step sugar | `sem-step` |
| `[hint \| reveal]` | agent-facing instruction, human hint | instruction-bearing elements (defined first on `sem-note`) |

Children always win over sugar when both present; pick one per element.

## The 36 tags

### sem-* documents & reading chrome

**`sem-enhanced-document`** — required root wrapper (see skeleton).

**`sem-reader`** — reading chrome: outline, progress bar, focus mode, type,
color, print, audience controls. First child of the root; one per document.
`controls` selects which render.

**`sem-audiences`** — declares audience profiles the document's `audience`
attributes reference.

**`sem-source`** — transparent wrapper letting the reader flip between authored
markup and rendered view; inside it, markup shows as authored.

**`sem-md`** — a block authored as **Markdown**, rendered in the browser. Escape
hatch for genuinely-Markdown chunks; prefer native elements.

### sem-* content blocks

**`sem-note`** — callout.

```html
<sem-note variant="warning" id="n-rotate">Rotation is <strong>per session</strong>.</sem-note>
<sem-note variant="tip" collapsed>Shuffle flashcards before each review.</sem-note>
```

`variant`: `info` (default) | `warning` | `tip` | `danger`. `collapsed` hides
the body behind a ten-word teaser. `view-as="margin"` floats a margin aside on
wide viewports (CSS-only; extraction-neutral). `role="note"` — author it for
JS-off machine readers.

**`sem-facts` / `sem-fact`** — assertable statement/conclusion pairs; the atomic
citable unit.

```html
<sem-facts id="auth-facts" view-as="flashcards">
  <sem-fact id="f-jwt" kind="concept">
    <statement>JWTs rotate per session</statement>
    <conclusion>Short-lived access; the refresh grant issues a new pair.</conclusion>
    <sem-distractor>Store tokens in localStorage.</sem-distractor>
  </sem-fact>
</sem-facts>
```

`statement` + `conclusion` required per fact. `view-as`: `list` (default) |
`flashcards` | `quiz` — display-only. `<sem-distractor>` optional, quiz-only.
Citation form: `#auth-facts/f-jwt`.

**`sem-procedure` / `sem-step`** — ordered steps; **DOM order = execution
order**, ordinals are CSS counters, no step-number attribute.

```html
<sem-procedure kind="runbook" role="list">
  <sem-step role="listitem" status="done">Provision Infisical path</sem-step>
  <sem-step role="listitem" status="current">Port-forward MinIO</sem-step>
  <sem-step role="listitem">Run migrations</sem-step>
  <sem-step role="listitem" status="blocked">Cut release — waiting on CI</sem-step>
</sem-procedure>
```

`status`: `done` | `current` | `todo` (default) | `blocked`. Zero-JS element —
pure CSS. Status sugar (`✅`, `→`, `❌`) is sugar only; the attribute is
canonical; pick one (write the attr if you use sugar).

**`sem-code`** — source listing with provenance; the listing is verbatim.

```html
<sem-code id="c-rotate" lang="ts" filename="src/rotate.ts" mark="2,4-5" controls="copy,wrap">
<pre><code>export function rotate(pair: Pair): Pair {
  const next = mint();
  return next;
}</code></pre>
</sem-code>
```

Exactly one `<pre>` child. `mark`: 1-based comma list of emphasised lines.

**`sem-chronology` / `sem-event`** — ordered dated events (timeline);
`when` carries the date; `view-as="timeline|list"`.

**`sem-properties` / `sem-property`** — key–value pairs, glossary mode via
`view-as="glossary"`; pair text as `term :: value`.

**`sem-table`** — sortable/filterable data table; **the authored `<table>` is
the contract**.

**`sem-details` / `sem-detail`** — collapsible detail blocks; `[[cloze]]` sugar
allowed inside.

**`sem-reveal`** — progressive disclosure of hidden content.

**`sem-progress`** — progress indication element.

**`sem-references` / `sem-reference`** — numbered list of cited works/notes.

**`sem-views` / `sem-view`** — named alternative views of one content set;
`name` reads naturally; the active view carries `data-active` at runtime.

**`sem-question` / `sem-option`** (Tier 1) — quiz item; `type="mc|multi|blank|match|order|tf|short"`;
`correct` attr canonical, `✅` sugar.

### npl-* prompt elements (display-only renders of NPL blocks)

**`npl-intent`** — goal, scope, outcomes, assumptions grid.

```html
<npl-intent id="launch" kind="initiative">
  <npl-intent-overview>Ship the fleet dashboard to stage.</npl-intent-overview>
  <npl-intent-scope>Metrics only; no alerting yet.</npl-intent-scope>
  <npl-intent-outcomes><ul><li>One pane per service</li></ul></npl-intent-outcomes>
  <npl-intent-assumptions>
    <npl-intent-assumption confidence="high">SigNoz keeps serving uptime queries.</npl-intent-assumption>
  </npl-intent-assumptions>
</npl-intent>
```

Children in order: `npl-intent-overview` (goal), `npl-intent-scope`,
`npl-intent-outcomes`, `npl-intent-assumptions` › rows
`npl-intent-assumption` with optional `confidence`.

**`npl-declaration`** — banner for an NPL rules document
(`⌜NPL@<version>⌝ … ⌞NPL@⌟`).

```html
<npl-declaration version="0.6">rules content…</npl-declaration>
<npl-declaration version="0.6" type="extension" extend-target="npl-core">…</npl-declaration>
```

`version` required; `type`: `definition` (default) | `extension`.

**`npl-directive`** — inline directive chip (element form of
`⟪glyph: instruction | elaboration⟫`).

```html
<npl-directive glyph="🔮" kind="directive" qualifier="style">
  be terse | because the reader is skimming
</npl-directive>
```

`glyph` required; `kind`: `directive` (default) | `prefix` (renders the `➤`
arrow); body = instruction, optional `|` separates the elaboration (rides the
`title` tooltip).

**`npl-cot`** — chain-of-thought block: `thought_process` steps + outcome.
**`npl-thought`** — typed associative thought bubble. **`npl-mood`** —
affective-state chip. **`npl-mode`** — cognitive-lens declaration; authored
`mode` children enumerate the lenses. **`npl-critique`** — structured critique
of one subject from one perspective (strengths, weaknesses, actions).
**`npl-vos`** — bracket for an NPL vector-of-self block.
**`npl-artifact`** — structured output block with metadata (`type`:
`text|code|svg|markdown`, …). **`npl-example`** — placeholder proving the
`npl-*` pattern end to end.

### Agent definition — there is no `npl-agent`

The document-level agent role is the **bare `<agent>` metadata element** in the
skeleton (`<name>`, `<bio>`, `<instructions>`). Per-consumer behavioral rules
belong in `npl-directive` chips or a `npl-declaration` rules body. Likewise
there is no `npl-flags` element: settings/flags are `sem-properties` pairs;
behavioral flags are `npl-directive`. Do not invent either tag.

## Class-form alias (v0.4 compatibility)

Every tag has a div alias: `div.sem-<element>` (+ `data-*` parameters), part
children as classes (`.sem-statement`, `.sem-conclusion`); the npl namespace is
dual-spelled (`npl-intent-assumptions` tag or class). The tag form is preferred
for new documents; the alias keeps old documents working.

## Degradation contract (why structure matters)

`semtext.js` is the only script a document carries. Without it: authored text
shows, unstyled and non-interactive — the zero-JS rules in
`themes/_vocabulary.css` still give every element its box. No ES modules, no
runtime fetch. The extraction invariant: extraction of the raw DOM equals
extraction after any interactions — meaning lives in authored attributes and
semantic children, never in runtime state.
