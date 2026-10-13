// @vitest-environment happy-dom
// BDD unit spec — sem-code options + CDATA · source: spec/schema/sem-code.md
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import '../../src/lit/sem-code.js';
import { cdataSource } from '../../src/shared/cdata.js';

/* ------------------------------------------------------------------ *
 * Harness
 * ------------------------------------------------------------------ */

const clip = { text: '', deny: false };
let saved: { name: string } | null = null;

function stubClipboard(): void {
  Object.defineProperty(window.navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: vi.fn().mockResolvedValue(undefined),
      readText: vi.fn(() =>
        clip.deny ? Promise.reject(new Error('denied')) : Promise.resolve(clip.text)
      ),
    },
  });
}

function stubDownload(): void {
  const proto = HTMLAnchorElement.prototype as unknown as Record<string, unknown>;
  const original = proto.click as (() => void) | undefined;
  proto.click = function (this: HTMLAnchorElement) {
    saved = { name: this.download };
  };
  if (typeof URL.createObjectURL !== 'function') {
    (URL as unknown as Record<string, unknown>).createObjectURL = () => 'blob:unit';
    (URL as unknown as Record<string, unknown>).revokeObjectURL = () => {};
  }
  return () => {
    if (original) proto.click = original;
  };
}

async function mount(html: string, attrs: Record<string, string> = {}): Promise<HTMLElement> {
  const el = document.createElement('sem-code');
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.innerHTML = html;
  document.body.appendChild(el);
  await (el as { updateComplete?: Promise<unknown> }).updateComplete;
  await new Promise((r) => setTimeout(r, 0));
  return el;
}

const acts = (el: HTMLElement): string[] =>
  Array.from(el.querySelectorAll(':scope > .sem-code-chrome button'), (b) =>
    b.getAttribute('data-act')
  );

async function click(el: HTMLElement, act: string): Promise<void> {
  el.querySelector(`:scope > .sem-code-chrome button[data-act="${act}"]`)!.dispatchEvent(
    new MouseEvent('click', { bubbles: true })
  );
  await new Promise((r) => setTimeout(r, 0));
}

const status = (el: HTMLElement): string =>
  el.querySelector(':scope > .sem-code-chrome .sem-code-status')!.textContent;

/* ------------------------------------------------------------------ *
 * Scenarios
 * ------------------------------------------------------------------ */

describe('sem-code — CDATA content', () => {
  beforeEach(() => {
    stubClipboard();
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('keeps CDATA content verbatim — entities not decoded, whitespace intact', async () => {
    // HTML-parsed document: the CDATA arrives as a bogus comment. The
    // comment form ends at the first `>`, so the content carries none.
    const el = await mount('<pre><code><![CDATA[x < 10 & y   spaces]]></code></pre>');
    expect(el.querySelector('code')!.textContent).toBe('x < 10 & y   spaces');
  });

  it('unwraps the XML-parsed CDATASection form to the same verbatim source', () => {
    // happy-dom cannot build CDATASection nodes (its XML parser drops
    // them), so the XML form is exercised at the reader directly.
    const cdata = { nodeType: 4, nodeValue: 'a  b & <tag>' } as unknown as Node;
    const el = { childNodes: [cdata] } as unknown as Element;
    expect(cdataSource(el)).toBe('a  b & <tag>');
  });

  it('reports absent when no CDATA section is present', () => {
    const el = { childNodes: [{ nodeType: 3, nodeValue: 'plain' }] } as unknown as Element;
    expect(cdataSource(el)).toBe(null);
  });

  it('leaves non-CDATA content exactly as before', async () => {
    const el = await mount('<pre><code>const a = 1;\n  indented</code></pre>');
    expect(el.querySelector('code')!.textContent).toBe('const a = 1;\n  indented');
  });
});

describe('sem-code — options', () => {
  beforeEach(() => {
    stubClipboard();
    stubDownload();
    clip.text = '';
    clip.deny = false;
    saved = null;
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('adds one button per enabled option, in the order written', async () => {
    const el = await mount('<pre><code>x</code></pre>', {
      options: 'copy,render,save',
    });
    expect(acts(el)).toEqual(['copy', 'render', 'save']);
    el.querySelectorAll(':scope > .sem-code-chrome button').forEach((b) =>
      expect(b.getAttribute('type')).toBe('button')
    );
  });

  it('supports every option — copy, paste, render, save', async () => {
    const el = await mount('<pre><code>x</code></pre>', {
      options: 'paste,copy,render,save',
    });
    expect(acts(el)).toEqual(['paste', 'copy', 'render', 'save']);
  });

  it('ignores unknown flags and dedupes overlap with controls', async () => {
    const el = await mount('<pre><code>x</code></pre>', {
      options: 'copy,render,nope',
      controls: 'copy,wrap',
    });
    expect(acts(el)).toEqual(['copy', 'render', 'wrap']);
  });

  it('defaults to copy only when neither attribute is set', async () => {
    const el = await mount('<pre><code>x</code></pre>');
    expect(acts(el)).toEqual(['copy']);
  });

  it('paste replaces the listing with the clipboard text', async () => {
    clip.text = 'NEW first\n  second';
    const el = await mount('<pre><code>old</code></pre>', { options: 'paste' });
    await click(el, 'paste');
    expect(el.querySelector('code')!.textContent).toBe('NEW first\n  second');
    expect(status(el)).toBe('Pasted');
  });

  it('paste with an empty clipboard announces "Clipboard empty" and keeps the listing', async () => {
    const el = await mount('<pre><code>kept</code></pre>', { options: 'paste' });
    await click(el, 'paste');
    expect(status(el)).toBe('Clipboard empty');
    expect(el.querySelector('code')!.textContent).toBe('kept');
  });

  it('paste from a denied read announces "Paste failed"', async () => {
    clip.deny = true;
    const el = await mount('<pre><code>kept</code></pre>', { options: 'paste' });
    await click(el, 'paste');
    expect(status(el)).toBe('Paste failed');
  });

  it('save downloads code.<lang> — the file name from the lang attribute', async () => {
    const el = await mount('<pre><code>x</code></pre>', { options: 'save', lang: 'ts' });
    await click(el, 'save');
    expect(saved!.name).toBe('code.ts');
  });

  it('save without a usable lang downloads code.txt', async () => {
    const el = await mount('<pre><code>x</code></pre>', { options: 'save' });
    await click(el, 'save');
    expect(saved!.name).toBe('code.txt');
  });

  it('render toggles the rendered view and reflects aria-pressed', async () => {
    // Escaped markup in a plain-text listing: the listing IS `<b>hi</b>`.
    const el = await mount('<pre><code>&lt;b&gt;hi&lt;/b&gt;</code></pre>', {
      options: 'render',
    });
    const btn = el.querySelector<HTMLButtonElement>('[data-act="render"]')!;
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    await click(el, 'render');
    expect(el.hasAttribute('data-render')).toBe(true);
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    const panel = el.querySelector<HTMLDivElement>('.sem-code-render')!;
    expect(panel.hidden).toBe(false);
    expect(panel.innerHTML).toBe('<b>hi</b>');
    await click(el, 'render');
    expect(el.hasAttribute('data-render')).toBe(false);
    expect(panel.hidden).toBe(true);
  });
});
