# Proposal — 20 Additional SemText Elements (Brainstorm)

**Status: PROPOSAL ONLY — no schema files, no component code.** Brainstorm
against conventions.md v0.6 and the 49 shipped tags (`elements.json`,
`specVersion 0.6`). Every entry follows the house rules it would have to
live under: bare attributes on `sem-*` custom elements (never `data-*`),
`view-as` as the presentation parameter (identity unchanged, never
extracted), authored content as the machine contract, **nothing hidden or
generated with no script**, generated chrome classed
`.sem-<element>-chrome` and skipped by extraction, events named `sem-*`,
print shows everything a reader could open and no chrome, and
`prefers-reduced-motion` drops transitions.

Each entry classifies its runtime tier using the existing taxonomy:
**zero-JS element** (never defines a custom element — CSS only),
**handler-only** (vanilla handlers in the bundle, no Lit component), or
**Lit component** (joins the ten interactive components / lazy chunks).
Global attributes (`id`, `kind`, `tags`, `audience`, `controls`,
`collapsed`, `view-as`, `status`) apply to all twenty and are not
re-listed per entry except where an entry constrains them.

---

## Summary table

| # | Element | One-liner | Tier | Nearest existing neighbor |
| :-- | :-- | :-- | :-- | :-- |
| 1 | `sem-glossary` / `sem-term` | defined terms with cross-linked hover previews | Lit component | `sem-properties`, `sem-references` |
| 2 | `sem-decision` | ADR-style decision record with a verdict | zero-JS element | `npl-poa`, `sem-views` |
| 3 | `sem-compare` / `sem-side` | prose-first multi-side comparison | handler-only | `sem-table kind="comparison"` |
| 4 | `sem-quote` | attributed quotation, block or pull | zero-JS element | none |
| 5 | `sem-figure` | media figure (img/audio/video) with lightbox | handler-only | none |
| 6 | `sem-checklist` / `sem-check` | interactive check list with rollup | Lit component | `sem-procedure`, `sem-progress` |
| 7 | `sem-keys` | keyboard-shortcut chips | zero-JS element | none |
| 8 | `sem-accordion` | exclusive-open group over `sem-reveal`s | handler-only | `sem-reveal` |
| 9 | `sem-dialogue` / `sem-turn` | speaker-labelled transcript | handler-only | `sem-chronology` |
| 10 | `sem-math` | MathML-authored formula, TeX toggle | handler-only | `sem-code`, `sem-md` |
| 11 | `sem-diff` | authored `<del>/<ins>` change set | handler-only | `sem-code` |
| 12 | `sem-metric` | scalar KPI with target and direction | Lit component | `sem-progress` |
| 13 | `sem-trend` | zero-config inline sparkline | Lit component | `sem-data-visualizer` |
| 14 | `sem-cards` / `sem-card` | navigable card grid over any content | Lit component | `sem-views`, `sem-facts` |
| 15 | `sem-deck` / `sem-slide` | sequential paged deck over a section | handler-only | `sem-views` |
| 16 | `sem-tour` / `sem-tour-step` | guided spotlight walkthrough of the page | Lit component | `sem-procedure`, `sem-reader` |
| 17 | `sem-prompt` | fill-in-the-slots prompt template with copy | Lit component | `sem-code`, `sem-md` |
| 18 | `sem-diagram` | authored-SVG diagram with zoom/pan | handler-only | `sem-figure`, `sem-data-visualizer` |
| 19 | `sem-claim` | graded assertion with evidence links | handler-only | `sem-fact` |
| 20 | `sem-statuses` / `sem-status` | named status roll, board view | handler-only | `sem-metric`, `sem-table` |

**17 of 20 have a named near neighbor** (entries 4, 5, 7 are the clean
ones; every overlap section below says why the new element is still
needed).

---

## 1. `sem-glossary` / `sem-term`

**Purpose.** A defined-vocabulary block: open prose definitions of a
document's terms, with in-prose cross-links that preview on hover.

**Attributes.**
- `key` — string, required on `sem-term` (the term being defined; same
  attribute name and role as `sem-property`'s key).
- `view-as="list"` (default) | `"two-col"` — presentation only.
- `controls="search"` — optional filter box (per-`controls` catalog).

**Children.** `sem-term` content is the definition (rich prose). Terms
are cited from prose with ordinary anchors `<a href="#g-token">` — no
new inline element; `id` is authored on `sem-term` (convention
`g-<slug>` recommended, not enforced).

**Without JS.** A definition-list grid: term column via CSS
`attr(key)` (the `sem-properties` mechanism), definition column the
element's own content. Anchors are plain links. Fully readable.

**With JS.** Lit component adds an A–Z jump strip (`.sem-glossary-chrome`)
and hover/focus previews on citing anchors — `a[href^="#g-"]` gets the
same popover treatment `sem-references` gives citing anchors
(`role="tooltip"`, `Esc` closes, `aria-label="Definition of <term>"`).
`controls="search"` filters terms with native `hidden`.

**Example.**
```html
<p>The <a href="#g-token">token</a> travels in the Authorization header.</p>
<sem-glossary kind="glossary">
  <sem-term id="g-token" key="token">A short-lived credential…</sem-term>
  <sem-term id="g-grant" key="grant">The exchange that mints a token…</sem-term>
</sem-glossary>
```

**Overlap.** `sem-properties` is a closed set of atomic key/value
assertions (Q2: no copy/search chrome, no prose, no linking); a glossary
is open prose definitions with cross-document navigation.
`sem-references` numbers external works and requires `href`; glossary
terms are in-document, unnumbered, prose-bodied. The preview machinery
is shared, the record shape is not.

---

## 2. `sem-decision`

**Purpose.** An ADR-style decision record: the problem, the options
considered, the outcome — one assertable verdict.

**Attributes.** `when` (ISO date, optional — the catalog's `when`).
`status` is meaningful here by convention: `status="done"` ⇔ decided,
`blocked` ⇔ open question.

**Children.** Bare part children, the `statement`/`conclusion`
precedent: `<problem>`, one or more `<choice>` (boolean `chosen`
attribute on exactly one — mirrors `correct` on `sem-option`), optional
`<outcome>` (consequences/rationale).

**Without JS.** Zero-JS element. Headed sections: problem paragraph,
choice list (the chosen one marked via `[chosen]` attribute selectors),
outcome paragraph. `attr(when)` renders the date.

**With JS.** None by design — the record is fully expressive in markup.
Extraction returns `{problem, choices: [{text, chosen}], outcome, when,
verdict}` as one structured decision.

**Example.**
```html
<sem-decision id="d-tabs" when="2026-10-12" status="done">
  <problem>Which element name for switchable perspectives?</problem>
  <choice>sem-perspectives</choice>
  <choice chosen>sem-views</choice>
  <outcome>Shorter; `name` reads naturally.</outcome>
</sem-decision>
```

**Overlap.** `npl-poa` is the NPL display of a weighted plan-of-action
tree (source blocks, display-only, NPL-namespace); `sem-decision` is a
plain-namespace authored record with a fixed part grammar and a single
verdict — the artifact an engineering log writes by hand.
`sem-views` switches live perspectives; it records nothing.

---

## 3. `sem-compare` / `sem-side`

**Purpose.** A prose-first comparison of two or more alternatives,
criterion-grouped, with per-cell verdicts — for when the answer is
paragraphs, not scalar cells.

**Attributes.** On `sem-side`: `name` (string, required, unique per
container — the `sem-view name` rule). On `sem-compare`:
`view-as="columns"` (default) | `"rows"` (criteria down, sides across) |
`"table"` (renders the derived grid).

**Children.** `sem-side` elements; inside each, ordinary content,
optionally sectioned by `<h3 data-kind="criterion">` headings. A side
may carry `status="pass|fail"` per the global catalog for a per-side
verdict badge.

**Without JS.** Handler-only, but fully usable: sides stack under their
`name` headings with criterion subheads — the `sem-views` JS-off
stacking pattern. Verdict badges via attribute selectors.

**With JS.** Vanilla handlers build the derived grid for
`view-as="rows"` / `"table"` (`.sem-compare-grid`, skipped by
extraction), sync criterion headings across sides, arrow-key navigation
between cells, `sem-navigate {name, index}` on focus changes. Narrow
viewports collapse to swipeable sides.

**Example.**
```html
<sem-compare kind="trade study">
  <sem-side name="Helm" status="pass">
    <h3 data-kind="criterion">Rollbacks</h3><p>Native <code>helm rollback</code>.</p>
    <h3 data-kind="criterion">Drift</h3><p>None — Helm owns the release.</p>
  </sem-side>
  <sem-side name="ArgoCD">
    <h3 data-kind="criterion">Rollbacks</h3><p>Git-revert driven.</p>
    <h3 data-kind="criterion">Drift</h3><p>Auto-heal, but repo-repo lag.</p>
  </sem-side>
</sem-compare>
```

**Overlap.** `sem-table kind="comparison"` — real and deliberately
named. The boundary is the authored contract: `sem-table`'s contract is
a literal `<table>` of scalar cells; `sem-compare`'s is rich per-side
prose that a reader reads linearly. The `table` view is derived
presentation, never the record (extraction returns sides and criteria,
not the grid) — the same inversion as `view-as` everywhere else.

---

## 4. `sem-quote`

**Purpose.** An attributed quotation set beside or within the prose.

**Attributes.** `cite` (string, the source's name), `href` (URL of the
source), `view-as="block"` (default) | `"pull"` (overset pull-quote,
CSS-only on wide viewports — the `sem-note view-as="margin"` trick).

**Children.** The quotation text; optional bare `<attribution>` part
(the quoted party, distinct from `cite` the work).

**Without JS.** Zero-JS element. Renders as a `<figure>`-shaped block:
quote body, attribution and `cite` via `attr(cite)` + the authored
child, a linked source when `href` is present (authored as
`<a href>` inside `<attribution>` or rendered by CSS content — CSS-only,
honest text). Pull view degrades to inline block.

**With JS.** None required. Optional `controls="copy"` copies the
quotation with attribution. No events.

**Example.**
```html
<sem-quote cite="The Accords" view-as="pull">
  Rights are not granted by the powerful; they are recognized.
  <attribution>protocols/the-accords.md</attribution>
</sem-quote>
```

**Overlap.** None. `sem-note` is an authorial callout (variant labels,
no attribution semantics); `sem-references` are numbered entries, not
quotations. Nearest native cousin is `<blockquote>`, which this wraps
with citation + presentation semantics and an extraction shape
`{text, cite, attribution, href}`.

---

## 5. `sem-figure`

**Purpose.** A media figure — image, audio, or video — with caption and
optional zoom/lightbox.

**Attributes.** `controls="zoom"` (lightbox). No media attributes on the
element itself: the authored native child is the contract.

**Children.** Exactly one native media element (`<img>`, `<audio>`, or
`<video>` — with its own `src`/`alt`/`controls`) plus optional
`<figcaption>`.

**Without JS.** The native children render as-is — images display,
audio/video expose their native controls — inside a vocabulary block
box. The figure needs no script to be complete.

**With JS.** Handler-only: `controls="zoom"` opens a lightbox dialog on
click (`role="dialog"`, `Esc` closes, `sem-navigate {src}`), pinch/+
/− zoom inside it, and captions move into the lightbox footer. Print
ignores the lightbox entirely (media always visible).

**Example.**
```html
<sem-figure controls="zoom">
  <img src="fleet-row.png" alt="Fleet dashboard row for tracktimo" loading="lazy">
  <figcaption>Fleet row: image digest matches the chart tag.</figcaption>
</sem-figure>
```

**Overlap.** None — the shipped vocabulary has no media element at all.
`sem-diagram` (below) is for authored vector drawings, not media assets.

---

## 6. `sem-checklist` / `sem-check`

**Purpose.** A list of checkable items with a live done-ratio — the
interactive counterpart to `sem-progress`, the unordered counterpart to
`sem-procedure`.

**Attributes.** On `sem-check`: `checked` (boolean, mirrors
`active`/`correct`). On `sem-checklist`: `controls="reset"`,
`label` (string, default `checklist` — used in the rollup text).

**Children.** `sem-check` elements; content is the item text (rich).

**Without JS.** A styled list: `:not([checked])::before` renders `☐`,
`[checked]::before` renders `☑` — pure CSS from the authored attribute,
so the state the author wrote is exactly what a scriptless reader sees.
Nothing is clickable; nothing lies.

**With JS.** Lit component upgrades items with real native checkboxes
(light DOM, labelled by the item text), maintains `data-checked` mirror,
and renders `.sem-checklist-chrome` with a `label :: N/M` rollup (the
`sem-progress` text convention). Checking fires `sem-complete
{checked, total}` (reuse of the facts event; `ms` omitted).
`controls="reset"` restores the authored state. State is per-visit;
persistence stays out of v1 (hash and `localStorage` both have
drawbacks for shared URLs — deferred, ❓ P1).

**Example.**
```html
<sem-checklist label="release gate" controls="reset">
  <sem-check checked>schema applied & present in databasechangelog</sem-check>
  <sem-check>robot review comments addressed</sem-check>
  <sem-check>back-merge main → develop</sem-check>
</sem-checklist>
```

**Overlap.** `sem-procedure` is ordered instructions whose `status` is
*authored* lifecycle (DOM order = execution order; never interactive).
`sem-progress` is one scalar assertion, not a list. The checklist is the
reader-driven one: the reader changes the state, the record keeps the
authored one (extraction returns authored `checked` values plus
nothing runtime).

---

## 7. `sem-keys`

**Purpose.** A keyboard shortcut rendered as key chips.

**Attributes.** None beyond globals. This element is deliberately
parameter-free.

**Children.** Bare `<key>` part children, in press order (the
`statement`/`highlight` bare-part precedent).

**Without JS.** Zero-JS element — pure CSS: each `key` becomes a chip
(`key { … }` with border + baseline shadow), separators (`+`) drawn by
CSS `key + key::before`. Fully styled, fully readable, no script.

**With JS.** None by design. Extraction returns `{keys: [...]}` so an
agent reading the doc can act on the shortcut.

**Example.**
```html
<p>Reopen the inspector with <sem-keys><key>Cmd</key><key>Shift</key><key>I</key></sem-keys>.</p>
```

**Overlap.** None. Small by design; it exists so shortcuts stop being
authored as `<code>Cmd+Shift+I</code> strings that extraction reads as
prose.

---

## 8. `sem-accordion`

**Purpose.** A group of disclosures with exclusive-open behavior — long
FAQ and appendix sections where one open panel is the reading mode.

**Attributes.** `exclusive` (boolean, default true — opening one panel
closes the others), `controls="expand,collapse"` (open all / close all),
`collapsed` (global; on the container ⇒ all panels start closed).

**Children.** `sem-reveal` elements — reused, not redefined. The
accordion is *behavior over the existing disclosure*, not a second
disclosure element.

**Without JS.** Handler-only, safe by construction: the panels are
`sem-reveal`s, whose own JS-off form (all visible, small-caps summary
headings) applies. The accordion contributes nothing scriptless — and
hides nothing scriptless (the gating rule).

**With JS.** Vanilla handlers wire exclusive toggling across the group
(`.sem-accordion` stamps the group), roving arrow-key focus across
summaries, and expand/collapse-all buttons
(`.sem-accordion-chrome`). Deep links into any panel already work via
the existing resolver (it opens `sem-reveal`s through any closure).
Fires `sem-navigate {index}` on open.

**Example.**
```html
<sem-accordion exclusive controls="expand,collapse">
  <sem-reveal summary="Why not localStorage?" collapsed>…</sem-reveal>
  <sem-reveal summary="Why per-session rotation?" collapsed>…</sem-reveal>
</sem-accordion>
```

**Overlap.** `sem-reveal` — directly, and by intent: it remains the
single disclosure element, fully functional standalone; the accordion
adds only group behavior (exclusive mode, bulk toggles) that a bare
stack of reveals cannot express. `sem-views` is exclusive too, but views
*hide* inactive content and are for parallel perspectives; an accordion
keeps every panel in the document flow, expandable, printable.

---

## 9. `sem-dialogue` / `sem-turn`

**Purpose.** A speaker-labelled transcript — interview, review thread,
agent-to-agent exchange, chat log.

**Attributes.** On `sem-turn`: `speaker` (string, required),
`when` (optional timestamp, the catalog's `when`).
On `sem-dialogue`: `view-as="script"` (default) | `"chat"` (bubble
layout), `controls="filter"` (jump-to-speaker).

**Children.** `sem-turn` elements; content is the utterance (rich). A
turn's `kind` may be `question`/`answer`/`action` (free token per the
catalog).

**Without JS.** Handler-only, readable by construction: each turn
renders speaker-headed via CSS `attr(speaker)` — a script-cued script
(`Loom:` paragraph style). `when`, where authored, renders in a
`<time>`-shaped suffix.

**With JS.** Vanilla handlers add initial chips per speaker, collapse
consecutive runs of the same speaker into one bubble run in `chat` view
(presentation only — extraction unaffected), a speaker filter
(`native hidden`), and `sem-navigate {index}` on anchor jumps.

**Example.**
```html
<sem-dialogue kind="design-review">
  <sem-turn speaker="Keith" kind="question">Does the lazy form survive file://?</sem-turn>
  <sem-turn speaker="Loom" kind="answer" when="2026-10-13T09:23">No — dynamic import needs a server; portable docs carry the full bundle.</sem-turn>
</sem-dialogue>
```

**Overlap.** `sem-chronology` orders by date (events, no speakers);
`sem-procedure` orders by execution (instructions, no speakers). The
dialogue's axis is *who*, not *when* — a transcript's record is
`{turns: [{speaker, kind, when?, text}]}`, which neither existing
element can carry.

---

## 10. `sem-math`

**Purpose.** A formula, authored as MathML — the browser renders it
natively, the script adds provenance and a TeX view.

**Attributes.** `inline` (boolean — inline-block within prose instead of
a block), `tex` (optional string: the TeX source, kept for the toggle
and for copy), `view-as="rendered"` (default) | `"tex"`,
`controls="copy"`, `label` (string, optional caption lead like
`sem-md label`).

**Children.** Authored `<math>` (MathML Core) — the contract, exactly
as `sem-table`'s `<table>` is its contract. `semtext.js` adds no math
engine; there is nothing to fetch and nothing to compute.

**Without JS.** Browsers render MathML natively: the formula is fully
rendered scriptless. `label` renders via `attr(label)`; `tex`, where
authored, is simply not displayed (attribute, not text).

**With JS.** Handler-only: `.sem-math-chrome` (label, `TeX` toggle with
`aria-pressed` like `sem-md`'s, copy of the `tex` source or serialized
MathML). `view-as="tex"` starts in source mode. `inline` sizes the
block into the line. No events.

**Example.**
```html
<sem-math label="decay" tex="e^{-\lambda t}">
  <math><msup><mi>e</mi><mrow><mo>−</mo><mi>λt</mi></mrow></msup></math>
</sem-math>
```

**Overlap.** `sem-code` is a provenance-carrying listing of *source*
(always verbatim, never rendered); `sem-md` is GFM (no math). Math is
the third authored language a technical document needs, and it is the
one whose scriptless rendering is *better* than its source — hence the
rendered-first contract.

---

## 11. `sem-diff`

**Purpose.** A before/after change set: two labeled versions with the
changes marked.

**Attributes.** `from` (string, label of the old state, default
`before`), `to` (string, default `after`), `lang` (string, optional —
syntax hints for the line chrome), `view-as="unified"` (default) |
`"split"`, `controls="copy,wrap"` (the `sem-code` control names).

**Children.** One authored `<pre><code>` whose inline `<del>` and
`<ins>` spans mark removed/added text — the author marks the changes,
the script never computes them. The authored form is the contract and
byte-identical extraction, the `sem-code` precedent.

**Without JS.** Native `<del>`/`<ins>` render struck-through and
underlined by UA styles; the vocabulary base adds the `.sem-diff`
caption `from → to` via `attr()`. The change set is fully readable with
no script.

**With JS.** Handler-only: line grouping into `.sem-code-line` spans
(text byte-identical, the `sem-code` mechanism), `−N +M` counters in
`.sem-diff-chrome`, unified/split toggle (rewrites `data-view-as`),
copy of the `to` state. Print shows unified.

**Example.**
```html
<sem-diff from="develop" to="staged" lang="yaml" controls="wrap">
<pre><code>replicas: <del>1</del><ins>3</ins>
image: <ins>sha-9e038ca</ins></code></pre>
</sem-diff>
```

**Overlap.** `sem-code` — a single listing with provenance, no version
pair and no change semantics. Making diff a `sem-code` `view-as` would
force `sem-code`'s verbatim-single-source contract to grow a second
source; a separate element keeps both contracts clean. Extraction:
`{from, to, deletions: […], insertions: […]}` alongside the verbatim
`source`.

---

## 12. `sem-metric`

**Purpose.** One scalar KPI assertion with a target and a good
direction — measured value, not completion.

**Attributes.** `value` — **required, number** (the `sem-progress`
required-value rule; rendering never mutates the attribute). `unit`
(string, optional: `ms`, `%`, `req/s`), `target` (number, optional),
`direction="higher"` (default) | `"lower"` (which side of `target` is
good), `label` (string, default `metric`).

**Children.** None (void-style leaf, like `sem-progress`).

**Without JS.** Text via CSS `attr()` — `label :: value unit (target
direction)` — the `sem-progress` no-fake-bar rule: the scriptless
render is an honest sentence, not a lie in CSS.

**With JS.** Lit component renders big-number + unit + delta-to-target
arrow (`.sem-metric-chrome`), tinting pass/fail by `direction`
(presentation only; `status` stays authored). Accessible name =
`label :: value unit`, `role="meter"` authored pre-set with
`aria-valuenow` = value and `aria-valuetext` carrying the unit — AT
works JS-off, same contract as `sem-progress`. No events.

**Example.**
```html
<sem-metric value="842" unit="ms" target="1000" direction="lower"
    label="p95 latency" role="meter" aria-valuemin="0" aria-valuenow="842"
    aria-valuetext="842 milliseconds"></sem-metric>
```

**Overlap.** `sem-progress` is completion — unitless 0..1, fill bar,
`done` ⇔ 1. A KPI has a unit, a target, and a direction; forcing it
into `sem-progress` would overload the completion semantics the
procedure/checklist ecosystem relies on. `sem-table` cells hold KPIs
but assert nothing; a metric is one extractable assertion
`{label, value, unit?, target?, direction}`.

---

## 13. `sem-trend`

**Purpose.** A tiny inline data series — the shape of a number over
time, in a sentence's worth of space.

**Attributes.** `values` — **required, comma-separated numbers**
(`"3,1,4,1,5,9"`), the entire dataset by contract. `label` (string,
optional), `unit` (string, optional), `view-as="spark"` (default) |
`"values"` (plain number list).

**Children.** None.

**Without JS.** Text only, honestly: `label :: 3, 1, 4, 1, 5, 9` via
`attr()` — no fake chart, the `sem-progress` rule extended to series.
The values ARE the record; scriptless readers lose only the drawing.

**With JS.** Lit component renders an inline SVG sparkline
(`.sem-trend-chrome`, `role="img"` + `aria-label` = the value list),
endpoint dot, min/max whiskers. Hover/focus per point emits
`sem-hover {index, value}` and a tooltip; `controls="table"` adds a
visually-hidden data table for AT and copy. Motion (line draw-in) is
dropped under `prefers-reduced-motion`.

**Example.**
```html
<p>Fleet push latency <sem-trend values="812,790,842,771" unit="ms"
    label="last 4 runs"></sem-trend> — flat.</p>
```

**Overlap.** `sem-data-visualizer` — real, so the boundary is drawn
tight: the visualizer is bucket machinery (named `sem-data-source`
buckets, joins, an editable query) for *chart-grade* data. A trend is
one inline series with zero configuration, authored inline in prose;
its extraction is the `values` array, no buckets. If a trend grows a
second series or an axis, it graduates to the visualizer — that is the
migration path, stated in both schemas.

---

## 14. `sem-cards` / `sem-card`

**Purpose.** A navigable grid of titled summary cards over arbitrary
content — the index surface for a long or multi-topic document.

**Attributes.** On `sem-card`: `name` (string, required, the card
title), `summary` (string, optional — first body line ≤60 chars derives
it by the one `src/shared/summary.ts` rule render and extraction
share), `href` (optional deep link). On `sem-cards`:
`view-as="grid"` (default) | `"list"` | `"carousel"`,
`controls="filter,shuffle"` (filter chips derive from card `tags`).

**Children.** `sem-card` elements; content is the card body (rich).

**Without JS.** Cards stack as titled blocks — `name` via `attr(name)`
heading, derived summary where authored, full body always visible
(nothing hidden scriptless). A `href` card renders its title as a plain
link.

**With JS.** Lit component renders the grid (or swipeable carousel with
←/→ and dots), `.sem-cards-chrome` with filter chips from `tags` and a
count, `sem-navigate {name, index}` on card activation, and whole-card
click targets when `href` is present. `shuffle` randomizes presentation
order only — extraction order stays authored, the `sem-facts shuffle`
rule.

**Example.**
```html
<sem-cards controls="filter">
  <sem-card name="Secrets flow" tags="infra,secrets" href="#secrets">.infisical-secrets.yaml → Infisical → k8s.</sem-card>
  <sem-card name="Deploy tiers" tags="infra">Tier N completes before N+1.</sem-card>
</sem-cards>
```

**Overlap.** `sem-views` switches between exclusive perspectives — a
card grid shows *all* summaries at once and navigates. `sem-facts
view-as="list"` grids *fact records* specifically. Cards are the
generic titled-grouping surface; their extraction
`{cards: [{name, summary, href, tags}]}` is a document outline with
faces, which neither neighbor produces.

---

## 15. `sem-deck` / `sem-slide`

**Purpose.** A sequential paged deck over a section — present a
document's slides without a second authoring format.

**Attributes.** On `sem-slide`: `name` (string, required, unique per
deck — the `sem-view name` rule, and the deep-link segment). On
`sem-deck`: `view-as="deck"` (default) | `"stack"` (all slides, the
JS-off default as a mode), `controls="prev,next,fullscreen"`, `label`
(string, optional deck title).

**Children.** `sem-slide` elements; content is the slide (rich,
including other `sem-*` elements — a slide may host a `sem-figure` or
`sem-metric`).

**Without JS.** All slides stack under their `name` headings —
deliberately identical to `sem-views`' scriptless form. **Print
matches the scriptless form** (§4.6: print shows everything and no
chrome) — a deck prints as a handout, never one slide.

**With JS.** Handler-only: `.sem-deck-chrome` (prev/next, `N/M`
progress, fullscreen button), ←/→/Space paging, roving focus,
`sem-navigate {name, index}`, deep link `#deck-id/slide-name` (the
`sem-views` hash pattern, one writer per segment). Fullscreen is a
view into the same DOM — no content duplication.

**Example.**
```html
<sem-deck label="Release posture" id="posture-deck" controls="prev,next,fullscreen">
  <sem-slide name="velocity">Velocity-first, integrity-absolute.</sem-slide>
  <sem-slide name="matrix">sandbox → internal → pilot → live.</sem-slide>
</sem-deck>
```

**Overlap.** `sem-views` — nearest neighbor, honestly adjacent. The
difference is the axis: views are *parallel* perspectives (equally
valid, any order, tabbed), a deck is *sequential* (authored order is
the runtime order, progress N/M, one-thing-at-a-time presentation).
Semantics differ downstream too: a deck's extraction is an ordered
slide list; views extract as a name→content map with no order promise.

---

## 16. `sem-tour` / `sem-tour-step`

**Purpose.** A guided walkthrough of the page itself: steps that point
at existing elements, spotlight them in sequence, and narrate.

**Attributes.** On `sem-tour-step`: `target` — **required, `#id` of an
element in this document**, `name` (string, optional step label). On
`sem-tour`: `controls="autoplay"`, `label` (string, default `tour`).

**Children.** `sem-tour-step` elements; content is the narration.

**Without JS.** A numbered list (CSS counters, the `sem-procedure`
mechanism) where each step renders its target as a plain anchor link —
a scriptless reader gets a readable, clickable itinerary. Nothing
pops, nothing scrolls.

**With JS.** Lit component adds `.sem-tour-chrome`: Next/Back/Exit,
step `N/M`, `Esc` exits; activating a step scrolls its target into
view, spotlights it (outline + dimmed overlay, `role="status"`
announcements), and fires `sem-navigate {index, target}`.
`autoplay` advances on a timer, disabled by `prefers-reduced-motion`.
Spotlight chrome is display-only and skipped by extraction.

**Example.**
```html
<sem-tour label="deploy walkthrough">
  <sem-tour-step target="#schema-check" name="schema">Verify databasechangelog first.</sem-tour-step>
  <sem-tour-step target="#robot-review" name="review">Read the bot bodies, not the check.</sem-tour-step>
</sem-tour>
```

**Overlap.** `sem-procedure` tells the reader to go do things
elsewhere; a tour walks this document. `sem-reader`'s outline navigates
freely; a tour is an *authored sequence over specific targets* with
narration — its extraction `{steps: [{name?, target, text}]}` is a
machine-readable walkthrough no chrome element mints (the reader mints
nothing by house rule).

---

## 17. `sem-prompt`

**Purpose.** A prompt template with fill-in slots — the NPL
ecosystem's core artifact, finally first-class: fill the slots, copy
the result.

**Attributes.** `label` (string, optional), `view-as="template"`
(default) | `"filled"` (initial mode), `controls="copy,fill"` (both
default-on when `controls` is absent; explicit `controls` wins, per
catalog).

**Children.** The template text with `{{slot}}` placeholders — the
slot grammar is the element's one piece of notation sugar (§3 table),
canonical form being the text itself.

**Without JS.** The template renders as pre-wrapped text — exactly the
`sem-md` scriptless form — with slots visible inline as authored. An
agent or human can fill it by hand; nothing is hidden.

**With JS.** Lit component derives one text field per unique slot
(`.sem-prompt-chrome`), live-substitutes into a preview pane, and
`copy` puts the filled prompt on the clipboard (button; no global
shortcuts). Fires `sem-complete {filled: count}` when every slot is
non-empty. Unknown markup (`{{{…}}}`, nested braces) renders as text —
fail-open. Extraction keeps `source` verbatim (the `sem-code` rule) and
adds `{slots: [names]}`.

**Example.**
```html
<sem-prompt label="release review" controls="copy,fill">
Review PR #{{pr}} on {{repo}}: check robot-review bodies, then verdict
sandbox|pilot. Target branch: {{base}}.
</sem-prompt>
```

**Overlap.** `sem-code` copies verbatim source but has no slots and no
fill; `sem-md` renders Markdown but has no template semantics. Prompts
are this project's subject matter — a template you can fill and take
with you is the interaction the whole spec exists to enable.

---

## 18. `sem-diagram`

**Purpose.** A hand-authored diagram — inline SVG as the contract —
with zoom/pan and clickable hotspots.

**Attributes.** `name` (string, optional, chrome caption),
`view-as="fit"` (default — scale to container width) | `"scroll"`
(natural size, scrollable), `controls="zoom,pan"`.

**Children.** One authored `<svg>` — the contract, the `sem-table`
pattern. Optional `data-hotspot` on SVG groups: script upgrades them
into focusable, clickable targets.

**Without JS.** SVG renders natively — a complete, styled diagram with
no script. `fit` constrains width via CSS. Hotspot interactivity is
absent; the drawing is not.

**With JS.** Handler-only: `.sem-diagram-chrome` (+ / − / reset zoom,
pan drag), `data-hotspot` groups get `tabindex="0"`,
`role="button"`, focus outlines and `sem-navigate {target}` on
activation (deep links to a hotspot id work through the existing
resolver). Print renders `fit`, no chrome.

**Example.**
```html
<sem-diagram name="secrets flow" controls="zoom,pan">
  <svg viewBox="0 0 400 80" role="img" aria-label="populate → Infisical → operator → k8s">
    <g data-hotspot id="h-populate"><rect …/><text>populate</text></g>
    <g data-hotspot id="h-infisical"><rect …/><text>Infisical</text></g>
  </svg>
</sem-diagram>
```

**Overlap.** `sem-figure` carries media assets (raster/audio/video,
native rendering, lightbox); a diagram is authored vectors whose
*nodes* are interactive. `sem-data-visualizer` renders *data* into
charts; a diagram's geometry is authored by hand. No existing element
accepts SVG at all — the gap is unfilled.

---

## 19. `sem-claim`

**Purpose.** A graded assertion with evidence links — the analysis
counterpart to the fact: not "is it true" but "how confident, and why".

**Attributes.** `confidence="medium"` (default) | `high` | `low` |
`none` — element-specific, orthogonal to the `status` verdict
vocabulary.

**Children.** `<statement>` (the assertion — reuse of the `sem-fact`
part so fact and claim read identically to extraction), one or more
bare `<evidence>` parts, each carrying `href` (`#id` of a
`sem-reference`/`sem-fact`/`sem-decision` in-document, or an external
URL) and optional `weight="supports" | "counters"` (default
`supports`), optional `<conclusion>` (what follows if the claim holds).

**Without JS.** The statement renders as an emphasized paragraph, the
confidence as a chip via `attr(confidence)`, each evidence as its own
anchored line (native links). Fully readable, fully linkable.

**With JS.** Handler-only: evidence anchors pointing at in-document ids
get the reference-preview popover (shared machinery with
`sem-references`/`sem-glossary`); `controls="filter"` filters the
document's claims by confidence. Fires nothing — claims assert, they
don't navigate.

**Example.**
```html
<sem-claim confidence="high" id="c-lazy">
  <statement>The hosted-lazy form cannot be saved and reopened from file://.</statement>
  <evidence href="#r-dynamic-import">dynamic import needs a server</evidence>
  <evidence href="#f-bundle" weight="counters">the full bundle form is offline-safe</evidence>
  <conclusion>Portable docs must carry the full bundle.</conclusion>
</sem-claim>
```

**Overlap.** `sem-fact` — the closest neighbor in the vocabulary. A
fact is a binary assertable pair (statement/conclusion) for recall
drills; a claim is a *graded* assertion carrying confidence and an
evidence graph with support/counter weights — the unit of an analysis
or critique document. Extraction differs accordingly:
`{statement, confidence, evidence: [{href, weight}], conclusion?}`.
Intentionally shared `<statement>` keeps both records greppable by the
same tooling.

---

## 20. `sem-statuses` / `sem-status`

**Purpose.** A named status roll — a set of components each of which is
simply up or down — with a board view.

**Attributes.** On `sem-status`: `name` (string, required — the
component), `value` (string, optional free-text detail: version, sha,
region). On `sem-statuses`: `view-as="list"` (default) | `"board"`
(columns grouped by status), `controls="filter"` (filter by status
token).

**Children.** `sem-status` elements. `status` is the global catalog
value (`pass`/`fail`/`done`/… ) — this element adds **no** new status
vocabulary; it is where the existing one gets a collection surface.

**Without JS.** A list: each row renders `name` via `attr(name)`, a
status chip via the existing `[status="…"]` attribute selectors, and
`value` where authored. Grouped-board is a script-only rearrangement —
scriptless readers get the honest list.

**With JS.** Handler-only: `view-as="board"` regroups rows into status
columns (`.sem-statuses-board`, presentation only — row order and
records unchanged), rollup counters per column in
`.sem-statuses-chrome`, `sem-navigate {name, index}` on row focus,
filter via native `hidden`.

**Example.**
```html
<sem-statuses view-as="board" kind="fleet" role="list">
  <sem-status name="argocd" status="pass" value="sha-9e038ca" role="listitem"></sem-status>
  <sem-status name="signoz" status="fail" role="listitem"></sem-status>
</sem-statuses>
```

**Overlap.** `sem-metric`/`sem-progress` assert *scalars*; a status
asserts a *category* with no number at all — forcing one through the
meter elements would mint fake values. `sem-table` can hold the rows
but gives the status tokens no semantics, no board view, and no
`{statuses: [{name, status, value?}]}` record shape for an agent
answering "what's down?".

---

## Cross-cutting notes

**New element-specific parameters** that would join the conventions §2
catalog: `key` (exists — reused by `sem-term`), `name`, `summary`,
`label`, `value`, `unit`, `target`, `direction`, `when`, `tex`,
`inline`, `from`, `to`, `exclusive`, `checked`, `chosen`, `speaker`,
`confidence`, `href` (exists), `cite` (exists — new on `sem-quote`),
`values`, `target` (the tour's anchor sense — ❓ P2: rename to avoid
collision with `sem-metric`'s numeric `target`; `anchor` proposed as
the alternative). Every one stays bare-on-`sem-*`, `data-`-mirrored by
the bundle only where a handler or gated CSS rule reads it (§4 rule 1).

**New `controls` flags** introduced: `zoom`, `pan`, `fill`, `expand`,
`collapse`, `prev`, `next`, `fullscreen`, `autoplay`, `reset`,
`table`. All remain element-defined per the catalog; none changes
another element's meaning.

**New events** introduced: `sem-hover {index, value}` (`sem-trend`
only). Everything else reuses `sem-navigate` and `sem-complete` with
their existing payload conventions.

**New notation sugar** (§3 table candidate): `{{slot}}` on `sem-prompt`
only — scoped, like `[[cloze]]`.

**Degradation audit.** Seven of the twenty are pure CSS or native-child
contracts scriptless (2, 4, 5, 7, 10, 11, 18); the handler-only rest
degrade to their authored content by construction (3, 8, 9, 15, 16, 19,
20) — none hides or generates anything scriptless; the six Lit
components (1, 6, 12, 13, 14, 17) follow the `sem-progress` no-fake-
render rule for their scriptless text.

**Extraction.** Every element yields a closed record shape named in its
entry; `view-as` is never extracted anywhere; generated chrome is
always `.sem-<element>-chrome` classed and skipped. No proposal mints
records from runtime state (the checklist extracts authored `checked`,
never the reader's clicks).

**Deliberately not proposed** (near-duplicates of shipped surface):
`sem-accordion`-as-new-disclosure (folded into behavior over
`sem-reveal`), a generic `sem-example` (name-adjacent to `npl-example`,
and `sem-md`+`sem-reveal` covers it), a sort/rank interaction
(`sem-question type="order"`), margin notes (`sem-note
view-as="margin"`), a theme picker (`sem-reader`'s `theme` control),
a whole-document TOC (`sem-reader`'s outline).

**Open questions to carry into schema drafts:** ❓ P1 checklist state
persistence (hash vs `localStorage` vs none); ❓ P2 `target` attribute
name collision (`sem-tour-step` vs `sem-metric`); ❓ P3 whether
`sem-claim`'s `<evidence>` should instead be `sem-evidence` child
elements for per-evidence `kind`/`tags` (bare part vs child element —
the `statement` vs `sem-fact` line).

---

*Proposal authored 2026-10-13 against conventions.md v0.6 /
elements.json specVersion 0.6 (49 tags). Spec text only — no schema
files, no Lit code, no CSS. Branch `feat/elements-brainstorm`,
local commit, not pushed.*
