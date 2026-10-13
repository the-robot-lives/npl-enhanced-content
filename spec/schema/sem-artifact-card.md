# Schema — `sem-artifact-card`

Agent-kit upsell stub (plan §2, artifacts row): typed artifact rendering
over a version list, with a timeline slider that scrubs through versions,
a Copy button (current content to the clipboard) and a Fork-revision
button (appends a local copy of the current version as a new version).
Interaction-only: every byte on screen comes from
`src/lit/fixtures/agent-kit/artifacts.json` — no fetch, no socket, no
storage. Contract per the module header of
`src/lit/sem-artifact-card.ts`; BDD source of truth for
`test/unit/sem-artifact-card.test.ts`. Changes here precede spec changes
precede code.

## Authoring form

```html
<sem-artifact-card type="markdown" active-version="v2"></sem-artifact-card>
```

- `type`: one of `markdown`, `json`, `diff`, `code` — the artifact
  renderer to use. Without attributes the first fixture artifact renders.
- `versions`: string (JSON list of `{id, label, createdAt, content}`),
  optional — the version list; defaults to the bundled fixture data.
- `active-version`: string, optional — initial version id.
- `language`: string, optional — language chip for the `code` type.
- `id`, `kind`, `tags` per the global attribute catalog.

## Rendered form

- Enhanced: Lit light-DOM card — version timeline slider, Copy and
  Fork-revision controls; markdown goes through a small escaped renderer
  (`renderMarkdown` in `src/lit/sem-artifact-card.ts`): content is
  HTML-escaped BEFORE any tags are added and the only tags the renderer
  emits are its own, so `<script>` and inline HTML in content render
  inert, as text.
- JS-off (PRD degradation rule): the authored children ARE the no-JS
  view — the active version's content with no controls. Inline
  `artifactFallbackHtml()` from the module to author it; on upgrade the
  interactive card replaces it. The same escape guarantee covers the
  fallback, which shares the renderers.

## Events

- `sem-artifact-fork`: bubbles + composed; `detail`: `{ version }` —
  fork/copy mutate local state only; this is the hook point the phase-2
  transport will replace with `POST /artifacts/:id/revisions`.
