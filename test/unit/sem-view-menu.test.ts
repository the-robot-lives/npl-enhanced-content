// @vitest-environment happy-dom
// Unit spec — src/lit/sem-view-menu.ts · the floating view-controls menu
//
// Feature: the view menu opens on hover/focus/tap, closes on Esc/blur/
//          outside click, and its actions drive print and full-width
//   Scenario: closed state leaves page content unobstructed (menu absent, only the trigger)
//   Scenario: hover opens the menu; leaving closes it
//   Scenario: focus opens the menu; blur closes it
//   Scenario: tap (click) opens the menu; outside click closes it
//   Scenario: keyboard open moves focus into the menu; Esc closes and refocuses the trigger
//   Scenario: Enter/Space reopen a keyboard-closed menu without running an action
//   Scenario: Enter on an already-open menu moves focus in; the next press activates
//   Scenario: ArrowDown/ArrowUp move focus across the items and wrap cyclically
//   Scenario: aria-expanded tracks the open state
//   Scenario: the print action invokes the owning document print hook and closes
//   Scenario: the full-width action toggles the view hook and closes
//   Scenario: full-width persists to localStorage and restores on a fresh mount
//   Scenario: toggling full-width off clears the persisted state
//   Scenario: a surviving sibling keeps the widened page when another menu disconnects
//   Scenario: the element ships its widening CSS (tables/code, print exempt)

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { SemViewMenu } from '../../src/lit/sem-view-menu.js';

async function mount(): Promise<SemViewMenu> {
  const el = document.createElement('sem-view-menu');
  document.body.appendChild(el);
  // happy-dom races its custom-element pipeline (sem-facts.test.ts):
  // upgrade only when the append did not, then let macrotasks deliver.
  if (!(el instanceof SemViewMenu)) customElements.upgrade(el);
  await new Promise((resolve) => setTimeout(resolve, 0));
  await (el as any).updateComplete;
  await (el as any).updateComplete;
  return el;
}

function triggerOf(el: SemViewMenu): HTMLButtonElement {
  return el.querySelector('button.sem-view-menu-trigger') as HTMLButtonElement;
}
function menuOf(el: SemViewMenu): HTMLElement {
  return el.querySelector('.sem-view-menu-panel') as HTMLElement;
}
function itemOf(el: SemViewMenu, action: string): HTMLButtonElement {
  return el.querySelector(`.sem-view-menu-item[data-action="${action}"]`) as HTMLButtonElement;
}

beforeEach(() => {
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-full-width');
  window.localStorage.removeItem('semtext.view.full-width');
  document.body.appendChild(Object.assign(document.createElement('main'), { id: 'page-content' }));
});

describe('sem-view-menu', () => {
  it('closed state leaves page content unobstructed', async () => {
    const el = await mount();
    const menu = menuOf(el);
    expect(triggerOf(el)).toBeTruthy();
    expect(menu.hidden).toBe(true);
    expect(triggerOf(el).getAttribute('aria-expanded')).toBe('false');
    expect(triggerOf(el).getAttribute('aria-controls')).toBe(menu.id);
    // nothing else renders — the trigger is the only chrome
    expect(el.children.length).toBe(2);
  });

  it('hover opens the menu; leaving closes it', async () => {
    const el = await mount();
    el.dispatchEvent(new Event('mouseenter'));
    expect(menuOf(el).hidden).toBe(false);
    expect(triggerOf(el).getAttribute('aria-expanded')).toBe('true');
    el.dispatchEvent(new Event('mouseleave'));
    expect(menuOf(el).hidden).toBe(true);
  });

  it('focus opens the menu; blur closes it', async () => {
    const el = await mount();
    triggerOf(el).focus();
    triggerOf(el).dispatchEvent(new FocusEvent('focus'));
    expect(menuOf(el).hidden).toBe(false);
    triggerOf(el).dispatchEvent(new FocusEvent('blur', { relatedTarget: document.body }));
    expect(menuOf(el).hidden).toBe(true);
  });

  it('tap opens the menu; outside click closes it', async () => {
    const el = await mount();
    triggerOf(el).click();
    expect(menuOf(el).hidden).toBe(false);
    document.body.querySelector('main')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(menuOf(el).hidden).toBe(true);
  });

  it('keyboard open moves focus into the menu; Esc closes and refocuses the trigger', async () => {
    const el = await mount();
    triggerOf(el).focus();
    triggerOf(el).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    expect(menuOf(el).hidden).toBe(false);
    expect(document.activeElement).toBe(itemOf(el, 'full-width'));
    itemOf(el, 'full-width').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    expect(menuOf(el).hidden).toBe(true);
    expect(document.activeElement).toBe(triggerOf(el));
  });

  it('Enter reopens a keyboard-closed menu without running an action', async () => {
    const el = await mount();
    triggerOf(el).focus();
    triggerOf(el).dispatchEvent(new FocusEvent('focus'));
    itemOf(el, 'full-width').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    expect(menuOf(el).hidden).toBe(true);
    const seen: string[] = [];
    el.addEventListener('sem-view-menu-action', (e: Event) =>
      seen.push((e as CustomEvent).detail.action),
    );
    triggerOf(el).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    expect(menuOf(el).hidden).toBe(false);
    expect(document.activeElement).toBe(itemOf(el, 'full-width'));
    expect(document.documentElement.hasAttribute('data-full-width')).toBe(false);
    expect(window.localStorage.getItem('semtext.view.full-width')).toBeNull();
    expect(seen).toEqual([]);
  });

  it('Enter on an open menu moves focus in; the next press activates', async () => {
    const el = await mount();
    triggerOf(el).focus();
    triggerOf(el).dispatchEvent(new FocusEvent('focus'));
    expect(menuOf(el).hidden).toBe(false);
    triggerOf(el).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    expect(document.activeElement).toBe(itemOf(el, 'full-width'));
    expect(menuOf(el).hidden).toBe(false);
    expect(document.documentElement.hasAttribute('data-full-width')).toBe(false);
    // focus sits on the item: a real activation (click/Enter) then toggles
    itemOf(el, 'full-width').click();
    expect(document.documentElement.hasAttribute('data-full-width')).toBe(true);
  });

  it('ArrowDown/ArrowUp move focus across items and wrap cyclically', async () => {
    const el = await mount();
    triggerOf(el).focus();
    triggerOf(el).dispatchEvent(new FocusEvent('focus'));
    triggerOf(el).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    const full = itemOf(el, 'full-width');
    const print = itemOf(el, 'print');
    expect(document.activeElement).toBe(full);
    triggerOf(el).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
    );
    expect(document.activeElement).toBe(print);
    triggerOf(el).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }),
    );
    expect(document.activeElement).toBe(full);
  });

  it('ArrowDown on the last item wraps to the first', async () => {
    const el = await mount();
    triggerOf(el).focus();
    triggerOf(el).dispatchEvent(new FocusEvent('focus'));
    itemOf(el, 'print').focus();
    expect(document.activeElement).toBe(itemOf(el, 'print'));
    itemOf(el, 'print').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
    );
    expect(document.activeElement).toBe(itemOf(el, 'full-width'));
  });

  it('the print action invokes the owning document print hook and closes', async () => {
    const el = await mount();
    let globalPrintCalls = 0;
    (window as any).print = () => { globalPrintCalls += 1; };
    const print = vi
      .spyOn(document.defaultView as Window, 'print')
      .mockImplementation(() => {});
    const seen: string[] = [];
    el.addEventListener('sem-view-menu-action', (e: Event) =>
      seen.push((e as CustomEvent).detail.action),
    );
    triggerOf(el).click();
    itemOf(el, 'print').click();
    expect(print).toHaveBeenCalledTimes(1);
    expect(globalPrintCalls).toBe(0);
    expect(seen).toContain('print');
    expect(menuOf(el).hidden).toBe(true);
  });

  it('the action event dispatches before print and can cancel it', async () => {
    const el = await mount();
    const order: string[] = [];
    let globalPrintCalls = 0;
    (window as any).print = () => { globalPrintCalls += 1; };
    const print = vi
      .spyOn(document.defaultView as Window, 'print')
      .mockImplementation(() => order.push('print'));
    el.addEventListener('sem-view-menu-action', (e: Event) => {
      order.push('event');
      e.preventDefault(); // host replaces the built-in print behaviour
    });
    triggerOf(el).click();
    itemOf(el, 'print').click();
    expect(order).toEqual(['event']); // event first; print was cancelled
    expect(print).not.toHaveBeenCalled();
    expect(globalPrintCalls).toBe(0);
    expect(menuOf(el).hidden).toBe(true);
  });

  it('the full-width action toggles the view hook and closes', async () => {
    const el = await mount();
    triggerOf(el).click();
    itemOf(el, 'full-width').click();
    // presence semantics: the attribute carries no value
    expect(document.documentElement.hasAttribute('data-full-width')).toBe(true);
    expect(menuOf(el).hidden).toBe(true);
    triggerOf(el).click();
    itemOf(el, 'full-width').click();
    expect(document.documentElement.hasAttribute('data-full-width')).toBe(false);
  });
  it('full-width persists to localStorage and restores on a fresh mount', async () => {
    const el = await mount();
    triggerOf(el).click();
    itemOf(el, 'full-width').click();
    expect(document.documentElement.hasAttribute('data-full-width')).toBe(true);
    expect(window.localStorage.getItem('semtext.view.full-width')).toBe('1');
    // a fresh mount (the reload case) restores the widened state
    const again = await mount();
    expect(document.documentElement.hasAttribute('data-full-width')).toBe(true);
    expect(itemOf(again, 'full-width').getAttribute('aria-checked')).toBe('true');
  });

  it('toggling full-width off clears the persisted state and aria-checked', async () => {
    const el = await mount();
    triggerOf(el).click();
    itemOf(el, 'full-width').click();
    itemOf(el, 'full-width').click();
    expect(document.documentElement.hasAttribute('data-full-width')).toBe(false);
    expect(window.localStorage.getItem('semtext.view.full-width')).toBeNull();
    expect(itemOf(el, 'full-width').getAttribute('aria-checked')).toBe('false');
  });

  it('a full-width toggle syncs aria-checked on sibling instances', async () => {
    const first = await mount();
    const second = await mount();
    triggerOf(first).click();
    itemOf(first, 'full-width').click();
    expect(itemOf(second, 'full-width').getAttribute('aria-checked')).toBe('true');
    itemOf(second, 'full-width').click();
    expect(itemOf(first, 'full-width').getAttribute('aria-checked')).toBe('false');
  });

  it('disconnect clears the widened page but keeps the preference', async () => {
    const el = await mount();
    triggerOf(el).click();
    itemOf(el, 'full-width').click();
    expect(document.documentElement.hasAttribute('data-full-width')).toBe(true);
    el.remove();
    expect(document.documentElement.hasAttribute('data-full-width')).toBe(false);
    // the user preference survives; restore-on-connect re-applies it
    expect(window.localStorage.getItem('semtext.view.full-width')).toBe('1');
    const back = await mount();
    expect(document.documentElement.hasAttribute('data-full-width')).toBe(true);
  });

  it('a surviving sibling keeps the widened page when another menu disconnects', async () => {
    const first = await mount();
    await mount();
    triggerOf(first).click();
    itemOf(first, 'full-width').click();
    expect(document.documentElement.hasAttribute('data-full-width')).toBe(true);
    first.remove();
    // the OTHER connected menu still owns the view: the attr survives
    expect(document.documentElement.hasAttribute('data-full-width')).toBe(true);
    document.querySelector('sem-view-menu')!.remove();
    // last menu gone: the page narrows, the user preference persists
    expect(document.documentElement.hasAttribute('data-full-width')).toBe(false);
    expect(window.localStorage.getItem('semtext.view.full-width')).toBe('1');
  });

  it('ships one widening stylesheet with table/code rules and print exempt', async () => {
    const el = await mount();
    const sheets = document.head.querySelectorAll('style[data-sem-view-menu-css]');
    expect(sheets.length).toBe(1);
    const css = sheets[0].textContent ?? '';
    expect(css).toContain('sem-view-menu full-width');
    expect(css).toContain('@media screen');
    expect(css).toContain(':root[data-full-width]');
    // widening targets the page containers ONLY while active: scoped
    // under the attribute, no !important overrides of host layout
    expect(css).toContain('body > main');
    expect(css).not.toContain('!important');
    expect(css).toMatch(/table/);
    expect(css).toMatch(/:is\(pre, sem-code, \.sem-code\)/);
    // the whole widening block is screen-only: print keeps normal width
    expect(css).not.toContain('@media print');
    // a second element reuses the same document-level sheet
    await mount();
    expect(document.head.querySelectorAll('style[data-sem-view-menu-css]').length).toBe(1);
  });
});
