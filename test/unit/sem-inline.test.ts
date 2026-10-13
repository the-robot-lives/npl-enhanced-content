// @vitest-environment happy-dom
// Unit spec — src/lit/sem-inline.ts · the inline code span + snippet menu
//
// Feature: the element itself is the code span in every tier; script adds
//          only the snippet menu (spec/schema/sem-inline.md, lit tier)
//   Scenario: renders as itself — light DOM, authored text untouched, menu at rest hidden
//   Scenario: the span is a tab stop with aria-haspopup only once wired
//   Scenario: hover opens the menu, pointerleave closes it
//   Scenario: right click opens the menu at the pointer and claims the event
//   Scenario: keyboard — Enter opens into the first item, Escape closes back to the span
//   Scenario: Copy snippet writes the verbatim text, chrome excluded, and closes
//   Scenario: zero-JS / no clipboard — plain code span, no menu, no tab stop

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '../../src/lit/sem-inline.js';
import type { SemInline } from '../../src/lit/sem-inline.js';

const writeText = vi.fn(() => Promise.resolve());

async function inline(html: string): Promise<SemInline> {
  const el = document.createElement('sem-inline') as SemInline;
  el.innerHTML = html;
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
}

const menu = (el: SemInline) => el.querySelector('.sem-menu')!;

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

describe('sem-inline rendering', () => {
  it('renders as itself: content untouched, menu hidden at rest', async () => {
    const el = await inline('a &lt; b');
    expect(el.hasAttribute('data-sem-upgraded')).toBe(true);
    expect(el.textContent).toContain('a < b');
    expect(el.querySelector('pre, code, .sem-inline-body')).toBeNull();
    expect(menu(el).hidden).toBe(true);
    expect(menu(el).getAttribute('role')).toBe('menu');
  });

  it('is a tab stop with aria-haspopup once wired', async () => {
    const el = await inline('x');
    expect(el.getAttribute('tabindex')).toBe('0');
    expect(el.getAttribute('aria-haspopup')).toBe('menu');
  });

  it('zero-JS / no clipboard: plain code span, no menu, no tab stop', async () => {
    Object.defineProperty(window.navigator, 'clipboard', { value: undefined, configurable: true });
    (document as unknown as { queryCommandSupported: () => boolean }).queryCommandSupported = () => false;
    const el = await inline('plain span');
    expect(el.querySelector('.sem-menu')).toBeNull();
    expect(el.getAttribute('tabindex')).toBeNull();
    expect(el.textContent).toBe('plain span');
  });
});

describe('sem-inline menu', () => {
  it('opens on hover and closes on pointerleave', async () => {
    const el = await inline('x');
    el.dispatchEvent(new Event('pointerenter'));
    expect(menu(el).hidden).toBe(false);
    el.dispatchEvent(new Event('pointerleave'));
    expect(menu(el).hidden).toBe(true);
  });

  it('opens on right click at the pointer and claims the event', async () => {
    const el = await inline('x');
    const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 12 });
    el.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(menu(el).hidden).toBe(false);
    expect(menu(el).style.left).toBe('40px');
    expect(menu(el).style.top).toBe('12px');
  });

  it('keyboard: Enter opens into the first item, Escape closes back to the span', async () => {
    const el = await inline('x');
    el.focus();
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(menu(el).hidden).toBe(false);
    expect(document.activeElement).toBe(menu(el).querySelector('button'));

    menu(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(menu(el).hidden).toBe(true);
    expect(document.activeElement).toBe(el);
  });

  it('Copy snippet writes the verbatim text minus chrome, then closes', async () => {
    const el = await inline('a &lt; b');
    el.dispatchEvent(new Event('pointerenter'));
    (menu(el).querySelector('button[data-act="copy-snippet"]') as HTMLButtonElement).click();
    expect(writeText).toHaveBeenCalledWith('a < b');
    expect(menu(el).hidden).toBe(true);
    await Promise.resolve();
    expect(menu(el).querySelector('.sem-menu-status')!.textContent).toBe('Copied');
  });

  it('Escape on the span closes an open menu', async () => {
    const el = await inline('x');
    el.dispatchEvent(new Event('pointerenter'));
    expect(menu(el).hidden).toBe(false);
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(menu(el).hidden).toBe(true);
  });
});
