import { SemElement } from './base.js';
import { sel } from '../shared/sel.js';
import { readLocal, writeLocal } from '../shared/state.js';

const ENTRY = ':scope > ' + sel('open-question');
const GENERATED = ':scope > .sem-open-questions-answer, :scope > .sem-open-questions-bar';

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
 * dotted-key convention: `semtext.open-questions.<element id>` —
 * per-origin, so it also works from file:// (no network, no fetches).
 */
interface Entry {
  id: string;
  text: string;
  ta: HTMLTextAreaElement;
}

const storageKey = (el: SemOpenQuestions): string =>
  'semtext.open-questions.' + (el.getAttribute('id') || 'default');

export class SemOpenQuestions extends SemElement {
  #wired = false;
  #awaiting = false;
  #entries: Entry[] = [];

  updated(): void {
    if (this.#wired) return;
    const questions = Array.from(this.querySelectorAll<HTMLElement>(ENTRY));
    if (questions.length === 0) {
      this.#awaitEntries();
      return;
    }
    this.#wired = true;
    // a host that copies wired DOM may carry stale generated chrome — purge it
    this.querySelectorAll(GENERATED).forEach((stale) => stale.remove());

    const saved = this.#load();
    for (const q of questions) {
      const child = q.querySelector('question, .sem-question') as HTMLElement | null;
      let text = (child?.textContent || '').trim();
      if (!text) {
        // resilience fallback: no <question>/.sem-question child (or it
        // trims empty) — label from the entry's OWN text. Generated chrome
        // (the answer textarea; hosts that clone wired DOM carry it) must
        // never leak into the label, so read a chrome-stripped clone.
        const bare = q.cloneNode(true) as HTMLElement;
        bare.querySelectorAll('textarea, [class^="sem-open-questions-"]').forEach((n) => n.remove());
        text = (bare.textContent || '').trim();
      }
      if (!text) continue; // no question text anywhere — nothing to label or copy
      const id = q.getAttribute('id') || String(this.#entries.length + 1);
      const ta = document.createElement('textarea');
      ta.className = 'sem-open-questions-answer';
      ta.setAttribute('aria-label', text);
      ta.value = saved[id] ?? '';
      ta.addEventListener('input', () => this.#save());
      q.appendChild(ta);
      this.#entries.push({ id, text, ta });
    }
    this.#buildBar();
  }

  #buildBar(): void {
    const bar = document.createElement('div');
    bar.className = 'sem-open-questions-bar';
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'sem-open-questions-copy';
    copy.textContent = 'Copy answers';
    const status = document.createElement('p');
    status.className = 'sem-open-questions-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    copy.addEventListener('click', () => void this.#copy(status));
    bar.append(copy, status);
    this.appendChild(bar);
  }

  #text(): string {
    return this.#entries
      .map((e) => `Question: ${e.text}\nAnswer: ${e.ta.value}`)
      .join('\n\n');
  }

  async #copy(status: HTMLElement): Promise<void> {
    const out = this.#text();
    let ok = false;
    try {
      await navigator.clipboard.writeText(out);
      ok = true;
    } catch {
      // clipboard API unavailable/blocked — fall back to a selection copy
      const first = this.#entries[0]?.ta;
      first?.select();
      ok = document.execCommand('copy');
    }
    status.textContent = ok ? 'Copied.' : 'Copy was blocked — select the text and copy it.';
  }

  #load(): Record<string, string> {
    try {
      const raw = readLocal(storageKey(this));
      const parsed = raw ? (JSON.parse(raw) as unknown) : null;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string') out[k] = v;
        }
        return out;
      }
    } catch {
      /* corrupt payload reads as empty */
    }
    return {};
  }

  #save(): void {
    const map: Record<string, string> = {};
    for (const e of this.#entries) map[e.id] = e.ta.value;
    writeLocal(storageKey(this), JSON.stringify(map));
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
