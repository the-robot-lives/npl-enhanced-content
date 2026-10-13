# Schema — `sem-shell`

The SemText demo terminal: `<sem-terminal>` configured with the bundled
plugins and nothing more (`src/shell/sem-shell.ts`). Mounts the two
JS-object manifests locally with no fetch — `posix-sh` (the POSIX-style
command set over the virtual file system: `ls`, `cat`, `bat`, `grep`,
pipes, redirects, `$?`, `export`/`alias`/`history`…) and `semtext-demo`
(the `/demo` documents and the `semtext`/`open` commands) — then
demonstrates the PLUGINS.md CDN rule by attempting a third plugin from an
absolute https URL with no integrity hash: the loader refuses it before
any network request, prints the refusal as a stderr line, and records it
on `core.loadErrors`. BDD source of truth for
`test/unit/sem-shell.test.ts`. Changes here precede spec changes precede
code.

## Authoring form

```html
<sem-shell aria-label="SemText shell" script='[{"type":"type","text":"help"}]'></sem-shell>
```

- Inherits the full `sem-terminal` contract — `plugins` and `script` —
  and adds no attributes of its own (`src/shell/sem-shell.ts` extends
  `SemTerminal`).
- `aria-label`: the component sets `aria-label="SemText shell"` on
  connect; author the attribute to override it.
- `id`, `kind`, `tags` per the global attribute catalog.

## Rendered form

- Enhanced: exactly `sem-terminal`'s rendered form (light DOM,
  `.sem-shell-*` classes) plus the mounted-plugin boot lines in the
  transcript.
- JS-off: the authored children are the static transcript —
  `sem-terminal`'s zero-JS contract applies unchanged.
