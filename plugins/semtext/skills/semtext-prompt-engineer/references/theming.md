# Theming SemText Documents

Companion to playbook workflow W2. Themes are **token layers**; the structural
vocabulary (`themes/_vocabulary.css` in npl-enhanced-content) owns every
selector that boxes and decorates elements. A theme never draws.

## Token vocabulary (`--sem-*`)

| Token | Paints |
|---|---|
| `--sem-bg` | page background |
| `--sem-surface` | cards, notes, tables, code blocks |
| `--sem-fg` | primary text |
| `--sem-muted` | secondary text, labels |
| `--sem-border` | hairlines, boxes |
| `--sem-accent` / `--sem-accent-fg` | accent fills / text on them |
| `--sem-note-info` / `-tip` / `-warning` / `-danger` | `sem-note` variant accents |
| `--sem-correct` / `--sem-wrong` | quiz verdicts |
| `--sem-occluded` | hidden `<highlight>` wash |
| `--sem-margin-width` / `--sem-margin-offset` | margin-note geometry (rarely themed) |

Layout tokens (`--sem-reader-offset`, …) exist in the vocabulary; a color theme
leaves them alone.

## Theme-file recipe

A theme is a copy of the reference theme with new values — nothing else. Ship
shape (from `themes/minimal-tech-light.css`):

```css
/* SemText — theme: <slug>
   Token layer only. Structural rules live in themes/_vocabulary.css. */

[data-sem-theme="<slug>"] {
  color-scheme: light;
  --sem-bg: #fafafa; --sem-surface: #ffffff; --sem-fg: #1e293b;
  --sem-muted: #64748b; --sem-border: #e2e8f0; --sem-accent: #2563eb;
  --sem-accent-fg: #ffffff;
  --sem-note-info: #2563eb; --sem-note-tip: #059669;
  --sem-note-warning: #d97706; --sem-note-danger: #dc2626;
  --sem-correct: #059669; --sem-wrong: #dc2626; --sem-occluded: #94a3b8;
}
[data-sem-theme="<slug>"][data-color-mode="dark"] { color-scheme: dark; /* dark values */ }
@media (prefers-color-scheme: dark) {
  [data-sem-theme="<slug>"]:not([data-color-mode="light"]) { /* same dark values */ }
}
```

Rules:

1. **Only three selector forms**: the `[data-sem-theme="<slug>"]` block, its
   `[data-color-mode="dark"]` block, and the `prefers-color-scheme` media block.
   The media block must yield to an explicit `data-color-mode="light"` (hence
   the `:not()`).
2. Dark and media blocks carry **identical values** — copy, don't vary.
3. Filename: `semtext-theme-<slug>.css`; activate with
   `<html data-sem-theme="<slug>">`.
4. Shipped slugs to reuse rather than reinvent: `minimal-tech-light` (default),
   `nocturne-console`, `organic-warm`, `editorial-settings`.

## WCAG contrast verification (REQUIRED for new/changed themes)

Compute relative luminance, then the ratio — never eyeball:

```
L = 0.2126 R' + 0.7152 G' + 0.0722 B'    (each channel c: c/12.92 if c ≤ 0.04045 else ((c+0.055)/1.055)^2.4)
ratio = (L_lighter + 0.05) / (L_darker + 0.05)
```

Required minimums (pairs to check per mode):

| Pair | Minimum |
|---|---|
| `--sem-fg` on `--sem-bg`, on `--sem-surface` | 4.5:1 (body text) |
| `--sem-muted` on `--sem-bg`, on `--sem-surface` | 4.5:1 when used for body-size text |
| `--sem-accent-fg` on `--sem-accent` | 4.5:1 |
| `--sem-note-*` accents used as text on `--sem-surface` | 4.5:1 body / 3:1 large-text-or-UI |
| `--sem-border` against `--sem-surface` | 3:1 when it is the only boundary of an interactive control |

A one-shot check with Python or a browser console is part of W2 step 3; record
the computed ratios in the delivery message (light and dark, all pairs).

## The three-file surface

A portable SemText page needs exactly:

1. `semtext.css` — the base vocabulary (structure, zero-JS boxes)
2. `semtext/themes/semtext-theme-<slug>.css` — the one theme
3. `semtext.js` — the one script, `defer`

Hard rules (conventions §7): no ES-module scripts, no runtime fetches, no
external fonts. Distribution forms: folder (`doc.html` + relative `semtext/`),
single-file (all inlined), or MHTML. Theming must never break single-file
inlining — keep the theme pure tokens.

## Failure modes

| Symptom | Cause | Fix |
|---|---|---|
| Element renders unstyled/inline | Theme selected but base `semtext.css` missing | Restore the three-file surface |
| Dark mode ignores OS setting | Media block missing the `:not([data-color-mode="light"])` guard | Copy the reference theme's media block exactly |
| Custom selector in a theme "works" | Theme drawing structure | Move the rule to a vocabulary fork — themes stay token-only |
| Muted text unreadable in dark mode | `--sem-muted` reused from light values | Re-check every pair per mode; contrast is per-mode |
