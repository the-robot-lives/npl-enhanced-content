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

/** Stamp the `data-sem-upgraded` upgrade claim on `el`. */
export const up = (el: Element): void => {
  el.setAttribute('data-sem-upgraded', '');
};
