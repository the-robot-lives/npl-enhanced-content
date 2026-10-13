// Unicode box-layout contract for the piped CLI surface:
//   · `semtext render <file>` draws continuous box rules, one row per line
//   · `semtext tui --help` explains the flashcard view in the same layout
//   · piped (non-TTY) output keeps the layout and carries NO ANSI escapes
//
// Every case runs the real CLI as a child process, so stdout is a pipe:
// isTTY is false — exactly the case that must stay escape-free.

import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { strWidth } from '../../src/agent/box.js';

const BIN = fileURLToPath(new URL('../../bin/semtext.mjs', import.meta.url));
const FIXTURE = fileURLToPath(new URL('./fixtures/pipe-doc.html', import.meta.url));
const ESC = String.fromCharCode(27); // an ANSI escape would start with this byte

function run(args) {
  let stdout = '';
  let stderr = '';
  let code = 0;
  try {
    stdout = execFileSync(process.execPath, [BIN, ...args], {
      encoding: 'utf8',
      input: '',
      stdio: ['pipe', 'pipe', 'pipe']
    });
  } catch (e) {
    code = e.status ?? 1;
    stdout = e.stdout ?? '';
    stderr = e.stderr ?? '';
  }
  return { code, stdout, stderr };
}

/** Frame line-groups: a top border through its matching bottom border. */
function frames(out) {
  const groups = [];
  let cur = null;
  for (const line of out.split('\n')) {
    if (line.startsWith('┌')) {
      cur = [line];
      groups.push(cur);
    } else if (cur && (line.startsWith('│') || line.startsWith('└'))) {
      cur.push(line);
      if (line.startsWith('└')) cur = null;
    } else if (!line.startsWith('─')) {
      cur = null;
    }
  }
  return groups;
}

describe('semtext render — Unicode box layout', () => {
  it('boxes every record: statement, conclusion, distractor', () => {
    const r = run(['render', FIXTURE]);
    expect(r.code).toBe(0);
    expect(r.stdout).toMatch(/^┌─+/m);
    expect(r.stdout).toMatch(/^└─+┘$/m);
    expect(r.stdout).toContain('SemText is XHTML-first');
    expect(r.stdout).toContain('Pipelines stay plain');
    expect(r.stdout).toContain('Output must be JSON at all times.');
  });

  it('every frame line of a box shares one display width (no broken rules)', () => {
    const groups = frames(run(['render', FIXTURE]).stdout);
    expect(groups.length).toBeGreaterThan(2);
    for (const g of groups) {
      expect(new Set(g.map((l) => strWidth(l))).size).toBe(1);
    }
  });

  it('a box is contiguous — no blank row between the top rule and its rows', () => {
    for (const g of frames(run(['render', FIXTURE]).stdout)) {
      expect(g.every((l) => l.length > 0)).toBe(true);
    }
  });

  it('piped output keeps the Unicode layout with no ANSI escapes', () => {
    const r = run(['render', FIXTURE]);
    expect(r.stdout).toContain('┌');
    expect(r.stdout).toContain('│');
    expect(r.stdout).toContain('└');
    expect(r.stdout.includes(ESC)).toBe(false);
  });

  it('outline, filter, format, view and expand still work piped', () => {
    expect(run(['outline', FIXTURE]).stdout).toContain('- [h-getting-started] section');
    expect(run(['filter', FIXTURE, '--type', 'sem-fact']).stdout).toContain('f-markup');
    expect(run(['format', FIXTURE, '--text']).stdout).toContain('sem-fact');
    expect(run(['view', FIXTURE]).stdout).toContain('SemText is XHTML-first');
    expect(run(['expand', FIXTURE, 'f-markup']).stdout).toContain('SemText is XHTML-first');
  });
});

describe('semtext tui --help — the flashcard view contract', () => {
  it('prints the same Unicode box layout, escape-free, exit 0', () => {
    const r = run(['tui', '--help']);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('┌─');
    expect(r.stdout).toContain('└─');
    expect(r.stdout.includes(ESC)).toBe(false);
  });

  it('its sample card is one continuous box', () => {
    const help = run(['tui', '--help']).stdout.replace(/^ {2}/gm, '');
    const groups = frames(help);
    expect(groups.length).toBeGreaterThan(0);
    for (const g of groups) {
      expect(new Set(g.map((l) => strWidth(l))).size).toBe(1);
    }
  });

  it('documents one-card-at-a-time keys, the view key, marking, the score, the toggle', () => {
    const help = run(['tui', '--help']).stdout;
    expect(help).toMatch(/one card at a time/i);
    expect(help).toMatch(/CLICK TO VIEW/);
    expect(help).toMatch(/y\s+mark correct ✓/);
    expect(help).toMatch(/n\s+mark missed ✗/);
    expect(help).toMatch(/l\s+toggle flashcards \/ list view/);
    expect(help).toMatch(/view-as/);
    expect(help).toMatch(/score/i);
  });

  it('the interactive tui still needs a terminal (piped: exit 1, empty stdout)', () => {
    const r = run(['tui', FIXTURE]);
    expect(r.code).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toMatch(/interactive terminal/i);
  });
});
