# Schema — `sem-variant` (v0.8 projection)

Contract for one variant alternative / one guarded subtree (spec/
conventions §8). Changes here precede spec changes precede code.

## Two forms

**Inside `sem-alternatives`** (the common form): `is` carries the guard;
the dimension comes from the block's `for` — a child `for` is ignored.

**Standalone** (subtree guard, no wrapper block): BOTH attributes are
required. Match ⇒ the element stays, UNWRAPPED (the `sem-variant`
wrapper mints nothing); no match ⇒ the subtree drops, and the projector
reports a warning (`projection-no-match` under `--ctx`).

```html
<article sem-dims='[{"name":"os-version","type":"loose"}]'>
  <sem-variant for="os-version" is=">=15">
    Window tiling is built in.
  </sem-variant>
</article>
```

## The `is` expression

Parsed with the dimension's DECLARED type (`enum` literal, `semver`
npm-style, `loose` numeric prefix) by the ONE grammar in
src/project-core.js: comparators `>= <= > < == !=`, space = AND,
comma = OR, `*`/`x` wildcards (semver), trailing `.*` (loose), bare `*`
= any. A malformed expression or an undeclared dimension is a
PROJECTION ERROR (the document keeps its authored shape; the validator
reports `projection-malformed-range` / `projection-undeclared-dimension`
even without a ctx — these are authoring bugs, not context outcomes).

## Attribute guard form (any element)

The element-form guard for content that must keep its own tag:

```html
<p sem-for="os" sem-is="windows">Back up with File History.</p>
```

- Both attributes or neither (`sem-for` alone = `projection-guard`
  warning).
- Match ⇒ the element stays EXACTLY as authored — `sem-for`/`sem-is`
  are NOT stripped (a second projection of the copy with a different
  ctx re-evaluates them; consumers that must not see them may strip,
  the spec default keeps).
- No match ⇒ the element drops (warning).

The `data-` spelling (`data-sem-for`/`data-sem-is`) is equivalent, per
the conventions dual-spelling rule; writing both spellings on one
element is an authoring error like everywhere else.

## Not `audience`

`sem-audiences` visibility is DISPLAY-ONLY (fallback CSS, never
extraction). A variant guard CHANGES THE CONTENT: the no-match subtree
is absent from the projected copy and from its extraction.
