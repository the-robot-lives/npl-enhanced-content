/**
 * context-menu — the snippet menu shared by sem-inline and
 * sem-inline-block (spec/schema/sem-inline*.md).
 *
 * One menu per element, appended inside the host (light DOM, `.sem-menu`).
 * It exists only once the script installed it, so the zero-JS document is
 * a plain code span / code block with no menu. Items are real buttons
 * (`role="menuitem"`), so Tab reaches them and Enter runs them; the host
 * element carries `tabindex="0"` + `aria-haspopup="menu"` once wired, and
 * Enter opens with focus moved into the menu. Escape — anywhere inside the
 * element — closes and returns focus to the host. The menu also opens on
 * hover (`pointerenter`) and on right click (`contextmenu`, which it
 * claims with preventDefault), and closes on pointerleave or on a press
 * outside the element. Copy announcements go through the menu's
 * `role="status"` live region, shared with the host's copy bar.
 *
 * The caller owns the actions: `run(act, status)` receives the activated
 * item's `data-act` and the status region to announce through.
 */

import { copyText } from './clipboard.js';

export interface SemMenuItem {
  /** `data-act` token handed back to `run` — `copy-snippet`, `copy-html`. */
  act: string;
  label: string;
}

export interface SemContextMenu {
  root: HTMLDivElement;
  status: HTMLElement;
  /** Show the menu; `focusFirst` moves keyboard focus to the first item,
   *  `at` positions it at pointer coordinates (viewport space). */
  show(focusFirst: boolean, at?: { x: number; y: number }): void;
  /** Hide the menu; `refocus` returns focus to the host element. */
  hide(refocus: boolean): void;
  readonly isOpen: boolean;
  /** Remove the menu and every listener — element teardown. */
  dispose(): void;
}

export function installContextMenu(
  host: HTMLElement,
  items: SemMenuItem[],
  run: (act: string, status: HTMLElement) => void,
): SemContextMenu {
  const doc = host.ownerDocument;

  const root = doc.createElement('div');
  root.className = 'sem-menu';
  root.setAttribute('role', 'menu');
  root.hidden = true;
  for (const item of items) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.setAttribute('data-act', item.act);
    b.textContent = item.label;
    root.appendChild(b);
  }
  const status = doc.createElement('span');
  status.className = 'sem-menu-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  root.appendChild(status);
  host.appendChild(root);

  let open = false;
  const show = (focusFirst: boolean, at?: { x: number; y: number }): void => {
    if (at) {
      const box = host.getBoundingClientRect();
      // pointer space → host-relative, clamped into the element box
      const left = Math.max(0, at.x - box.left);
      const top = Math.max(0, at.y - box.top);
      root.style.left = `${Math.round(left)}px`;
      root.style.top = `${Math.round(top)}px`;
    }
    root.hidden = false;
    open = true;
    if (focusFirst) {
      (root.querySelector('button') as HTMLElement | null)?.focus();
    }
  };

  const hide = (refocus: boolean): void => {
    if (!open) return;
    root.hidden = true;
    open = false;
    if (refocus) host.focus();
  };

  const onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
    show(false, { x: e.clientX, y: e.clientY });
  };
  const onPointerEnter = (): void => show(false);
  const onPointerLeave = (): void => hide(false);
  const onHostKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') hide(true);
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      show(true);
    }
  };
  const onMenuKey = (e: KeyboardEvent): void => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const buttons = Array.from(root.querySelectorAll('button'));
    const i = buttons.indexOf(doc.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    const next = buttons[(i + (e.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length];
    next.focus();
  };
  const onItemClick = (e: MouseEvent): void => {
    const b = (e.target as Element).closest('button[data-act]');
    if (!b) return;
    run(b.getAttribute('data-act') || '', status);
    hide(true);
  };
  const onDocPress = (e: Event): void => {
    if (!host.contains(e.target as Node)) hide(false);
  };

  host.addEventListener('contextmenu', onContextMenu);
  host.addEventListener('pointerenter', onPointerEnter);
  host.addEventListener('pointerleave', onPointerLeave);
  host.addEventListener('keydown', onHostKey);
  root.addEventListener('keydown', onMenuKey);
  root.addEventListener('click', onItemClick);
  doc.addEventListener('pointerdown', onDocPress, true);

  return {
    root,
    status,
    show,
    hide,
    get isOpen(): boolean {
      return open;
    },
    dispose(): void {
      hide(false);
      host.removeEventListener('contextmenu', onContextMenu);
      host.removeEventListener('pointerenter', onPointerEnter);
      host.removeEventListener('pointerleave', onPointerLeave);
      host.removeEventListener('keydown', onHostKey);
      root.removeEventListener('keydown', onMenuKey);
      root.removeEventListener('click', onItemClick);
      doc.removeEventListener('pointerdown', onDocPress, true);
      root.remove();
    },
  };
}

/** `copyText` re-exported so the elements take one import for menu wiring. */
export { copyText };
