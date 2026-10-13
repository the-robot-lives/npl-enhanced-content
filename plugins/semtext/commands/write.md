---
description: Author a SemText page with sem-* and npl-* elements, or convert the given content into SemText.
argument-hint: "[topic, file, or Markdown to convert]"
---

Write a SemText document for: $ARGUMENTS

For deeper work (themes, Markdown conversion, element attribute tables), use the bundled `semtext-prompt-engineer` skill.

## Rules

1. Wrap the page in one `<sem-enhanced-document>` root.
2. Write well-formed XHTML: close every tag, quote every attribute. Boolean attributes (`collapsed`) are bare.
3. Pick the element by what the content *is*, not by how it should look:
   - claim + answer → `sem-facts` / `sem-fact` with `<statement>` and `<conclusion>`
   - ordered work → `sem-procedure` / `sem-step status="done|current|todo|blocked"`
   - dated events → `sem-chronology` / `sem-event when="…"`
   - key/value → `sem-properties` / `sem-property key="…"`
   - aside or warning → `sem-note variant="info|warning|tip|danger"`
   - code → `sem-code lang="…"` with exactly one `<pre><code>` child
   - prompt structure (rules, intent, directives) → `npl-*`
4. Give every block you may need to reference a stable, kebab-case `id`. `semtext expand <file> <id>` uses it.
5. Plain prose stays plain HTML (`h1`–`h6`, `p`, `ul`). Do not wrap everything in elements.
6. Use only elements from the SemText element index. If the content needs something the index lacks, use plain HTML and say so.

## Worked example 1: a `sem-*` page

```html
<sem-enhanced-document>
  <h1>Token rotation runbook</h1>

  <sem-note variant="warning">Refresh tokens rotate per use. A reused token revokes the session.</sem-note>

  <sem-properties kind="config" id="token-config">
    <sem-property key="access ttl">15m</sem-property>
    <sem-property key="refresh rotation">per use</sem-property>
  </sem-properties>

  <sem-procedure kind="runbook" role="list" id="rotate-steps">
    <sem-step role="listitem" status="done">Provision the signing key</sem-step>
    <sem-step role="listitem" status="current">Deploy the new issuer</sem-step>
    <sem-step role="listitem" status="blocked">Retire the old key: waiting on CI</sem-step>
  </sem-procedure>

  <sem-facts view-as="flashcards" id="rotation-facts">
    <sem-fact id="f-reuse">
      <statement>What happens when a refresh token is reused?</statement>
      <conclusion>The whole session is revoked.</conclusion>
    </sem-fact>
  </sem-facts>

  <sem-code id="c-rotate" lang="ts" filename="src/rotate.ts" mark="2">
<pre><code>export function rotate(pair: Pair): Pair {
  retire(pair.refresh);
  return mint();
}</code></pre>
  </sem-code>
</sem-enhanced-document>
```

## Worked example 2: an `npl-*` prompt page

```html
<sem-enhanced-document>
  <npl-declaration version="0.6">Rules for the release-notes agent.</npl-declaration>

  <npl-intent id="release-notes" kind="task">
    <npl-intent-overview>Turn merged PR titles into user-facing release notes.</npl-intent-overview>
    <npl-intent-scope>User-visible changes only; skip CI and chore commits.</npl-intent-scope>
    <npl-intent-outcomes><ul><li>One bullet per change, past tense</li></ul></npl-intent-outcomes>
    <npl-intent-assumptions>
      <npl-intent-assumption confidence="high">PR titles follow conventional commits.</npl-intent-assumption>
    </npl-intent-assumptions>
  </npl-intent>

  <npl-directive glyph="🔮" kind="directive" qualifier="style">
    be terse | readers skim release notes
  </npl-directive>

  <npl-section type="format">
    <p>Output: a Markdown list grouped under <code>Added</code>, <code>Changed</code>, <code>Fixed</code>.</p>
  </npl-section>
</sem-enhanced-document>
```

After writing, check the result with `semtext outline <file>`. Every block you gave an id should appear in the outline.
