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
//   Scenario: aria-expanded tracks the open state
//   Scenario: the print action invokes the print hook and closes
//   Scenario: the full-width action toggles the view hook and closes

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

  it('the print action invokes the print hook and closes', async () => {
    const el = await mount();
    const print = vi.fn();
    (window as any).print = print;
    const seen: string[] = [];
    el.addEventListener('sem-view-menu-action', (e: Event) =>
      seen.push((e as CustomEvent).detail.action),
    );
    triggerOf(el).click();
    itemOf(el, 'print').click();
    expect(print).toHaveBeenCalledTimes(1);
    expect(seen).toContain('print');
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
});
