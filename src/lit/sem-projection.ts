/**
 * sem-projection — the client-side dimension switcher (spec/conventions
 * §8 v0.8).
 *
 * An author drops ONE element into a projected document:
 *
 *     <sem-projection></sem-projection>
 *
 * and it renders a control per declared dimension (`sem-dims` on the
 * document root): a select for enum dimensions, a text field for
 * semver/loose. Choosing values re-projects the document IN PLACE —
 * every variant stays in the DOM; non-matching ones are hidden
 * (display: none), so flipping a select is O(blocks), not a re-parse.
 * Each change emits `ctxchange` with `{ ctx, log, errors }` mirroring
 * the projection log's shape.
 *
 * This is the DISPLAY lane (`projectDisplay`, src/project-core.js) — the
 * transform lane lives in `projectDoc`, used by extraction and the
 * validator. Both share the one evaluation path (evaluateGuard /
 * selectBranch); no second implementation of the grammar exists.
 *
 * Light DOM (SemElement convention): the chrome and the hidden variants
 * are plain DOM, styleable by theme CSS — the chrome is
 * `.sem-projection-chrome`, blocks keep their authored tags.
 */
import { SemElement } from './base.js';
import { projectDisplay, readDims, resolveRoot, type ProjectionCtx, type DimSpec } from '../project-core.js';

export class SemProjection extends SemElement {
  #root: Element | null = null;
  #dims: Record<string, DimSpec> = {};
  #ctx: ProjectionCtx = {};
  #inputs = new Map<string, HTMLSelectElement | HTMLInputElement>();

  static get observedAttributes(): string[] {
    return ['dims'];
  }

  connectedCallback(): void {
    super.connectedCallback();
    this.afterParse('boot', () => this.#boot());
  }

  attributeChangedCallback(): void {
    if (this.#root) this.#boot();
  }

  /** The current projection context (dimension → value; absent = unset). */
  get context(): ProjectionCtx {
    return { ...this.#ctx };
  }

  /** Programmatic selection — same path the controls take. */
  setContext(ctx: ProjectionCtx): void {
    this.#ctx = { ...ctx };
    this.#syncInputs();
    this.#apply();
  }

  #boot(): void {
    this.#root = resolveRoot(this.closest('sem-enhanced-document, .sem-enhanced-document') ?? this.ownerDocument ?? this);
    const read = readDims(this.#root);
    this.#dims = read.dims;
    if (read.error) {
      this.warn('sem-projection: ' + read.error.message);
      return;
    }
    this.#renderChrome();
    this.#apply();
  }

  #renderChrome(): void {
    for (const existing of Array.from(this.querySelectorAll(':scope > .sem-projection-chrome'))) {
      existing.remove();
    }
    this.#inputs.clear();
    const dims = this.getAttribute('dims')
      ? this.getAttribute('dims')!.split(/[\s,]+/).filter(Boolean)
      : Object.keys(this.#dims);
    if (dims.length === 0) return;

    const chrome = this.ownerDocument.createElement('div');
    chrome.className = 'sem-projection-chrome';
    for (const dim of dims) {
      const spec = this.#dims[dim];
      if (!spec) {
        this.warn('sem-projection: dimension "' + dim + '" is not declared in sem-dims — control skipped');
        continue;
      }
      const label = this.ownerDocument.createElement('label');
      label.className = 'sem-projection-dim';
      const name = this.ownerDocument.createElement('span');
      name.textContent = dim;
      label.appendChild(name);
      let control: HTMLSelectElement | HTMLInputElement;
      if (spec.type === 'enum') {
        control = this.ownerDocument.createElement('select');
        const blank = this.ownerDocument.createElement('option');
        blank.value = '';
        blank.textContent = '—';
        control.appendChild(blank);
        for (const value of spec.values ?? []) {
          const option = this.ownerDocument.createElement('option');
          option.value = value;
          option.textContent = value;
          control.appendChild(option);
        }
      } else {
        control = this.ownerDocument.createElement('input');
        control.type = 'text';
        control.placeholder = spec.type === 'semver' ? 'e.g. 1.9.2 or >=1.9 <2' : 'e.g. 15 or >=15';
      }
      control.addEventListener('change', () => this.#onControl(dim, control));
      this.#inputs.set(dim, control);
      label.appendChild(control);
      chrome.appendChild(label);
    }
    if (chrome.childElementCount > 0) this.insertBefore(chrome, this.firstChild);
  }

  #syncInputs(): void {
    for (const [dim, control] of this.#inputs) {
      control.value = this.#ctx[dim] ?? '';
    }
  }

  #onControl(dim: string, control: HTMLSelectElement | HTMLInputElement): void {
    const value = control.value.trim();
    if (value === '') delete this.#ctx[dim];
    else this.#ctx[dim] = value;
    this.#apply();
  }

  #apply(): void {
    if (!this.#root) return;
    const { log, errors } = projectDisplay(this.#root, this.#ctx, this.#dims);
    for (const error of errors) this.warn('sem-projection: ' + error.message);
    this.emit('ctxchange', { ctx: this.context, log, errors });
  }
}

SemElement.register('sem-projection', SemProjection);
