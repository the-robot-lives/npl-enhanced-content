# Schema — `sem-open-questions` / `sem-open-question`

An open-question collection and its reader-answered entries. Family A —
static knowledge/doc containers; display stub (no CSS-only elements:
the Lit component exists and claims `data-sem-upgraded`; the generated
answer chrome is vocabulary CSS).

Contract per conventions.md. BDD source of truth for
`test/bdd/sem-open-questions.feature` (aspirational Gherkin — the repo
has no executable .feature runner yet; the vitest unit spec beside it
is the live gate). Changes here precede spec changes precede code.

## Scope semantics

A collection of questions awaiting the reader's own answers — the
counterpart of `sem-faqs` (asked-and-answered) and `sem-question`
(pick-until-correct): here the record is completed by the reader, not
the author. Each `sem-open-question` is one entry — the atomic citable
unit (`id` keys its persisted answer; `kind`, `tags` global on the
collection). The authored `<question>` child IS the record text: it
stays visible in every tier, JavaScript on or off. `sem-open-question`
mints its entry inside the collection (optionsIn: `sem-open-questions`).

## Authoring form

```html
<sem-open-questions id="oq-review" kind="review">
  <sem-open-question id="oq-1">
    <question>Which of these steps can run in parallel?</question>
  </sem-open-question>
  <sem-open-question id="oq-2">
    <question>Who signs off on the release?</question>
  </sem-open-question>
</sem-open-questions>
```

Class-form alias (conventions Appendix A): `div.sem-open-questions` ›
`div.sem-open-question` › `.sem-question` — same dual-form contract as
every `sem-*` tier.

- `id`, `kind`, `tags` per the global attribute catalog; the
  collection's `id` also keys answer persistence
  (`semtext.open-questions.<id>`, per-origin — file:// safe).
- `<question>` — required per entry; the asked question; its text
  labels the answer input (aria-label). The legacy `.sem-question`
  class form is accepted at runtime and by the validator alike.
  **Validator (semtext-validate):** an entry with no `<question>` child —
  or an empty one — is an ERROR (`child-structure`): the child IS the
  authoring form. **Runtime fallback:** an entry without the child (or
  with an empty one) still renders, labelled from the entry's own text
  (generated chrome excluded from the read — a typed answer never leaks
  into the label); an entry with no text anywhere is skipped.

## Rendered form

Enhanced: each entry gains a labelled textarea below the question;
the collection gains one copy affordance — a button plus an
aria-live status region confirming the copy. Copy output is plain
text, one blank-line-separated pair per entry:

    Question: <question text>
    Answer: <reader's answer>

Answers persist per-origin through the shared safe storage accessor
(src/shared/state.ts — Safari file:// safe; a dead store reads empty).
JS-off: the identical question text in normal flow; nothing hidden,
nothing duplicated — the §8 extraction invariant holds in both tiers.

## Events

None.

## Machine contract

`record: true` on both tags: extraction returns the authored
`[{question}]` pairs; reader answers are local state, not record
content (they persist for this reader alone).

## Submit (designed, not built)

A future agent-host submit is specified here and deliberately NOT
implemented (SEMTEX-082 scope): a host page (or the sem-reader chrome)
may POST the collected pairs — `{question, answer}` per entry plus the
collection `id` — to an agent endpoint (endpoint, CSRF/auth posture
and payload envelope all TBD); copy-to-clipboard is the only transport
today. Any submit path must stay no-network from file:// and must not
fire without an explicit reader action.
