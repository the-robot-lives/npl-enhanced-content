// End-to-end check of `semtext tui` in a real pseudo-terminal: the
// alternate screen is entered and LEFT, the cursor is shown again, and the
// key hints are on screen — on a normal quit and on SIGTERM.
//
// Uses the system `script` binary to allocate the pty (BSD/macOS and
// util-linux spell its arguments differently); skipped where it is absent.
// tui-state.test.mjs covers the decisions; this covers the terminal.

import { describe, it, expect } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../../bin/semtext.mjs', import.meta.url));
const FIXTURE = fileURLToPath(new URL('./fixtures/pipe-doc.html', import.meta.url));

const hasScript = spawnSync('sh', ['-c', 'command -v script'], { encoding: 'utf8' }).status === 0;

const q = (s) => `'${s.replace(/'/g, `'\\''`)}'`;
// script(1) needs a real pipe or file on stdin (Node's stdio pipes are
// sockets, which BSD script rejects), so the keys are fed from a shell
// pipeline: sleep (let the TUI enter raw mode), then type them one key
// per chunk with a pause, so each key gets its own repaint.
function inPty(shellCmd, keys, { delay = 1.5, timeout = 15000 } = {}) {
  const script = process.platform === 'darwin'
    ? `script -q /dev/null sh -c ${q(shellCmd)}`
    : `script -qec ${q(shellCmd)} /dev/null`;
  const typed = [...keys].map((k) => `printf %s ${q(k)}; sleep 0.3`).join('; ');
  const feed = keys ? `(sleep ${delay}; ${typed}) | ${script}` : `${script} </dev/null`;
  return new Promise((resolve, reject) => {
    const child = spawn('sh', ['-c', feed], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('tui did not exit in time:\n' + out.slice(-400)));
    }, timeout);
    child.on('close', () => {
      clearTimeout(timer);
      resolve(out);
    });
  });
}

const tui = `stty cols 80 rows 24; ${q(process.execPath)} ${q(BIN)} tui ${q(FIXTURE)}`;

describe.skipIf(!hasScript)('semtext tui in a pseudo-terminal', () => {
  it('shows the key hints and restores the terminal on q', async () => {
    const out = await inPty(`${tui}; echo "EXIT=$?"`, 'j?q');
    expect(out).toContain('\x1b[?1049h'); // entered the alternate screen
    expect(out).toContain('? keys');
    expect(out).toContain('Keys'); // ? opened the help panel
    const left = out.lastIndexOf('\x1b[?1049l');
    expect(left).toBeGreaterThan(out.lastIndexOf('\x1b[?1049h'));
    expect(out.lastIndexOf('\x1b[?25h')).toBeGreaterThan(out.lastIndexOf('\x1b[?25l'));
    expect(out).toContain('EXIT=0');
  }, 20000);

  it('restores the terminal when killed with SIGTERM', async () => {
    const out = await inPty(
      `${tui} </dev/tty & p=$!; sleep 1.5; kill -TERM $p; wait $p; echo "EXIT=$?"`,
      ''
    );
    expect(out.lastIndexOf('\x1b[?1049l')).toBeGreaterThan(out.lastIndexOf('\x1b[?1049h'));
    expect(out).toContain('\x1b[?25h');
    expect(out).toContain('EXIT=130');
  }, 20000);
});
