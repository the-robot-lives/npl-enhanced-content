# Schema — `sem-quota-meter`

A rolling usage window readout, e.g. a provider's 5-hour cap
(`src/lit/sem-quota-meter.ts`). Pure display: the page passes numbers in
via attributes; the element never reads or stores credentials and fetches
nothing. Light DOM per PRD §4 rule 5 — the meter chrome is plain
`.sem-*` spans the themes style; the host carries `role="meter"` + the
ARIA value triple. BDD source of truth for
`test/unit/quota-meter.test.ts`. Changes here precede spec changes
precede code.

## Authoring form

```html
<sem-quota-meter used="107" limit="120" label="z.ai" resets-at="2026-10-13T18:00:00Z"></sem-quota-meter>
```

- `used`: number — units consumed; clamped into [0, `limit`]. Default `0`.
- `limit`: number — the window size; a missing or non-positive `limit` is
  the "no limit set" state — the text reads as such and no bar is
  rendered.
- `label`: string — what the meter names. Default `quota`.
- `resets-at`: string (ISO 8601 timestamp), default none — adds a
  relative "resets in 2h 14m" line refreshed once a minute; the interval
  is cleared on disconnect (and when the attribute is removed), so a
  detached meter never keeps a timer alive.
- `id`, `kind`, `tags` per the global attribute catalog.

## Rendered form

- Enhanced: label, bar (`.sem-quota-meter-track` / `.sem-quota-meter-fill`
  / `.sem-quota-meter-box`), value text and reset line
  (`.sem-quota-meter-reset`). Colour is a data-level on the host — ok,
  warn at 75%, hot at 90% — and the vocabulary paints it from
  `--sem-quota-meter-ok` / `-warn` / `-hot`, each falling back to a theme
  token, so themes override without touching the component.
- JS-off: the authored children read as plain prose; nothing is generated.
