# Schema — `sem-review-canvas`

Agent-kit upsell stub (plan §2, reviews row): a fixture screenshot with
pixel-anchored comment pins, a click-to-comment draft flow, and a
three-state verdict control (approve / request changes / comment).
Interaction-only: every byte on screen comes from
`src/lit/fixtures/agent-kit/reviews.js` — no fetch, no socket, no storage.
Contract per the module header of `src/lit/sem-review-canvas.ts`; BDD
source of truth for `test/unit/sem-review-canvas.test.ts`. Changes here
precede spec changes precede code.

## Authoring form

```html
<sem-review-canvas comments='[{"id":"c1","body":"Tighten this","x":40,"y":120}]'></sem-review-canvas>
```

- `comments`: string (JSON array of review comments), optional — pins and
  threads; defaults to the bundled fixture data.
- `id`, `kind`, `tags` per the global attribute catalog.

## Rendered form

- Enhanced: fixture screenshot, inert pins replaced by real buttons with
  labels (`aria-expanded` when their thread is open), the verdict control
  as a native radio group, the verdict label `aria-live` so a radio
  change is announced.
- JS-off (PRD degradation rule): the authored children ARE the no-JS
  view — screenshot, inert pins, and the comments listed beside it.
  Inline `reviewFallbackHtml()` from the fixture module to author it; on
  upgrade this render replaces the fallback with the interactive canvas,
  and an empty element upgrades to the fixture canvas directly.

## Events

- `sem-review-complete`: bubbles + composed; `detail`:
  `{ verdict, comments }` — fires when the verdict changes; the hook
  point the phase-2 transport will replace with
  `POST /reviews/:id/complete`.
