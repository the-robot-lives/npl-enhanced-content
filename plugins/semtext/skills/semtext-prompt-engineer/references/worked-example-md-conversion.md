# Worked Example — Convert a Markdown Runbook to SemText

Workflow W3, end to end. Real inputs and outputs; the output validates clean
with `bin/semtext-validate.mjs` (0 errors, 0 warnings).

## Source — `release-checklist.md`

```markdown
---
title: Release Checklist
---

# Release Checklist

You are the release captain. Merge the release branch, watch CI, and cut the tag.

## Facts

- CI builds sha-tagged images on main.
- ArgoCD auto-syncs from the chart repo main branch.

## Steps

1. Merge develop into stage.
2. Watch the release workflow until the image publishes.
3. Confirm the pod image after ArgoCD sync.

> **Warning** Never force-push the release branch while CI is running.

## Rollback

If the deploy regresses, revert the chart-tag bump commit and re-run the sync.
```

## Decisions

| Chunk | Mapping | Why |
|---|---|---|
| Front matter `title` | `<head><title>` + `<h1 data-kind="title">` | mapping table row 1 |
| "You are the release captain…" | `<agent>` › `<instructions>` (+ `<name>`, `<bio>` derived) | standing role text is document metadata |
| `## Facts` bullets | `sem-facts` › 2 × `sem-fact` | assertions ⇒ facts; conclusions derived from the assertions, wording of statements kept verbatim |
| `## Steps` numbered list | `sem-procedure` › 3 × `sem-step status="todo"` | order is meaning; DOM order = execution order, no authored numbers |
| `> **Warning**` | `sem-note variant="warning"` + `role="note"` | admonition ⇒ note; JS-off readers see the role |
| `## Rollback` + paragraph | `h2 data-kind="section"` + plain `<p>` | no fitting element beats an invented one |

Unmapped report: **none** — every chunk mapped.

## Output — `release-checklist.sem.html`

```html
<!doctype html>
<html lang="en" data-sem-theme="minimal-tech-light">
<head>
  <meta charset="utf-8">
  <title>Release Checklist</title>
  <link rel="stylesheet" href="semtext/semtext.css">
  <link rel="stylesheet" href="semtext/themes/semtext-theme-minimal-tech-light.css">
  <script defer src="semtext/semtext.js"></script>
</head>
<body>
<sem-enhanced-document>

  <agent>
    <name>Release Captain</name>
    <bio>Runs the release checklist for chart-tag releases.</bio>
    <instructions>Merge the release branch, watch CI, and cut the tag.</instructions>
  </agent>

  <h1 data-kind="title">Release Checklist</h1>

  <sem-facts id="release-facts">
    <sem-fact id="f-ci" kind="concept">
      <statement>CI builds sha-tagged images on main.</statement>
      <conclusion>The image tag to deploy is the merge commit's sha.</conclusion>
    </sem-fact>
    <sem-fact id="f-argocd" kind="concept">
      <statement>ArgoCD auto-syncs from the chart repo main branch.</statement>
      <conclusion>A chart-tag bump on main deploys without a manual sync.</conclusion>
    </sem-fact>
  </sem-facts>

  <sem-procedure kind="runbook" role="list">
    <sem-step role="listitem" status="todo">Merge develop into stage.</sem-step>
    <sem-step role="listitem" status="todo">Watch the release workflow until the image publishes.</sem-step>
    <sem-step role="listitem" status="todo">Confirm the pod image after ArgoCD sync.</sem-step>
  </sem-procedure>

  <sem-note variant="warning" id="n-force-push" role="note">Never force-push the release branch while CI is running.</sem-note>

  <h2 data-kind="section">Rollback</h2>
  <p>If the deploy regresses, revert the chart-tag bump commit and re-run the sync.</p>

</sem-enhanced-document>
</body>
</html>
```

## Verification

```
$ node bin/semtext-validate.mjs release-checklist.sem.html
1 file checked, 0 errors, 0 warnings
```

Checks a reviewer would repeat: all tags in the v0.6 catalog; ids unique
(`release-facts`, `f-ci`, `f-argocd`, `n-force-push`); bare attributes on custom
elements only; three-file surface intact; theme slug matches a shipped theme.
