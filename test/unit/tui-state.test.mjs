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
  createDeck,
  handleDeckKey,
  deckCount,
  deckCurrent,
  deckScore,
  viewAsDefault,
  cardsFromRecords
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

function fresh() {
  return createState(OUTLINE, SOURCES);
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

  it('Enter on a leaf reports and does not throw', () => {
    const s = fresh();
    handleKey(s, 'enter'); // h-intro has no children
    expect(s.status).toMatch(/leaf/);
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

/* ------------------------------------------------------------------ *
 * Deck — the flashcard / list view (one card at a time)
 * ------------------------------------------------------------------ */

const FACTS = [
  { id: 'f-one', statement: 'One', conclusion: 'first', distractors: [], kind: null },
  { id: 'f-two', statement: 'Two', conclusion: 'second', distractors: ['wrong'], kind: 'note' },
  { id: 'f-three', statement: 'Three', conclusion: 'third', distractors: [], kind: null }
];

function deck(extra = {}) {
  return createDeck(FACTS, extra);
}

describe('deck — one card at a time', () => {
  it('opens on the first card with a 1-based counter', () => {
    const d = deck();
    expect(d.view).toBe('flashcards');
    expect(d.index).toBe(0);
    expect(d.revealed).toBe(false);
    expect(deckCount(d)).toBe('card 1/3');
    expect(deckCurrent(d).id).toBe('f-one');
  });

  it('n/p walk exactly one card per press (and arrows do the same)', () => {
    const d = deck();
    handleDeckKey(d, 'n');
    expect(d.index).toBe(1);
    expect(deckCount(d)).toBe('card 2/3');
    expect(deckCurrent(d).id).toBe('f-two'); // only this card is current
    handleDeckKey(d, 'p');
    expect(d.index).toBe(0);
    handleDeckKey(d, 'down');
    expect(d.index).toBe(1);
    handleDeckKey(d, 'up');
    expect(d.index).toBe(0);
  });

  it('running off the end finishes the deck instead of wrapping', () => {
    const d = deck();
    handleDeckKey(d, 'n');
    handleDeckKey(d, 'n');
    handleDeckKey(d, 'n');
    expect(d.index).toBe(2);
    expect(d.finished).toBe(true);
    expect(deckCurrent(d)).toBeNull();
    expect(deckCount(d)).toBe('card 3/3');
    handleDeckKey(d, 'p'); // steps back into the last card
    expect(d.finished).toBe(false);
    expect(deckCurrent(d).id).toBe('f-three');
  });

  it('prev at the first card stays put', () => {
    const d = deck();
    handleDeckKey(d, 'p');
    expect(d.index).toBe(0);
  });
});

describe('deck — view contents, mark, score', () => {
  it('Enter (or v) reveals the current card contents', () => {
    const d = deck();
    handleDeckKey(d, 'enter');
    expect(d.revealed).toBe(true);
    const card = deckCurrent(d);
    expect(card.statement).toBe('One');
    expect(card.conclusion).toBe('first');
    handleDeckKey(d, 'v');
    expect(d.revealed).toBe(false);
    handleDeckKey(d, 'v');
    expect(d.revealed).toBe(true);
  });

  it('a distractor is part of the revealed contents when the fact has one', () => {
    const d = deck();
    handleDeckKey(d, 'n');
    handleDeckKey(d, 'enter');
    const card = deckCurrent(d);
    expect(card.id).toBe('f-two');
    expect(card.distractors).toEqual(['wrong']);
  });

  it('y marks correct ✓ and advances', () => {
    const d = deck();
    handleDeckKey(d, 'enter');
    handleDeckKey(d, 'y');
    expect(d.marks[0]).toBe('correct');
    expect(d.correct).toBe(1);
    expect(d.missed).toBe(0);
    expect(d.index).toBe(1); // advanced after marking
    expect(d.revealed).toBe(false);
  });

  it('n marks missed ✗ once contents are shown, and advances', () => {
    const d = deck();
    handleDeckKey(d, 'enter');
    handleDeckKey(d, 'n');
    expect(d.marks[0]).toBe('missed');
    expect(d.missed).toBe(1);
    expect(d.index).toBe(1);
  });

  it('n before the contents are shown is "next", not "missed"', () => {
    const d = deck();
    handleDeckKey(d, 'n');
    expect(d.marks[0]).toBeNull();
    expect(d.index).toBe(1);
  });

  it('the end of the deck reports the score as a count', () => {
    const d = deck();
    handleDeckKey(d, 'enter');
    handleDeckKey(d, 'y'); // card 1 correct
    handleDeckKey(d, 'enter');
    handleDeckKey(d, 'n'); // card 2 missed
    handleDeckKey(d, 'enter');
    handleDeckKey(d, 'y'); // card 3 correct
    expect(d.finished).toBe(true);
    expect(deckScore(d)).toBe('2 correct, 1 missed');
  });

  it('marking the same card twice does not double-count', () => {
    const d = deck();
    handleDeckKey(d, 'enter');
    handleDeckKey(d, 'y');
    handleDeckKey(d, 'p'); // back onto card 1
    expect(deckCurrent(d).id).toBe('f-one');
    handleDeckKey(d, 'enter');
    handleDeckKey(d, 'n'); // re-marked missed
    expect(d.correct).toBe(0);
    expect(d.missed).toBe(1);
    expect(d.marks[0]).toBe('missed');
  });
});

describe('deck — view toggle and default view', () => {
  it('l toggles between flashcards and the list view', () => {
    const d = deck();
    expect(d.view).toBe('flashcards');
    handleDeckKey(d, 'l');
    expect(d.view).toBe('list');
    handleDeckKey(d, 'l');
    expect(d.view).toBe('flashcards');
  });

  it('view-as sets the default view', () => {
    expect(deck({ view: 'list' }).view).toBe('list');
    expect(deck({ view: 'flashcards' }).view).toBe('flashcards');
    expect(deck({}).view).toBe('flashcards');
    expect(deck({ view: 'nonsense' }).view).toBe('flashcards');
  });

  it('the list view keeps one cursor over every fact', () => {
    const d = deck({ view: 'list' });
    handleDeckKey(d, 'n');
    expect(d.index).toBe(1);
    expect(d.cards.length).toBe(3); // the table shows all three values
    expect(d.marks.length).toBe(3);
  });

  it('q quits; a deck with no cards is inert', () => {
    const d = deck();
    handleDeckKey(d, 'q');
    expect(d.shouldQuit).toBe(true);
    const empty = createDeck([]);
    handleDeckKey(empty, 'n');
    handleDeckKey(empty, 'enter');
    expect(deckCount(empty)).toBe('card 0/0');
    expect(deckCurrent(empty)).toBeNull();
  });
});

describe('deck — view-as on the facts element', () => {
  const factsRoot = (attrs) => ({
    querySelector: () => (attrs === null ? null : { getAttribute: (n) => (n in attrs ? attrs[n] : null) })
  });

  it('view-as="list" selects the list view; data-view-as works too', () => {
    expect(viewAsDefault(factsRoot({ 'view-as': 'list' }))).toBe('list');
    expect(viewAsDefault(factsRoot({ 'data-view-as': 'list' }))).toBe('list');
  });

  it('flashcards, anything unknown, or no facts element default to flashcards', () => {
    expect(viewAsDefault(factsRoot({ 'view-as': 'flashcards' }))).toBe('flashcards');
    expect(viewAsDefault(factsRoot({}))).toBe('flashcards');
    expect(viewAsDefault(factsRoot(null))).toBe('flashcards');
    expect(viewAsDefault(null)).toBe('flashcards');
  });
});

describe('deck — cards from records', () => {
  it('maps sem-fact records to statement / conclusion / distractor cards', () => {
    const cards = cardsFromRecords([
      { type: 'sem-note', id: 'n1', text: 'ignore me', fields: {} },
      {
        type: 'sem-fact',
        id: 'f1',
        kind: 'note',
        text: 'Pipelines stay plain :: Commands write only data.',
        fields: { statement: 'Pipelines stay plain', conclusion: 'Commands write only data.', distractors: ['JSON always'] }
      }
    ]);
    expect(cards.length).toBe(1);
    expect(cards[0]).toEqual({
      id: 'f1',
      kind: 'note',
      statement: 'Pipelines stay plain',
      conclusion: 'Commands write only data.',
      distractors: ['JSON always']
    });
  });

  it('a compact fact (no conclusion) still makes a card', () => {
    const cards = cardsFromRecords([{ type: 'sem-fact', id: 'f2', fields: { statement: 'Just a statement' } }]);
    expect(cards[0].statement).toBe('Just a statement');
    expect(cards[0].conclusion).toBe('');
    expect(cards[0].distractors).toEqual([]);
  });
});
