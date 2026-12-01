/**
 * sqlsim — output formatting in the real clients' voice (SEMTEX-071).
 *
 * MySQL client: the interactive +---+ bordered table with "N row(s) in
 * set" tails; batch mode (-N/-B) is tab-separated with optional headers —
 * the two shapes the recorded THERRO-098 evidence uses (`-N -e` scripts).
 * psql: the " col | col " table with the ---+--- rule and the (N rows)
 * tail. Pure functions so snapshot tests pin the formats against evidence.
 */

import type { SimRow, SimValue } from './tables.js';

export function renderCell(value: SimValue): string {
  return value === null ? 'NULL' : String(value);
}

function widthOf(values: string[]): number {
  let width = 1;
  for (const value of values) width = Math.max(width, value.length);
  return width;
}

/** The mysql client's interactive table: +---+, | hdr |, rows, border, tail. */
export function formatMysqlTable(columns: string[], rows: SimRow[], tail = true): string[] {
  // Rows are keyed by the column names AS RESOLVED ( itemName returns the
  // spelled form); look them up with the same keys and display them as
  // mysql does — exactly as written (SELECT Hostname shows header Hostname).
  const widths = columns.map((column) =>
    widthOf([column, ...rows.map((row) => renderCell(row[column] ?? null))]),
  );
  const border = `+${widths.map((w) => '-'.repeat(w + 2)).join('+')}+`;
  const header = `|${columns.map((column, i) => ` ${column.padEnd(widths[i])} `).join('|')}|`;
  const lines: string[] = [border, header, border];
  for (const row of rows) {
    const cells = columns.map((column, i) => ` ${renderCell(row[column] ?? null).padEnd(widths[i])} `);
    lines.push(`|${cells.join('|')}|`);
  }
  lines.push(border);
  if (tail) {
    const n = rows.length;
    lines.push(`${n} row${n === 1 ? '' : 's'} in set (0.00 sec)`);
  }
  return lines;
}

/** Batch mode (-B): tab-separated, headers unless noHeaders. No tail. */
export function formatMysqlBatch(columns: string[], rows: SimRow[], noHeaders = false): string[] {
  const lines: string[] = [];
  if (!noHeaders) lines.push(columns.join('\t'));
  for (const row of rows) {
    lines.push(columns.map((column) => renderCell(row[column] ?? null)).join('\t'));
  }
  return lines;
}

/** The psql table: " col | col ", the ---+--- rule, rows, "(N rows)". */
export function formatPsqlTable(columns: string[], rows: SimRow[]): string[] {
  const widths = columns.map((column) =>
    widthOf([column, ...rows.map((row) => renderCell(row[column] ?? null))]),
  );
  const header = columns.map((column, i) => ` ${column.padEnd(widths[i])} `).join('|');
  const rule = columns.map((_, i) => '-'.repeat(widths[i] + 2)).join('+');
  const lines: string[] = [header, rule];
  for (const row of rows) {
    const cells = columns.map((column, i) => ` ${renderCell(row[column] ?? null).padEnd(widths[i])} `);
    lines.push(cells.join('|'));
  }
  lines.push(`(${rows.length} row${rows.length === 1 ? '' : 's'})`);
  return lines;
}
