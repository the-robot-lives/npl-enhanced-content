# Schema — `sem-provider-picker`

Radio group for choosing an AI provider (`src/lit/sem-provider-picker.ts`).
Pure presentation + selection state: ids and labels only — no keys, no base
URLs, no secret names; the caller maps a provider id onto whatever its
plumbing needs. The provider list is one place to edit (`PROVIDERS` in the
module): `zai`, `zai-alt`, `dashscope`, `anthropic`, `deepseek`,
`qwen-flash`, `groq`. App chrome, not spec markup — the vocabulary sheet
carries no rules for this element; pages style the `.sem-*` classes with
ordinary theme CSS. BDD source of truth for
`test/unit/provider-picker.test.ts`. Changes here precede spec changes
precede code.

## Authoring form

```html
<sem-provider-picker value="zai"></sem-provider-picker>
```

- `value`: string — the selected provider id; reflects. Default `zai`.
- `id`, `kind`, `tags` per the global attribute catalog.

## Rendered form

- Enhanced: Lit light-DOM radio group per PRD §4 rule 5 — one radio input
  per provider (`.sem-provider-option`), labels and notes; radios share a
  group only within one picker instance; roving-tabindex arrow-key
  navigation.
- JS-off: nothing interactive is authored for this element — it renders
  empty until upgraded.
