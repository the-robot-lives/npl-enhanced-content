import { SemElement } from './base.js';
import { randomFor, shuffle } from '../shared/rng.js';
import { param } from '../shared/attr.js';
import { sel, part } from '../shared/sel.js';

const FACT = ':scope > ' + sel('fact');
const STATEMENT = part('statement');
const CONCLUSION = part('conclusion');
const DISTRACTOR = sel('distractor');

/** Live deck views — the authored `view-as` picks which one starts. */
type DeckView = 'flashcards' | 'list';
/** Per-card marking, parallel to the cards. */
type Mark = 'correct' | 'missed' | null;

/** One fact parsed into the values a deck card shows. */
interface FactCard {
  el: Element;
  id: string;
  kind: string | null;
  statement: string;
  conclusion: string;
  distractors: string[];
}

const textOf = (el: Element | null): string => (el?.textContent || '').trim();

/**
 * sem-facts — Lit upgrade of the fact collection (tag form or class alias).
 * Light DOM per PRD §4 rule 5; Lit owns the flashcard/quiz behavior,
 * not the markup. Handoff contract comes from SemElement. Chrome meter is
 * .sem-facts-meter — never .sem-progress (D1: that class is the
 * sem-progress element).
 *
 * The flashcard + list views mirror the terminal deck state machine in
 * src/agent/tui-state.js (createDeck/deckNext/deckPrev/deckReveal/deckMark/
 * deckToggleView/deckCount/deckScore) one-for-one: one card at a time, a
 * CLICK TO VIEW control that shows the card's statement, conclusion and
 * distractors, y/n marking with a ✓/✗ on the card, `l` toggling to a table
 * of every fact's values, and a score at the end. `view-as` sets the
 * default view — flashcards, or list; anything unknown is flashcards. With
 * no `view-as` the deck stays the plain read list: no chrome, no markers,
 * exactly what a JavaScript-off document shows anyway.
 *
 * Quiz option order is a seeded Fisher-Yates draw (shared/rng), not a
 * `sort(() => Math.random() - .5)` comparator. The old comparator was
 * inconsistent, so its output was both non-uniform and engine-dependent.
 */
export class SemFacts extends SemElement {
  #wired = false;
  #awaitingItems = false;

  // Deck state — keep in step with src/agent/tui-state.js if either changes.
  #deckView: DeckView = 'flashcards';
  #cards: FactCard[] = [];
  #marks: Mark[] = [];
  #index = 0;
  #revealed = false;
  #correct = 0;
  #missed = 0;
  #finished = false;

  // Deck DOM refs (built once in #wireDeck).
  #meter!: HTMLElement;
  #markEl!: HTMLElement;
  #statusEl!: HTMLElement;
  #revealBtn!: HTMLButtonElement;
  #correctBtn!: HTMLButtonElement;
  #missedBtn!: HTMLButtonElement;
  #toggleBtn!: HTMLButtonElement;
  #contents!: HTMLDivElement;
  #table!: HTMLTableElement;
  #markCells!: HTMLTableCellElement[];
  #scoreEl!: HTMLElement;

  updated(): void {
    if (this.#wired) return;
    const authored = param(this, 'view-as');
    const items = Array.from(this.querySelectorAll(FACT));
    if (items.length === 0) {
      // element upgraded pre-parse: children aren't there yet at first update
      this.#awaitItems();
      return;
    }
    // no `view-as` at all: the plain read list — no chrome, no markers,
    // what a JavaScript-off document shows regardless.
    if (authored === null) return;
    // the vocabulary's gated hide rules key on the data-* spelling
    if (authored === 'quiz') {
      this.afterParse('view-as', () => this.setAttribute('data-view-as', 'quiz'));
      this.#wired = true;
      this.#wireQuiz(items);
      return;
    }
    this.#wired = true;
    if (authored === 'flashcards') {
      this.afterParse('view-as', () => this.setAttribute('data-view-as', 'flashcards'));
    }
    // 'flashcards' explicitly, 'list' explicitly, or anything unknown →
    // flashcards deck (the terminal's viewAsDefault rule).
    this.#wireDeck(items, authored === 'list' ? 'list' : 'flashcards');
  }

  /* ------------------------------------------------------------------ *
   * Deck — flashcards + list, mirroring src/agent/tui-state.js
   * ------------------------------------------------------------------ */

  #wireDeck(items: Element[], view: DeckView): void {
    this.#deckView = view;
    this.#cards = items.map((el) => ({
      el,
      id: el.getAttribute('id') ?? '',
      kind: param(el, 'kind'),
      statement: textOf(el.querySelector(STATEMENT)) || textOf(el),
      conclusion: textOf(el.querySelector(CONCLUSION)),
      distractors: Array.from(el.querySelectorAll(DISTRACTOR)).map(textOf),
    }));
    this.#marks = items.map(() => null);

    const chrome = document.createElement('div');
    chrome.className = 'sem-facts-chrome';
    chrome.innerHTML =
      '<button type="button" data-act="prev" aria-label="previous">←</button>' +
      '<span class="sem-facts-meter"></span>' +
      '<button type="button" data-act="next" aria-label="next">→</button>' +
      '<span class="sem-facts-mark" aria-hidden="true"></span>' +
      '<button type="button" data-act="reveal">CLICK TO VIEW</button>' +
      '<button type="button" data-act="correct" class="sem-mark-correct" hidden>✓ correct</button>' +
      '<button type="button" data-act="missed" class="sem-mark-missed" hidden>✗ missed</button>' +
      '<button type="button" data-act="toggle-view">list</button>' +
      '<span class="sem-facts-status" role="status"></span>';
    this.insertBefore(chrome, this.firstChild);
    this.#meter = chrome.querySelector('.sem-facts-meter') as HTMLElement;
    this.#markEl = chrome.querySelector('.sem-facts-mark') as HTMLElement;
    this.#statusEl = chrome.querySelector('.sem-facts-status') as HTMLElement;
    this.#revealBtn = chrome.querySelector('[data-act="reveal"]') as HTMLButtonElement;
    this.#correctBtn = chrome.querySelector('[data-act="correct"]') as HTMLButtonElement;
    this.#missedBtn = chrome.querySelector('[data-act="missed"]') as HTMLButtonElement;
    this.#toggleBtn = chrome.querySelector('[data-act="toggle-view"]') as HTMLButtonElement;

    // Contents box — what CLICK TO VIEW shows (tui: the `contents` box).
    const contents = document.createElement('div');
    contents.className = 'sem-facts-contents';
    contents.hidden = true;
    this.insertBefore(contents, chrome.nextSibling);
    this.#contents = contents;

    // List view — a table of every fact's values (tui: paintDeck list rows).
    const table = document.createElement('table');
    table.className = 'sem-facts-table';
    const head = table.createTHead().insertRow();
    for (const col of ['#', 'id', 'statement', 'conclusion', 'distractor', 'mark']) {
      const th = document.createElement('th');
      th.scope = 'col';
      th.textContent = col;
      head.appendChild(th);
    }
    const body = table.createTBody();
    this.#markCells = this.#cards.map((card, k) => {
      const row = body.insertRow();
      row.insertCell().textContent = String(k + 1);
      row.insertCell().textContent = card.id;
      row.insertCell().textContent = card.statement;
      row.insertCell().textContent = card.conclusion;
      row.insertCell().textContent = card.distractors.join(' | ');
      const markCell = row.insertCell();
      return markCell;
    });
    table.hidden = view !== 'list';
    this.insertBefore(table, contents.nextSibling);
    this.#table = table;

    // End-of-deck score (tui: the `deck complete` box).
    const score = document.createElement('div');
    score.className = 'sem-facts-score';
    score.hidden = true;
    this.appendChild(score);
    this.#scoreEl = score;

    chrome.addEventListener('click', (e) => {
      const act = (e.target as Element).getAttribute?.('data-act');
      if (act === 'prev') this.#deckPrev();
      else if (act === 'next') this.#deckNext();
      else if (act === 'reveal') this.#deckReveal();
      else if (act === 'correct') this.#deckMark('correct');
      else if (act === 'missed') this.#deckMark('missed');
      else if (act === 'toggle-view') this.#deckToggleView();
    });

    // Click the card itself to view it, same as the control.
    for (const card of this.#cards) {
      card.el.addEventListener('click', () => {
        if (this.#deckView === 'flashcards' && !this.#finished) this.#deckReveal();
      });
    }

    this.addEventListener('keydown', this.#onDeckKey);
    this.tabIndex = 0;

    // Deep link into a card (fallback/target): make it the current one.
    this.addEventListener('sem-activate', (e) => {
      const k = this.#cards.findIndex((c) => c.el === e.target);
      if (k >= 0 && k !== this.#index) {
        this.#index = k;
        this.#finished = false;
        this.#revealed = false;
        this.#renderDeck();
      }
    });

    this.#renderDeck();
  }

  /** Counter for the chrome: `card 2/6` (1-based), deckCount verbatim. */
  #deckCount(): string {
    const n = this.#cards.length;
    if (!n) return 'card 0/0';
    if (this.#finished) return `card ${n}/${n}`;
    return `card ${Math.min(this.#index + 1, n)}/${n}`;
  }

  /** Score line: `2 correct, 1 missed`, deckScore verbatim. */
  #deckScore(): string {
    return `${this.#correct} correct, ${this.#missed} missed`;
  }

  #deckNext(): void {
    if (!this.#cards.length || this.#finished) return;
    if (this.#index + 1 >= this.#cards.length) this.#finished = true;
    else this.#index += 1;
    this.#revealed = false;
    this.#renderDeck();
  }

  #deckPrev(): void {
    if (!this.#cards.length) return;
    if (this.#finished) {
      this.#finished = false; // stepping back re-enters the last card
      this.#revealed = false;
      this.#renderDeck();
      return;
    }
    if (this.#index > 0) this.#index -= 1;
    this.#revealed = false;
    this.#renderDeck();
  }

  /** CLICK TO VIEW: show / hide the card contents (button, card click, Enter/v). */
  #deckReveal(): void {
    if (this.#finished || !this.#cards.length) return;
    this.#revealed = !this.#revealed;
    this.#deckStatus(this.#revealed ? 'y correct · n missed' : 'contents hidden');
    this.#renderDeck();
  }

  /** Mark the current card and advance (deckMark, score accounting included). */
  #deckMark(outcome: 'correct' | 'missed'): void {
    if (!this.#cards.length || this.#finished) return;
    if (this.#marks[this.#index] === null) {
      if (outcome === 'correct') this.#correct += 1;
      else this.#missed += 1;
    } else if (this.#marks[this.#index] !== outcome) {
      // re-marking a visited card moves the score with it
      if (this.#marks[this.#index] === 'correct') this.#correct -= 1;
      else this.#missed -= 1;
      if (outcome === 'correct') this.#correct += 1;
      else this.#missed += 1;
    }
    this.#marks[this.#index] = outcome;
    this.#deckStatus(outcome === 'correct' ? '✓ correct' : '✗ missed');
    this.#deckNext();
  }

  /** `l`: flip between the flashcard view and the list view. */
  #deckToggleView(): void {
    this.#deckView = this.#deckView === 'flashcards' ? 'list' : 'flashcards';
    this.#deckStatus(`view: ${this.#deckView}`);
    this.#renderDeck();
  }

  #deckStatus(text: string): void {
    this.#statusEl.textContent = text;
  }

  /**
   * Keyboard, mirroring handleDeckKey: arrows/j/k next and previous ·
   * p previous · n next, or mark missed once contents are shown ·
   * Enter or v show contents · y mark correct once shown · l toggle view.
   * Enter on a focused chrome button belongs to the button, not the deck.
   */
  #onDeckKey = (e: KeyboardEvent): void => {
    const k = e.key;
    if (k === 'ArrowDown' || k === 'ArrowRight' || k === 'j') {
      e.preventDefault();
      this.#deckNext();
    } else if (k === 'ArrowUp' || k === 'ArrowLeft' || k === 'k' || k === 'p') {
      e.preventDefault();
      this.#deckPrev();
    } else if (k === 'n') {
      e.preventDefault();
      if (this.#deckView === 'flashcards' && this.#revealed) this.#deckMark('missed');
      else this.#deckNext();
    } else if (k === 'y') {
      if (this.#deckView === 'flashcards' && this.#revealed) {
        e.preventDefault();
        this.#deckMark('correct');
      }
    } else if (k === 'Enter' || k === 'v') {
      const onButton = (e.target as Element | null)?.nodeType === 1 &&
        (e.target as Element).tagName === 'BUTTON';
      if (!onButton && this.#deckView === 'flashcards') {
        e.preventDefault();
        this.#deckReveal();
      }
    } else if (k === 'l') {
      e.preventDefault();
      this.#deckToggleView();
    }
  };

  #renderDeck(): void {
    const flash = this.#deckView === 'flashcards';
    const showContents = flash && this.#revealed && !this.#finished;
    const card = this.#finished ? null : this.#cards[Math.min(this.#index, this.#cards.length - 1)];
    const mark = this.#finished ? null : this.#marks[this.#index];

    this.#cards.forEach((c, k) => {
      c.el.classList.toggle('sem-current', k === this.#index && !this.#finished);
      c.el.classList.toggle('sem-flipped', k === this.#index && showContents);
      c.el.classList.toggle('sem-correct', this.#marks[k] === 'correct');
      c.el.classList.toggle('sem-missed', this.#marks[k] === 'missed');
    });

    this.setAttribute('data-view', this.#deckView);
    if (showContents) this.setAttribute('data-revealed', '');
    else this.removeAttribute('data-revealed');
    if (this.#finished) this.setAttribute('data-finished', '');
    else this.removeAttribute('data-finished');

    // list view carries the running score in its footer line, as the tui does
    this.#meter.textContent = this.#deckCount() + (flash ? '' : ' · ' + this.#deckScore());
    this.#markEl.textContent = mark === 'correct' ? '✓' : mark === 'missed' ? '✗' : '';
    this.#markEl.classList.toggle('sem-mark-correct', mark === 'correct');
    this.#markEl.classList.toggle('sem-mark-missed', mark === 'missed');

    this.#revealBtn.hidden = !flash || showContents || this.#finished;
    this.#correctBtn.hidden = this.#missedBtn.hidden = !showContents;
    this.#toggleBtn.textContent = flash ? 'list' : 'flashcards';

    this.#contents.hidden = !showContents;
    if (showContents && card) {
      const details: string[] = [];
      if (card.conclusion) details.push('conclusion: ' + card.conclusion);
      if (card.distractors.length) details.push('distractor: ' + card.distractors.join(' | '));
      if (card.kind) details.push('kind=' + card.kind);
      this.#contents.replaceChildren(
        ...(details.length ? details : ['(no conclusion)']).map((line) => {
          const p = document.createElement('p');
          p.textContent = line;
          return p;
        }),
      );
    }

    this.#table.hidden = this.#deckView !== 'list';
    this.#markCells.forEach((cell, k) => {
      const m = this.#marks[k];
      cell.textContent = m === 'correct' ? '✓' : m === 'missed' ? '✗' : '';
      cell.classList.toggle('sem-mark-correct', m === 'correct');
      cell.classList.toggle('sem-mark-missed', m === 'missed');
    });

    this.#scoreEl.hidden = !this.#finished;
    if (this.#finished) this.#scoreEl.textContent = 'score: ' + this.#deckScore();
  }

  /* ------------------------------------------------------------------ *
   * Quiz — scored recall over shuffled options (unchanged contract)
   * ------------------------------------------------------------------ */

  #wireQuiz(items: Element[]): void {
    const rand = randomFor(this);

    const chrome = document.createElement('div');
    chrome.className = 'sem-facts-chrome';
    chrome.innerHTML =
      '<button type="button" data-act="prev" aria-label="previous">←</button>' +
      '<span class="sem-facts-meter"></span>' +
      '<button type="button" data-act="next" aria-label="next">→</button>';
    this.insertBefore(chrome, this.firstChild);

    let i = 0;
    const score = { correct: 0, answered: 0 };
    const meter = chrome.querySelector('.sem-facts-meter')!;

    const optionsFor = (item: Element) => {
      const correct = item.querySelector(CONCLUSION);
      const distractors = Array.from(item.querySelectorAll(DISTRACTOR));
      const others = items
        .filter((f) => f !== item)
        .map((f) => f.querySelector(CONCLUSION))
        .filter(Boolean) as Element[];
      const opts = distractors.concat(others).slice(0, 3).concat([correct!]);
      return shuffle(opts, rand).map((el) => ({
        text: (el.textContent || '').trim(),
        correct: el === correct,
      }));
    };

    const renderQuiz = (item: Element) => {
      let box = item.querySelector('.sem-quiz-options') as HTMLDivElement | null;
      if (!box) {
        box = document.createElement('div');
        box.className = 'sem-quiz-options';
        item.appendChild(box);
      }
      box.innerHTML = '';
      optionsFor(item).forEach((o) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = o.text;
        b.setAttribute('data-correct', String(o.correct));
        b.addEventListener('click', () => {
          if (box!.hasAttribute('data-answered')) return;
          box!.setAttribute('data-answered', '');
          b.classList.add(o.correct ? 'sem-answered' : 'sem-wrong-pick');
          if (o.correct) score.correct++;
          score.answered++;
          meter.textContent =
            (i + 1) + '/' + items.length + ' · score ' + score.correct + '/' + score.answered;
        });
        box!.appendChild(b);
      });
    };

    const render = () => {
      items.forEach((f, k) => {
        f.classList.toggle('sem-current', k === i);
        f.classList.remove('sem-flipped');
      });
      meter.textContent = (i + 1) + '/' + items.length;
      renderQuiz(items[i]);
    };

    chrome.addEventListener('click', (e) => {
      const act = (e.target as Element).getAttribute?.('data-act');
      if (act === 'prev') { i = (i - 1 + items.length) % items.length; render(); }
      if (act === 'next') { i = (i + 1) % items.length; render(); }
    });

    // Deep link into a card (fallback/target): make it the current one.
    this.addEventListener('sem-activate', (e) => {
      const k = items.indexOf(e.target as Element);
      if (k >= 0 && k !== i) { i = k; render(); }
    });
    render();
  }

  #awaitItems(): void {
    if (this.#awaitingItems) return;
    this.#awaitingItems = true;
    void this.whenChildrenReady(FACT).then(() => {
      this.#awaitingItems = false;
      this.requestUpdate();
    });
  }
}

SemElement.register('sem-facts', SemFacts);
