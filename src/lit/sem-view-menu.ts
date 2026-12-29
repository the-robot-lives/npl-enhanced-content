import { SemElement } from './base.js';
import { readLocal, writeLocal, removeLocal } from '../shared/state.js';
import { mk } from '../shared/mkelem.js';

/** Persisted full-width preference — `semtext.` prefix per bind.ts. */
const FULL_WIDTH_KEY = 'semtext.view.full-width';

/**
 * sem-view-menu — the floating header view controls (SEMTEX-083).
 *
 * Light DOM per PRD §4 rule 5. The element renders NOTHING on its own:
 * the trigger button and the panel are generated chrome, so a page
 * without JavaScript shows nothing that covers or obscures content
 * (progressive enhancement — the menu is an enhancement, never a
 * dependency).
 *
 * Disclosure pattern (same a11y contract as sem-reveal): a real
 * `<button>` trigger with `aria-expanded` + `aria-controls`; the panel
 * carries `hidden` while closed, so closed state is exactly one small
 * trigger — no overlay, no reserved space. Opens on hover, focus or
 * tap; closes on Esc, blur (focus leaving the element) or an outside
 * click. Keyboard-open moves focus to the first item; Esc returns it
 * to the trigger. Hover-open leaves focus alone.
 *
 * Actions: `print` runs the same mechanism the sem-reader print control
 * uses (window.print — src/reading/reader.ts); `full-width` toggles
 * `data-full-width` on the document element AND is real: the element
 * ships the widening CSS itself (injected light-DOM <style>, one per
 * document, sem-terminal precedent) so it works with no host page and
 * from file:// — hosts override the widened measure via
 * `--sem-full-width-measure`. Print is exempt (@media screen only).
 * The choice persists through the shared safe storage accessor and is
 * restored on upgrade. Every action also bubbles a composed
 * `sem-view-menu-action` CustomEvent with `detail.action` so hosts can
 * hook their own behaviour.
 */
/** Widening stylesheet, shipped by the element (host-independent). */
const FULL_WIDTH_CSS = `/* ── sem-view-menu full-width ── */
@media screen {
  :root[data-full-width] :is(sem-enhanced-document, .sem-enhanced-document, body > main, body > article) {
    max-width: var(--sem-full-width-measure, none);
    margin-inline: auto;
  }
  :root[data-full-width] :is(sem-enhanced-document, .sem-enhanced-document) table { width: 100%; max-width: 100%; }
  :root[data-full-width] :is(sem-enhanced-document, .sem-enhanced-document) :is(pre, sem-code, .sem-code) { max-width: 100%; }
}`;
let panelSeq = 0;

export class SemViewMenu extends SemElement {
  static #cssWarned = false;
  #wired = false;
  #controller: AbortController | null = null;
  #suppressFocusOpen = false;
  #trigger: HTMLButtonElement | null = null;
  #panel: HTMLElement | null = null;

  updated(): void {
    if (this.#wired) return;
    this.afterParse('sem-view-menu', () => this.#wire());
  }

  disconnectedCallback(): void {
    // one abort tears down EVERY listener #wire added (element hover/
    // sync handlers included), so a reconnect never stacks duplicates
    this.#controller?.abort();
    this.#controller = null;
    // never leave the page widened with no visible control: drop the
    // active attribute (the localStorage preference survives reloads —
    // restore-on-connect re-applies it when a menu is present again)
    // — but only when no OTHER connected menu still owns the view
    const doc = this.ownerDocument;
    const others = doc ? [...doc.querySelectorAll('sem-view-menu')] : [];
    if (!others.some((el) => el !== this && el.isConnected)) {
      doc?.documentElement.removeAttribute('data-full-width');
    }
    // allow #wire to re-run on reconnect (fresh controller per wire)
    this.#wired = false;
    super.disconnectedCallback();
  }

  #wire(): void {
    if (this.#wired || !this.isConnected) return;
    this.#wired = true;
    const signal = (this.#controller ??= new AbortController()).signal;
    // a host that copies wired DOM may carry stale generated chrome
    this.querySelectorAll(':scope > .sem-view-menu-trigger, :scope > .sem-view-menu-panel')
      .forEach((stale) => stale.remove());
    this.#injectCss();

    const panelId = `sem-view-menu-panel-${++panelSeq}`;
    const panel = mk(this.ownerDocument, 'div', 'sem-view-menu-panel');
    panel.id = panelId;
    panel.hidden = true;
    panel.setAttribute('role', 'menu');
    panel.setAttribute('aria-label', 'View options');
    for (const action of ['full-width', 'print'] as const) {
      const item = mk(this.ownerDocument, 'button');
      item.type = 'button';
      item.className = 'sem-view-menu-item';
      item.dataset.action = action;
      if (action === 'full-width') {
        // checkbox-style item: state is announced, not just toggled
        item.setAttribute('role', 'menuitemcheckbox');
        item.setAttribute('aria-checked', 'false');
        item.textContent = 'Full width';
      } else {
        item.setAttribute('role', 'menuitem');
        item.textContent = 'Print view';
      }
      item.addEventListener('click', () => this.#run(action), { signal });
      panel.appendChild(item);
    }

    const trigger = mk(this.ownerDocument, 'button');
    trigger.type = 'button';
    trigger.className = 'sem-view-menu-trigger';
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', panelId);
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.textContent = 'View';
    trigger.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      // preventDefault suppresses the browser's synthesized trigger click:
      // the keyboard path opens and focuses itself, never double-fires.
      e.preventDefault();
      const panel = this.#panel;
      if (panel && !panel.hidden) {
        // focus-opened: first press moves focus in, the next one activates
        panel.querySelector<HTMLButtonElement>('.sem-view-menu-item')?.focus();
        return;
      }
      // closed after Esc or an activation: Enter/Space must reopen it
      this.#open(true);
    }, { signal });
    trigger.addEventListener('click', () => {
      this.#panel?.hidden ? this.#open(false) : this.#close(true);
    }, { signal });

    this.addEventListener('mouseenter', () => this.#open(false), { signal });
    this.addEventListener('mouseleave', () => {
      // focus on a menu item must not be dropped by a hover-out
      const focused = this.ownerDocument.activeElement;
      if (focused instanceof Node && this.contains(focused)) return;
      this.#close();
    }, { signal });
    trigger.addEventListener('focus', () => {
      if (this.#suppressFocusOpen) return;
      this.#open(false);
    }, { signal });
    trigger.addEventListener('blur', (e) => {
      const to = e.relatedTarget as Node | null;
      if (!to || !this.contains(to)) this.#close();
    }, { signal });
    this.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.#close(true);
      const panel = this.#panel;
      if (!panel || panel.hidden) return;
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const items = [...panel.querySelectorAll<HTMLButtonElement>('.sem-view-menu-item')];
      if (items.length === 0) return;
      const dir = e.key === 'ArrowDown' ? 1 : -1;
      const current = items.indexOf(this.ownerDocument.activeElement as HTMLButtonElement);
      const next =
        current === -1 ? (dir === 1 ? 0 : items.length - 1) : (current + dir + items.length) % items.length;
      e.preventDefault();
      items[next]!.focus();
    }, { signal });
    this.ownerDocument.addEventListener('click', this.#onDocClick, { capture: true, signal });

    this.#trigger = trigger;
    this.#panel = panel;
    this.appendChild(trigger);
    this.appendChild(panel);
    // restore the persisted choice BEFORE any event can toggle it
    if (readLocal(FULL_WIDTH_KEY) === '1') {
      this.ownerDocument.documentElement.setAttribute('data-full-width', '');
      this.#syncChecked();
    }
    // sibling instances keep aria-checked in step (one view per page)
    this.addEventListener('sem-view-menu-sync', () => this.#syncChecked(), { signal });
  }

  /** The widening stylesheet: one <style> per document, marker-guarded. */
  #injectCss(): void {
    const doc = this.ownerDocument;
    if (doc === null || typeof doc.createElement !== 'function') return;
    if (doc.querySelector('style[data-sem-view-menu-css]')) return;
    const sheet = doc.createElement('style');
    sheet.setAttribute('data-sem-view-menu-css', '');
    sheet.textContent = FULL_WIDTH_CSS;
    // head can be missing (detached/quirky documents) — documentElement
    // is the last-resort parent so widening never silently skips
    (doc.head ?? doc.documentElement).appendChild(sheet);
    if (!doc.head && !SemViewMenu.#cssWarned) {
      SemViewMenu.#cssWarned = true;
      console.warn('sem-view-menu: doc.head unavailable — widening style appended to documentElement');
    }
  }

  /** aria-checked on the checkbox item follows the html attribute. */
  #syncChecked(): void {
    const on = this.ownerDocument.documentElement.hasAttribute('data-full-width');
    this.#panel
      ?.querySelector<HTMLButtonElement>('.sem-view-menu-item[data-action="full-width"]')
      ?.setAttribute('aria-checked', on ? 'true' : 'false');
  }

  #onDocClick = (e: Event): void => {
    if (!this.#panel?.hidden && e.target instanceof Node && !this.contains(e.target)) {
      this.#close();
    }
  };

  #open(keyboard: boolean): void {
    if (!this.#panel?.hidden) return;
    this.#panel.hidden = false;
    this.#trigger?.setAttribute('aria-expanded', 'true');
    if (keyboard) {
      const first = this.#panel.querySelector<HTMLButtonElement>('.sem-view-menu-item');
      first?.focus();
    }
  }

  #close(refocus = false): void {
    const panel = this.#panel;
    if (!panel || panel.hidden) return;
    panel.hidden = true;
    this.#trigger?.setAttribute('aria-expanded', 'false');
    if (refocus) {
      // refocusing the trigger must not re-open through its focus listener
      this.#suppressFocusOpen = true;
      this.#trigger?.focus();
      this.#suppressFocusOpen = false;
    }
  }

  #run(action: 'full-width' | 'print'): void {
    // hosts hook (or replace) ANY built-in: the cancelable event dispatches
    // FIRST — cancelling (event.preventDefault) skips the full-width
    // toggle+persist AND print alike, detail/shape unchanged
    const event = new CustomEvent('sem-view-menu-action', {
      detail: { action },
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    this.dispatchEvent(event);
    if (event.defaultPrevented) return this.#close();
    if (action === 'full-width') {
      const on = this.ownerDocument.documentElement.toggleAttribute('data-full-width');
      // persist the choice, fail-open: storage-off pages still widen
      if (on) writeLocal(FULL_WIDTH_KEY, '1');
      else removeLocal(FULL_WIDTH_KEY);
      // every instance in the document re-reads the shared attribute
      for (const menu of this.ownerDocument.querySelectorAll('sem-view-menu')) {
        menu.dispatchEvent(new Event('sem-view-menu-sync'));
      }
    } else if (action === 'print') {
      this.ownerDocument.defaultView?.print();
    }
    this.#close();
  }
}

SemElement.register('sem-view-menu', SemViewMenu);
