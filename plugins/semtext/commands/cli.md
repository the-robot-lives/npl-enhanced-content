---
description: Use the semtext command line (outline, filter, format, view, expand, tui) to read, query, and normalise SemText documents.
argument-hint: "[what you want to do, and the file]"
---

Help with the `semtext` command line for: $ARGUMENTS

Pick the smallest command that does the job and show the exact invocation. Use only the commands and options listed here. If the user asks for one that is not listed, say it does not exist in the `semtext` CLI.

## Contract

- Every pipe command reads a document from a file, or from stdin when the file is `-` or omitted.
- Data goes to stdout only. Errors and "no matches" notes go to stderr. Nothing prompts.
- Exit codes: `0` ok · `1` usage or parse error · `2` no matches (grep-style).
- `-h` / `--help` prints usage. Unknown `--options` are a usage error (exit 1).
- Setup: run it from an `npl-enhanced-content` checkout after `npm run build` (it loads `dist/semtext-agent.js`), with the `happy-dom` package installed.

## Commands

| Command | Options | Output |
|---|---|---|
| `semtext outline <file\|->` | `--depth N` (positive number), `--json` | Heading/record tree: `- [id] type: summary`. Exit 2 if the document has no headings or records. |
| `semtext filter <file\|->` | Criteria (AND-combined): `--type T`, `--attr NAME[=VALUE]`, `--text S`, `--id ID`, `--kind K`, `--tag T`, `--audience A`, `--selector CSS`. Output: `--json` | Matching blocks as normalised XHTML, one per element, so the output pipes on. `--json` gives `[{id, idSource, type, record}]`. Exit 2 on no match. |
| `semtext format <file\|->` | `--text`, `--json` | The whole document, normalised XHTML. `--text` gives plain text. `--json` gives `{xhtml, text}`. |
| `semtext view <file\|->` | none | Plain text of the whole document (same as `format --text`). |
| `semtext expand <file\|-> <id>` | `--format text\|xhtml` (default `text`), `--json` | One block in full. `--json` gives `{id, format, content}`. Exit 2 if no block has that id. |
| `semtext tui <file>` | none | Interactive browser. Needs a real file (not stdin) and a TTY. Keys: arrows or `j`/`k` move · Enter expand/collapse · `/` search · `n` next match · `r` raw source · `q` quit. |

Note: in `filter`, `--text` takes a value (a case-insensitive substring match). In `format`, it is a flag that switches to plain-text output. `--type` accepts a record type or element name, such as `sem-fact` or `sem-facts`.

## Examples

```sh
semtext outline doc.html --depth 2
semtext filter doc.html --type sem-facts | semtext format - --text
semtext filter doc.html --attr variant=warning --json | jq '.[].id'
semtext filter doc.html --text "rotation"
semtext expand doc.html f-reuse --format xhtml
cat doc.html | semtext view -
semtext tui doc.html
```
