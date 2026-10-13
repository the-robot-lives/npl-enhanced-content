// Unicode box-drawing layout tests — src/agent/box.js.
//
// The contract behind "no broken lines": every frame line of a box (or a
// table) is one row of exactly the same display width, horizontal rules
// are continuous runs of U+2500, no blank row ever sits between two box
// rows, and widths are counted per character — a CJK glyph occupies two
// cells, so the right border still lands in the same column.

import { describe, it, expect } from 'vitest';
import { box, table, strWidth, charWidth, fitWidth, padWidth, wrapText, hrule } from '../../src/agent/box.js';

describe('box — per-character widths', () => {
  it('counts Latin and box glyphs as 1, CJK as 2, combining marks as 0', () => {
    expect(charWidth('a')).toBe(1);
    expect(charWidth('─')).toBe(1);
    expect(charWidth('你')).toBe(2);
    expect(charWidth('é')).toBe(1); // precomposed
    expect(strWidth('a你b')).toBe(4);
    expect(strWidth('é')).toBe(1); // e + combining acute
    expect(strWidth('')).toBe(0);
  });

  it('padWidth and fitWidth pad and cut by display width, never by .length', () => {
    expect(strWidth(padWidth('你好', 8))).toBe(8);
    expect(padWidth('ab', 5)).toBe('ab   ');
    expect(strWidth(fitWidth('日本語テキスト', 6))).toBeLessThanOrEqual(6);
    expect(fitWidth('abcdef', 4)).toBe('abc…');
    expect(strWidth(fitWidth('abcdef', 4))).toBe(4);
  });

  it('wrapText never returns a row wider than the column', () => {
    const rows = wrapText('the quick brown 日本語 fox jumps', 10);
    for (const r of rows) expect(strWidth(r)).toBeLessThanOrEqual(10);
  });
});

describe('box — continuous frames', () => {
  const framed = box(['alpha', 'beta gamma'], { width: 20 });

  it('top and bottom are one unbroken rule with the same width', () => {
    expect(framed[0]).toBe('┌' + '─'.repeat(22) + '┐');
    expect(framed[framed.length - 1]).toBe('└' + '─'.repeat(22) + '┘');
    const widths = framed.map((l) => strWidth(l));
    expect(new Set(widths).size).toBe(1);
  });

  it('emits one row per line with no blank row between any of them', () => {
    // 2 content rows + top + bottom = exactly 4 lines, none empty.
    expect(framed.length).toBe(4);
    expect(framed.every((l) => l.length > 0)).toBe(true);
    expect(framed[1].startsWith('│ alpha')).toBe(true);
    expect(framed[1].endsWith('│')).toBe(true);
    expect(framed[2].startsWith('│ beta gamma')).toBe(true);
    expect(framed[2].endsWith('│')).toBe(true);
  });

  it('wraps a long line onto more single rows, still one row each', () => {
    const tall = box(['one two three four five six seven eight'], { width: 10 });
    const rows = tall.slice(1, -1);
    expect(rows.length).toBeGreaterThan(1);
    for (const r of rows) {
      expect(strWidth(r)).toBe(14); // inner 10 + 2 borders + 2 pad spaces
      expect(r[0]).toBe('│');
      expect(r[r.length - 1]).toBe('│');
    }
  });

  it('keeps the right border aligned when the content is CJK', () => {
    const cjk = box(['你好世界', 'ascii'], { width: 12 });
    const widths = cjk.map((l) => strWidth(l));
    expect(new Set(widths).size).toBe(1);
    expect(widths[0]).toBe(16);
    for (const l of cjk.slice(1, -1)) expect(l.endsWith('│')).toBe(true);
  });

  it('embeds a title in the top rule without breaking continuity', () => {
    const titled = box(['x'], { width: 30, title: 'card 1/3 · f-markup' });
    expect(titled[0].startsWith('┌─ card 1/3 · f-markup ')).toBe(true);
    expect(titled[0].endsWith('┐')).toBe(true);
    expect(titled[0].slice(1, -1)).toMatch(/^─[\s\S]*─$/);
    expect(titled.every((l) => strWidth(l) === strWidth(titled[0]))).toBe(true);
    // the title run is continuous box drawing, never a gap of spaces in the rule
    expect(titled[0]).not.toMatch(/─\s{2,}─/);
  });

  it('hrule is a continuous string of the requested width', () => {
    expect(strWidth(hrule(20))).toBe(20);
    expect(hrule(20).includes(' ')).toBe(false);
  });
});

describe('box — table', () => {
  const t = table(
    ['#', 'statement', 'conclusion'],
    [
      ['1', 'SemText is XHTML-first', 'One file reads as a page.'],
      ['2', 'Pipelines stay plain', 'Commands write only data.'],
      ['3', '日本語です', 'Wide glyphs still align.']
    ],
    { maxCol: 24 }
  );

  it('every row — borders and rules included — is the same display width', () => {
    const widths = new Set(t.map((l) => strWidth(l)));
    expect(widths.size).toBe(1);
  });

  it('draws the header rule as one continuous tee line', () => {
    expect(t[1][0]).toBe('├');
    expect(t[1][t[1].length - 1]).toBe('┤');
    expect(t[1]).toMatch(/^├[─┼]+┤$/);
    expect(t[1]).toMatch(/┼/);
  });

  it('closes with a bottom tee rule and no blank rows', () => {
    expect(t[t.length - 1].startsWith('└')).toBe(true);
    expect(t[t.length - 1].endsWith('┘')).toBe(true);
    expect(t.every((l) => l.length > 0)).toBe(true);
    // header + header rule + 3 body rows + bottom rule
    expect(t.length).toBe(6);
  });
});
