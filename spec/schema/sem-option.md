# Schema — `sem-option`

One answer candidate inside a `sem-question` (conventions.md §5 Tier 1;
§3 maps the `✅`/`✗` sugar to `sem-option`). Spec'd with the quiz
buildout; no Lit component implements it yet — this file is the BDD
source of truth for the buildout. Changes here precede spec changes
precede code.

## Authoring form

```html
<sem-option correct>Authorization</sem-option>
```

Class-form alias (conventions Appendix A): `.sem-option[correct]`.

- `correct`: boolean — marks the correct candidate. Canonical spelling is
  the attribute; a `✅` prefix is accepted sugar (conventions.md §3).
- `id`, `kind`, `tags` per the global attribute catalog.

## Rendered form

- Spec'd (Tier 1): renders as a selectable option of its `sem-question`;
  in machine view the correct flag is part of the assertable Q/A pair.
- JS-off: the option text reads as plain prose.
