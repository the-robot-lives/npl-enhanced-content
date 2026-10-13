# Worked Example — Design a Themed Prompt from a Brief

Workflows W1 + W2, end to end. The output validates clean
(`bin/semtext-validate.mjs`: 0 errors, 0 warnings) and the new theme passes all
computed WCAG pairs in both modes.

## Brief

> A code-review prompt for the payments service: reviewer role, facts about the
> service, review steps, a warning about quoting PII, goal/scope/assumptions,
> and a terse-output directive. Dark-first console look.

## Element plan (W1 step 2)

| Brief chunk | Element |
|---|---|
| Reviewer role | `<agent>` › `<name>`/`<bio>`/`<instructions>` |
| Goal, scope, outcomes, assumptions | `npl-intent` + section children, assumptions with `confidence` |
| Service facts | `sem-facts` › `sem-fact` (statement/conclusion pairs) |
| Review steps | `sem-procedure` › `sem-step` (order is meaning) |
| PII warning | `sem-note variant="danger"` — money/PII ⇒ the severest variant |
| Terse-output directive | `npl-directive glyph="🔮"` with `\|` elaboration |

## Output — `payments-review.sem.html` (body)

```html
<sem-enhanced-document>

  <agent>
    <name>Payments Reviewer</name>
    <bio>Senior reviewer for the payments service.</bio>
    <instructions>Review the diff; report findings as assertable facts with file:line cites. Be terse.</instructions>
  </agent>

  <npl-intent id="review-goal" kind="review">
    <npl-intent-overview>Every diff lands with money-path correctness proven.</npl-intent-overview>
    <npl-intent-scope>Behavioral and money-safety findings only; style nits are out of scope.</npl-intent-scope>
    <npl-intent-outcomes><ul><li>Findings list with severity and file:line</li><li>Explicit approve or request-changes verdict</li></ul></npl-intent-outcomes>
    <npl-intent-assumptions>
      <npl-intent-assumption confidence="high">The diff builds and tests pass before review.</npl-intent-assumption>
      <npl-intent-assumption confidence="medium">Money-path coverage exists for touched modules.</npl-intent-assumption>
    </npl-intent-assumptions>
  </npl-intent>

  <sem-facts id="service-facts">
    <sem-fact id="f-idem" kind="concept">
      <statement>Charge submission is idempotent per request key.</statement>
      <conclusion>Retries must reuse the request key, never mint a new one.</conclusion>
    </sem-fact>
    <sem-fact id="f-ledger" kind="concept">
      <statement>The ledger append is the source of truth.</statement>
      <conclusion>Any code path that mutates balance without a ledger append is a defect.</conclusion>
    </sem-fact>
  </sem-facts>

  <sem-procedure kind="runbook" role="list">
    <sem-step role="listitem" status="current">Trace the money path through the diff.</sem-step>
    <sem-step role="listitem">Check idempotency keys on every write.</sem-step>
    <sem-step role="listitem">Verify ledger appends and rollback paths.</sem-step>
    <sem-step role="listitem">Post findings; give the verdict.</sem-step>
  </sem-procedure>

  <sem-note variant="danger" id="n-pii" role="note">Never quote card numbers, tokens, or PII in findings — cite file:line instead.</sem-note>

  <npl-directive glyph="🔮" kind="directive" qualifier="style">be terse | the reader is a senior engineer on a clock</npl-directive>

</sem-enhanced-document>
```

Head is the standard skeleton with `data-sem-theme="review-console"` and the
theme link `semtext/themes/semtext-theme-review-console.css`.

## New theme — `semtext-theme-review-console.css` (W2)

Dark-first console theme: three selector blocks only (light, dark, media), all
structure left to `_vocabulary.css`.

```css
/* SemText — theme: review-console
   Token layer only. Structural rules live in themes/_vocabulary.css.
   Dark-first console theme for review prompts. Values derived from the
   minimal-tech-light dark block; accent shifted to signal-green. */

[data-sem-theme="review-console"] {
  color-scheme: light;
  --sem-bg: #f8fafc; --sem-surface: #ffffff; --sem-fg: #0f172a;
  --sem-muted: #475569; --sem-border: #e2e8f0; --sem-accent: #047857;
  --sem-accent-fg: #ffffff;
  --sem-note-info: #2563eb; --sem-note-tip: #059669;
  --sem-note-warning: #b45309; --sem-note-danger: #b91c1c;
  --sem-correct: #047857; --sem-wrong: #b91c1c; --sem-occluded: #94a3b8;
}
[data-sem-theme="review-console"][data-color-mode="dark"] {
  color-scheme: dark;
  --sem-bg: #0b1220; --sem-surface: #16213a; --sem-fg: #e6edf7;
  --sem-muted: #9fb0c9; --sem-border: #2b3a58; --sem-accent: #34d399;
  --sem-accent-fg: #0b1220;
  --sem-note-info: #60a5fa; --sem-note-tip: #34d399;
  --sem-note-warning: #fbbf24; --sem-note-danger: #f87171;
  --sem-correct: #34d399; --sem-wrong: #f87171; --sem-occluded: #475569;
}
@media (prefers-color-scheme: dark) {
  [data-sem-theme="review-console"]:not([data-color-mode="light"]) { /* same dark values */ }
}
```

(The real file repeats the dark values verbatim inside the media block — copy,
don't vary.)

## WCAG verification (computed, both modes)

| Pair | Light | Dark |
|---|---|---|
| fg / bg | 17.06:1 | 15.89:1 |
| fg / surface | 17.85:1 | 13.58:1 |
| muted / bg | 7.24:1 | 8.49:1 |
| accent-fg / accent | 5.48:1 | 9.74:1 |
| danger-note / surface | 6.47:1 | 5.78:1 |

All pairs ≥ 4.5:1 — pass with margin, no large-text carve-outs needed.

## Verification

```
$ node bin/semtext-validate.mjs payments-review.sem.html
1 file checked, 0 errors, 0 warnings
```

Three-file surface confirmed: exactly `semtext.css`, the one theme, `semtext.js`
deferred — no fonts, no other scripts.
