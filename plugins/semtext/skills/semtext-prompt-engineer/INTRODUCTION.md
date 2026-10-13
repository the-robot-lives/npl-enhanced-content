---
skill: semtext-prompt-engineer
version: "1.0"
compatible_with:
  - claude-code
  - claude-teams
  - codex
  - grok
last_updated: 2026-10-13
---

# SemText Prompt Engineer — Introduction

Designs, themes, and converts SemText documents: HTML-native prompts built from
`sem-*` and `npl-*` custom elements (conventions spec v0.6, 36 tags). For agents
and engineers who need an elegant, themed, machine-readable prompt or document —
authored fresh from a brief, restyled with a theme, or converted from existing
Markdown without losing meaning.

## Input Contract

```yaml
inputs:
  arguments:
    - name: mode
      type: choice
      required: true
      description: "design | theme | convert — what to do"
      example: "convert"
    - name: source
      type: file-path | freeform
      required: true
      description: "A Markdown file/path to convert, or a brief describing the prompt"
      example: "prompts/review-checklist.md"
    - name: theme
      type: string
      required: false
      description: "Theme slug to apply or create (semtext-theme-<slug>.css)"
      example: "nocturne-console"

  file_conventions:
    - pattern: "*.md"
      format: markdown
      description: "Markdown prompt or document to convert (mode: convert)"
      schema: "CommonMark; GFM tables and GitHub admonitions recognized"
      example: |
        # Deploy Runbook
        ## Steps
        1. Port-forward MinIO
        2. Run migrations
        > **Warning** Never rotate tokens mid-session.

    - pattern: "semtext-theme-*.css"
      format: css
      description: "Existing theme to apply or use as the base for a new one (mode: theme)"
      schema: "Token-only layer — see references/theming.md"
      example: |
        [data-sem-theme="my-theme"] {
          color-scheme: light;
          --sem-bg: #fafafa; --sem-fg: #1e293b; /* … */
        }

  context_expectations:
    - "npl-enhanced-content checkout on feat/semtext-prompt for the offline spec
       (CDN not live yet) — see SKILL.md § Spec Source"
```

## Output Contract

```yaml
outputs:
  artifacts:
    - name: "SemText document"
      path: "<requested path>.sem.html (caller's choice; convention: alongside the source)"
      format: html
      description: "Complete SemText document: skeleton + sem-enhanced-document root + themed markup"
      example: |
        <!doctype html>
        <html lang="en" data-sem-theme="minimal-tech-light">
        <body>
        <sem-enhanced-document>
          <sem-procedure kind="runbook" role="list">
            <sem-step role="listitem" status="todo">Port-forward MinIO</sem-step>

    - name: "Theme file (mode: theme)"
      path: "semtext-theme-<slug>.css"
      format: css
      description: "Token-only theme layer; structural rules stay in _vocabulary.css"
      example: |
        [data-sem-theme="my-theme"][data-color-mode="dark"] {
          color-scheme: dark; --sem-bg: #0f172a; /* … */
        }

    - name: "Unmapped-content report (mode: convert)"
      path: "delivery message, or a .unmapped.md sidecar"
      format: markdown
      description: "Every source chunk that could not be mapped, verbatim, with reason — never silently dropped"

  side_effects:
    - "None — all output is file-based; the skill never pushes or deploys"

  handoff:
    - skill: theme-designer
      artifact: "Theme file"
      description: "For brand-level palettes beyond the --sem-* token vocabulary"
    - skill: web-accessibility
      artifact: "Themed document"
      description: "Deep WCAG audit beyond the built-in contrast check"
```

## Conventions

```yaml
conventions:
  naming:
    - "Documents: kebab-case .sem.html (e.g. review-checklist.sem.html)"
    - "Themes: semtext-theme-<slug>.css, slug kebab-case"
  structure:
    - "Every document: <!doctype html> → html[data-sem-theme] → sem-enhanced-document root"
    - "Three-file surface only: semtext.js + semtext.css + optional theme — no other assets"
    - "Attributes bare on custom elements (kind, status, id); data-* on standard HTML"
  anti_patterns:
    - "NEVER invent sem-*/npl-* tags not in the canonical element set (36 tags, v0.6)"
    - "Never drop unmappable Markdown silently — report it"
    - "Never add scripts, fonts, or runtime fetches to a portable document"
    - "Never write both bare and data-* spellings of one attribute on one element"
  prerequisites:
    - "Mode convert: a readable Markdown source"
    - "Mode design/theme: a brief or existing document; theme work needs the token vocabulary"
```

## Reading Order

| Priority | File | When to Read |
|----------|------|-------------|
| 1 (always) | `INTRODUCTION.md` | Before any interaction (you're reading it now) |
| 2 (before executing) | `SKILL.md` | Workflow details, spec-source resolution, element chooser |
| 3 (during execution) | `references/agent-playbook.claude-code.md` | Running a specific workflow |
| 4 (as needed) | `references/semtext-element-reference.md` | Authoring any element — full catalog + attribute catalog |
| 4 (as needed) | `references/markdown-conversion.md` | Mode: convert — mapping table + unmapped protocol |
| 4 (as needed) | `references/theming.md` | Mode: theme — tokens, WCAG, theme-file recipe |

## Quick Examples

### Design from a brief
`/semtext-prompt-engineer design` with: "A code-review prompt: facts about the
service, review steps, warning about PII, agent role definition."

### Convert a file
`/semtext-prompt-engineer convert docs/onboarding.md` → `docs/onboarding.sem.html` + unmapped report.