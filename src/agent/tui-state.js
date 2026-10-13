/**
 * TUI state machine for `semtext tui` — pure logic, no terminal IO.
 *
 * Plain JavaScript (not TS) on purpose: bin/semtext.mjs imports it
 * directly, and bins load only built bundles or plain-JS src modules —
 * the same convention src/validate follows.
 *
 * The runner (bin/semtext.mjs) owns the terminal: raw mode, the alternate
 * screen, writing bytes. Everything that decides WHAT the screen shows
 * lives here so it can be tested without a pty:
 *   - parseKeys()    input bytes -> logical keys
 *   - handleKey()    logical key -> state change
 *   - renderScreen() state + terminal size -> the exact lines to paint
 *
 * Screen model: the document outline as a collapsible tree. A node's
 * children are visible only while it is `expanded`. A search filters no
 * rows — it matches the whole tree (revealing collapsed ancestors of a
 * hit on jump) and moves the cursor between hits. Three panels replace
 * the tree while open, each scrollable: the current element as rendered
 * text (`v`, or Enter on a leaf), its raw source XHTML (`r`), and the key
 * help (`?`).
 */

/** Convert one core OutlineNode into a collapsed TUI node. */
function toTuiNode(o) {
  return {
    id: o.id,
    type: o.type,
    label: o.label,
    summary: o.summary,
    level: o.level,
    children: o.children.map(toTuiNode),
    expanded: false
  };
}

/**
 * @param {import('./index.js').OutlineNode[]} roots
 * @param {Map<string, string>} [sources] block id -> raw source XHTML
 *   (supplied by the runner; may be lazy)
 * @param {Map<string, string>} [texts] block id -> rendered plain text
 *   (supplied by the runner; may be lazy)
 */
export function createState(roots, sources = new Map(), texts = new Map()) {
  const tuiRoots = roots.map(toTuiNode);
  // A document with one top-level section would open as a single collapsed
  // row; show its first level instead so the first screen has content.
  if (tuiRoots.length === 1 && tuiRoots[0].children.length) tuiRoots[0].expanded = true;
  return {
    roots: tuiRoots,
    sources,
    texts,
    cursor: 0,
    searching: false,
    query: '',
    /** Search hits in document order ({node, path}); may live under collapsed nodes. */
    matches: [],
    matchIdx: 0,
    /** Raw-source panel open for the current node. */
    raw: false,
    /** Rendered-text panel open for the current node. */
    text: false,
    /** Key-help panel open. */
    help: false,
    /** First visible line of the open panel. */
    scroll: 0,
    /** Rows a page key moves and the panel wrap width; set by renderScreen. */
    page: 10,
    width: 80,
    /** Transient message for the status line. */
    status: '',
    shouldQuit: false
  };
}

/** Flatten the tree to the rows currently on screen. */
export function visibleRows(state) {
  const rows = [];
  const walk = (nodes, depth, parent) => {
    for (const n of nodes) {
      rows.push({ node: n, depth, parent });
      if (n.expanded && n.children.length) walk(n.children, depth + 1, n);
    }
  };
  walk(state.roots, 0, null);
  return rows;
}

export function current(state) {
  const rows = visibleRows(state);
  if (!rows.length) return null;
  return rows[Math.min(state.cursor, rows.length - 1)];
}

/** What the raw panel shows for the current node (null = none kept). */
export function rawSource(state) {
  const row = current(state);
  if (!row) return null;
  const src = state.sources.get(row.node.id);
  return src === undefined ? null : src;
}

/** What the text panel shows for the current node (null = none kept). */
export function textSource(state) {
  const row = current(state);
  if (!row) return null;
  const txt = state.texts.get(row.node.id);
  return txt === undefined ? null : txt;
}

/** Which panel (if any) replaces the tree. */
export function panel(state) {
  if (state.help) return 'help';
  if (state.raw) return 'raw';
  if (state.text) return 'text';
  return null;
}

function clamp(state) {
  const n = visibleRows(state).length;
  if (state.cursor >= n) state.cursor = Math.max(0, n - 1);
}

export function move(state, delta) {
  const n = visibleRows(state).length;
  if (!n) return state;
  state.cursor = Math.max(0, Math.min(n - 1, state.cursor + delta));
  return state;
}

/** Enter outside search: expand/collapse a branch; open a leaf as text. */
export function toggle(state) {
  const row = current(state);
  if (!row) return state;
  if (!row.node.children.length) return toggleText(state);
  row.node.expanded = !row.node.expanded;
  state.status = `${row.node.expanded ? 'expanded' : 'collapsed'} ${row.node.id} — v reads it`;
  clamp(state);
  return state;
}

/** → : expand a collapsed branch, else step into its first child. */
export function expandOrEnter(state) {
  const row = current(state);
  if (!row || !row.node.children.length) return state;
  if (!row.node.expanded) {
    row.node.expanded = true;
    state.status = `expanded ${row.node.id}`;
  } else {
    move(state, 1);
  }
  return state;
}

/** ← : collapse an expanded branch, else jump to the parent row. */
export function collapseOrParent(state) {
  const row = current(state);
  if (!row) return state;
  if (row.node.expanded) {
    row.node.expanded = false;
    state.status = `collapsed ${row.node.id}`;
    clamp(state);
    return state;
  }
  if (row.parent) {
    const idx = visibleRows(state).findIndex((r) => r.node === row.parent);
    if (idx >= 0) state.cursor = idx;
  }
  return state;
}

function closePanels(state) {
  state.raw = false;
  state.text = false;
  state.help = false;
  state.scroll = 0;
}

/** Open/close the raw-source panel (closes an open search prompt first). */
export function toggleRaw(state) {
  state.searching = false;
  const open = !state.raw;
  closePanels(state);
  state.raw = open;
  const row = current(state);
  state.status = state.raw
    ? `raw source: ${row ? row.node.id : '(none)'} — Esc or r to return`
    : 'raw source closed';
  return state;
}

/** Open/close the rendered-text panel for the current element. */
export function toggleText(state) {
  state.searching = false;
  const open = !state.text;
  closePanels(state);
  state.text = open;
  const row = current(state);
  state.status = state.text
    ? `text: ${row ? row.node.id : '(none)'} — Esc or v to return`
    : 'text view closed';
  return state;
}

/** Open/close the key help. */
export function toggleHelp(state) {
  state.searching = false;
  const open = !state.help;
  closePanels(state);
  state.help = open;
  state.status = state.help ? 'keys — Esc or ? to return' : '';
  return state;
}

export const HELP_LINES = [
  'Keys',
  '',
  '  ↑ ↓  j k        move (scroll inside a panel)',
  '  PgUp PgDn       move a page',
  '  Home End  g G   first / last row',
  '  → l             expand, then step into the first child',
  '  ← h             collapse, then jump to the parent',
  '  Enter           expand / collapse (on a leaf: read it)',
  '  v               read the current element as text',
  '  r               the current element\'s raw XHTML source',
  '  /               search ids, types and summaries',
  '  n               next search match',
  '  Esc             close the panel or the search prompt',
  '  ?               this help',
  '  q  Ctrl-C       quit'
];

/**
 * Word-wrap one line to `width` code points. Continuation lines keep the
 * line's own indentation plus two spaces; a word longer than the width is
 * hard-split. Panels wrap instead of truncating — they exist to be read.
 */
export function wrap(line, width) {
  const chars = Array.from(line.replace(/\t/g, '  '));
  if (chars.length <= width) return [chars.join('')];
  const indent = (line.match(/^\s*/) || [''])[0].replace(/\t/g, '  ') + '  ';
  const pad = indent.length < width / 2 ? indent : '';
  const out = [];
  let rest = chars;
  let first = true;
  while (rest.length) {
    const room = first ? width : width - pad.length;
    if (rest.length <= room) {
      out.push((first ? '' : pad) + rest.join(''));
      break;
    }
    let cut = rest.lastIndexOf(' ', room);
    if (cut <= 0) cut = room; // no space to break at: hard split
    out.push((first ? '' : pad) + rest.slice(0, cut).join('').trimEnd());
    rest = rest.slice(cut);
    while (rest[0] === ' ') rest = rest.slice(1);
    first = false;
  }
  return out;
}

/** The lines of the open panel (empty when the tree is showing), wrapped
 *  to the width of the last render. */
export function panelLines(state) {
  let lines;
  switch (panel(state)) {
    case 'help':
      lines = HELP_LINES;
      break;
    case 'raw':
      lines = (rawSource(state) || '(no source kept for this element)').split('\n');
      break;
    case 'text':
      lines = (textSource(state) || '(no text for this element)').split('\n');
      break;
    default:
      return [];
  }
  return lines.flatMap((l) => wrap(l, state.width || 80));
}

function scrollBy(state, delta) {
  const max = Math.max(0, panelLines(state).length - state.page);
  state.scroll = Math.max(0, Math.min(max, state.scroll + delta));
  return state;
}

export function searchStart(state) {
  closePanels(state);
  state.searching = true;
  state.query = '';
  state.matches = [];
  state.matchIdx = 0;
  state.status = 'search — Enter jumps/cycles, Esc cancels';
  return state;
}

function rowText(node) {
  return `${node.id} ${node.type} ${node.label} ${node.summary}`.toLowerCase();
}

/** Every node in document order, visible or not, with ancestor chains. */
function flattenAll(roots, path = [], out = []) {
  for (const n of roots) {
    out.push({ node: n, path });
    flattenAll(n.children, [...path, n], out);
  }
  return out;
}

/** Visible-row index of a node, or -1 while it is hidden. */
function visibleIndexOf(state, node) {
  return visibleRows(state).findIndex((r) => r.node === node);
}

/** Reveal a node: expand its ancestor chain, then put the cursor on it. */
function reveal(state, match) {
  for (const a of match.path) a.expanded = true;
  const idx = visibleIndexOf(state, match.node);
  if (idx >= 0) state.cursor = idx;
}

function recompute(state) {
  state.matches = [];
  state.matchIdx = 0;
  if (!state.query) return;
  const q = state.query.toLowerCase();
  const all = flattenAll(state.roots);
  for (const m of all) {
    if (rowText(m.node).includes(q)) state.matches.push(m);
  }
  if (!state.matches.length) {
    state.status = `no matches for "${state.query}"`;
    return;
  }
  // First match at or after the cursor in document order, else wrap.
  const row = current(state);
  const here = all.findIndex((m) => m.node === (row ? row.node : null));
  let idx = state.matches.findIndex((m) => all.indexOf(m) >= here);
  if (idx === -1) idx = 0;
  state.matchIdx = idx;
  reveal(state, state.matches[idx]);
  state.status = `match ${idx + 1}/${state.matches.length} for "${state.query}"`;
}

/** One printable character typed into the search prompt. */
export function searchKey(state, ch) {
  if (!state.searching) return state;
  if (ch.length !== 1) return state;
  state.query += ch;
  recompute(state);
  return state;
}

export function searchBackspace(state) {
  if (!state.searching) return state;
  state.query = state.query.slice(0, -1);
  recompute(state);
  return state;
}

export function searchCancel(state) {
  state.searching = false;
  state.query = '';
  state.matches = [];
  state.matchIdx = 0;
  state.status = 'search cancelled';
  return state;
}

/** Enter in the prompt: jump to the next match AND commit the search
 *  (prompt closes; the query stays active so `n` keeps cycling). */
export function searchNext(state) {
  if (!state.matches.length) {
    recompute(state);
    if (!state.query) state.status = 'no search yet — press / to search';
    return state;
  }
  state.matchIdx = (state.matchIdx + 1) % state.matches.length;
  reveal(state, state.matches[state.matchIdx]);
  state.status = `match ${state.matchIdx + 1}/${state.matches.length} for "${state.query}"`;
  return state;
}

export function searchCommit(state) {
  searchNext(state);
  state.searching = false;
  state.status = `${state.status} — n next · / to search again`;
  return state;
}

export function quit(state) {
  state.shouldQuit = true;
  return state;
}

/**
 * The one dispatch table the runner uses. `key` is a logical key:
 * 'up' | 'down' | 'left' | 'right' | 'pageup' | 'pagedown' | 'home' |
 * 'end' | 'enter' | 'esc' | 'backspace' | 'ctrl-c' | any single printable
 * character. While the search prompt is open every printable character —
 * including `q` — is query text.
 */
export function handleKey(state, key) {
  if (key === 'ctrl-c') return quit(state);
  if (state.searching) {
    if (key === 'enter') return searchCommit(state);
    if (key === 'esc') return searchCancel(state);
    if (key === 'backspace') return searchBackspace(state);
    if (key === 'up') return move(state, -1);
    if (key === 'down') return move(state, 1);
    if (key.length === 1) return searchKey(state, key);
    return state;
  }
  const open = panel(state);
  if (open) {
    switch (key) {
      case 'esc':
        closePanels(state);
        state.status = '';
        return state;
      case 'up': case 'k': return scrollBy(state, -1);
      case 'down': case 'j': return scrollBy(state, 1);
      case 'pageup': return scrollBy(state, -state.page);
      case 'pagedown': case ' ': return scrollBy(state, state.page);
      case 'home': case 'g': return scrollBy(state, -Infinity);
      case 'end': case 'G': return scrollBy(state, Infinity);
      case 'q': return quit(state);
      case 'r': return toggleRaw(state);
      case 'v': return toggleText(state);
      case '?': return toggleHelp(state);
      case '/': return searchStart(state);
      case 'left': case 'h': case 'enter':
        closePanels(state);
        state.status = '';
        return state;
      default:
        return state;
    }
  }
  switch (key) {
    case 'up': case 'k': return move(state, -1);
    case 'down': case 'j': return move(state, 1);
    case 'pageup': return move(state, -state.page);
    case 'pagedown': return move(state, state.page);
    case 'home': case 'g': return move(state, -Infinity);
    case 'end': case 'G': return move(state, Infinity);
    case 'right': case 'l': return expandOrEnter(state);
    case 'left': case 'h': return collapseOrParent(state);
    case 'enter': return toggle(state);
    case 'esc':
      if (state.query) return searchCancel(state);
      state.status = '';
      return state;
    case 'backspace': return state;
    case 'q': return quit(state);
    case '/': return searchStart(state);
    case 'n': return searchNext(state);
    case 'r': return toggleRaw(state);
    case 'v': return toggleText(state);
    case '?': return toggleHelp(state);
    default:
      if (key.length === 1) state.status = `"${key}" does nothing — ? lists the keys`;
      return state; // unhandled named keys are ignored
  }
}

/* ------------------------------------------------------------------ *
 * Input: raw stdin bytes -> logical keys
 * ------------------------------------------------------------------ */

const CSI_FINAL = { A: 'up', B: 'down', C: 'right', D: 'left', H: 'home', F: 'end' };
const CSI_TILDE = { 1: 'home', 7: 'home', 4: 'end', 8: 'end', 5: 'pageup', 6: 'pagedown' };

/**
 * Translate a chunk of raw stdin into logical keys. Handles CSI (`ESC [`)
 * and SS3 (`ESC O`, application-mode arrows) sequences in full, so keys
 * we do not map (F-keys, Insert, …) are dropped whole instead of leaking
 * their bytes in as typed characters.
 */
export function parseKeys(chunk) {
  const s = String(chunk);
  const keys = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === '\x1b') {
      const next = s[i + 1];
      if (next === '[') {
        let j = i + 2;
        while (j < s.length && /[0-9;?]/.test(s[j])) j++;
        if (j >= s.length) { i = s.length; break; } // truncated: drop
        const params = s.slice(i + 2, j);
        const fin = s[j];
        if (fin === '~') {
          const k = CSI_TILDE[params.split(';')[0]];
          if (k) keys.push(k);
        } else if (CSI_FINAL[fin]) {
          keys.push(CSI_FINAL[fin]);
        }
        i = j + 1;
        continue;
      }
      if (next === 'O' && i + 2 < s.length) {
        const k = CSI_FINAL[s[i + 2]];
        if (k) keys.push(k);
        i += 3;
        continue;
      }
      keys.push('esc'); // lone Esc (or Alt+key: the key follows as itself)
      i += 1;
      continue;
    }
    const code = c.charCodeAt(0);
    if (code === 3) keys.push('ctrl-c');
    else if (c === '\r' || c === '\n') keys.push('enter');
    else if (code === 127 || code === 8) keys.push('backspace');
    else if (code >= 32) {
      // Keep astral characters (emoji) whole.
      const ch = String.fromCodePoint(s.codePointAt(i));
      keys.push(ch);
      i += ch.length;
      continue;
    }
    i += 1;
  }
  return keys;
}

/* ------------------------------------------------------------------ *
 * Output: state + terminal size -> lines
 * ------------------------------------------------------------------ */

/** Cut a plain string to `width` code points, marking the cut with …. */
export function fit(str, width) {
  if (width <= 0) return '';
  const chars = Array.from(str.replace(/\t/g, '  '));
  if (chars.length <= width) return chars.join('');
  return chars.slice(0, Math.max(0, width - 1)).join('') + '…';
}

function joinHints(hints, width) {
  // Hints are in priority order; keep as many as fit, always the first.
  let out = '';
  for (const h of hints) {
    const next = out ? `${out}  ${h}` : h;
    if (Array.from(next).length > width && out) break;
    out = next;
  }
  return fit(out, width);
}

/** The key hints for the current mode, highest priority first. */
export function keyHints(state) {
  if (state.searching) return ['type to search', 'Enter jump', 'Esc cancel', '↑↓ move'];
  if (panel(state)) {
    return ['Esc back', '? keys', 'q quit', '↑↓ scroll', 'PgUp/PgDn page', 'v text', 'r raw'];
  }
  return ['? keys', 'q quit', '↑↓ move', 'Enter open', '←→ fold', 'v text', 'r raw', '/ search', 'n next'];
}

/**
 * Lay out one full screen. Returns exactly `rows` lines (fewer only when
 * the terminal is under 4 rows), none wider than `cols` visible columns:
 *   title · body (tree or panel) · status · key hints.
 * ANSI styling (bold title, reverse-video cursor, match marker colour) is
 * added after measuring, and colour is dropped when `color` is false.
 */
export function renderScreen(state, { cols = 80, rows = 24, title = '', color = true } = {}) {
  cols = Math.max(20, cols);
  rows = Math.max(4, rows);
  const body = rows - 3;
  state.page = Math.max(1, body - 1);
  state.width = cols;
  const bold = (s) => `\x1b[1m${s}\x1b[0m`;
  const inverse = (s) => `\x1b[7m${s}\x1b[0m`;
  const accent = (s) => (color ? `\x1b[36m${s}\x1b[0m` : s);
  const out = [];
  const open = panel(state);
  const rowsNow = visibleRows(state);

  if (open) {
    const row = current(state);
    const what = open === 'help' ? 'keys' : `${open === 'raw' ? 'raw source' : 'text'} — ${row ? row.node.id : '(none)'}`;
    out.push(bold(fit(`${title} · ${what}`, cols)));
    const lines = panelLines(state);
    const max = Math.max(0, lines.length - body);
    if (state.scroll > max) state.scroll = max;
    const shown = lines.slice(state.scroll, state.scroll + body);
    for (const l of shown) out.push(fit(l, cols));
    for (let i = shown.length; i < body; i++) out.push('');
    const pos = lines.length > body
      ? `lines ${state.scroll + 1}-${Math.min(lines.length, state.scroll + body)} of ${lines.length}  `
      : '';
    out.push(fit(`${pos}${state.status}`, cols));
  } else {
    out.push(bold(fit(title, cols)));
    const matchedIds = new Set(state.matches.map((m) => m.node.id));
    const start = Math.max(0, Math.min(state.cursor - Math.floor(body / 2), rowsNow.length - body));
    const shown = rowsNow.slice(start, start + body);
    for (let i = 0; i < shown.length; i++) {
      const { node, depth } = shown[i];
      const caret = node.children.length ? (node.expanded ? '▾' : '▸') : '·';
      const matched = matchedIds.has(node.id);
      // Reserve two columns for the match marker so it never wraps.
      const width = matched ? cols - 2 : cols;
      let line = fit(`${'  '.repeat(depth)}${caret} [${node.id}] ${node.type}: ${node.summary}`, width);
      if (start + i === state.cursor) line = inverse(line);
      if (matched) line += ' ' + accent('*');
      out.push(line);
    }
    for (let i = shown.length; i < body; i++) out.push('');
    let status = `[${rowsNow.length ? state.cursor + 1 : 0}/${rowsNow.length}] `;
    const n = state.matches.length;
    const hits = `${n} match${n === 1 ? '' : 'es'}`;
    if (state.searching) status += `/${state.query}_  ${hits}  `;
    else if (state.query) status += `search "${state.query}" ${hits}  `;
    if (state.status && !state.searching) status += state.status;
    out.push(fit(status.trimEnd(), cols));
  }
  out.push(color ? `\x1b[2m${joinHints(keyHints(state), cols)}\x1b[0m` : joinHints(keyHints(state), cols));
  return out;
}

/** Strip ANSI escapes — what a screen line occupies on the terminal. */
export function visibleText(line) {
  // eslint-disable-next-line no-control-regex
  return line.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
}
