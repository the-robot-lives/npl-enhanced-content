/**
 * mkelem — element-factory shorthand (SEMTEX-083 bundle-budget dedupe).
 *
 * The handler files repeat `doc.createElement(tag)` + `el.className = cls`
 * and `el.setAttribute('data-sem-upgraded', '')` hundreds of times; the
 * minifier cannot dedupe written-out call sites, so the bundle paid for
 * every repetition. These two helpers collapse the boilerplate with
 * identical behavior:
 *
 *   `mk(document, 'div', 'sem-x')`  ===  a classed `<div>`
 *   `up(el)`  ===  `el.setAttribute('data-sem-upgraded', '')`
 */

/** Create `doc.createElement(tag)`, classed when `cls` is given. */
export const mk = <T extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: T,
  cls?: string,
): HTMLElementTagNameMap[T] => {
  const el = doc.createElement(tag);
  if (cls) el.className = cls;
  return el;
};

/** Set `el`'s accessible name — collapses the repeated
 *  `el.setAttribute('aria-label', label)` boilerplate (bundle dedupe). */
export const aria = (el: Element, label: string): void => {
  el.setAttribute('aria-label', label);
};

/** Stamp the `data-sem-upgraded` upgrade claim on `el`. */
export const up = (el: Element): void => {
  el.setAttribute('data-sem-upgraded', '');
};

/**
 * Run `fn` now, or defer to DOMContentLoaded when the document is still
 * parsing (SEMTEX-089 bundle-budget dedupe): identical timing to the
 * hand-rolled gates it replaces.
 */
export const onDomReady = (fn: () => void): void => {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', fn, { once: true });
  } else {
    fn();
  }
};
