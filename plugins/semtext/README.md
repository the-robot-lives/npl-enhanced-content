# semtext (Claude Code plugin)

Helps Claude understand, write, and query SemText documents.

| Component | Path | Invoke |
|---|---|---|
| Skill `semtext-prompt-engineer` | `skills/semtext-prompt-engineer/` | Loads automatically on SemText tasks |
| Prompt: understanding SemText | `commands/understand.md` | `/semtext:understand [file or question]` |
| Prompt: writing SemText | `commands/write.md` | `/semtext:write [topic, file, or Markdown]` |
| Prompt: the `semtext` CLI | `commands/cli.md` | `/semtext:cli [task and file]` |

The skill is a copy of `skills/content-services/semtext-prompt-engineer` from the `skills` repo, taken from `main` at `0d67b43`. Do not edit it here; change it upstream and copy it again.

## Install

Load the plugin for one session:

```sh
claude --plugin-dir /Users/keithbrings/Work/Space/Noizu/Projects/npl-enhanced-content/plugins/semtext
```

After editing files, run `/reload-plugins`. Before sharing a change, validate:

```sh
claude plugin validate /Users/keithbrings/Work/Space/Noizu/Projects/npl-enhanced-content/plugins/semtext --strict
```

The manifest pins `version` to `0.1.0`. Bump it with every release, or installed copies will not update. A push to `main` packages this folder into an installable zip and publishes it as a GitHub release tagged `v<version>` (`.github/workflows/plugin-release.yml`); the release is skipped when that tag already exists, so a push without a version bump publishes nothing.

## Use

- `/semtext:understand` covers what a SemText document is, the `sem-*` and `npl-*` families, and the `semtext.js` + `semtext.css` + optional theme surface.
- `/semtext:write release runbook for token rotation` drafts a page under `<sem-enhanced-document>`.
- `/semtext:cli list every blocked step in ops.html` returns the matching `semtext filter` invocation.

The CLI prompt assumes the `semtext` binary from `npl-enhanced-content` (`bin/semtext.mjs`). Build it first with `npm run build`, and install `happy-dom`. The CLI commands are `outline`, `filter`, `format`, `view`, `expand`, and `tui`.

## Sources checked

- Commands and options: `npl-enhanced-content` `origin/develop` (`7422f58`), `bin/semtext.mjs` and `test/unit/pipe-cli.test.mjs`.
- Elements: the same commit's `elements.json` (spec 0.6, 49 tags), generated from `spec/schema/`.
