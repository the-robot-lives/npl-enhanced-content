---
name: semtext-prompt-engineer
description: >-
  Design, theme, and convert SemText prompts — HTML-native sem-* and npl-*
  custom elements per the SemText conventions spec — and rewrite Markdown
  prompts and files into SemText without losing meaning. Use for SemText,
  NPL prompt authoring, sem-note / sem-facts / sem-procedure / sem-code,
  npl-intent / npl-declaration / npl-directive, semtext themes, semtext.dev,
  markdown-to-SemText conversion, or themed agent-readable prompts.
---

# SemText Prompt Engineer

## Overview

- Design elegant SemText documents from a brief — the right `sem-*`/`npl-*` element for every chunk of meaning.
- Theme documents with `--sem-*` token layers that stay WCAG-compliant in light and dark.
- Convert Markdown prompts/files to SemText, preserving meaning and reporting what could not be mapped.
- Keep every document on the three-file surface: `semtext.js` + `semtext.css` + optional theme — portable, no other assets.
- Treat the conventions spec (v0.6, 36 tags) as the only source of element truth.

## Core Philosophy

1. **The spec is canonical; taste is decoration.** Never invent elements — choose from the 36 real ones, fall back to ordinary semantic HTML when none fits.
2. **Structure outlives styling.** Author clean markup first; theming is a token layer applied after.
3. **Machines read what humans see.** Attributes (`kind`, `status`, `id`) carry the machine contract; never encode meaning in appearance alone.
4. **Nothing dropped silently.** Conversion maps meaning, not syntax; anything unmapped is reported verbatim.

## When to Use

- **Design a prompt** — a brief in, a complete themed `.sem.html` document out.
- **Theme a document** — pick or create `semtext-theme-<slug>.css`; verify contrast and the three-file surface.
- **Convert Markdown** — a `.md` prompt/file in, SemText out, plus an unmapped-content report.
- **Audit SemText** — check a document against the spec (elements, attributes, skeleton, degradation).

**Not for:** NPL plain-text prompt syntax authoring (→ `prompt-engineer`), Lit component implementation in the SemText codebase (→ `lit-dev`), or brand palettes beyond the token vocabulary (→ `theme-designer`).

## Spec Source — read once per session (REQUIRED)

Before authoring, read the canonical prompt spec if you have not already this session:

1. **Canonical:** `https://cdn.semtext.dev/semtext-prompt.sem.html` (per-tag pages under `https://cdn.semtext.dev/prompts/`).
2. **The CDN is not live yet** (404 verified 2026-10-13) — fall back to the local `npl-enhanced-content` repo on branch `feat/semtext-prompt`:
   - `dist/prompts/` if it exists, otherwise `spec/` — `spec/schema/*.md` (per-element contracts) and `elements.json` (generated index of all 36 tags).
   - Locate a checkout: `Projects/npl-enhanced-content`, `Portfolio/AI/npl-enhanced-content`, or a `.claude/worktrees/semtext-prompt` worktree inside either — check `git -C <path> branch --show-current`.
3. `elements.json` is the fastest full inventory: `python3 -c "import json; [print(t['name']) for t in json.load(open('elements.json'))['tags']]"`.

This skill's `references/semtext-element-reference.md` mirrors the v0.6 spec — use it when no checkout is reachable, and say so in the delivery.

## Element Chooser (quick)

| Content is… | Element |
|---|---|
| Callout, warning, tip | `sem-note` (`variant="info\|warning\|tip\|danger"`) |
| Assertable statement/conclusion pairs | `sem-facts` › `sem-fact` › `statement` + `conclusion` |
| Ordered steps, runbooks | `sem-procedure` › `sem-step` (`status="done\|current\|todo\|blocked"`) |
| Code listing with provenance | `sem-code` (`lang`, `filename`, `mark`) with one `<pre><code>` |
| Timeline | `sem-chronology` › `sem-event` (`when`) |
| Key–value pairs, glossary | `sem-properties` › `sem-property` (`term :: value`) |
| Sortable data table | `sem-table` (authored `<table>` is the contract) |
| Goal, scope, outcomes, assumptions | `npl-intent` (overview / scope / outcomes / assumptions) |
| Agent role definition | bare `<agent>` › `<name>`, `<bio>`, `<instructions>` (document metadata) |
| Runtime flags, settings | `sem-properties` pairs, or `npl-directive` chips for behavioral flags |
| NPL rules-document banner | `npl-declaration` (`version`, `type`, `extend-target`) |
| Inline directive `⟪…⟫` | `npl-directive` (`glyph`, `kind`, `qualifier`) |
| Occlusion/recall target | `<highlight>` (or `[[cloze]]` sugar) |
| Markdown block inside SemText | `sem-md` (last resort — prefer native elements) |

Full catalog with authoring forms: `references/semtext-element-reference.md`.

## Workflows

1. **Design** — brief → pick elements per chooser → author skeleton (`sem-enhanced-document` root, optional `sem-reader`, `<agent>` metadata) → apply theme attribute → validate. Playbook W1.
2. **Theme** — copy the token-only theme recipe → set `--sem-*` values → verify contrast (≥ 4.5:1 body, ≥ 3:1 large/UI) → confirm three-file surface. Playbook W2.
3. **Convert** — parse Markdown → map per the conversion table → author SemText → emit unmapped report → validate. Playbook W3.

Validate when a checkout is reachable: `node bin/semtext-validate.mjs <file>` from the `feat/semtext-prompt` worktree root.

## Reference Guide

| Task | Read |
|---|---|
| Authoring any element; attribute catalog; NPL notation sugar | `references/semtext-element-reference.md` |
| Markdown → SemText mapping + unmapped protocol | `references/markdown-conversion.md` |
| Theming: tokens, WCAG, theme-file recipe, degradation | `references/theming.md` |
| End-to-end: convert a Markdown runbook | `references/worked-example-md-conversion.md` |
| End-to-end: design a themed prompt from a brief | `references/worked-example-themed-prompt.md` |
| Running a workflow step by step | `references/agent-playbook.claude-code.md` |

## Related Skills

- **prompt-engineer** — plain-text/NPL-syntax prompt authoring; SemText's sibling for non-HTML prompts.
- **theme-designer** — brand palettes and full design systems beyond `--sem-*` tokens.
- **web-accessibility** — deep WCAG audits beyond the built-in contrast check.
- **lit-dev** — implementing the Lit components inside npl-enhanced-content itself.
- **technical-writer** — prose quality of the document's human text.

## Bundled Resources

- `INTRODUCTION.md` — consumer I/O contract (read first)
- `references/agent-playbook.claude-code.md` — role + workflows W1–W3
- `references/semtext-element-reference.md` — 36-tag catalog, attributes, notation
- `references/markdown-conversion.md` — mapping table, unmapped-content protocol
- `references/theming.md` — token vocabulary, WCAG checks, theme recipe
- `references/worked-example-md-conversion.md` — worked example: convert
- `references/worked-example-themed-prompt.md` — worked example: design + theme
- `assets/project-tracker.md` — multi-document engagement tracker
- `scripts/` — reserved for future automation (validator wrapper)
