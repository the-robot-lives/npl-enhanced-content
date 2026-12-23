import { it } from 'vitest';
import { Screen, lineText } from '/Users/keithbrings/Work/Space/Noizu/Projects/npl-enhanced-content/.claude/worktrees/epic-shell-v2/src/terminal/screen/screen.ts';
it('probe', () => {
  const s = new Screen({ cols: 10, rows: 4, scrollback: 50 });
  s.print('abcdefghijKLMNO');
  console.log('L0wrapped', s.primary.lines[0]?.wrapped, 'text', JSON.stringify(lineText(s.primary.lines[0]!)));
  console.log('L1wrapped', s.primary.lines[1]?.wrapped, 'text', JSON.stringify(lineText(s.primary.lines[1] ?? s.primary.lines[0]!)));
  console.log('cursor', s.cursor.line, s.cursor.col, 'vpTop', s.viewportTop(), 'total', s.totalLines());
  const w = new Screen({ cols: 4, rows: 2, scrollback: 10 });
  w.print('ab');
  w.print('漢');
  console.log('W L0', JSON.stringify(lineText(w.primary.lines[0]!)), 'widths', Array.from(w.primary.lines[0]!.widths), 'cursor', w.cursor.col, 'pend?');
  w.print('漢');
  console.log('W2 L0', JSON.stringify(lineText(w.primary.lines[0]!)), 'widths', Array.from(w.primary.lines[0]!.widths));
  console.log('W2 cursor', w.cursor.line, w.cursor.col, 'vpTop', w.viewportTop(), 'total', w.totalLines());
});
