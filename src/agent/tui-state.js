/**
 * TUI state machine for `semtext tui` — pure logic, no terminal IO.
 *
 * Plain JavaScript (not TS) on purpose: bin/semtext.mjs imports it
 * directly, and bins load only built bundles or plain-JS src modules —
 * the same convention src/validate follows.
 *
 * The runner (bin/semtext.mjs) owns the terminal: raw mode, escape
 * sequences, painting. It translates input bytes into logical keys and
 * calls `handleKey`; everything that decides WHAT the screen shows lives
 * here so it can be tested without a pty.
 *
 * Screen model: the document outline as a collapsible tree. A node's
 * children are visible only while it is `expanded`. A search filters no
 * rows — it matches the whole tree (revealing collapsed ancestors of a
 * hit on jump) and moves the cursor between hits. The raw view swaps the
 * tree for the current element's source XHTML.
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
 */
export function createState(roots, sources = new Map()) {
  return {
    roots: roots.map(toTuiNode),
    sources,
    cursor: 0,
    searching: false,
    query: '',
    /** Search hits in document order ({node, path}); may live under collapsed nodes. */
    matches: [],
    matchIdx: 0,
    /** Raw-source panel open for the current node. */
    raw: false,
    /** Transient message for the status line. */
    status: '',
    shouldQuit: false
  };
}

/** Flatten the tree to the rows currently on screen. */
export function visibleRows(state) {
  const rows = [];
  const walk = (nodes, depth) => {
    for (const n of nodes) {
      rows.push({ node: n, depth });
      if (n.expanded && n.children.length) walk(n.children, depth + 1);
    }
  };
  walk(state.roots, 0);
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

/** Enter outside search: expand/collapse the current node. */
export function toggle(state) {
  const row = current(state);
  if (!row) return state;
  if (!row.node.children.length) {
    state.status = `${row.node.id}: leaf — nothing to expand`;
    return state;
  }
  row.node.expanded = !row.node.expanded;
  state.status = `${row.node.expanded ? 'expanded' : 'collapsed'} ${row.node.id}`;
  clamp(state);
  return state;
}

/** Open/close the raw-source panel (closes an open search prompt first). */
export function toggleRaw(state) {
  state.searching = false;
  state.raw = !state.raw;
  const row = current(state);
  state.status = state.raw
    ? `raw source: ${row ? row.node.id : '(none)'} — Esc or r to return`
    : 'raw source closed';
  return state;
}

export function searchStart(state) {
  state.searching = true;
  state.query = '';
  state.matches = [];
  state.matchIdx = 0;
  state.raw = false;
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
 * 'up' | 'down' | 'enter' | 'esc' | 'backspace' | 'ctrl-c' | any single
 * printable character. While the search prompt is open every printable
 * character — including `q` — is query text.
 */
export function handleKey(state, key) {
  switch (key) {
    case 'ctrl-c':
      return quit(state);
    case 'up':
      return move(state, -1);
    case 'down':
      return move(state, 1);
    case 'enter':
      return state.searching ? searchCommit(state) : toggle(state);
    case 'esc':
      if (state.raw) return toggleRaw(state);
      if (state.searching) return searchCancel(state);
      state.status = '';
      return state;
    case 'backspace':
      return searchBackspace(state);
    default:
      if (key.length !== 1) return state; // ignore unhandled named keys
      if (state.searching) return searchKey(state, key);
      if (key === 'q') return quit(state);
      if (key === 'j') return move(state, 1);
      if (key === 'k') return move(state, -1);
      if (key === '/') return searchStart(state);
      if (key === 'n') return searchNext(state);
      if (key === 'r') return toggleRaw(state);
      state.status = '';
      return state;
  }
}

/* ------------------------------------------------------------------ *
 * Deck — the flashcard / list view over a document's facts
 *
 * One card at a time: the state machine tracks a single cursor over the
 * fact cards, whether the card's contents (statement, conclusion,
 * distractor) are shown, and the y/n marking score. `l` toggles between
 * the flashcard view and a list view (a table of the fact values). The
 * runner owns painting; everything decided here is pure state.
 * ------------------------------------------------------------------ */

/**
 * @param {Array<{id?: string|null, statement: string, conclusion?: string,
 *   distractors?: string[], kind?: string|null}>} cards fact cards in
 *   document order.
 * @param {{view?: 'flashcards'|'list', title?: string}} [opts] `view` is
 *   the default view — the `view-as` attribute of the facts element.
 */
export function createDeck(cards, opts = {}) {
  return {
    cards: Array.isArray(cards) ? cards : [],
    title: opts.title || 'document',
    /** Default view comes from `view-as`; anything unknown is flashcards. */
    view: opts.view === 'list' ? 'list' : 'flashcards',
    index: 0,
    /** Whether the current card's contents (back of the card) are shown. */
    revealed: false,
    /** Per-card marking: 'correct' | 'missed' | null, parallel to cards. */
    marks: cards.map(() => null),
    correct: 0,
    missed: 0,
    /** Set once navigation runs off the end of the deck: show the score. */
    finished: false,
    status: '',
    shouldQuit: false
  };
}

export function deckCurrent(state) {
  if (!state.cards.length || state.finished) return null;
  return state.cards[Math.min(state.index, state.cards.length - 1)];
}

/** Counter for the header: `card 2/6` (1-based). */
export function deckCount(state) {
  const n = state.cards.length;
  if (!n) return 'card 0/0';
  if (state.finished) return `card ${n}/${n}`;
  return `card ${Math.min(state.index + 1, n)}/${n}`;
}

/** Score line shown at the end of the deck: `2 correct, 1 missed`. */
export function deckScore(state) {
  return `${state.correct} correct, ${state.missed} missed`;
}

export function deckNext(state) {
  if (!state.cards.length) return state;
  if (state.finished) return state;
  if (state.index + 1 >= state.cards.length) {
    state.finished = true;
  } else {
    state.index += 1;
  }
  state.revealed = false;
  return state;
}

export function deckPrev(state) {
  if (!state.cards.length) return state;
  if (state.finished) {
    state.finished = false; // stepping back re-enters the last card
    state.revealed = false;
    return state;
  }
  if (state.index > 0) state.index -= 1;
  state.revealed = false;
  return state;
}

/** Show / hide the card contents (Enter or v). */
export function deckReveal(state) {
  if (state.finished || !deckCurrent(state)) return state;
  state.revealed = !state.revealed;
  state.status = state.revealed ? 'y correct · n missed' : 'contents hidden';
  return state;
}

/** Mark the current card and advance. outcome: 'correct' | 'missed'. */
export function deckMark(state, outcome) {
  const card = deckCurrent(state);
  if (!card) return state;
  if (outcome !== 'correct' && outcome !== 'missed') return state;
  if (state.marks[state.index] === null) {
    if (outcome === 'correct') state.correct += 1;
    else state.missed += 1;
  } else if (state.marks[state.index] !== outcome) {
    // re-marking a visited card moves the score with it
    if (state.marks[state.index] === 'correct') state.correct -= 1;
    else state.missed -= 1;
    if (outcome === 'correct') state.correct += 1;
    else state.missed += 1;
  }
  state.marks[state.index] = outcome;
  state.status = outcome === 'correct' ? '✓ correct' : '✗ missed';
  return deckNext(state);
}

/** `l`: flip between the flashcard view and the list view. */
export function deckToggleView(state) {
  state.view = state.view === 'flashcards' ? 'list' : 'flashcards';
  state.status = `view: ${state.view}`;
  return state;
}

/**
 * Dispatch table for the deck screens. Keys: n/ArrowDown/j next ·
 * p/ArrowUp/k previous · Enter or v show contents · once contents are
 * shown y marks correct and n marks missed (and advances) · l toggles
 * the view · q / ctrl-c quit.
 */
export function handleDeckKey(state, key) {
  if (key === 'ctrl-c' || key === 'q') {
    state.shouldQuit = true;
    return state;
  }
  switch (key) {
    case 'down':
    case 'j':
      return deckNext(state);
    case 'up':
    case 'k':
      return deckPrev(state);
    case 'n':
      if (state.view === 'flashcards' && state.revealed) return deckMark(state, 'missed');
      return deckNext(state);
    case 'p':
      return deckPrev(state);
    case 'enter':
    case 'v':
      if (state.view === 'flashcards') return deckReveal(state);
      return state;
    case 'y':
      if (state.view === 'flashcards' && state.revealed) return deckMark(state, 'correct');
      return state;
    case 'l':
      return deckToggleView(state);
    default:
      if (key.length !== 1) return state;
      state.status = '';
      return state;
  }
}

/**
 * Fact cards for the deck, from canonical records (any shape with
 * `type`/`fields`, e.g. the agent extractor's SemRecord): one card per
 * `sem-fact`, in document order.
 */
export function cardsFromRecords(records) {
  const out = [];
  for (const r of records || []) {
    if (!r || r.type !== 'sem-fact') continue;
    const f = r.fields || {};
    out.push({
      id: r.id || '',
      kind: r.kind || null,
      statement: String(f.statement ?? r.text ?? '').trim(),
      conclusion: String(f.conclusion ?? '').trim(),
      distractors: Array.isArray(f.distractors) ? f.distractors.map(String) : []
    });
  }
  return out;
}

/**
 * The default view for the deck: the `view-as` attribute of the document's
 * facts element (canonical `view-as`, class-form `data-view-as`). Anything
 * other than `list` — including no facts element and no attribute — is
 * flashcards.
 */
export function viewAsDefault(root) {
  if (!root || typeof root.querySelector !== 'function') return 'flashcards';
  const factsEl = root.querySelector('sem-facts, .sem-facts');
  if (!factsEl || typeof factsEl.getAttribute !== 'function') return 'flashcards';
  const v = factsEl.getAttribute('view-as') ?? factsEl.getAttribute('data-view-as');
  return v === 'list' ? 'list' : 'flashcards';
}
