// @vitest-environment happy-dom
// Unit spec — src/lit/sem-facts.ts deck views (flashcards + list)
//
// Feature: the Lit fact deck mirrors the terminal deck (src/agent/tui-state.js)
//   Scenario: flashcards show one card at a time with prev/next chrome and a
//             `card N/M` meter; next walks, previous walks back
//   Scenario: a CLICK TO VIEW control reveals the card's statement, conclusion
//             and distractor in a contents box
//   Scenario: once contents are shown, ✓/✗ mark the card (and advance); the
//             current card carries .sem-correct / .sem-missed
//   Scenario: re-marking a visited card moves the running score with it
//   Scenario: running off the end finishes the deck and shows `score: …`
//   Scenario: `l` toggles to a list view — a table of every fact's values —
//             carrying the running score in the meter
//   Scenario: the keyboard drives it all: arrows next/prev, Enter reveals,
//             y/n mark once revealed, l toggles the view
//   Scenario: view-as selects the default view — flashcards, or list
//   Scenario: no view-as means the plain authored list, no chrome (JS-off)

import { describe, it, expect, beforeEach } from 'vitest';
import '../../src/lit/sem-facts.js';

async function mount(html: string): Promise<HTMLElement> {
  const wrap = document.createElement('div');
  wrap.innerHTML = html.trim();
  const el = wrap.firstElementChild as HTMLElement;
  document.body.appendChild(el);
  await (el as unknown as { updateComplete: Promise<boolean> }).updateComplete;
  return el;
}

const FACTS = `
<sem-facts view-as="flashcards">
  <sem-fact id="f-a"><statement>A grows in summer</statement><conclusion>Summer A</conclusion><sem-distractor>Winter A</sem-distractor></sem-fact>
  <sem-fact id="f-b"><statement>B grows in spring</statement><conclusion>Spring B</conclusion></sem-fact>
  <sem-fact id="f-c"><statement>C grows in fall</statement><conclusion>Autumn C</conclusion><sem-distractor>Spring C</sem-distractor></sem-fact>
</sem-facts>`;

const facts = (el: HTMLElement) => Array.from(el.querySelectorAll<HTMLElement>(':scope > sem-fact'));
const meter = (el: HTMLElement) => el.querySelector('.sem-facts-meter')!;
const chrome = (el: HTMLElement) => el.querySelector(':scope > .sem-facts-chrome');
const act = (el: HTMLElement, name: string) =>
  el.querySelector<HTMLButtonElement>(`.sem-facts-chrome [data-act="${name}"]`)!;
const contents = (el: HTMLElement) => el.querySelector<HTMLElement>(':scope > .sem-facts-contents')!;
const table = (el: HTMLElement) => el.querySelector<HTMLTableElement>(':scope > .sem-facts-table');
const scoreEl = (el: HTMLElement) => el.querySelector<HTMLElement>(':scope > .sem-facts-score')!;

/** Press a logical key on the deck root (targets the host, not a button). */
function press(el: HTMLElement, key: string): void {
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

describe('sem-facts deck — flashcards', () => {
  let el: HTMLElement;
  beforeEach(async () => {
    document.body.innerHTML = '';
    el = await mount(FACTS);
  });

  it('shows one card at a time with prev/next chrome and a card counter', () => {
    expect(chrome(el)).not.toBeNull();
    expect(el.hasAttribute('data-view')).toBe(true);
    expect(el.getAttribute('data-view')).toBe('flashcards');
    expect(meter(el).textContent).toBe('card 1/3');
    const shown = facts(el).filter((f) => f.classList.contains('sem-current'));
    expect(shown.length).toBe(1);
    expect(shown[0].id).toBe('f-a');
  });

  it('next walks forward and previous walks back', () => {
    act(el, 'next').click();
    expect(meter(el).textContent).toBe('card 2/3');
    expect(facts(el)[1].classList.contains('sem-current')).toBe(true);
    act(el, 'prev').click();
    expect(meter(el).textContent).toBe('card 1/3');
    expect(facts(el)[0].classList.contains('sem-current')).toBe(true);
  });

  it('CLICK TO VIEW reveals statement, conclusion and distractor in a contents box', () => {
    const reveal = act(el, 'reveal');
    expect(reveal.textContent).toBe('CLICK TO VIEW');
    expect(reveal.hidden).toBe(false);
    expect(contents(el).hidden).toBe(true);
    reveal.click();
    expect(contents(el).hidden).toBe(false);
    expect(el.hasAttribute('data-revealed')).toBe(true);
    const text = contents(el).textContent!;
    expect(text).toContain('conclusion: Summer A');
    expect(text).toContain('distractor: Winter A');
    // the reveal control swaps for the marking controls once opened
    expect(act(el, 'reveal').hidden).toBe(true);
    expect(act(el, 'correct').hidden).toBe(false);
    expect(act(el, 'missed').hidden).toBe(false);
  });

  it('revealing hides the card contents again on the second press', () => {
    act(el, 'reveal').click();
    expect(contents(el).hidden).toBe(false);
    // once revealed the reveal button is swapped for the mark buttons, so
    // hide-by-toggle is driven through the keyboard path (Enter).
    press(el, 'Enter');
    expect(contents(el).hidden).toBe(true);
    expect(el.hasAttribute('data-revealed')).toBe(false);
  });

  it('marking correct (✓) advances and flags the card green', () => {
    act(el, 'reveal').click();
    act(el, 'correct').click();
    expect(meter(el).textContent).toBe('card 2/3');
    expect(facts(el)[0].classList.contains('sem-correct')).toBe(true);
    expect(facts(el)[0].classList.contains('sem-missed')).toBe(false);
  });

  it('marking missed (✗) advances and flags the card red', () => {
    act(el, 'reveal').click();
    act(el, 'missed').click();
    expect(meter(el).textContent).toBe('card 2/3');
    expect(facts(el)[0].classList.contains('sem-missed')).toBe(true);
  });

  it('re-marking a visited card moves the running score with it', () => {
    // card 1 → correct, advance
    act(el, 'reveal').click();
    act(el, 'correct').click();
    // back to card 1, re-mark as missed
    act(el, 'prev').click();
    expect(meter(el).textContent).toBe('card 1/3');
    act(el, 'reveal').click();
    act(el, 'missed').click();
    // finish the deck to read the score: card 2, card 3, then past the end
    act(el, 'next').click(); // now on card 3
    act(el, 'next').click(); // runs off the end → finished
    expect(el.hasAttribute('data-finished')).toBe(true);
    // one missed (card 1), card 2 & 3 unmarked
    expect(scoreEl(el).textContent).toBe('score: 0 correct, 1 missed');
  });

  it('running off the end finishes the deck and shows the score', () => {
    act(el, 'reveal').click();
    act(el, 'correct').click(); // card 1 → 2
    act(el, 'reveal').click();
    act(el, 'missed').click(); // card 2 → 3
    act(el, 'reveal').click();
    act(el, 'correct').click(); // card 3 → finished (off the end)
    expect(el.hasAttribute('data-finished')).toBe(true);
    expect(scoreEl(el).hidden).toBe(false);
    expect(scoreEl(el).textContent).toBe('score: 2 correct, 1 missed');
    expect(meter(el).textContent).toBe('card 3/3');
    expect(contents(el).hidden).toBe(true);
  });

  it('stepping back from the finished score re-enters the last card', () => {
    act(el, 'reveal').click();
    act(el, 'correct').click();
    act(el, 'next').click();
    act(el, 'next').click(); // off the end → finished
    expect(el.hasAttribute('data-finished')).toBe(true);
    act(el, 'prev').click();
    expect(el.hasAttribute('data-finished')).toBe(false);
    expect(meter(el).textContent).toBe('card 3/3');
    expect(facts(el)[2].classList.contains('sem-current')).toBe(true);
  });

  it('the keyboard drives navigation, reveal, marking and the toggle', () => {
    press(el, 'ArrowDown');
    expect(meter(el).textContent).toBe('card 2/3');
    press(el, 'ArrowUp');
    expect(meter(el).textContent).toBe('card 1/3');
    press(el, 'Enter'); // reveal
    expect(contents(el).hidden).toBe(false);
    press(el, 'y'); // mark correct + advance
    expect(meter(el).textContent).toBe('card 2/3');
    expect(facts(el)[0].classList.contains('sem-correct')).toBe(true);
    press(el, 'Enter'); // reveal card 2
    press(el, 'n'); // mark missed + advance
    expect(meter(el).textContent).toBe('card 3/3');
    expect(facts(el)[1].classList.contains('sem-missed')).toBe(true);
    press(el, 'l'); // toggle to list
    expect(el.getAttribute('data-view')).toBe('list');
  });

  it('Enter on a focused chrome button is left to the button, not the deck', () => {
    const reveal = act(el, 'reveal');
    // dispatch Enter on the button; it bubbles to the host with target=button,
    // so the deck must NOT treat it as a reveal gesture.
    reveal.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(contents(el).hidden).toBe(true); // deck did not reveal
  });
});

describe('sem-facts deck — list view', () => {
  let el: HTMLElement;
  beforeEach(async () => {
    document.body.innerHTML = '';
    el = await mount(FACTS);
    press(el, 'l'); // flashcards → list
  });

  it('toggles to a table of every fact value', () => {
    expect(el.getAttribute('data-view')).toBe('list');
    const t = table(el);
    expect(t).not.toBeNull();
    expect(t!.hidden).toBe(false);
    const rows = Array.from(t!.querySelectorAll('tbody tr'));
    expect(rows.length).toBe(3);
    expect(rows.map((r) => r.cells[2].textContent)).toEqual([
      'A grows in summer',
      'B grows in spring',
      'C grows in fall',
    ]);
    expect(rows[0].cells[1].textContent).toBe('f-a');
    expect(rows[0].cells[3].textContent).toBe('Summer A');
    expect(rows[0].cells[4].textContent).toBe('Winter A');
  });

  it('hides the flashcard-only controls and the meter carries the running score', () => {
    expect(act(el, 'reveal').hidden).toBe(true);
    expect(act(el, 'toggle-view').textContent).toBe('flashcards');
    expect(meter(el).textContent).toBe('card 1/3 · 0 correct, 0 missed');
  });

  it('marking a card reflects in the table mark cell', () => {
    press(el, 'l'); // back to flashcards
    act(el, 'reveal').click();
    act(el, 'correct').click(); // card 1 → correct, advance
    press(el, 'l'); // to list
    const rows = Array.from(table(el)!.querySelectorAll('tbody tr'));
    expect(rows[0].cells[5].textContent).toBe('✓');
    expect(rows[0].cells[5].classList.contains('sem-mark-correct')).toBe(true);
  });

  it('l toggles back to flashcards', () => {
    press(el, 'l');
    expect(el.getAttribute('data-view')).toBe('flashcards');
    expect(table(el)!.hidden).toBe(true);
  });
});

describe('sem-facts deck — view-as defaults', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('view-as="flashcards" starts on the flashcard view', async () => {
    const el = await mount(FACTS);
    expect(el.getAttribute('data-view')).toBe('flashcards');
    expect(el.querySelector(':scope > .sem-facts-table')!.hasAttribute('hidden')).toBe(true);
  });

  it('view-as="list" starts on the list view', async () => {
    const el = await mount(FACTS.replace('view-as="flashcards"', 'view-as="list"'));
    expect(el.getAttribute('data-view')).toBe('list');
    expect(table(el)).not.toBeNull();
    expect(table(el)!.hidden).toBe(false);
    expect(meter(el).textContent).toContain('0 correct, 0 missed');
  });

  it('an unknown view-as falls back to flashcards', async () => {
    const el = await mount(FACTS.replace('view-as="flashcards"', 'view-as="deck"'));
    expect(el.getAttribute('data-view')).toBe('flashcards');
    expect(chrome(el)).not.toBeNull();
  });
});

describe('sem-facts — no-JS / plain authored list', () => {
  it('without view-as the deck stays the authored list: no chrome, no meter, no table', async () => {
    document.body.innerHTML = '';
    const el = await mount(FACTS.replace('<sem-facts view-as="flashcards">', '<sem-facts>'));
    expect(chrome(el)).toBeNull();
    expect(el.querySelector('.sem-facts-meter')).toBeNull();
    expect(el.querySelector(':scope > .sem-facts-table')).toBeNull();
    expect(el.querySelector(':scope > .sem-facts-contents')).toBeNull();
    // all three authored facts remain, in document order
    expect(facts(el).map((f) => f.id)).toEqual(['f-a', 'f-b', 'f-c']);
  });

  it('class-form facts inside a sem-facts container upgrade into the same deck', async () => {
    document.body.innerHTML = '';
    const el = await mount(`
<sem-facts view-as="flashcards">
  <div class="sem-fact" id="x-1"><span class="sem-statement">S1</span><span class="sem-conclusion">C1</span></div>
</sem-facts>`);
    expect(chrome(el)).not.toBeNull();
    expect(meter(el).textContent).toBe('card 1/1');
    const c = contents(el);
    act(el, 'reveal').click();
    expect(c.textContent).toContain('conclusion: C1');
  });
});
