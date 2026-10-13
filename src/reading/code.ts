/**
 * reading/code — sem-code chrome, line marks, copy and wrap.
 *
 * Spec: spec/schema/sem-code.md. Idempotent per element: chrome already
 * present means nothing is added again, which is what lets the Lit
 * component call this after the bundle scan may already have run (or vice
 * versa). The marker is NOT set here — the calling layer (bundle scan or
 * component) stamps `data-sem-upgraded`.
 *
 * Line wrapping keeps the `<code>` text byte-identical: lines become spans
 * with `\n` text nodes between them, so extraction's verbatim `source`
 * reads the same before and after (spec/extraction.md §5). A CDATA
 * section is unwrapped raw first, so its verbatim content survives the
 * wrap (and HTML-parsed documents see the same string via the bogus-
 * comment form — src/shared/cdata.ts).
 */

import { param, hasParam } from '../shared/attr.js';
import { parseMarks } from '../shared/marks.js';
import { copyText, canCopy, canRead, readClipboardText, announce } from '../shared/clipboard.js';
import { saveText } from '../shared/download.js';
import { cdataSource } from '../shared/cdata.js';

export const CODE = ':is(sem-code, .sem-code)';

/**
 * The listing, verbatim. A CDATA section (spec/schema/sem-code.md) is
 * unwrapped raw — no entity decoding, whitespace intact; without one the
 * plain text read applies, exactly as before.
 */
function listingOf(code: Element): string {
  return cdataSource(code) ?? (code.textContent || '');
}

function wrapLines(code: Element, marks: number[]): void {
  if (code.children.length) return; // author-side markup: leave as authored
  const lines = listingOf(code).split('\n');
  const set = new Set(marks);
  code.textContent = '';
  lines.forEach((line, i) => {
    if (i) code.appendChild(document.createTextNode('\n'));
    const span = document.createElement(set.has(i + 1) ? 'mark' : 'span');
    span.className = 'sem-code-line';
    span.textContent = line;
    code.appendChild(span);
  });
}

/** Save file name from `lang` (`ts` → `code.ts`); no usable token → `code.txt`. */
function saveName(lang: string): string {
  const ext = lang.trim().replace(/[^A-Za-z0-9+#.-]/g, '');
  return ext ? `code.${ext}` : 'code.txt';
}

export function enhanceCodeElement(el: Element): void {
  if (el.querySelector(':scope > .sem-code-chrome')) return;
  const pre = el.querySelector<HTMLElement>(':scope > pre');
  if (!pre) return;
  const code = pre.querySelector('code') || pre;
  const filename = param(el, 'filename') || '';
  const lang = param(el, 'lang') || '';
  // `options` (spec/schema/sem-code.md): copy, paste, render, save — the
  // card controls, buttons in the order written. `controls` (copy, wrap)
  // keeps its meaning; both set means both sets, `options` first, flags
  // deduplicated. Neither attribute: copy only, as before.
  const flags = [
    ...(param(el, 'options') ?? '').split(/[,\s]+/),
    ...((param(el, 'controls') ?? 'copy') as string).split(/[,\s]+/)
  ].filter(Boolean);

  wrapLines(code, parseMarks(param(el, 'mark'), (code.textContent || '').split('\n').length));

  const chrome = document.createElement('div');
  chrome.className = 'sem-code-chrome';
  const label = (cls: string, text: string): void => {
    if (!text) return;
    const s = document.createElement('span');
    s.className = cls;
    s.textContent = text;
    chrome.appendChild(s);
  };
  label('sem-code-filename', filename);
  label('sem-code-lang', lang);

  const status = document.createElement('span');
  status.className = 'sem-code-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');

  const copyOk = canCopy();
  const button = (act: string, text: string): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('data-act', act);
    b.textContent = text;
    chrome.appendChild(b);
    return b;
  };
  let wrapBtn: HTMLButtonElement | null = null;
  let renderBtn: HTMLButtonElement | null = null;
  let panel: HTMLDivElement | null = null;
  const seen = new Set<string>();
  flags.forEach((c) => {
    if (seen.has(c)) return; // options/controls overlap: one button per flag
    seen.add(c);
    if (c === 'copy' && copyOk) button('copy', 'Copy');
    if (c === 'paste' && canRead()) button('paste', 'Paste');
    if (c === 'save') button('save', 'Save');
    if (c === 'render' && !renderBtn) {
      renderBtn = button('render', 'Render');
      renderBtn.setAttribute('aria-pressed', 'false');
      // Rendered view of the listing (the listing is treated as HTML);
      // sits after the <pre>, shown only while data-render is set.
      panel = document.createElement('div');
      panel.className = 'sem-code-render';
      panel.hidden = true;
      el.appendChild(panel);
    }
    if (c === 'wrap' && !wrapBtn) {
      wrapBtn = button('wrap', 'Wrap');
      wrapBtn.setAttribute('aria-pressed', String(hasParam(el, 'wrap')));
    }
  });
  chrome.appendChild(status);
  el.insertBefore(chrome, el.firstChild);

  const repaint = (text: string): void => {
    code.textContent = text;
    wrapLines(code, parseMarks(param(el, 'mark'), text.split('\n').length));
    if (panel && !panel.hidden) panel.innerHTML = text;
  };

  chrome.addEventListener('click', (e) => {
    const act = (e.target as Element).closest('button')?.getAttribute('data-act');
    if (act === 'copy') copyText(listingOf(code), status);
    if (act === 'wrap' && wrapBtn) {
      const on = !hasParam(el, 'wrap');
      el.toggleAttribute('data-wrap', on);
      el.removeAttribute('wrap');
      wrapBtn.setAttribute('aria-pressed', String(on));
    }
    if (act === 'paste') {
      void readClipboardText(status).then((text) => { if (text) repaint(text); });
    }
    if (act === 'render' && renderBtn) {
      const on = renderBtn.getAttribute('aria-pressed') !== 'true';
      el.toggleAttribute('data-render', on);
      renderBtn.setAttribute('aria-pressed', String(on));
      if (panel) {
        panel.hidden = !on;
        if (on) panel.innerHTML = listingOf(code);
      }
    }
    if (act === 'save') {
      saveText(listingOf(code), saveName(lang));
      announce(status, 'Saved');
    }
  });

  if (pre.scrollWidth > pre.clientWidth) {
    pre.setAttribute('tabindex', '0');
    pre.setAttribute('aria-label', filename || 'code');
  }
}
