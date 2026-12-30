import { SemElement } from './base.js';
import { part, sel } from '../shared/sel.js';
import { readLocal, writeLocal } from '../shared/state.js';
import { copyText } from '../shared/clipboard.js';
import { aria, mk } from '../shared/mkelem.js';
import { OPEN_QUESTIONS_CHROME } from '../shared/open-questions-chrome.js';

const ENTRY = ':scope > ' + sel('open-question');
const OPTION = ':scope > ' + sel('option');
// named chrome slots (robot-review #144 note: numeric indices into the
// canonical list are positional by design — the extractor shares it — but
// the call sites read by name)
const ROW_CLS = OPEN_QUESTIONS_CHROME[4];
const BTN_CLS = OPEN_QUESTIONS_CHROME[5];
const REC_CLS = OPEN_QUESTIONS_CHROME[6];
// the generated-chrome purge selector, from the canonical class list —
// the answer textarea carries its class, so no tag qualifier is needed
const CHROME = OPEN_QUESTIONS_CHROME.map((c) => '.' + c).join(', ');

/** FNV-1a, base-36 — stable content keys for collections without an id
 *  and for entries (keyed by question TEXT, never by position or entry
 *  id, so re-ordering and explicit numeric ids cannot cross answers). */
const hash = (s: string): string => {
  let h = 5381;
  for (let i = 0; i < s.length; ) h = Math.imul(h, 33) ^ s.charCodeAt(i++);
  return (h >>> 0).toString(36);
};

/**
 * sem-open-questions — the open-question answer form (SEMTEX-082).
 *
 * Authored markup: child `sem-open-question` entries (or `.sem-open-question`
 * aliases), each carrying a `<question>` child whose text IS the question.
 * Light DOM throughout (PRD §4 rule 5: no shadow DOM — question text stays
 * searchable, copyable and theme-styled in both tiers); the JS-off page
 * reads identically, the generated answer chrome is additive.
 *
 * Upgrade: each entry gains a labelled textarea (aria-label from the
 * question text) and the collection gains one copy affordance — a button
 * plus an aria-live status region. Copy output is plain text:
 * `Question: …` / `Answer: …` per entry, blank-line separated.
 *
 * Answers persist through the shared safe localStorage accessor
 * (src/shared/state.ts), keyed per collection in the src/lit/bind.ts
 * dotted-key convention: `semtext.open-questions.<id>` (or a content
 * hash when the collection carries no id) — per-origin, so it also
 * works from file:// (no network, no fetches). Entries key their
 * answers by question-text hash, never by position.
 */
interface OqOption {
  text: string;
  rec: boolean;
  btn: HTMLButtonElement;
}

interface Entry {
  id: string;
  text: string;
  ta: HTMLTextAreaElement;
  /** authored choice options — empty for a free-form question */
  opts: OqOption[];
  /** the pressed option, or null (single-select) */
  chosen: OqOption | null;
}

export class SemOpenQuestions extends SemElement {
  #wired = false;
  #awaiting = false;
  #entries: Entry[] = [];
  #key = '';
  #onResize: () => void = () => {};

  connectedCallback(): void {
    super.connectedCallback(); // SemElement stamps the upgrade marker
    // Lit will not re-run updated() on reconnect for an element whose
    // initial update already completed — ask for one so re-wiring happens.
    this.requestUpdate();
  }

  updated(): void {
    if (this.#wired) return;
    const questions = this.querySelectorAll<HTMLElement>(ENTRY);
    if (!questions.length) {
      this.#awaitEntries();
      return;
    }
    this.#wired = true;
    // stale generated chrome — a host that copies wired DOM carries it at
    // BOTH levels — is purged BEFORE any text read, so re-wiring is
    // idempotent: E(R(D)) equals E(D), and no copied answer ever leaks
    // into a label.
    this.querySelectorAll(CHROME).forEach((stale) => stale.remove());

    for (const q of questions) {
      const child = q.querySelector(part('question')) as HTMLElement | null;
      const text = (child?.textContent || q.textContent || '').trim();
      if (!text) continue; // no question text anywhere — nothing to label or copy
      // authored choices: direct sem-option / .sem-option children; a
      // `recommended` (or data-recommended) attribute marks the suggested one
      const opts: OqOption[] = [];
      for (const o of q.querySelectorAll<HTMLElement>(OPTION)) {
        const otext = (o.textContent || '').trim();
        if (!otext) continue;
        const rec = o.hasAttribute('recommended') || o.hasAttribute('data-recommended');
        const btn = mk(document, 'button', BTN_CLS);
        btn.type = 'button';
        btn.setAttribute('aria-pressed', 'false');
        btn.textContent = rec ? otext + ' (recommended)' : otext;
        if (rec) btn.classList.add(REC_CLS);
        opts.push({ text: otext, rec, btn });
      }
      const ta = mk(document, 'textarea', OPEN_QUESTIONS_CHROME[3]);
      // an option entry's textarea is its NOTES field; free-form keeps the
      // plain question label (existing contract)
      aria(ta, opts.length ? `${text} — notes` : text);
      ta.addEventListener('input', () => { this.#save(); this.#grow(ta); });
      const entry: Entry = { id: hash(text), text, ta, opts, chosen: null };
      if (opts.length) {
        opts.sort((a, b) => Number(b.rec) - Number(a.rec)); // recommended first
        const row = mk(document, 'div', ROW_CLS);
        row.setAttribute('role', 'group');
        aria(row, `${text} — choose one`);
        for (const o of opts) {
          o.btn.addEventListener('click', () => this.#choose(entry, o));
          row.appendChild(o.btn);
        }
        q.appendChild(row);
      }
      q.appendChild(ta);
      this.#entries.push(entry);
    }
    this.#key =
      'semtext.open-questions.' +
      (this.getAttribute('id') || 'h' + hash(this.#entries.map((e) => e.text).join('\n')));
    const saved = this.#load();
    for (const e of this.#entries) {
      const v = saved[e.id];
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const rec = v as { c?: string | null; n?: string };
        const hit = rec.c ? e.opts.find((o) => o.text === rec.c) : undefined;
        if (hit) this.#mark(e, hit); // restore the pressed choice
        else e.chosen = null;
        e.ta.value = rec.n ?? '';
      } else if (typeof v === 'string') {
        e.ta.value = v; // legacy payload: a plain string answer
      }
    }
    for (const e of this.#entries) this.#grow(e.ta); // restored answers arrive pre-grown
    // a px height is a snapshot of ONE width: when the viewport narrows the
    // same text re-wraps taller and the stale height clips it (seen live in
    // the 2026-12-30 Chrome display audit at 1280→768). Re-grow on resize.
    this.#onResize = () => { for (const e of this.#entries) this.#grow(e.ta); };
    window.addEventListener('resize', this.#onResize);
    this.#buildBar();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback(); // SemElement clears its MutationObservers
    window.removeEventListener('resize', this.#onResize);
    this.#wired = false; // a reconnected element must re-wire (purge + rebuild)
    this.#entries = []; // stale Entry refs would duplicate listeners + copy output
  }

  #grow(ta: HTMLTextAreaElement): void {
    // auto-grow: match the box to its content (typed or restored) so the
    // user never scrolls inside a squat textarea. The explicit height
    // re-measure handles engines without field-sizing; engines WITH it
    // (field-sizing: content in the theme css) agree on the same measure.
    // Guarded: layout engines without real geometry (happy-dom) report 0
    // and must keep CSS sizing.
    ta.style.height = 'auto'; // a browser never reports scrollHeight below
    const h = ta.scrollHeight; // a fixed px height, so measuring while one
    if (h > 0) ta.style.height = `${h}px`; // is set pins the box — no shrink
  }

  #buildBar(): void {
    const bar = mk(document, 'div', OPEN_QUESTIONS_CHROME[0]);
    const copy = mk(document, 'button', OPEN_QUESTIONS_CHROME[1]);
    copy.type = 'button';
    copy.textContent = 'Copy answers';
    const status = mk(document, 'p', OPEN_QUESTIONS_CHROME[2]);
    status.setAttribute('role', 'status'); // implies aria-live=polite
    // shared copy helper: Clipboard API first, execCommand fallback that
    // carries the SAME full payload through a hidden textarea
    copy.addEventListener('click', () => copyText(this.#text(), status));
    bar.append(copy, status);
    this.appendChild(bar);
  }

  #mark(e: Entry, hit: OqOption | null): void {
    e.chosen = hit;
    for (const o of e.opts) {
      const on = o === hit;
      o.btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      o.btn.classList.toggle(OPEN_QUESTIONS_CHROME[7], on);
    }
  }

  #choose(e: Entry, o: OqOption): void {
    // single-select toggle: picking the pressed option clears it
    this.#mark(e, e.chosen === o ? null : o);
    this.#save();
  }

  #text(): string {
    return this.#entries
      .map((e) => {
        if (!e.opts.length) return `Question: ${e.text}\nAnswer: ${e.ta.value}`;
        const notes = e.ta.value.trim();
        return (
          `Question: ${e.text}\n` +
          `Chosen: ${e.chosen ? e.chosen.text : '—'}\n` +
          `Notes: ${notes || '—'}`
        );
      })
      .join('\n\n');
  }


  #load(): Record<string, unknown> {
    // corrupt/empty payloads read as empty; per-entry values are a plain
    // string (free-form answer) or a {c, n} record (chosen + notes)
    try {
      const parsed: unknown = JSON.parse(readLocal(this.#key) || '{}');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      /* fall through */
    }
    return {};
  }

  #save(): void {
    writeLocal(
      this.#key,
      JSON.stringify(Object.fromEntries(this.#entries.map((e) => [
        e.id,
        e.opts.length
          ? { c: e.chosen ? e.chosen.text : null, n: e.ta.value }
          : e.ta.value,
      ]))),
    );
  }

  #awaitEntries(): void {
    if (this.#awaiting) return;
    this.#awaiting = true;
    void this.whenChildrenReady(ENTRY).then(() => {
      this.#awaiting = false;
      this.requestUpdate();
    });
  }
}

SemElement.register('sem-open-questions', SemOpenQuestions);

// sem-open-question: consumed by the parent collection; registration exists
// so the vocabulary answers customElements.get() and the entry never
// upgrades to anything on its own (same claim-stub pattern as sem-option).
export class SemOpenQuestion extends SemElement {}
SemElement.register('sem-open-question', SemOpenQuestion);
