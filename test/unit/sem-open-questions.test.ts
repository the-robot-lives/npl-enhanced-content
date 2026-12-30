// @vitest-environment happy-dom
// Unit spec — src/lit/sem-open-questions.ts (SEMTEX-082)
//
// Feature: the open-question form renders, persists and copies answers
//   Scenario: one labelled input per question, label from the question text
//   Scenario: answers persist across re-render via the shared localStorage accessor
//   Scenario: copy emits plain-text Question/Answer pairs and confirms via the live region
//   Scenario: question text stays in the light DOM (readable without JavaScript)
//   Scenario: a grown textarea can shrink again (height:auto reset before measuring)
//   Scenario: re-attaching the host re-wires it — no duplicate bars or listeners
//
// Owns: the form's wiring lifecycle; SemElement (base.ts) requires the super
//   calls in connect/disconnect. Refreshed: 2026-12-30 (#138 review fixes).

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { SemOpenQuestions, SemOpenQuestion } from '../../src/lit/sem-open-questions.js';
import { readLocal, removeLocal, writeLocal } from '../../src/shared/state.js';

const KEY = 'semtext.open-questions.oq-spec';
const AUTHORING = `
  <sem-open-question id="q1"><question>First probe?</question></sem-open-question>
  <sem-open-question id="q2"><question>Second probe?</question></sem-open-question>`;

async function mount(): Promise<SemOpenQuestions> {
  const el = document.createElement('sem-open-questions');
  el.setAttribute('id', 'oq-spec');
  el.innerHTML = AUTHORING;
  document.body.appendChild(el);
  if (!(el instanceof SemOpenQuestions)) customElements.upgrade(el);
  await new Promise((resolve) => setTimeout(resolve, 0));
  await el.updateComplete;
  await el.updateComplete;
  return el;
}

describe('sem-open-questions', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    removeLocal(KEY);
  });
  afterEach(() => { document.body.innerHTML = ''; });

  it('registers both tags', () => {
    expect(customElements.get('sem-open-questions')).toBe(SemOpenQuestions);
    expect(customElements.get('sem-open-question')).toBe(SemOpenQuestion);
  });

  it('renders one textarea per question, labelled from the question text', async () => {
    const el = await mount();
    const boxes = Array.from(
      el.querySelectorAll('.sem-open-questions-answer'),
    ) as HTMLTextAreaElement[];
    expect(boxes).toHaveLength(2);
    expect(boxes[0].getAttribute('aria-label')).toBe('First probe?');
    expect(boxes[1].getAttribute('aria-label')).toBe('Second probe?');
  });

  it('persists answers across re-render via the shared localStorage accessor', async () => {
    const el = await mount();
    const first = el.querySelector('.sem-open-questions-answer') as HTMLTextAreaElement;
    first.value = 'survivor';
    first.dispatchEvent(new Event('input'));
    expect(readLocal(KEY)).toContain('survivor');
    const again = await mount(); // a fresh element over the same key
    const box = again.querySelector('.sem-open-questions-answer') as HTMLTextAreaElement;
    expect(box.value).toBe('survivor');
  });

  it('copy emits plain-text Question/Answer pairs and confirms via the live region', async () => {
    const el = await mount();
    const box = el.querySelectorAll('.sem-open-questions-answer')[1] as HTMLTextAreaElement;
    box.value = 'the second one';
    box.dispatchEvent(new Event('input'));
    let wrote = '';
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (t: string) => { wrote = t; } },
      configurable: true,
    });
    const copy = el.querySelector('.sem-open-questions-copy') as HTMLButtonElement;
    copy.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(wrote).toContain('Question: First probe?');
    expect(wrote).toContain('Question: Second probe?');
    expect(wrote).toContain('Answer: the second one');
    const status = el.querySelector('.sem-open-questions-status') as HTMLElement;
    // role="status" carries the implicit live-region semantics
    expect(status.getAttribute('role')).toBe('status');
    expect(status.textContent).not.toBe('');
  });

  it('question text stays in the light DOM (readable without JavaScript)', async () => {
    const el = await mount();
    expect(el.hasAttribute('data-sem-upgraded')).toBe(true);
    expect(el.querySelectorAll('sem-open-question > question')).toHaveLength(2);
    expect(el.textContent).toContain('First probe?');
    expect(el.textContent).toContain('Second probe?');
  });

  it('falls back to the entry text when the <question> child is missing', async () => {
    const el = document.createElement('sem-open-questions');
    el.setAttribute('id', 'oq-spec');
    el.innerHTML = `
      <sem-open-question id="q1">Bare entry probe?</sem-open-question>
      <sem-open-question id="q2"><question></question>Empty-child probe?</sem-open-question>
      <sem-open-question id="q3"></sem-open-question>`;
    document.body.appendChild(el);
    if (!(el instanceof SemOpenQuestions)) customElements.upgrade(el);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
    await el.updateComplete;
    const boxes = Array.from(
      el.querySelectorAll('.sem-open-questions-answer'),
    ) as HTMLTextAreaElement[];
    expect(boxes).toHaveLength(2); // q3 (no text anywhere) is skipped
    expect(boxes[0].getAttribute('aria-label')).toBe('Bare entry probe?');
    expect(boxes[1].getAttribute('aria-label')).toBe('Empty-child probe?');
  });

  it('re-wiring a copied collection is idempotent — E(D)=E(R(D))', async () => {
    // E(D)=E(R(D)): wiring must not change what the DOM means. A host that
    // copies wired DOM carries stale chrome at BOTH levels (direct child
    // bar and entry-level textareas); the purge must remove all of it so
    // the re-wired element carries exactly one input per question, the
    // same labels, and no stale copy status.
    const el = await mount();
    const copy = el.querySelector('.sem-open-questions-copy') as HTMLButtonElement;
    copy.click(); // fabricate a stale copy-status bar
    const twin = document.createElement('sem-open-questions');
    twin.setAttribute('id', 'oq-spec');
    twin.innerHTML = el.innerHTML; // copy of wired DOM, chrome included
    document.body.appendChild(twin);
    if (!(twin instanceof SemOpenQuestions)) customElements.upgrade(twin);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await twin.updateComplete;
    await twin.updateComplete;
    const labels = Array.from(twin.querySelectorAll('.sem-open-questions-answer')).map(
      (b) => b.getAttribute('aria-label'),
    );
    expect(labels).toEqual(['First probe?', 'Second probe?']); // no stale echo, no dupes
    expect(twin.querySelectorAll('.sem-open-questions-bar')).toHaveLength(1); // exactly one fresh bar
    expect(twin.querySelectorAll('.sem-open-questions-status')).toHaveLength(1);
    expect(twin.textContent).not.toContain('Copied.'); // stale status text is gone
  });

  it('an id-less collection keys answers by question content, stably', async () => {
    const mk = async (html: string): Promise<SemOpenQuestions> => {
      const el = document.createElement('sem-open-questions'); // NO id
      el.innerHTML = html;
      document.body.appendChild(el);
      if (!(el instanceof SemOpenQuestions)) customElements.upgrade(el);
      await new Promise((resolve) => setTimeout(resolve, 0));
      await el.updateComplete;
      await el.updateComplete;
      return el;
    };
    const a = await mk('<sem-open-question><question>Solo probe?</question></sem-open-question>');
    const box = a.querySelector('.sem-open-questions-answer') as HTMLTextAreaElement;
    box.value = 'kept';
    box.dispatchEvent(new Event('input'));
    const b = await mk('<sem-open-question><question>Solo probe?</question></sem-open-question>');
    const boxB = b.querySelector('.sem-open-questions-answer') as HTMLTextAreaElement;
    expect(boxB.value).toBe('kept'); // same content, same stable key
    const c = await mk('<sem-open-question><question>Other probe?</question></sem-open-question>');
    const boxC = c.querySelector('.sem-open-questions-answer') as HTMLTextAreaElement;
    expect(boxC.value).toBe(''); // different content, different key — no cross-talk
  });

  it('answers follow question TEXT, not position', async () => {
    const el = await mount();
    const boxes = Array.from(el.querySelectorAll('.sem-open-questions-answer')) as HTMLTextAreaElement[];
    boxes[0].value = 'alpha';
    boxes[1].value = 'beta';
    boxes.forEach((b) => b.dispatchEvent(new Event('input')));
    const twin = document.createElement('sem-open-questions');
    twin.setAttribute('id', 'oq-spec');
    // swap the entries' DOM order in the re-mounted clone
    twin.innerHTML = el.querySelector('sem-open-question:nth-of-type(2)')!.outerHTML +
      el.querySelector('sem-open-question:nth-of-type(1)')!.outerHTML;
    document.body.appendChild(twin);
    if (!(twin instanceof SemOpenQuestions)) customElements.upgrade(twin);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await twin.updateComplete;
    await twin.updateComplete;
    const tboxes = Array.from(twin.querySelectorAll('.sem-open-questions-answer')) as HTMLTextAreaElement[];
    expect(tboxes[0].value).toBe('beta'); // Second probe? first now — its answer follows it
    expect(tboxes[1].value).toBe('alpha');
  });

  it('the clipboard fallback copies the FULL payload, not just the first answer', async () => {
    const el = await mount();
    // happy-dom neither fills Selection.toString() nor focuses on
    // select() — observe the fallback's temp textarea directly
    let selected = '';
    const realExec = document.execCommand;
    document.execCommand = ((cmd: string) => {
      if (cmd === 'copy') {
        const tmp = document.querySelector(
          'textarea[aria-hidden="true"]',
        ) as HTMLTextAreaElement | null;
        selected = tmp ? tmp.value : '';
        return true;
      }
      return false;
    }) as typeof document.execCommand;
    const stub = { writeText: async () => { throw new Error('blocked'); } };
    Object.defineProperty(navigator, 'clipboard', { value: stub, configurable: true });
    const copy = el.querySelector('.sem-open-questions-copy') as HTMLButtonElement;
    copy.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    document.execCommand = realExec;
    expect(selected).toContain('Question: First probe?');
    expect(selected).toContain('Question: Second probe?');
    expect(selected).toContain('Answer: ');
    const status = el.querySelector('.sem-open-questions-status') as HTMLElement;
    expect(status.textContent).toBe('Copied'); // shared helper's announcement
  });
});

describe('sem-open-questions — auto-grow (SEMTEX-082 display audit)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    removeLocal(KEY);
  });
  afterEach(() => { document.body.innerHTML = ''; });

  it('the answer box grows to fit typed content', async () => {
    const el = await mount();
    const box = el.querySelector('.sem-open-questions-answer') as HTMLTextAreaElement;
    // fake the layout engine's content measurement (happy-dom reports 0)
    Object.defineProperty(box, 'scrollHeight', { value: 88, configurable: true });
    box.value = 'typed content that needs more rows';
    box.dispatchEvent(new Event('input'));
    expect(box.style.height).toBe('88px');
    delete (box as unknown as Record<string, unknown>).scrollHeight;
  });

  it('a restored answer arrives pre-grown', async () => {
    const proto = Element.prototype as unknown as Record<string, unknown>;
    const orig = Object.getOwnPropertyDescriptor(proto, 'scrollHeight');
    Object.defineProperty(proto, 'scrollHeight', { value: 74, configurable: true });
    try {
      const el = await mount();
      const box = el.querySelector('.sem-open-questions-answer') as HTMLTextAreaElement;
      expect(box.value).toBe(''); // clean key — growth is not value-dependent
      expect(box.style.height).toBe('74px'); // grow ran at restore time
    } finally {
      if (orig) Object.defineProperty(proto, 'scrollHeight', orig);
      else delete proto.scrollHeight;
    }
  });

  it('re-grows on viewport resize — a px height from one width goes stale after re-wrap', async () => {
    const proto = Element.prototype as unknown as Record<string, unknown>;
    const orig = Object.getOwnPropertyDescriptor(proto, 'scrollHeight');
    Object.defineProperty(proto, 'scrollHeight', { value: 74, configurable: true });
    try {
      const el = await mount();
      const box = el.querySelector('.sem-open-questions-answer') as HTMLTextAreaElement;
      expect(box.style.height).toBe('74px');
      // viewport narrows → the same content re-wraps taller; resize must re-sync
      Object.defineProperty(proto, 'scrollHeight', { value: 130, configurable: true });
      window.dispatchEvent(new Event('resize'));
      expect(box.style.height).toBe('130px');
    } finally {
      if (orig) Object.defineProperty(proto, 'scrollHeight', orig);
      else delete proto.scrollHeight;
    }
  });

  it('a grown box shrinks again when content shrinks — height resets to auto before measuring', async () => {
    const proto = Element.prototype as unknown as Record<string, unknown>;
    const orig = Object.getOwnPropertyDescriptor(proto, 'scrollHeight');
    // Emulate the layout engine's pinning in one getter: a browser never
    // reports scrollHeight below the fixed px height, so a grow WITHOUT
    // the auto reset can never measure down (deleted text, wider viewport).
    let content = 88;
    Object.defineProperty(proto, 'scrollHeight', {
      get(this: HTMLTextAreaElement) { return Math.max(content, parseFloat(this.style.height) || 0); },
      configurable: true,
    });
    try {
      const el = await mount();
      const box = el.querySelector('.sem-open-questions-answer') as HTMLTextAreaElement;
      box.dispatchEvent(new Event('input'));
      expect(box.style.height).toBe('88px');
      content = 40; // text deleted / viewport widened — the box must re-measure DOWN
      box.dispatchEvent(new Event('input'));
      expect(box.style.height).toBe('40px');
    } finally {
      if (orig) Object.defineProperty(proto, 'scrollHeight', orig);
      else delete proto.scrollHeight;
    }
  });

  it('re-attaching re-wires — the resize listener survives a DOM move', async () => {
    const proto = Element.prototype as unknown as Record<string, unknown>;
    const orig = Object.getOwnPropertyDescriptor(proto, 'scrollHeight');
    Object.defineProperty(proto, 'scrollHeight', { value: 74, configurable: true });
    try {
      const el = await mount();
      expect(el.querySelectorAll('.sem-open-questions-answer').length).toBe(2);
      el.remove(); // disconnect: listener dropped, wiring state reset
      document.body.appendChild(el); // reconnect — must re-run the wiring
      await new Promise((resolve) => setTimeout(resolve, 0));
      await el.updateComplete;
      Object.defineProperty(proto, 'scrollHeight', { value: 130, configurable: true });
      window.dispatchEvent(new Event('resize'));
      const boxes = el.querySelectorAll('.sem-open-questions-answer');
      expect(boxes.length).toBe(2); // purge + rebuild stayed idempotent
      expect(el.querySelectorAll('.sem-open-questions-bar').length).toBe(1);
      for (const b of boxes) expect((b as HTMLTextAreaElement).style.height).toBe('130px');
    } finally {
      if (orig) Object.defineProperty(proto, 'scrollHeight', orig);
      else delete proto.scrollHeight;
    }
  });
});

describe('sem-open-questions — options (sem-form-upgrade)', () => {
  // same FNV-1a base-36 as the element (src/lit/sem-open-questions.ts hash)
  const h = (s: string): string => {
    let x = 5381;
    for (let i = 0; i < s.length; ) x = Math.imul(x, 33) ^ s.charCodeAt(i++);
    return (x >>> 0).toString(36);
  };

  const OPT_AUTHORING = `
    <sem-open-question id="q1"><question>Deploy now?</question>
      <sem-option>Hold for billing fix</sem-option>
      <sem-option recommended>Approve merge + deploy</sem-option>
    </sem-open-question>
    <sem-open-question id="q2"><question>Free form?</question></sem-open-question>`;

  async function mountOpt(): Promise<SemOpenQuestions> {
    const el = document.createElement('sem-open-questions');
    el.setAttribute('id', 'oq-spec');
    el.innerHTML = OPT_AUTHORING;
    document.body.appendChild(el);
    if (!(el instanceof SemOpenQuestions)) customElements.upgrade(el);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await el.updateComplete;
    await el.updateComplete;
    return el;
  }

  beforeEach(() => {
    document.body.innerHTML = '';
    removeLocal(KEY);
  });
  afterEach(() => { document.body.innerHTML = ''; });

  it('renders one button per authored option, recommended first and marked', async () => {
    const el = await mountOpt();
    const rows = el.querySelectorAll('.sem-open-questions-options');
    expect(rows).toHaveLength(1); // only q1 carries options
    const btns = Array.from(
      rows[0].querySelectorAll('.sem-open-questions-option'),
    ) as HTMLButtonElement[];
    expect(btns).toHaveLength(2);
    expect(btns[0].textContent).toContain('Approve merge + deploy'); // recommended first
    expect(btns[0].classList.contains('sem-open-questions-option-rec')).toBe(true);
    expect(btns[1].classList.contains('sem-open-questions-option-rec')).toBe(false);
    for (const b of btns) {
      expect(b.getAttribute('aria-pressed')).toBe('false');
      expect(b.getAttribute('type')).toBe('button');
    }
    // authored options stay readable in the light DOM (JS-off parity)
    const authored = el.querySelectorAll('sem-open-question > sem-option');
    expect(authored).toHaveLength(2);
  });

  it('clicking selects one option (single-select) and the choice persists', async () => {
    const el = await mountOpt();
    const btns = Array.from(
      el.querySelectorAll('.sem-open-questions-option'),
    ) as HTMLButtonElement[];
    btns[1].click(); // pick the non-recommended one
    expect(btns[1].getAttribute('aria-pressed')).toBe('true');
    btns[0].click(); // switch — single select
    expect(btns[0].getAttribute('aria-pressed')).toBe('true');
    expect(btns[1].getAttribute('aria-pressed')).toBe('false');
    const again = await mountOpt();
    const reBtns = Array.from(
      again.querySelectorAll('.sem-open-questions-option'),
    ) as HTMLButtonElement[];
    expect(reBtns[0].getAttribute('aria-pressed')).toBe('true'); // choice follows the question text
    expect(reBtns[1].getAttribute('aria-pressed')).toBe('false');
  });

  it('option entries get a notes textarea; free-form entries keep the plain answer label', async () => {
    const el = await mountOpt();
    const tas = Array.from(
      el.querySelectorAll('.sem-open-questions-answer'),
    ) as HTMLTextAreaElement[];
    expect(tas).toHaveLength(2);
    expect(tas[0].getAttribute('aria-label')).toBe('Deploy now? — notes');
    expect(tas[1].getAttribute('aria-label')).toBe('Free form?'); // unchanged contract
  });

  it('copy lists Chosen + Notes for option entries, Answer for free-form entries', async () => {
    const el = await mountOpt();
    const btns = Array.from(
      el.querySelectorAll('.sem-open-questions-option'),
    ) as HTMLButtonElement[];
    btns[1].click();
    const tas = Array.from(
      el.querySelectorAll('.sem-open-questions-answer'),
    ) as HTMLTextAreaElement[];
    tas[0].value = 'after billing is fixed';
    tas[0].dispatchEvent(new Event('input'));
    tas[1].value = 'plain answer';
    tas[1].dispatchEvent(new Event('input'));
    let wrote = '';
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (t: string) => { wrote = t; } },
      configurable: true,
    });
    const copy = el.querySelector('.sem-open-questions-copy') as HTMLButtonElement;
    copy.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(wrote).toContain('Question: Deploy now?\nChosen: Hold for billing fix\nNotes: after billing is fixed');
    expect(wrote).toContain('Question: Free form?\nAnswer: plain answer');
  });

  it('copy shows an em-dash placeholder when nothing is chosen', async () => {
    const el = await mountOpt();
    let wrote = '';
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (t: string) => { wrote = t; } },
      configurable: true,
    });
    const copy = el.querySelector('.sem-open-questions-copy') as HTMLButtonElement;
    copy.click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(wrote).toContain('Chosen: —');
    expect(wrote).toContain('Notes: —');
  });

  it('restores a {chosen, notes} payload and a legacy string payload alike', async () => {
    writeLocal(
      KEY,
      JSON.stringify({
        [h('Deploy now?')]: { c: 'Approve merge + deploy', n: 'ship it' },
        [h('Free form?')]: 'legacy plain answer',
      }),
    );
    const el = await mountOpt();
    const btns = Array.from(
      el.querySelectorAll('.sem-open-questions-option'),
    ) as HTMLButtonElement[];
    expect(btns[0].getAttribute('aria-pressed')).toBe('true'); // recommended one was chosen
    const tas = Array.from(
      el.querySelectorAll('.sem-open-questions-answer'),
    ) as HTMLTextAreaElement[];
    expect(tas[0].value).toBe('ship it');
    expect(tas[1].value).toBe('legacy plain answer'); // old bundle's string payload still reads
  });

  it('re-wiring a copied collection keeps exactly one options row per entry', async () => {
    const el = await mountOpt();
    const twin = document.createElement('sem-open-questions');
    twin.setAttribute('id', 'oq-spec');
    twin.innerHTML = el.innerHTML; // wired DOM, chrome included
    document.body.appendChild(twin);
    if (!(twin instanceof SemOpenQuestions)) customElements.upgrade(twin);
    await new Promise((resolve) => setTimeout(resolve, 0));
    await twin.updateComplete;
    await twin.updateComplete;
    expect(twin.querySelectorAll('.sem-open-questions-options')).toHaveLength(1);
    expect(twin.querySelectorAll('.sem-open-questions-option')).toHaveLength(2);
    const labels = Array.from(
      twin.querySelectorAll('.sem-open-questions-answer'),
    ).map((b) => b.getAttribute('aria-label'));
    expect(labels).toEqual(['Deploy now? — notes', 'Free form?']);
  });
});
