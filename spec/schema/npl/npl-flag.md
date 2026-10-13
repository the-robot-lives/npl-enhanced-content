# Schema — `npl-flag`

One tunable flag row: a name, a value, and click-to-apply.

The value renders verbatim and is checked only when the name implies a numeric range - `freq` in the name means 0..1, `factor` means -10..10, `threshold` means any number. An out-of-range or non-numeric value is not an error: the flag renders with a warning class. Clicking toggles `data-applied` and fires `npl-flags-change`. Usable standalone or inside `npl-flags`.

Contract per conventions.md v0.6 and the namespace recipe in
`src/lit/npl/index.ts`. Child of `npl-flags` (`npl-flags.md`); usable
standalone. Mirrors the sem-* prose contracts in `spec/schema/*.md`:
prose is normative — changes here precede spec changes precede code, and
this file is the BDD source of truth for `test/unit/npl-flag.test.ts`.

## Authoring form

```html
<npl-flag name="calm_factor" value="0.5"></npl-flag>

<!-- variants -->
<npl-flag name="curiosity_freq" value="0.8"></npl-flag>
<npl-flag name="focus_threshold" value="abc"></npl-flag>
```

Class-form alias (conventions Appendix A, npl namespace):
`.npl-flag[data-name]` — same dual-form contract as the sem-* tier,
`data-name` / `data-value` win when both spellings are present.

- `name`: `<string>` — no default. Flag identifier; its wording implies
  the numeric range checked on `value` (below).
- `value`: `<string>` — no default. Rendered verbatim; validated only
  when the name implies a numeric range. Name-implied ranges
  (case-insensitive substring of the name):
  - `freq` → `[0.0, 1.0]` — frequency flags
  - `factor` → `[-10, 10]` — hormone factors
  - `threshold` → numeric, unbounded

  Any other name (pump switches, meta, …) is free-form — never validated.
  An out-of-range or non-numeric value is NOT an error: the flag renders
  with the `npl-flag-invalid` warning class on its value span.
- `id`, `kind`, `tags` per the global attribute catalog — no bullet needed.

## Rendered form

- Enhanced: `<npl-flag>` itself (Lit `NplFlag` — light DOM, no shadow
  root; content stays searchable/copyable; generated chrome uses the
  `.npl-flag-name` / `.npl-flag-value` classes; `.npl-flag-invalid` marks
  an out-of-range value; `npl-flag[data-applied]` marks a clicked-applied
  flag, with `.npl-flag-applied` on its value span).
- JS-off: the block box from the npl section of `themes/_vocabulary.css`
  (`npl-flag, .npl-flag { display: block; }`). Nothing hidden, nothing
  generated — authored text reads as plain prose.

## Events

- `npl-flags-change`: bubbles + composed; `detail`:
  `{ name: string, value: string, applied: boolean }`. Dispatched by the
  flag itself when clicked, after toggling `data-applied` on it; a host
  app listens on the `npl-flags` container or anywhere upstream.
