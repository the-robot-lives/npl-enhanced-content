/**
 * clipboard — copy with announcement, shared by sem-code (reading bundle)
 * and sem-md (Markdown bundle) so both copy buttons behave alike.
 *
 * Clipboard API first, `execCommand('copy')` on a hidden textarea as the
 * fallback (file:// documents in some browsers deny the async API). The
 * status region gets `Copied` / `Copy failed` and is cleared two seconds
 * later, so a `role="status"` live region announces once per click.
 */

function legacyCopy(text: string): boolean {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('aria-hidden', 'true');
  ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

/** Status messages are cleared two seconds after they land, once per click. */
const TIMERS = new WeakMap<HTMLElement, number>();

/** Announce through a `.sem-code-status` / `.sem-md-status` live region. */
export function announce(status: HTMLElement, msg: string): void {
  status.textContent = msg;
  const prev = TIMERS.get(status);
  if (prev) window.clearTimeout(prev);
  TIMERS.set(status, window.setTimeout(() => { status.textContent = ''; }, 2000));
}

export function copyText(text: string, status: HTMLElement): void {
  const done = (ok: boolean): void => announce(status, ok ? 'Copied' : 'Copy failed');
  const clip = navigator.clipboard;
  if (clip && typeof clip.writeText === 'function') {
    clip.writeText(text).then(() => done(true), () => done(legacyCopy(text)));
  } else {
    done(legacyCopy(text));
  }
}

/** Is any copy mechanism available? A button that cannot copy is not rendered. */
export const canCopy = (): boolean => !!(navigator.clipboard || document.queryCommandSupported?.('copy'));

/** Is clipboard READING available? Without it there is no paste button. */
export const canRead = (): boolean => !!(navigator.clipboard && typeof navigator.clipboard.readText === 'function');

/**
 * Read the clipboard for paste, announcing the outcome through `status`.
 * Resolves the clipboard text — `''` when the clipboard held nothing
 * (`Clipboard empty`) — or `null` when reading is unavailable or denied
 * (`Paste failed`). Callers replace their content only on a truthy text.
 */
export async function readClipboardText(status: HTMLElement): Promise<string | null> {
  const clip = navigator.clipboard;
  if (!clip || typeof clip.readText !== 'function') {
    announce(status, 'Paste failed');
    return null;
  }
  try {
    const text = await clip.readText();
    if (!text) {
      announce(status, 'Clipboard empty');
      return '';
    }
    announce(status, 'Pasted');
    return text;
  } catch {
    announce(status, 'Paste failed');
    return null;
  }
}
