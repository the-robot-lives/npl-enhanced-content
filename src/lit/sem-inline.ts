import { SemElement } from './base.js';
import { canCopy, copyText } from '../shared/clipboard.js';
import { installContextMenu, type SemContextMenu } from '../shared/context-menu.js';

/**
 * sem-inline — inline code, the backtick span of the vocabulary.
 *
 * Light DOM per PRD §4 rule 5: the element itself is the code span — its
 * content is never rewritten, wrapped or moved, so the text stays exactly
 * as authored in every tier. Script adds only the snippet menu
 * (`.sem-menu`, src/shared/context-menu.ts): Copy snippet writes the
 * span's text minus generated chrome, verbatim. With no script (or no
 * clipboard) the span is plain: no menu, no tab stop, nothing hidden.
 */
export class SemInline extends SemElement {
  #wired = false;
  #menu: SemContextMenu | null = null;

  updated(): void {
    if (this.#wired) return;
    this.#wired = true;
    // deferred: a parse-time write would leak into a sem-source snapshot
    this.afterParse('wire', () => this.#wire());
  }

  disconnectedCallback(): void {
    this.#menu?.dispose();
    this.#menu = null;
    super.disconnectedCallback();
  }

  #wire(): void {
    // A span with no copy mechanism keeps the plain posture: no menu, and
    // not a tab stop — a non-interactive element must not take focus.
    if (!canCopy()) return;
    this.setAttribute('tabindex', '0');
    this.setAttribute('aria-haspopup', 'menu');
    this.#menu = installContextMenu(this, [{ act: 'copy-snippet', label: 'Copy snippet' }], (act, status) => {
      if (act === 'copy-snippet') copyText(this.#snippet(), status);
    });
  }

  /** The snippet verbatim — the element's text minus generated chrome. */
  #snippet(): string {
    const clone = this.cloneNode(true) as Element;
    clone.querySelectorAll('.sem-menu').forEach((m) => m.remove());
    return clone.textContent || '';
  }
}

SemElement.register('sem-inline', SemInline);
