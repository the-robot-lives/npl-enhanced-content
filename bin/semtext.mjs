#!/usr/bin/env node
/**
 * semtext — user-facing CLI: pipes first, terminal browser second.
 *
 * Every pipe command reads a document from a file or stdin (`-`), writes
 * data to stdout ONLY, and never prompts. Errors and "no matches" notes
 * go to stderr. This is the grep-style contract (0 ok · 1 usage/parse
 * error · 2 no matches) and is deliberately different from
 * bin/semtext-agent.mjs, whose agent contract is 0 ok · 1 domain error ·
 * 2 usage error — that CLI predates this one and its `--json` shapes are
 * depended on.
 *
 * Commands:
 *   outline  <file|->  [--depth N] [--json]    heading tree
 *   filter   <file|->  [criteria] [--field F] [--json]
 *                                              matching blocks, normalised
 *   search   <file|-> <query> [--regex] [--attrs] [--context N] [--json]
 *   cards    <file|->  [--json]                facts as question/answer cards
 *   format   <file|->  [--text|--json]         normalised document
 *   view     <file|->                          plain text of the whole document
 *   expand   <file|-> <id> [--format t|x] [--json]
 *   validate <file|glob>... [--json] [--max-warnings N]
 *   tui      <file>                            interactive terminal browser
 *
 * Pipe examples:
 *   semtext filter --type sem-facts doc.html | semtext format --text
 *   semtext outline doc.html | head -20
 *   semtext filter --attr data-variant=warning doc.html --json | jq '.[].id'
 *   semtext filter --type fact --field id,conclusion doc.html | cut -f2
 */

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  createState,
  handleKey,
  parseKeys,
  renderScreen
} from '../src/agent/tui-state.js';
import { main as validateMain } from '../src/validate/cli.js';

const HELP = `semtext — browse, filter and format SemText documents

Usage: semtext <command> [args] [options]

Commands:
  outline  <file|->  [--depth N] [--json]  heading tree of the document
  filter   <file|->  [criteria] [--field F[,F]] [--json]
                                           matching blocks as normalised XHTML
  search   <file|-> <query> [--regex] [--attrs] [--context N] [--json]
                                           where a term occurs, with context
  cards    <file|->  [--json]              facts as question / answer cards
  format   <file|->  [--text|--json]       the document, normalised
  view     <file|->                        plain text of the whole document
  expand   <file|-> <id> [--format F] [--json]
                                           one block, in full (text|xhtml)
  validate <file|glob>... [--json] [--max-warnings N]
                                           check against the SemText schema
  tui      <file>                          interactive terminal browser

Filter criteria (AND-combined):
  --type T         record type (fact / sem-fact / sem-facts / ...)
  --attr N[=V]     attribute present, or equal to V
  --text S         case-insensitive substring of the record text
  --id ID --kind K --tag T --audience A --selector CSS
Filter output:
  (default)        normalised XHTML, pipeable into \`semtext format --text -\`
  --field F[,F]    one line per record, fields tab-separated: id, type,
                   text, kind, tags, audience or any record field
                   (statement, conclusion, value, ...); missing = empty
  --json           id/type/record array
Output:  --text rendered plain text (format/view) · --json machine-readable

TUI keys (also on screen; ? shows them all):
  ↑↓ / j k move · → ← expand / collapse · Enter open · v text · r raw
  / search · n next match · PgUp PgDn Home End · Esc back · q quit

Examples:
  semtext outline doc.html --depth 2
  semtext filter doc.html --type fact --field conclusion
  semtext search doc.html "device flow"
  semtext cards doc.html
  semtext validate "web/**/*.html"

Exit codes: 0 ok · 1 usage or parse error (validate: also schema errors)
            · 2 no matches
Errors go to stderr only; pipe commands write data to stdout only.`;

class UsageError extends Error {} // -> 1
class DomainError extends Error {} // -> 1
class NoMatches extends Error {} // -> 2

/* ------------------------------------------------------------------ *
 * Core loading (the built bundle is the single source of truth)
 * ------------------------------------------------------------------ */

function loadCore() {
  const dist = fileURLToPath(new URL('../dist/semtext-agent.js', import.meta.url));
  if (!existsSync(dist)) {
    // Exit 1, not 2: the contract reserves 2 for "no matches".
    throw new DomainError('dist/semtext-agent.js is missing — run `npm run build` first');
  }
  const src = readFileSync(dist, 'utf8');
  const factory = new Function(
    src + '\n;return typeof SemTextAgent !== "undefined" ? SemTextAgent : globalThis.SemTextAgent;'
  );
  return factory();
}

let Window = null;
async function ensureHappyDom() {
  if (Window) return;
  try {
    ({ Window } = await import('happy-dom'));
  } catch {
    throw new DomainError('semtext needs the "happy-dom" package — install it (npm i -D happy-dom)');
  }
}

function parseHtml(source) {
  const win = new Window({ settings: { disableCSSFileLoading: true } });
  return new win.DOMParser().parseFromString(source, 'text/html');
}

function readInput(path) {
  if (!path || path === '-') {
    // Reading an interactive terminal would block silently until EOF.
    if (process.stdin.isTTY) {
      throw new UsageError('no input — pass a file, or pipe a document and use "-"');
    }
    let data = '';
    try {
      data = readFileSync(0, 'utf8');
    } catch {
      data = '';
    }
    if (!data.trim()) throw new DomainError('empty input on stdin (pass a file, or pipe a document)');
    return data;
  }
  try {
    return readFileSync(path, 'utf8');
  } catch (e) {
    throw new DomainError(`${path}: cannot read — ${e.message}`);
  }
}

function documentRoot(source) {
  const doc = parseHtml(source);
  return (
    doc.querySelector('.sem-enhanced-document, sem-enhanced-document') ||
    doc.body ||
    doc.documentElement
  );
}

function emit(value, json) {
  if (json) {
    process.stdout.write(JSON.stringify(value) + '\n');
    return;
  }
  const s = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  // Text output always ends in a newline, so `wc -l`, `while read` and
  // `cat a b` see whole lines and the shell prompt starts on its own line.
  process.stdout.write(s.endsWith('\n') || s === '' ? s : s + '\n');
}

function outlineText(nodes, indent = '') {
  const lines = [];
  for (const n of nodes) {
    const meta = n.blocks > 1 ? ` (${n.blocks - 1} nested)` : '';
    lines.push(`${indent}- [${n.id}] ${n.type}: ${n.summary}${meta}`);
    lines.push(...outlineText(n.children, indent + '  '));
  }
  return lines;
}

/* ------------------------------------------------------------------ *
 * Arguments
 * ------------------------------------------------------------------ */

function parseArgs(argv) {
  const opts = { _: [] };
  // `--text` is filter's match criteria (takes a value) but format/view's
  // output flag (boolean) — decide from the command, i.e. the first
  // positional token.
  const command = argv.find((a) => !a.startsWith('-'));
  const textTakesValue = command === 'filter';
  const flagWith = new Set([
    '--depth', '--format', '--type', '--id', '--kind', '--tag', '--audience',
    '--attr', '--selector', '--label', '--field', '--context'
  ]);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--regex') opts.regex = true;
    else if (a === '--attrs') opts.attrs = true;
    else if (a === '--text') {
      if (textTakesValue) {
        const v = argv[++i];
        if (v === undefined) {
          throw new UsageError(
            '--text expects a value when filtering (plain-text output: pipe to `semtext format --text`)'
          );
        }
        opts.text = v;
      } else {
        opts.text = true;
      }
    }
    else if (flagWith.has(a)) {
      const v = argv[++i];
      if (v === undefined) throw new UsageError(`${a} expects a value`);
      opts[a.slice(2)] = v;
    } else if (a.startsWith('--') && a !== '--') {
      throw new UsageError(`unknown option "${a}"`);
    } else {
      opts._.push(a);
    }
  }
  return opts;
}

/* ------------------------------------------------------------------ *
 * Pipe commands
 * ------------------------------------------------------------------ */

function commandOutline(core, opts) {
  const [file] = opts._;
  const root = documentRoot(readInput(file));
  let depth = Infinity;
  if (opts.depth !== undefined) {
    depth = Number(opts.depth);
    if (!Number.isFinite(depth) || depth < 1) throw new UsageError('--depth expects a positive number');
  }
  const nodes = core.outline(root, depth);
  if (opts.json) return emit(nodes, true);
  if (!nodes.length) throw new NoMatches('no headings or records in document');
  emit(outlineText(nodes).join('\n'), false);
}

function commandFilter(core, opts) {
  const [file] = opts._;
  const root = documentRoot(readInput(file));
  let blocks;
  try {
    blocks = core.filterBlocks(root, {
      type: opts.type,
      id: opts.id,
      kind: opts.kind,
      tag: opts.tag,
      audience: opts.audience,
      attr: opts.attr,
      selector: opts.selector,
      text: opts.text
    });
  } catch (e) {
    throw new UsageError(e.message);
  }
  if (!blocks.length) throw new NoMatches('no records match the given criteria');
  if (opts.field !== undefined) {
    if (opts.json) throw new UsageError('--field and --json are alternatives — pick one');
    const names = String(opts.field).split(',').map((f) => f.trim()).filter(Boolean);
    if (!names.length) throw new UsageError('--field expects one or more comma-separated field names');
    emit(blocks.map((b) => names.map((n) => fieldValue(b, n)).join('\t')).join('\n'), false);
    return;
  }
  if (opts.json) {
    emit(blocks.map((b) => ({ id: b.id, idSource: b.idSource, type: b.type, record: b.record })), true);
    return;
  }
  if (opts.text) {
    emit(blocks.map((b) => core.renderRecordsAsText([b.record])).filter(Boolean).join('\n'), false);
    return;
  }
  // Default: normalised XHTML, one block per element — markup goes back
  // down the pipe so `| semtext format` keeps working.
  emit(blocks.map((b) => core.serialize(b.el)).join('\n'), false);
}

/**
 * One record field as a single TSV-safe cell: record fields first
 * (statement, conclusion, value, …), then the record's own keys (id, type,
 * text, kind, tags, audience). Arrays join with "; "; tabs and newlines
 * collapse to spaces so one record is always one line.
 */
function fieldValue(block, name) {
  const rec = block.record || {};
  let v;
  if (rec.fields && Object.prototype.hasOwnProperty.call(rec.fields, name)) v = rec.fields[name];
  else if (name === 'id') v = block.id;
  else if (name === 'type') v = block.type;
  else v = rec[name];
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) v = v.join('; ');
  else if (typeof v === 'object') v = JSON.stringify(v);
  return String(v).replace(/[\t\r\n]+/g, ' ').trim();
}

function commandSearch(core, opts) {
  const [file, query] = opts._;
  if (query === undefined || query === '') {
    throw new UsageError('search needs a query: semtext search <file|-> <query>');
  }
  let context;
  if (opts.context !== undefined) {
    context = Number(opts.context);
    if (!Number.isInteger(context) || context < 0) throw new UsageError('--context expects a whole number ≥ 0');
  }
  const root = documentRoot(readInput(file));
  let hits;
  try {
    hits = core.searchBlocks(root, query, { regex: opts.regex, attrs: opts.attrs, context });
  } catch (e) {
    // An invalid --regex is the user's input, not a crash.
    throw new UsageError(`bad query — ${e.message}`);
  }
  if (!hits.length) throw new NoMatches(`no matches for "${query}"`);
  if (opts.json) return emit(hits, true);
  emit(hits.map((h) => `[${h.id}] ${h.type} ${h.field}: ${h.context}`).join('\n'), false);
}

function commandCards(core, opts) {
  const [file] = opts._;
  const root = documentRoot(readInput(file));
  const facts = core.filterBlocks(root, { type: 'sem-fact' });
  const cards = facts
    .map((b) => {
      const f = (b.record && b.record.fields) || {};
      return {
        id: b.id,
        front: String(f.statement || '').trim(),
        back: String(f.conclusion || '').trim(),
        distractors: Array.isArray(f.distractors) ? f.distractors : []
      };
    })
    .filter((c) => c.front || c.back);
  if (!cards.length) throw new NoMatches('no facts (sem-fact) to turn into cards');
  if (opts.json) return emit(cards, true);
  const out = [];
  cards.forEach((c, i) => {
    out.push(`Card ${i + 1}/${cards.length}  [${c.id}]`);
    out.push(`  Q: ${c.front || '(no statement)'}`);
    out.push(`  A: ${c.back || '(no conclusion)'}`);
    if (c.distractors.length) out.push(`  not: ${c.distractors.join(' · ')}`);
    out.push('');
  });
  emit(out.join('\n'), false);
}

/** `validate` reuses the semtext-validate engine; its usage-error exit 2
 *  is folded into this CLI's 1 (2 means "no matches" here). */
function commandValidate(argv) {
  const args = argv.flatMap((a) => (a === '--json' ? ['--format', 'json'] : [a]));
  const code = validateMain(args);
  return code === 2 ? 1 : code;
}

function commandFormat(core, opts) {
  const [file] = opts._;
  const root = documentRoot(readInput(file));
  // extractText is not exported from the bundle; compose it.
  const asText = () => core.renderRecordsAsText(core.extractRecords(root));
  if (opts.json) {
    emit({ xhtml: core.serialize(root), text: asText() }, true);
    return;
  }
  if (opts.text) return emit(asText(), false);
  emit(core.serialize(root), false);
}

function commandExpand(core, opts) {
  const [file, id] = opts._;
  if (!id) throw new UsageError('expand needs a block id');
  const format = opts.format || 'text';
  if (format !== 'text' && format !== 'xhtml') throw new UsageError('--format must be "text" or "xhtml"');
  const root = documentRoot(readInput(file));
  let content;
  try {
    content = core.expand(root, id, format);
  } catch (e) {
    if (/no block with id|no such block|not found|unknown/i.test(e.message || '')) throw new NoMatches(e.message);
    throw new DomainError(e.message);
  }
  if (opts.json) return emit({ id, format, content }, true);
  emit(content, false);
}

/* ------------------------------------------------------------------ *
 * TUI runner — the only interactive command. Everything it DECIDES
 * (keys, state, layout) lives in src/agent/tui-state.js and is
 * unit-tested without a terminal; this owns only the terminal itself.
 * ------------------------------------------------------------------ */

function paint(state, file) {
  const lines = renderScreen(state, {
    cols: process.stdout.columns || 80,
    rows: process.stdout.rows || 24,
    title: `semtext · ${file}`,
    color: !process.env.NO_COLOR && process.env.TERM !== 'dumb'
  });
  // Home, overwrite each line and clear its tail, clear below: no
  // full-screen clear per key (that flickers), no trailing newline (that
  // would scroll the alternate screen by one row).
  process.stdout.write('\x1b[H' + lines.map((l) => l + '\x1b[K').join('\r\n') + '\x1b[J');
}

/** Lazily materialised per-block content (raw XHTML or rendered text). */
function lazyMap(ids, produce) {
  return new (class extends Map {
    has(id) {
      return ids.has(id) || super.has(id);
    }
    get(id) {
      if (!ids.has(id)) return undefined;
      if (!super.has(id)) {
        let v = null;
        try {
          v = produce(id);
        } catch {
          v = null;
        }
        super.set(id, v);
      }
      return super.get(id);
    }
  })();
}

async function runTui(core, file) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new UsageError('tui needs an interactive terminal (stdin and stdout must be a TTY)');
  }
  const root = documentRoot(readInput(file));
  const nodes = core.outline(root, Infinity);
  if (!nodes.length) throw new NoMatches('nothing to browse — no headings or records in document');
  // Block content materialises lazily: `expand` runs only when a panel is
  // actually opened for a block.
  const ids = new Set(core.collectBlocks(root).map((r) => r.id));
  const state = createState(
    nodes,
    lazyMap(ids, (id) => core.expand(root, id, 'xhtml')),
    lazyMap(ids, (id) => core.expand(root, id, 'text'))
  );
  state.status = 'press ? for keys';

  let entered = false;
  let restored = false;
  const restore = () => {
    if (restored || !entered) return;
    restored = true;
    try {
      process.stdin.setRawMode(false);
    } catch {}
    // Leave the alternate screen, show the cursor, reset attributes.
    process.stdout.write('\x1b[0m\x1b[?25h\x1b[?1049l');
  };
  const onSignal = () => {
    restore();
    process.exit(130);
  };
  const onFatal = (err) => {
    restore();
    process.stderr.write(`semtext: ${err && err.stack ? err.stack : err}\n`);
    process.exit(1);
  };
  const onResize = () => paint(state, file);
  // Ctrl-C arrives as a byte in raw mode; these cover kill/hangup and any
  // escape from the loop. 'exit' is the last line of defence.
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);
  process.on('SIGHUP', onSignal);
  process.on('uncaughtException', onFatal);
  process.on('unhandledRejection', onFatal);
  process.on('exit', restore);
  process.stdout.on('resize', onResize);

  try {
    process.stdout.write('\x1b[?1049h\x1b[?25l'); // alt screen, hide cursor
    entered = true;
    process.stdin.setRawMode(true);
    process.stdin.setEncoding('utf8');
    paint(state, file);
    for await (const chunk of process.stdin) {
      for (const key of parseKeys(chunk)) {
        handleKey(state, key);
        if (state.shouldQuit) break;
      }
      if (state.shouldQuit) break;
      paint(state, file);
    }
  } finally {
    restore();
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
    process.removeListener('SIGHUP', onSignal);
    process.removeListener('uncaughtException', onFatal);
    process.removeListener('unhandledRejection', onFatal);
    process.removeListener('exit', restore);
    process.stdout.removeListener('resize', onResize);
    process.stdin.pause();
  }
  return 0;
}

/* ------------------------------------------------------------------ *
 * Main
 * ------------------------------------------------------------------ */

const COMMANDS = ['outline', 'filter', 'search', 'cards', 'format', 'view', 'expand', 'validate', 'tui'];

export async function main(argv = process.argv.slice(2)) {
  // validate owns its own flags (--schema, --max-warnings, globs): hand the
  // rest of the line to the semtext-validate engine untouched.
  const first = argv.findIndex((a) => !a.startsWith('-'));
  if (first >= 0 && argv[first] === 'validate') {
    return commandValidate([...argv.slice(0, first), ...argv.slice(first + 1)]);
  }
  let opts;
  try {
    opts = parseArgs(argv);
  } catch (e) {
    process.stderr.write(`semtext: ${e.message}\n`);
    return 1;
  }
  if (opts.help || argv.length === 0) {
    process.stdout.write(HELP + '\n');
    return 0;
  }
  const [command] = opts._;
  opts._ = opts._.slice(1);
  if (!command) {
    process.stderr.write('semtext: no command given\n');
    return 1;
  }
  try {
    switch (command) {
      case 'tui': {
        const [file] = opts._;
        if (!file || file === '-') throw new UsageError('tui needs a file (stdin is not browsable)');
        const core = loadCore();
        await ensureHappyDom();
        return await runTui(core, file);
      }
      default: {
        if (!COMMANDS.includes(command)) {
          throw new UsageError(
            `unknown command "${command}" — commands: ${COMMANDS.join(', ')} (semtext --help)`
          );
        }
        const core = loadCore();
        await ensureHappyDom();
        switch (command) {
          case 'outline':
            commandOutline(core, opts);
            return 0;
          case 'filter':
            commandFilter(core, opts);
            return 0;
          case 'format':
            commandFormat(core, opts);
            return 0;
          case 'view':
            opts.text = true; // view IS format --text
            commandFormat(core, opts);
            return 0;
          case 'expand':
            commandExpand(core, opts);
            return 0;
          case 'search':
            commandSearch(core, opts);
            return 0;
          case 'cards':
            commandCards(core, opts);
            return 0;
          default:
            throw new UsageError(
              `unknown command "${command}" — commands: ${COMMANDS.join(', ')} (semtext --help)`
            );
        }
      }
    }
  } catch (e) {
    if (e instanceof NoMatches) {
      process.stderr.write(`semtext: ${e.message}\n`);
      return 2;
    }
    if (e instanceof UsageError || e instanceof DomainError) {
      process.stderr.write(`semtext: ${e.message}\n`);
      return 1;
    }
    process.stderr.write(`semtext: ${e && e.stack ? e.stack : e}\n`);
    return 1;
  }
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('bin/semtext.mjs')) {
  main().then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      process.stderr.write(`semtext: ${err && err.stack ? err.stack : err}\n`);
      process.exitCode = 1;
    }
  );
}
