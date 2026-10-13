// @vitest-environment happy-dom
// Unit spec — src/lit/sem-inline-block.ts · the fenced code block
//
// Feature: a plain pre, a copy bar, and the snippet menu (Copy snippet,
//          Copy as HTML) over a verbatim listing
//          (spec/schema/sem-inline-block.md, lit tier)
//   Scenario: authored text moves once into pre>code, byte-identical
//   Scenario: an authored pre is used as-is, never double-wrapped
//   Scenario: the copy bar is the first child with a Copy button + live region
//   Scenario: the bar's Copy writes the verbatim listing, chrome excluded
//   Scenario: the menu offers Copy snippet and Copy as HTML; both write
//   Scenario: hover opens, right click opens, Escape closes back to the block
//   Scenario: keyboard — Enter opens into the first item, focus cycles the items
//   Scenario: zero-JS / no clipboard — plain pre block, no bar, no menu

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '../../src/lit/sem-inline-block.js';
import type { SemInlineBlock } from '../../src/lit/sem-inline-block.js';

const writeText = vi.fn(() => Promise.resolve());

async function block(html: string): Promise<SemInlineBlock> {
  const el = document.createElement('sem-inline-block') as SemInlineBlock;
  el.innerHTML = html;
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

const menu = (el: SemInlineBlock) => el.querySelector('.sem-menu')!;

beforeEach(() => {
  document.body.innerHTML = '';
  Object.defineProperty(window.navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.clearAllMocks();
});

describe('sem-inline-block rendering', () => {
  it('moves authored text once into pre>code, byte-identical', async () => {
    const el = await block('npm ci\nnpm run test:unit');
    expect(el.hasAttribute('data-sem-upgraded')).toBe(true);
    const pre = el.querySelector(':scope > pre')!;
    expect(pre.textContent).toBe('npm ci\nnpm run test:unit');
    expect(el.querySelectorAll('pre')).toHaveLength(1);
  });

  it('uses an authored pre as-is', async () => {
    const el = await block('<pre><code>npm ci</code></pre>');
    expect(el.querySelectorAll(':scope > pre')).toHaveLength(1);
    expect(el.querySelector('pre code')!.textContent).toBe('npm ci');
  });

  it('the copy bar is the first child: Copy button + status live region', async () => {
    const el = await block('x');
    const bar = el.querySelector(':scope > .sem-inline-block-bar')!;
    expect(el.firstChild).toBe(bar);
    const btn = bar.querySelector('button[data-act="copy"]')!;
    expect(btn.textContent).toBe('Copy');
    expect(btn.getAttribute('type')).toBe('button');
    const status = bar.querySelector('.sem-inline-block-status')!;
    expect(status.getAttribute('role')).toBe('status');
    expect(el.getAttribute('tabindex')).toBe('0');
    expect(el.getAttribute('aria-haspopup')).toBe('menu');
  });

  it('zero-JS / no clipboard: plain pre block, no bar, no menu, no tab stop', async () => {
    Object.defineProperty(window.navigator, 'clipboard', { value: undefined, configurable: true });
    (document as unknown as { queryCommandSupported: () => boolean }).queryCommandSupported = () => false;
    const el = await block('npm ci');
    expect(el.querySelector('.sem-inline-block-bar, .sem-menu')).toBeNull();
    expect(el.getAttribute('tabindex')).toBeNull();
    expect(el.querySelector('pre')!.textContent).toBe('npm ci');
  });
});

describe('sem-inline-block copying', () => {
  it('the bar Copy writes the verbatim listing, chrome excluded', async () => {
    const el = await block('a &lt; b\n');
    (el.querySelector('.sem-inline-block-bar button') as HTMLButtonElement).click();
    expect(writeText).toHaveBeenCalledWith('a < b\n');
    await Promise.resolve();
    expect(el.querySelector('.sem-inline-block-status')!.textContent).toBe('Copied');
  });

  it('the menu offers Copy snippet and Copy as HTML; both write', async () => {
    const el = await block('a &lt; b');
    el.dispatchEvent(new Event('pointerenter'));
    const items = Array.from(menu(el).querySelectorAll('button[data-act]')).map((b) => b.getAttribute('data-act'));
    expect(items).toEqual(['copy-snippet', 'copy-html']);

    (menu(el).querySelector('button[data-act="copy-snippet"]') as HTMLButtonElement).click();
    expect(writeText).toHaveBeenLastCalledWith('a < b');
    expect(menu(el).hidden).toBe(true); // activation closes; reopen for the second item

    el.dispatchEvent(new Event('pointerenter'));
    (menu(el).querySelector('button[data-act="copy-html"]') as HTMLButtonElement).click();
    expect(writeText).toHaveBeenLastCalledWith('<pre><code>a &lt; b</code></pre>');
    expect(menu(el).hidden).toBe(true);
  });
});

describe('sem-inline-block menu', () => {
  it('hover opens, right click opens, Escape closes back to the block', async () => {
    const el = await block('x');
    el.dispatchEvent(new Event('pointerenter'));
    expect(menu(el).hidden).toBe(false);
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(menu(el).hidden).toBe(true);
    expect(document.activeElement).toBe(el);

    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 8, clientY: 8 }));
    expect(menu(el).hidden).toBe(false);
  });

  it('keyboard: Enter opens into the first item, ArrowDown cycles, activation closes', async () => {
    const el = await block('x');
    el.focus();
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const first = menu(el).querySelector('button')!;
    expect(document.activeElement).toBe(first);

    menu(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    const items = menu(el).querySelectorAll('button');
    expect(document.activeElement).toBe(items[1]);

    (items[0] as HTMLButtonElement).click();
    expect(menu(el).hidden).toBe(true);
    expect(document.activeElement).toBe(el);
  });
});
