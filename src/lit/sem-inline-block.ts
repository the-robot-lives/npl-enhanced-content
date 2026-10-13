import { SemElement } from './base.js';
import { canCopy, copyText } from '../shared/clipboard.js';
import { installContextMenu, type SemContextMenu } from '../shared/context-menu.js';

/**
 * sem-inline-block — a fenced code block, the Markdown ``` fence of the
 * vocabulary: a plain pre, a small copy bar, and the shared snippet menu
 * (Copy snippet, Copy as HTML).
 *
 * Light DOM per PRD §4 rule 5. Authored children move once into a
 * `<pre><code>` (byte-identical, the sem-code contract) — and only after
 * the parse, so a sem-source snapshot sees the authored markup. An
 * authored `<pre>` is used as-is. The copy bar (`.sem-inline-block-bar`,
 * first child) mirrors the sem-code chrome: a real button and a
 * `role="status"` live region. With no script it is a plain pre block.
 */
export class SemInlineBlock extends SemElement {
  #wired = false;
  #menu: SemContextMenu | null = null;
  #status: HTMLElement | null = null;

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
    this.#ensurePre();
    // No copy mechanism: the pre block stays, no bar, no menu, no tab stop.
    if (!canCopy()) return;
    this.#ensureBar();
    this.setAttribute('tabindex', '0');
    this.setAttribute('aria-haspopup', 'menu');
    this.#menu = installContextMenu(
      this,
      [
        { act: 'copy-snippet', label: 'Copy snippet' },
        { act: 'copy-html', label: 'Copy as HTML' },
      ],
      (act, status) => {
        if (act === 'copy-snippet') copyText(this.#snippet(), status);
        if (act === 'copy-html') copyText(this.#asHtml(), status);
      },
    );
  }

  /** Wrap authored children into `<pre><code>`; an authored pre wins.
   *  Comment nodes stay on the host — Lit parks its render anchor here,
   *  and it must not end up inside the listing. */
  #ensurePre(): void {
    if (this.querySelector(':scope > pre')) return;
    const pre = document.createElement('pre');
    const code = document.createElement('code');
    let node = this.firstChild;
    while (node) {
      const next = node.nextSibling;
      if (node.nodeType !== 8 /* COMMENT_NODE */) code.appendChild(node);
      node = next;
    }
    pre.appendChild(code);
    this.appendChild(pre);
  }

  /** The copy bar — sem-code chrome's shape, bar-first like sem-code. */
  #ensureBar(): void {
    if (this.querySelector(':scope > .sem-inline-block-bar')) return;
    const bar = document.createElement('div');
    bar.className = 'sem-inline-block-bar';
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.setAttribute('data-act', 'copy');
    copy.textContent = 'Copy';
    const status = document.createElement('span');
    status.className = 'sem-inline-block-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    copy.addEventListener('click', () => copyText(this.#snippet(), status));
    bar.append(copy, status);
    this.#status = status;
    this.insertBefore(bar, this.firstChild);
  }

  /** The listing verbatim — the pre's text, chrome excluded by construction. */
  #snippet(): string {
    const pre = this.querySelector(':scope > pre');
    return (pre ?? this).textContent || '';
  }

  /** The listing as portable HTML — `<pre><code>` around the authored
   *  markup, entities intact. */
  #asHtml(): string {
    const pre = this.querySelector(':scope > pre');
    const code = pre?.querySelector('code');
    const inner = code ? code.innerHTML : this.#escape((pre ?? this).textContent || '');
    return `<pre><code>${inner}</code></pre>`;
  }

  #escape(s: string): string {
    const d = document.createElement('span');
    d.textContent = s;
    return d.innerHTML;
  }
}

SemElement.register('sem-inline-block', SemInlineBlock);
