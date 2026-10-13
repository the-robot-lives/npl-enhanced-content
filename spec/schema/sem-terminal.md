# Schema — `sem-terminal`

The reusable terminal core: input, history, transcript, prompt and command
dispatch over a plugin system (`src/terminal/PLUGINS.md`). Knows nothing
about SemText — commands come from plugins, mounted programmatically
(`el.core.mountPlugin(manifest)`) or declaratively via the `plugins`
attribute. Scripted playback makes the terminal demo itself on open.
Contract per the module header of `src/terminal/sem-terminal.ts`; BDD
source of truth for `test/unit/terminal-core.test.ts`,
`test/unit/terminal-vfs.test.ts`, `test/unit/shell-posix.test.ts` and
`test/unit/terminal-demo-plugin.test.ts`. Changes here precede spec
changes precede code.

## Authoring form

```html
<sem-terminal plugins="https://cdn.example.com/posix.json#sha256-0123…">
  boot: ready
</sem-terminal>
```

- `plugins`: string, default none — space-separated manifest URLs; each
  loads independently and one failing prints a stderr line and lands in
  `core.loadErrors` without touching the others. An integrity hash rides
  each URL as a fragment (`…manifest.json#sha256-<hex>`); a URL without
  one is refused BEFORE any network request. Without the attribute the
  core ships only its plugin-free `help`/`clear` commands.
- `script`: string (JSON array of playback steps), default none — typed
  keys, waits and notes that demo the terminal on open; Escape hands the
  terminal back to the user and a replay button restarts the script.
  `prefers-reduced-motion` runs the whole script instantly. (The
  `playback` property is the JS spelling of the same steps.)
- `id`, `kind`, `tags` per the global attribute catalog.

## Rendered form

- Enhanced: Lit `SemTerminal` — light DOM per PRD §4 rule 5;
  `themes/_vocabulary.css` styles the `.sem-shell-*` classes; transcript
  lines render through Lit text bindings only (auto-escaped) — ANSI color
  from commands like `bat`/`ls` becomes styled spans via `splitSgr()`;
  no HTML is ever built from command output or user input.
- JS-off: whatever is authored inside the element is the static
  transcript — a `role="log"` region of past lines with NO input element;
  the first connect replaces it (see `web/demo/shell.html`, whose build
  also emits a script-stripped `.nojs.html` proving the fallback).
