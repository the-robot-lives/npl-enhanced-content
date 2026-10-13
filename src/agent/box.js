/**
 * box — Unicode box drawing for the semtext CLI: continuous rules, one
 * row per line, widths computed per character.
 *
 * Plain JavaScript on purpose, same convention as tui-state.js: bins load
 * plain-JS src modules directly, and everything here is pure string math —
 * no terminal, no ANSI, no environment. Color is applied by the caller
 * around `box`/`table` output, never inside it, so piped output keeps the
 * identical layout with zero escapes.
 *
 * Two rules the whole module exists to enforce:
 *   - every frame line is exactly `outerWidth` display cells wide — the
 *     left and right borders always land in the same column (widths are
 *     counted per character: East Asian wide glyphs count 2, combining
 *     marks 0, box-drawing glyphs and Latin text 1);
 *   - a box is `top + rows + bottom` with no blank row between any of
 *     them, and horizontal rules are unbroken strings of `─` joined at
 *     corners/tees — never a row of spaces or a split rule.
 */

/** East Asian Wide / Fullwidth ranges that occupy two terminal cells. */
function isWide(cp) {
  return (
    (cp >= 0x1100 && cp <= 0x115f) || // Hangul Jamo init. consonants
    (cp >= 0x2e80 && cp <= 0x303e) || // CJK rad., Kangxi, ideographic desc.
    (cp >= 0x3041 && cp <= 0x33ff) || // Hiragana..CJK symbols/punct
    (cp >= 0x3400 && cp <= 0x4dbf) || // CJK ext A
    (cp >= 0x4e00 && cp <= 0x9fff) || // CJK unified
    (cp >= 0xa000 && cp <= 0xa4cf) || // Yi
    (cp >= 0xac00 && cp <= 0xd7a3) || // Hangul syllables
    (cp >= 0xf900 && cp <= 0xfaff) || // CJK compat ideographs
    (cp >= 0xfe30 && cp <= 0xfe4f) || // CJK compat forms
    (cp >= 0xff00 && cp <= 0xff60) || // fullwidth ASCII variants
    (cp >= 0xffe0 && cp <= 0xffe6) || // fullwidth signs
    (cp >= 0x20000 && cp <= 0x2ffef) || // CJK ext B..
    (cp >= 0x30000 && cp <= 0x3134f) // CJK ext G/H
  );
}

/** Combining marks and zero-width controls occupy no cell of their own. */
function isZeroWidth(cp) {
  return (
    (cp >= 0x0300 && cp <= 0x036f) || // combining diacritical marks
    (cp >= 0x1ab0 && cp <= 0x1aff) ||
    (cp >= 0x200b && cp <= 0x200f) || // zero-width space/joiners/marks
    cp === 0xfeff || // BOM
    (cp >= 0xfe20 && cp <= 0xfe2f) // combining half marks
  );
}

/** Display width of a single code point: 2 wide · 0 invisible · else 1. */
export function charWidth(ch) {
  const cp = typeof ch === 'number' ? ch : ch.codePointAt(0);
  if (cp === undefined || cp === 0) return 0;
  if (isZeroWidth(cp)) return 0;
  if (isWide(cp)) return 2;
  return 1;
}

/** Display width of a string, summed per code point (not per UTF-16 unit). */
export function strWidth(s) {
  let w = 0;
  for (const ch of String(s)) w += charWidth(ch);
  return w;
}

/**
 * Fit a string into `width` display cells, truncating (with a trailing
 * `…`) rather than wrapping. Never returns a string wider than `width`.
 */
export function fitWidth(s, width) {
  if (width <= 0) return '';
  const str = String(s);
  if (strWidth(str) <= width) return str;
  // Truncating: the final cell belongs to the ellipsis.
  let out = '';
  let w = 0;
  for (const ch of str) {
    const cw = charWidth(ch);
    if (w + cw >= width) break;
    out += ch;
    w += cw;
  }
  return out + '…';
}

/** Pad `s` (truncating when too wide) to exactly `width` display cells. */
export function padWidth(s, width) {
  const fitted = strWidth(s) > width ? fitWidth(s, width) : String(s);
  const need = width - strWidth(fitted);
  return fitted + ' '.repeat(Math.max(0, need));
}

/**
 * Wrap a paragraph to `width` cells. A wide glyph is never split across
 * rows; every returned row is at most `width` cells wide — one logical
 * line per terminal row.
 */
export function wrapText(s, width) {
  const text = String(s);
  if (width <= 0) return [text];
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines = [];
  let cur = '';
  for (let word of words) {
    // A single word wider than the column: hard-split it per character.
    while (strWidth(word) > width) {
      let head = '';
      for (const ch of word) {
        if (strWidth(head) + charWidth(ch) > width) break;
        head += ch;
      }
      if (cur) {
        lines.push(cur);
        cur = '';
      }
      lines.push(head);
      word = word.slice(head.length);
    }
    const cand = cur ? `${cur} ${word}` : word;
    if (strWidth(cand) <= width) cur = cand;
    else {
      if (cur) lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

/** One continuous horizontal rule, `left` + fill* + `right`, exact outer width. */
export function hrule(outerWidth, left = '─', right = '─', fill = '─') {
  const body = Math.max(0, outerWidth - strWidth(left) - strWidth(right));
  return left + fill.repeat(body) + right;
}

/**
 * A framed box. `lines` are the logical content lines; each is wrapped to
 * the inner width (so a long line becomes several rows, still one row
 * each) and padded to it. Returns top border, content rows, bottom border
 * — contiguous, no blank rows, every row the same display width.
 *
 * opts: { width } fixed inner width (default: widest content line, at
 * least `minWidth`); opts.title embeds text in the top rule
 * (`┌─ title ─…┐`).
 */
export function box(lines, opts = {}) {
  const list = Array.isArray(lines) ? lines : [lines];
  const rows = [];
  if (opts.width === undefined) {
    for (const line of list) rows.push(String(line));
  } else {
    for (const line of list) rows.push(...wrapText(line, opts.width));
  }
  const min = opts.minWidth ?? 0;
  const titleInner = opts.title ? strWidth(opts.title) + 4 : 0;
  const inner = opts.width ?? Math.max(min, titleInner, ...rows.map((r) => strWidth(r)), 1);
  // Content sits one space inside each border: outer = inner + 4.
  const bar = inner + 2;
  let top;
  if (opts.title) {
    const title = fitWidth(opts.title, Math.max(1, inner - 2));
    const seg = `─ ${title} `;
    const rest = Math.max(0, bar + 2 - strWidth(seg) - 2);
    top = `┌${seg}${'─'.repeat(rest)}┐`;
  } else {
    top = `┌${'─'.repeat(bar)}┐`;
  }
  const out = [top];
  for (const r of rows) out.push(`│ ${padWidth(r, inner)} │`);
  out.push(`└${'─'.repeat(bar)}┘`);
  return out;
}

/**
 * A table: header row, continuous tee rule, body rows, bottom rule.
 * Column widths are computed per character from the widest cell in each
 * column (bounded by opts.maxCol). Every emitted row — border included —
 * is exactly the same display width; no row is spaced after another.
 */
export function table(headers, rows, opts = {}) {
  const cols = headers.length;
  const widths = [];
  for (let c = 0; c < cols; c++) {
    let w = strWidth(headers[c]);
    for (const row of rows) w = Math.max(w, strWidth(row[c] ?? ''));
    widths.push(Math.max(1, Math.min(w, opts.maxCol ?? Infinity)));
  }
  const line = (cells, l, m, r) => {
    let out = l;
    for (let c = 0; c < cols; c++) {
      out += ' ' + padWidth(String(cells[c] ?? ''), widths[c]) + ' ';
      out += c === cols - 1 ? r : m;
    }
    return out;
  };
  const ruleRow = (l, m, r) => {
    let out = l;
    for (let c = 0; c < cols; c++) {
      out += '─'.repeat(widths[c] + 2);
      out += c === cols - 1 ? r : m;
    }
    return out;
  };
  const out = [line(headers, '┌', '┬', '┐'), ruleRow('├', '┼', '┤')];
  for (const row of rows) out.push(line(row, '│', '│', '│'));
  out.push(ruleRow('└', '┴', '┘'));
  return out;
}
