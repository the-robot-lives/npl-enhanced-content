// Pure-state tests for src/agent/tui-state.ts — the full decision layer
// of `semtext tui`, exercised without any terminal. If these pass, the
// runner only has to be trusted for byte translation and painting.

import { describe, it, expect } from 'vitest';
import {
  createState,
  visibleRows,
  current,
  rawSource,
  move,
  toggle,
  toggleRaw,
  searchStart,
  searchKey,
  searchBackspace,
  searchCancel,
  searchNext,
  handleKey,
  quit,
  textSource,
  panel,
  panelLines,
  parseKeys,
  renderScreen,
  visibleText,
  wrap,
  fit,
  HELP_LINES
} from '../../src/agent/tui-state.js';

// A three-level outline: two sections, one holding a nested record.
const OUTLINE = [
  {
    id: 'h-intro', type: 'section', label: 'Intro', summary: 'Intro', level: 1,
    blocks: 1, idSource: 'authored', children: []
  },
  {
    id: 'h-details', type: 'section', label: 'Details', summary: 'Details', level: 1,
    blocks: 2, idSource: 'authored',
    children: [
      {
        id: 'f-one', type: 'sem-fact', label: 'Fact one', summary: 'Fact one', level: 0,
        blocks: 1, idSource: 'authored', children: []
      }
    ]
  }
];

const SOURCES = new Map([
  ['h-intro', '<h1 id="h-intro">Intro</h1>'],
  ['h-details', '<h2 id="h-details">Details</h2>…'],
  ['f-one', '<div class="sem-fact" id="f-one">…</div>']
]);

const TEXTS = new Map([
  ['h-intro', 'Intro'],
  ['h-details', 'Details'],
  ['f-one', 'sem-fact (#f-one): ' + 'a long conclusion '.repeat(12).trim()]
]);

function fresh() {
  return createState(OUTLINE, SOURCES, TEXTS);
}

describe('tui state — initial view', () => {
  it('starts collapsed at the first row', () => {
    const s = fresh();
    expect(s.cursor).toBe(0);
    expect(s.shouldQuit).toBe(false);
    expect(visibleRows(s).map((r) => r.node.id)).toEqual(['h-intro', 'h-details']);
  });

  it('current() returns the cursor row', () => {
    const s = fresh();
    expect(current(s).node.id).toBe('h-intro');
  });
});

describe('tui state — navigation', () => {
  it('j/k and arrows move and clamp at both ends', () => {
    let s = fresh();
    handleKey(s, 'j');
    expect(current(s).node.id).toBe('h-details');
    handleKey(s, 'j');
    handleKey(s, 'j'); // past the end
    expect(current(s).node.id).toBe('h-details');
    handleKey(s, 'k');
    handleKey(s, 'k');
    handleKey(s, 'k'); // before the start
    expect(current(s).node.id).toBe('h-intro');
    handleKey(s, 'down');
    expect(current(s).node.id).toBe('h-details');
    handleKey(s, 'up');
    expect(current(s).node.id).toBe('h-intro');
  });

  it('moving on an empty document does not crash', () => {
    const s = createState([]);
    handleKey(s, 'j');
    expect(current(s)).toBeNull();
  });
});

describe('tui state — expand/collapse', () => {
  it('Enter expands a node and reveals its children', () => {
    let s = fresh();
    handleKey(s, 'down'); // h-details
    handleKey(s, 'enter');
    expect(visibleRows(s).map((r) => r.node.id)).toEqual(['h-intro', 'h-details', 'f-one']);
    expect(s.status).toMatch(/expanded h-details/);
  });

  it('Enter collapses again and clamps the cursor', () => {
    let s = fresh();
    handleKey(s, 'down');
    handleKey(s, 'enter'); // expand h-details
    handleKey(s, 'down'); // onto f-one
    expect(current(s).node.id).toBe('f-one');
    handleKey(s, 'up'); // back to h-details
    handleKey(s, 'enter'); // collapse it under the cursor
    expect(visibleRows(s).map((r) => r.node.id)).toEqual(['h-intro', 'h-details']);
    expect(current(s).node.id).toBe('h-details');
    handleKey(s, 'enter');
    handleKey(s, 'up');
    handleKey(s, 'up'); // clamped at top
    expect(current(s).node.id).toBe('h-intro');
  });

  it('search reveals a match hidden under collapsed nodes', () => {
    let s = fresh(); // everything collapsed: f-one is not visible
    expect(visibleRows(s).map((r) => r.node.id)).toEqual(['h-intro', 'h-details']);
    handleKey(s, '/');
    for (const ch of 'fact one') handleKey(s, ch);
    expect(current(s).node.id).toBe('f-one');
    expect(visibleRows(s).map((r) => r.node.id)).toEqual(['h-intro', 'h-details', 'f-one']);
  });

  it('Enter on a leaf opens it as text (nothing else to expand)', () => {
    const s = fresh();
    handleKey(s, 'enter'); // h-intro has no children
    expect(s.text).toBe(true);
    expect(visibleRows(s).length).toBe(2);
  });
});

describe('tui state — raw source', () => {
  it('r opens the raw panel showing the current node source', () => {
    let s = fresh();
    handleKey(s, 'r');
    expect(s.raw).toBe(true);
    expect(rawSource(s)).toContain('<h1 id="h-intro">');
    handleKey(s, 'r');
    expect(s.raw).toBe(false);
  });

  it('raw source follows the cursor and resolves lazily', () => {
    let s = fresh();
    handleKey(s, 'down');
    handleKey(s, 'r');
    expect(rawSource(s)).toContain('<h2 id="h-details">');
  });
});

describe('tui state — search', () => {
  it('/ opens the prompt; typing jumps to the first match', () => {
    let s = fresh();
    handleKey(s, '/');
    expect(s.searching).toBe(true);
    for (const ch of 'fact') handleKey(s, ch);
    expect(s.query).toBe('fact');
    expect(s.matches.length).toBeGreaterThan(0);
    expect(current(s).node.id).toBe('f-one');
  });

  it('matching is case-insensitive and covers label + id + type', () => {
    let s = fresh();
    handleKey(s, '/');
    for (const ch of 'DETAILS') handleKey(s, ch);
    expect(current(s).node.id).toBe('h-details');
  });

  it('no query match reports and leaves the cursor alone', () => {
    let s = fresh();
    handleKey(s, 'down'); // h-details
    handleKey(s, '/');
    for (const ch of 'zzz') handleKey(s, ch);
    expect(s.matches).toEqual([]);
    expect(s.status).toMatch(/no matches/);
    expect(current(s).node.id).toBe('h-details');
  });

  it('backspace edits the query and recomputes', () => {
    let s = fresh();
    handleKey(s, '/');
    for (const ch of 'factzzz') handleKey(s, ch);
    expect(s.matches).toEqual([]);
    handleKey(s, 'backspace');
    handleKey(s, 'backspace');
    handleKey(s, 'backspace');
    expect(s.query).toBe('fact');
    expect(s.matches.length).toBeGreaterThan(0);
  });

  it('Enter cycles through matches; n also cycles', () => {
    let s = fresh();
    handleKey(s, '/');
    for (const ch of 'h-') handleKey(s, ch); // both headings match
    const first = current(s).node.id;
    handleKey(s, 'enter');
    expect(current(s).node.id).not.toBe(first);
    const second = current(s).node.id;
    handleKey(s, 'n');
    expect(current(s).node.id).toBe(first); // wrapped
    handleKey(s, 'n');
    expect(current(s).node.id).toBe(second);
  });

  it('Esc cancels; q typed in the prompt is query text, not quit', () => {
    let s = fresh();
    handleKey(s, '/');
    handleKey(s, 'q');
    expect(s.query).toBe('q');
    expect(s.shouldQuit).toBe(false);
    handleKey(s, 'esc');
    expect(s.searching).toBe(false);
    expect(s.query).toBe('');
    expect(s.shouldQuit).toBe(false);
  });

  it('searchCancel clears matches', () => {
    let s = fresh();
    searchStart(s);
    for (const ch of 'fact') searchKey(s, ch);
    expect(s.matches.length).toBeGreaterThan(0);
    searchCancel(s);
    expect(s.matches).toEqual([]);
  });

  it('searchNext on a dead query recomputes without crashing', () => {
    const s = fresh();
    searchNext(s);
    expect(s.cursor).toBe(0);
  });
});

describe('tui state — quit and dispatch', () => {
  it('q quits outside the prompt; ctrl-c quits anywhere', () => {
    let s = fresh();
    handleKey(s, 'q');
    expect(s.shouldQuit).toBe(true);
    s = fresh();
    handleKey(s, '/');
    handleKey(s, 'esc');
    handleKey(s, 'ctrl-c');
    expect(s.shouldQuit).toBe(true);
  });

  it('q inside the prompt does not quit', () => {
    const s = fresh();
    handleKey(s, '/');
    handleKey(s, 'q');
    expect(s.shouldQuit).toBe(false);
  });

  it('unhandled named keys are ignored', () => {
    const s = fresh();
    handleKey(s, 'f5');
    expect(s.cursor).toBe(0);
    expect(s.shouldQuit).toBe(false);
  });

  it('direct helpers behave like their key counterparts', () => {
    let s = fresh();
    move(s, 1);
    expect(current(s).node.id).toBe('h-details');
    s = fresh();
    toggleRaw(s);
    expect(s.raw).toBe(true);
    s = fresh();
    quit(s);
    expect(s.shouldQuit).toBe(true);
  });
});


describe('tui state — tree keys (←/→, paging)', () => {
  it('→ expands a branch, then steps into its first child', () => {
    const s = fresh();
    handleKey(s, 'down'); // h-details
    handleKey(s, 'right');
    expect(visibleRows(s).length).toBe(3);
    expect(current(s).node.id).toBe('h-details');
    handleKey(s, 'right');
    expect(current(s).node.id).toBe('f-one');
  });

  it('← collapses a branch, and from a child jumps to the parent', () => {
    const s = fresh();
    handleKey(s, 'down');
    handleKey(s, 'right');
    handleKey(s, 'right'); // on f-one
    handleKey(s, 'left');
    expect(current(s).node.id).toBe('h-details');
    handleKey(s, 'left');
    expect(visibleRows(s).length).toBe(2);
  });

  it('Home/End and g/G jump to the first and last rows', () => {
    const s = fresh();
    handleKey(s, 'end');
    expect(current(s).node.id).toBe('h-details');
    handleKey(s, 'g');
    expect(s.cursor).toBe(0);
    handleKey(s, 'G');
    expect(s.cursor).toBe(1);
    handleKey(s, 'home');
    expect(s.cursor).toBe(0);
  });

  it('a single top-level section opens expanded', () => {
    const s = createState([OUTLINE[1]]);
    expect(visibleRows(s).map((r) => r.node.id)).toEqual(['h-details', 'f-one']);
  });

  it('an unbound printable key points at the help', () => {
    const s = fresh();
    handleKey(s, 'z');
    expect(s.status).toMatch(/\? lists the keys/);
  });
});

describe('tui state — text and help panels', () => {
  it('v opens the current element as rendered text; Esc returns', () => {
    const s = fresh();
    handleKey(s, 'v');
    expect(panel(s)).toBe('text');
    expect(textSource(s)).toBe('Intro');
    handleKey(s, 'esc');
    expect(panel(s)).toBe(null);
  });

  it('panels are exclusive: r replaces v, ? replaces r', () => {
    const s = fresh();
    handleKey(s, 'v');
    handleKey(s, 'r');
    expect(panel(s)).toBe('raw');
    expect(s.text).toBe(false);
    handleKey(s, '?');
    expect(panel(s)).toBe('help');
    expect(panelLines(s)).toEqual(HELP_LINES);
  });

  it('long text wraps to the screen width and scrolls with j/k', () => {
    const s = fresh();
    handleKey(s, 'down');
    handleKey(s, 'right');
    handleKey(s, 'right'); // f-one
    handleKey(s, 'v');
    renderScreen(s, { cols: 40, rows: 6 });
    const lines = panelLines(s);
    expect(lines.length).toBeGreaterThan(3);
    expect(lines.every((l) => Array.from(l).length <= 40)).toBe(true);
    handleKey(s, 'j');
    expect(s.scroll).toBe(1);
    handleKey(s, 'G');
    handleKey(s, 'k');
    handleKey(s, 'g');
    expect(s.scroll).toBe(0);
  });

  it('q quits from inside a panel', () => {
    const s = fresh();
    handleKey(s, '?');
    handleKey(s, 'q');
    expect(s.shouldQuit).toBe(true);
  });
});

describe('tui input — parseKeys', () => {
  it('maps CSI and SS3 arrows, paging and Home/End', () => {
    expect(parseKeys('\x1b[A\x1b[B\x1b[C\x1b[D')).toEqual(['up', 'down', 'right', 'left']);
    expect(parseKeys('\x1bOA\x1bOB')).toEqual(['up', 'down']);
    expect(parseKeys('\x1b[5~\x1b[6~\x1b[H\x1b[F\x1b[1~\x1b[4~')).toEqual([
      'pageup', 'pagedown', 'home', 'end', 'home', 'end'
    ]);
  });

  it('drops unmapped sequences whole instead of leaking their bytes', () => {
    expect(parseKeys('\x1b[15~q')).toEqual(['q']); // F5 then q
    expect(parseKeys('\x1b[1;5A')).toEqual(['up']); // Ctrl+Up
  });

  it('lone Esc, Enter, Backspace, Ctrl-C and printable text', () => {
    expect(parseKeys('\x1b')).toEqual(['esc']);
    expect(parseKeys('a\r\x7f\x03')).toEqual(['a', 'enter', 'backspace', 'ctrl-c']);
  });
});

describe('tui render — renderScreen', () => {
  const big = [
    {
      id: 'h-root', type: 'section', label: 'Root', summary: 'Root '.repeat(40), level: 1,
      blocks: 30, idSource: 'authored',
      children: Array.from({ length: 30 }, (_, i) => ({
        id: `f-${i}`, type: 'sem-fact', label: `Fact ${i}`, summary: `Fact ${i} `.repeat(20),
        level: 0, blocks: 1, idSource: 'authored', children: []
      }))
    }
  ];

  for (const [cols, rows] of [[80, 24], [80, 10], [40, 8]]) {
    it(`fills ${cols}x${rows} exactly, no line wider than the terminal`, () => {
      const s = createState(big);
      for (const k of ['down', 'down', '/', 'f', 'a']) handleKey(s, k);
      for (const view of ['tree', 'help', 'text']) {
        if (view === 'help') handleKey(s, 'esc'), handleKey(s, '?');
        if (view === 'text') handleKey(s, 'v');
        const lines = renderScreen(s, { cols, rows, title: 'semtext · doc.html' });
        expect(lines.length).toBe(rows);
        for (const l of lines) expect(Array.from(visibleText(l)).length).toBeLessThanOrEqual(cols);
      }
    });
  }

  it('shows the key hints on the bottom line, ? and q first', () => {
    const s = fresh();
    const lines = renderScreen(s, { cols: 80, rows: 10, color: false });
    const keys = lines[lines.length - 1];
    expect(keys.startsWith('? keys  q quit')).toBe(true);
    expect(keys).toContain('Enter open');
    // Narrow terminal: lower-priority hints drop, ? and q stay.
    const narrow = renderScreen(s, { cols: 20, rows: 10, color: false });
    expect(narrow[narrow.length - 1]).toMatch(/^\? keys  q quit/);
  });

  it('a status message never pushes the key hints off screen', () => {
    const s = fresh();
    s.status = 'x'.repeat(200);
    const lines = renderScreen(s, { cols: 80, rows: 10, color: false });
    expect(lines[lines.length - 1]).toMatch(/^\? keys/);
  });

  it('search mode swaps in search hints and shows the prompt', () => {
    const s = fresh();
    handleKey(s, '/');
    handleKey(s, 'f');
    const lines = renderScreen(s, { cols: 80, rows: 10, color: false });
    expect(lines[lines.length - 2]).toMatch(/\/f_ {2}1 match\b/);
    expect(lines[lines.length - 1]).toMatch(/^type to search/);
  });

  it('NO_COLOR mode emits no colour escapes (reverse video only)', () => {
    const s = fresh();
    handleKey(s, '/');
    handleKey(s, 'i');
    const out = renderScreen(s, { cols: 80, rows: 10, color: false }).join('\n');
    expect(out).not.toMatch(/\x1b\[3\dm/);
    expect(out).not.toMatch(/\x1b\[2m/);
  });

  it('fit and wrap respect the width', () => {
    expect(fit('abcdef', 4)).toBe('abc…');
    expect(fit('abc', 4)).toBe('abc');
    expect(wrap('one two three four', 9)).toEqual(['one two', '  three', '  four']);
    expect(wrap('x'.repeat(10), 4).every((l) => l.length <= 4)).toBe(true);
  });
});
