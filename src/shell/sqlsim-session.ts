/**
 * sqlsim-session — the SEMTEX-071 sqlsim/lab session hook, split out of
 * sem-shell.ts so the engine ships as a lazy async chunk (SEMTEX-073).
 *
 * Owns: the sqlsim manifest mount loop, the `lab` attribute resolution
 * (bundled id or inline JSON), the per-core LabRunner, and the execLine
 * wrapper that reports every executed line to the lab/event contract.
 * sem-shell.ts imports this module DYNAMICALLY, only when a session
 * actually wants sqlsim tokens or a lab — the engine bytes (plugin.ts,
 * lab.ts, sql.ts ≈ 78 KB of source) never enter the core semtext.js
 * bundle for shells that don't use them.
 *
 * Invariants (unchanged from the SEMTEX-071 implementation this moved):
 * called AFTER the base plugin/package mounts; ONE simulator per core
 * (the sqlSimOf registry); the execLine wrapper is installed before the
 * boot line, so no graded line is missed; a rejected exec still reports
 * (status defaults to 1) and rethrows.
 * Refreshed: SEMTEX-073.
 */

import type { TerminalCore } from '../terminal/terminal-core.js';
import type { SemShell } from './sem-shell.js';
import { BUNDLED_LABS, sqlSimOf, sqlSimPlugins } from '../terminal/plugins/sqlsim/plugin.js';
import { LabRunner, type LabSpec } from '../terminal/plugins/sqlsim/engine/lab.js';
import { dispatchLabEvent, LAB_CONTRACT_VERSION, redactCommand } from '../terminal/plugins/sqlsim/engine/events.js';

export interface SqlsimSessionInput {
  /** The SemShell element — event target + transcript announcer. */
  shell: SemShell;
  /** The bundled sqlsim manifest names the raw `plugins` tokens ask for. */
  wanted: readonly string[];
  /** The trimmed `lab` attribute ('' when unset). */
  labRaw: string;
  /** Registry callback — SemShell keeps the per-core runner WeakMap. */
  onRunner(runner: LabRunner): void;
}

export interface SqlsimSessionResult {
  /** Manifests mounted (added to the boot line's plugin count). */
  plugins: number;
  /** Commands those manifests add. */
  commands: number;
  /** Mount failures — surface as stderr BEFORE the boot line. */
  errors: string[];
}

/**
 * Mount the sqlsim manifests `wanted` names, resolve `labRaw`, wrap
 * execLine so every executed line reports to the lab/event contract.
 * Never throws.
 */
export function hookSqlsimSession(core: TerminalCore, input: SqlsimSessionInput): SqlsimSessionResult {
  const { shell, wanted, labRaw, onRunner } = input;
  const errors: string[] = [];
  let plugins = 0;
  let commands = 0;
  for (const manifest of sqlSimPlugins(core)) {
    if (!wanted.includes(manifest.name)) continue;
    const mounted = core.mountPlugin(manifest, { supersede: ['curl', 'wget'] });
    if (mounted.ok) {
      plugins += 1;
      commands += manifest.commands.length;
    } else {
      errors.push(`plugin ${manifest.name}: ${mounted.error}`);
    }
  }
  const runner = hookLab(shell, core, labRaw, onRunner);
  if (runner !== null || plugins > 0) {
    const original = core.execLine.bind(core);
    core.execLine = (value: string) => {
      const result = original(value);
      const report = (outcome: { state: { lastStatus: number } } | null): void => {
        const status = outcome?.state.lastStatus ?? 1;
        // The command event crosses the shadow boundary — redact inline
        // passwords before it leaves the element (Robot Reviews SEMTEX-071).
        const command = redactCommand(value);
        dispatchLabEvent(shell, 'sem-shell:command', {
          command,
          status,
          contractVersion: LAB_CONTRACT_VERSION,
        });
        if (runner !== null) runner.onCommand(value, status);
      };
      if (result instanceof Promise) {
        return result.then(
          (outcome) => {
            report(outcome);
            return outcome;
          },
          (error: unknown) => {
            report(null);
            throw error;
          },
        );
      }
      report(result);
      return result;
    };
  }
  return { plugins, commands, errors };
}

/** Resolve the `lab` attribute: bundled id or inline JSON LabSpec. */
function hookLab(
  shell: SemShell,
  core: TerminalCore,
  raw: string,
  onRunner: (runner: LabRunner) => void,
): LabRunner | null {
  if (raw === '') return null;
  let spec: LabSpec | null = null;
  if (raw.startsWith('{')) {
    try {
      spec = JSON.parse(raw) as LabSpec;
    } catch {
      spec = null;
    }
  } else {
    // Object.hasOwn — prototype poisoning: `lab="constructor"` etc. must
    // not resolve to inherited Object.prototype members (Robot Reviews).
    spec = Object.hasOwn(BUNDLED_LABS, raw) ? (BUNDLED_LABS[raw] ?? null) : null;
  }
  if (spec === null) {
    // Say so instead of failing silently (Robot Reviews SEMTEX-071): the
    // attribute is optional and still never breaks boot.
    shell.appendLines([
      { kind: 'stderr', text: `sem-shell: unknown lab "${raw}" (not a bundled lab id or valid inline JSON)` },
    ]);
    return null;
  }
  const runner = new LabRunner(
    shell,
    // one simulator per core — the same instance the commands use
    sqlSimOf(core),
    spec,
    (text, kind) => {
      shell.appendLines([{ kind: kind === 'comment' ? 'comment' : 'status', text }]);
    },
  );
  onRunner(runner);
  return runner;
}
