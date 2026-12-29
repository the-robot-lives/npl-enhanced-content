import { SemElement } from './base.js';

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
 * `data-full-width` on the document element (STUB: the repo has no
 * existing full-width view infra yet — a host theme or the reader can
 * style/consume the attribute; every action also bubbles a composed
 * `sem-view-menu-action` CustomEvent with `detail.action` so hosts can
 * hook their own behaviour).
 */
let panelSeq = 0;

export class SemViewMenu extends SemElement {
  #wired = false;
  #keyboardOpen = false;
  #suppressFocusOpen = false;
  #trigger: HTMLButtonElement | null = null;
  #panel: HTMLElement | null = null;

  updated(): void {
    if (this.#wired) return;
    this.afterParse('sem-view-menu', () => this.#wire());
  }

  disconnectedCallback(): void {
    document.removeEventListener('click', this.#onDocClick, true);
    super.disconnectedCallback();
  }

  #wire(): void {
    if (this.#wired || !this.isConnected) return;
    this.#wired = true;
    // a host that copies wired DOM may carry stale generated chrome
    this.querySelectorAll(':scope > .sem-view-menu-trigger, :scope > .sem-view-menu-panel')
      .forEach((stale) => stale.remove());

    const panelId = `sem-view-menu-panel-${++panelSeq}`;
    const panel = document.createElement('div');
    panel.className = 'sem-view-menu-panel';
    panel.id = panelId;
    panel.hidden = true;
    panel.setAttribute('role', 'menu');
    panel.setAttribute('aria-label', 'View options');
    for (const action of ['full-width', 'print'] as const) {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'sem-view-menu-item';
      item.setAttribute('role', 'menuitem');
      item.dataset.action = action;
      item.textContent = action === 'print' ? 'Print view' : 'Full width';
      item.addEventListener('click', () => this.#run(action));
      panel.appendChild(item);
    }

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'sem-view-menu-trigger';
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', panelId);
    trigger.setAttribute('aria-haspopup', 'menu');
    trigger.textContent = 'View';
    trigger.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      this.#keyboardOpen = true;
      // already open via hover/focus: keyboard activation moves focus in
      const panel = this.#panel;
      if (panel && !panel.hidden) {
        panel.querySelector<HTMLButtonElement>('.sem-view-menu-item')?.focus();
      }
    });
    trigger.addEventListener('click', () => {
      if (this.#keyboardOpen) {
        // the keyboard path already opened it — swallow the click
        this.#keyboardOpen = false;
        return;
      }
      this.#panel?.hidden ? this.#open(false) : this.#close(true);
    });

    this.addEventListener('mouseenter', () => this.#open(false));
    this.addEventListener('mouseleave', () => this.#close());
    trigger.addEventListener('focus', () => {
      if (this.#suppressFocusOpen) return;
      this.#open(false);
    });
    trigger.addEventListener('blur', (e) => {
      const to = e.relatedTarget as Node | null;
      if (!to || !this.contains(to)) this.#close();
    });
    this.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.#close(true);
    });
    document.addEventListener('click', this.#onDocClick, true);

    this.#trigger = trigger;
    this.#panel = panel;
    this.appendChild(trigger);
    this.appendChild(panel);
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
    this.#keyboardOpen = false;
    this.#trigger?.setAttribute('aria-expanded', 'false');
    if (refocus) {
      // refocusing the trigger must not re-open through its focus listener
      this.#suppressFocusOpen = true;
      this.#trigger?.focus();
      this.#suppressFocusOpen = false;
    }
  }

  #run(action: 'full-width' | 'print'): void {
    if (action === 'print') window.print();
    else document.documentElement.toggleAttribute('data-full-width');
    this.dispatchEvent(
      new CustomEvent('sem-view-menu-action', {
        detail: { action },
        bubbles: true,
        composed: true,
      }),
    );
    this.#close();
  }
}

SemElement.register('sem-view-menu', SemViewMenu);
