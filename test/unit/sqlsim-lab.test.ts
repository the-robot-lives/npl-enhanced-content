// @vitest-environment happy-dom
// Unit spec — the sqlsim lab machinery (src/terminal/plugins/sqlsim/engine/
// lab.ts + events.ts, wired in src/shell/sem-shell.ts): the versioned event
// contract (contractVersion 1, bubbles + composed for the THERRO-138 grader)
// and the bundled add-backend lab end to end.
//
// Feature: the event contract
//   Scenario: every exec'd line dispatches sem-shell:command with the line,
//             its status, and contractVersion 1
//   Scenario: events bubble out of the shadow DOM (bubbles + composed)
// Feature: the add-backend lab (element-level e2e)
//   Scenario: INSERT -> LOAD -> SAVE -> SELECT passes the three checkpoints
//             IN ORDER and then lab-complete with score 1, hintsUsed 0
//   Scenario: hint() emits sem-shell:hint and counts toward the score
//   Scenario: reset() clears progress

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import '../../src/terminal/sem-terminal.js';
import '../../src/shell/sem-shell.js';
import { SemShell } from '../../src/shell/sem-shell.js';
import '../../src/shell/sqlsim-session.js';
import { hookSqlsimSession } from '../../src/shell/sqlsim-session.js';
import { TerminalCore } from '../../src/terminal/terminal-core.js';
import { ProxySqlSim } from '../../src/terminal/plugins/sqlsim/engine/proxysql.js';
import { LabRunner } from '../../src/terminal/plugins/sqlsim/engine/lab.js';
import { dispatchLabEvent, LAB_CONTRACT_VERSION, redactCommand } from '../../src/terminal/plugins/sqlsim/engine/events.js';
import { evaluatePredicate } from '../../src/terminal/plugins/sqlsim/engine/lab.js';
import { resetBackends, runBackendSql } from '../../src/terminal/plugins/sqlsim/engine/backends.js';
import { BUNDLED_LABS } from '../../src/terminal/plugins/sqlsim/plugin.js';
import type { ShellCommandDetail, CheckpointDetail, LabCompleteDetail, HintDetail } from '../../src/terminal/plugins/sqlsim/engine/events.js';

const INSERT =
  "INSERT INTO mysql_servers (server_id, hostgroup_id, hostname, port, status, weight, comment) VALUES (3, 0, 'db3.noizu.com', 3306, 'ONLINE', 1, 'added by lab')";

const inputOf = (el: SemShell): HTMLInputElement =>
  el.querySelector('.sem-shell-input') as HTMLInputElement;

function type(el: SemShell, command: string): void {
  const input = inputOf(el);
  input.value = command;
  input.closest('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

async function attach(attrs: Record<string, string>): Promise<SemShell> {
  const el = document.createElement('sem-shell') as SemShell;
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
  document.body.appendChild(el);
  await el.updateComplete;
  // SEMTEX-073: sqlsim boot is async now (chunk loader). Wait for boot.
  await untilReady(el);
  return el;
}

/** Resolve once the boot line lands (async sqlsim chunk boot). */
async function untilReady(el: SemShell): Promise<void> {
  for (let i = 0; i < 100; i += 1) {
    if (el.lines.some((line) => line.text.startsWith('shell ready'))) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error('sem-shell boot never emitted the ready line');
}

SemShell.sqlsimChunkLoader = async () => ({ hookSqlsimSession });

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new TypeError('network down');
    }),
  );
});

const bodyListeners: Array<[string, EventListener]> = [];
function onBody(type: string, fn: EventListener): void {
  bodyListeners.push([type, fn]);
  document.body.addEventListener(type, fn);
}

afterEach(() => {
  vi.unstubAllGlobals();
  for (const [type, fn] of bodyListeners) document.body.removeEventListener(type, fn);
  bodyListeners.length = 0;
  document.body.innerHTML = '';
});

describe('the event contract', () => {
  it('dispatches sem-shell:command per line with contractVersion 1, bubbles + composed', async () => {
    const el = await attach({ plugins: 'sqlsim' });
    const seen: ShellCommandDetail[] = [];
    el.addEventListener('sem-shell:command', (event) => {
      seen.push((event as CustomEvent<ShellCommandDetail>).detail);
    });
    type(el, 'proxysql-admin -e "SELECT 1"');
    await el.updateComplete;
    type(el, 'proxysql-admin -e "LOAD MYSQL SERVERS TO DISK"');
    await el.updateComplete;
    expect(seen).toHaveLength(2);
    expect(seen[0]!.command).toContain('SELECT 1');
    expect(seen[0]!.status).toBe(0);
    expect(seen[0]!.contractVersion).toBe(LAB_CONTRACT_VERSION);
    expect(seen[1]!.command).toContain('LOAD MYSQL SERVERS TO DISK');
    expect(seen[1]!.status).toBe(1);
    // bubbling + composed: a listener OUTSIDE the shadow root still sees it
    let outer = false;
    onBody('sem-shell:command', () => {
      outer = true;
    });
    type(el, 'proxysql --version');
    await el.updateComplete;
    expect(outer).toBe(true);
  });
});

describe('the add-backend lab (element-level e2e)', () => {
  it('passes the three checkpoints in order, then lab-complete with score 1 and hintsUsed 0', async () => {
    const el = await attach({ plugins: 'sqlsim', lab: 'add-backend' });
    const commands: ShellCommandDetail[] = [];
    const checkpoints: CheckpointDetail[] = [];
    let complete: LabCompleteDetail | null = null;
    el.addEventListener('sem-shell:command', (e) => commands.push((e as CustomEvent<ShellCommandDetail>).detail));
    el.addEventListener('sem-shell:checkpoint', (e) => checkpoints.push((e as CustomEvent<CheckpointDetail>).detail));
    el.addEventListener('sem-shell:lab-complete', (e) => {
      complete = (e as CustomEvent<LabCompleteDetail>).detail;
    });

    type(el, `proxysql-admin -e "${INSERT}"`);
    await el.updateComplete;
    type(el, 'proxysql-admin -e "LOAD MYSQL SERVERS TO RUNTIME"');
    await el.updateComplete;
    type(el, 'proxysql-admin -e "SAVE MYSQL SERVERS TO DISK"');
    await el.updateComplete;
    type(el, 'proxysql-admin -e "SELECT hostname FROM runtime_mysql_servers"');
    await el.updateComplete;

    // one command event per line
    expect(commands).toHaveLength(4);
    // checkpoints pass IN ORDER as the layers light up
    expect(checkpoints.map((cp) => cp.id)).toEqual(['cp-memory', 'cp-runtime', 'cp-disk']);
    expect(checkpoints.every((cp) => cp.passed)).toBe(true);
    expect(checkpoints.every((cp) => cp.contractVersion === LAB_CONTRACT_VERSION)).toBe(true);
    // the lab completes once, perfectly
    expect(complete).not.toBeNull();
    expect(complete!.labId).toBe('add-backend');
    expect(complete!.score).toBe(1);
    expect(complete!.passed).toBe(true);
    expect(complete!.hintsUsed).toBe(0);
    // lab-complete fires the moment the last checkpoint passes — on the
    // SAVE command, the 3rd line (attempts counts lines executed so far).
    expect(complete!.attempts).toBe(3);
    // the transcript announces the passes (role=log aria-live=polite)
    const text = el.lines.map((line) => line.text).join('\n');
    expect(text).toContain('checkpoint passed: db3.noizu.com inserted into mysql_servers (main)');
    expect(text).toContain('lab complete');
  });

  it('the four sqlsim plugins mount (summary line counts them)', async () => {
    const el = await attach({ plugins: 'sqlsim' });
    const text = el.lines.map((line) => line.text).join('\n');
    // develop's summary line: base 3 plugins + 4 sqlsim manifests = 7; the
    // four manifests mount cleanly superseding pkg-net's curl/wget stubs.
    expect(text).toContain('shell ready — 7 plugins, 10 packages, 99 commands (type help)');
    // and the parent loader never fetched a named token as a URL
    expect(el.lines.some((line) => line.text.includes('plugin sqlsim:'))).toBe(false);
  });
});

describe('the LabRunner directly (no element mounting)', () => {
  it('hint() emits sem-shell:hint and the score reflects hints used; reset() clears', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const sim = new ProxySqlSim();
    const runner = new LabRunner(host, sim, BUNDLED_LABS['add-backend']!);
    const hints: HintDetail[] = [];
    host.addEventListener('sem-shell:hint', (e) => hints.push((e as CustomEvent<HintDetail>).detail));

    const first = runner.hint();
    expect(first).toBe(BUNDLED_LABS['add-backend']!.hints[0]);
    expect(hints).toHaveLength(1);
    expect(hints[0]!.contractVersion).toBe(LAB_CONTRACT_VERSION);
    runner.hint();
    runner.hint();
    expect(runner.hint()).toBeNull(); // exhausted

    runner.onCommand(INSERT, 0);
    expect(runner.attempts).toBe(1);
    runner.onCommand('LOAD MYSQL SERVERS TO RUNTIME', 0);
    runner.onCommand('SAVE MYSQL SERVERS TO DISK', 0);
    expect(runner.attempts).toBe(3);

    runner.reset();
    expect(runner.attempts).toBe(0);
    expect(runner.hintsUsed).toBe(0);
  });

  it('dispatchLabEvent bubbles + composed on a plain host', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    let seen = false;
    onBody('sem-shell:hint', () => {
      seen = true;
    });
    dispatchLabEvent(host, 'sem-shell:hint', { labId: 'add-backend', hint: 'x', contractVersion: LAB_CONTRACT_VERSION });
    expect(seen).toBe(true);
  });
});

describe('command redaction (Robot Reviews SEMTEX-071)', () => {
  it('redacts inline passwords but keeps the -P port flag', () => {
    expect(redactCommand('mysql -uhunter2 -phunter2 -e "SELECT 1"')).toBe('mysql -uhunter2 -p*** -e "SELECT 1"');
    expect(redactCommand('mysql -p hunter2 -e "SELECT 1"')).toBe('mysql -p *** -e "SELECT 1"');
    expect(redactCommand('mysql --password=hunter2 -h db')).toBe('mysql --password=*** -h db');
    expect(redactCommand('mysql --password hunter2 -h db')).toBe('mysql --password *** -h db');
    expect(redactCommand('PGPASSWORD=hunter2 mysql -e "SELECT 1"')).toBe('PGPASSWORD=*** mysql -e "SELECT 1"');
    expect(redactCommand('MYSQL_PWD=hunter2 mysql -e "SELECT 1"')).toBe('MYSQL_PWD=*** mysql -e "SELECT 1"');
    expect(redactCommand('mysql -P 6032 -u admin -e "SELECT @@port"')).toBe('mysql -P 6032 -u admin -e "SELECT @@port"');
    expect(redactCommand('mysql -p"quoted pw" -e "SELECT 1"')).toBe('mysql -p*** -e "SELECT 1"');
    expect(redactCommand("mysql -p'quoted pw' -e \"SELECT 1\"")).toBe("mysql -p*** -e \"SELECT 1\"");
  });

  it('the dispatched sem-shell:command detail carries the redacted line', async () => {
    const el = await attach({ plugins: 'sqlsim' });
    const seen: ShellCommandDetail[] = [];
    el.addEventListener('sem-shell:command', (e) => seen.push((e as CustomEvent<ShellCommandDetail>).detail));
    type(el, 'mysql -puserpw -P 6033 -e "SELECT 1"');
    await el.updateComplete;
    expect(seen).toHaveLength(1);
    expect(seen[0]!.command).toContain('-p***');
    expect(seen[0]!.command).toContain('-P 6033');
    expect(seen[0]!.command).not.toContain('userpw');
    expect(seen[0]!.status).toBe(0);
  });
});

describe('rejected execLine still grades (Robot Reviews SEMTEX-071)', () => {
  it('a rejecting exec dispatches sem-shell:command with status 1', async () => {
    const proto = TerminalCore.prototype as unknown as Record<string, unknown>;
    const original = proto['execLine'];
    proto['execLine'] = function () {
      return Promise.reject(new Error('boom'));
    };
    try {
      const el = await attach({ plugins: 'sqlsim' });
      const seen: ShellCommandDetail[] = [];
      el.addEventListener('sem-shell:command', (e) => seen.push((e as CustomEvent<ShellCommandDetail>).detail));
      type(el, 'anything at all');
      await el.updateComplete;
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(seen).toHaveLength(1);
      expect(seen[0]!.status).toBe(1);
    } finally {
      proto['execLine'] = original;
    }
  });
});

describe('unknown lab attribute (Robot Reviews SEMTEX-071)', () => {
  it('prints a stderr line instead of failing silently', async () => {
    const el = await attach({ plugins: 'sqlsim', lab: 'no-such-lab' });
    const text = el.lines.map((line) => line.text).join('\n');
    expect(text).toContain('unknown lab "no-such-lab"');
  });
});

describe('checkpoint predicates fail closed (Robot Reviews SEMTEX-071)', () => {
  it('a malformed string WHERE never matches and warns', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const sim = new ProxySqlSim();
      // the malformed predicate must NOT fall through to match-all
      const bad = evaluatePredicate(sim.db, {
        table: 'mysql_servers',
        layer: 'memory',
        where: "hostname = 'db1.oops",
        expect: 'exists',
      });
      expect(bad).toBe(false);
      expect(warn).toHaveBeenCalled();
      // and an absent-expect fails closed too (would otherwise pass!)
      const absent = evaluatePredicate(sim.db, {
        table: 'mysql_servers',
        layer: 'memory',
        where: "hostname = 'db1.oops",
        expect: 'absent',
      });
      expect(absent).toBe(false);
    } finally {
      warn.mockRestore();
    }
  });
});

describe('backend session state (Robot Reviews SEMTEX-071)', () => {
  it('UPDATEs persist across commands and resetBackends() restores the seed', () => {
    resetBackends();
    const update = runBackendSql("UPDATE users SET name = 'Grace Hopper' WHERE id = 2");
    expect(update.ok).toBe(true);
    expect(update.affected).toBe(1);
    const read = runBackendSql('SELECT name FROM users WHERE id = 2');
    expect(read.ok).toBe(true);
    expect(read.rows[0]?.['name']).toBe('Grace Hopper');
    resetBackends();
    const fresh = runBackendSql('SELECT name FROM users WHERE id = 2');
    expect(fresh.rows[0]?.['name']).toBe('Alan Turing');
  });
});
