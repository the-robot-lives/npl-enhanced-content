/**
 * sqlsim — the LabRunner (SEMTEX-071).
 *
 * Owns: checkpoint evaluation against the sim's layered db, the
 * attempts/hints counters, and the pass announcement flow.
 * Works with: engine/tables.ts (LayeredDb), engine/sql.ts (rowMatches,
 * WHERE-clause strings), engine/events.ts (the versioned events),
 * engine/proxysql.ts (ProxySqlSim), src/shell/sem-shell.ts (creates one
 * per session core and feeds it every executed line).
 * Invariants: a checkpoint passes when its predicate holds against the
 * named layer's table; newly-passed checkpoints emit once, in spec order;
 * lab-complete fires exactly once, on the first all-pass, with
 * score = checkpoints / (checkpoints + hintsUsed).
 * Refreshed: SEMTEX-071.
 */

import type { SimValue } from './tables.js';
import type { LayeredDb } from './tables.js';
import { parseStatement, rowMatches } from './sql.js';
import { dispatchLabEvent, LAB_CONTRACT_VERSION, type CheckpointDetail, type HintDetail, type LabCompleteDetail, type ShellCommandDetail } from './events.js';
import type { ProxySqlSim } from './proxysql.js';

export interface LabPredicate {
  table: string;
  layer?: 'memory' | 'runtime' | 'disk';
  /** Column = value map, or a SQL WHERE clause string (evaluated via rowMatches). */
  where?: Record<string, SimValue> | string;
  expect: 'exists' | 'absent' | 'count';
  count?: number;
}

export interface LabCheckpoint {
  id: string;
  label: string;
  predicate: LabPredicate;
}

export interface LabSpec {
  id: string;
  title: string;
  goal: string;
  checkpoints: LabCheckpoint[];
  hints: string[];
}

/** Announce sink the element wires to the transcript (status/comment lines). */
export type LabAnnounce = (text: string, kind: 'status' | 'comment') => void;

export class LabRunner {
  attempts = 0;
  hintsUsed = 0;
  readonly passedIds = new Set<string>();
  readonly #el: HTMLElement;
  readonly #db: LayeredDb;
  readonly #sim: ProxySqlSim;
  readonly #spec: LabSpec;
  readonly #announce: LabAnnounce | null;
  #complete = false;

  constructor(el: HTMLElement, sim: ProxySqlSim, spec: LabSpec, announce: LabAnnounce | null = null) {
    this.#el = el;
    this.#db = sim.db;
    this.#sim = sim;
    this.#spec = spec;
    this.#announce = announce;
  }

  /** One executed command line: count the attempt, evaluate checkpoints. */
  onCommand(command: string, status: number): void {
    void command;
    this.attempts++;
    if (this.#complete) return;
    for (const checkpoint of this.#spec.checkpoints) {
      if (this.passedIds.has(checkpoint.id)) continue;
      // Stats tables are regenerated from live counters on demand — refresh
      // before any checkpoint reads one, so it grades FRESH counters without
      // the learner first making an admin read.
      if (checkpoint.predicate.table.startsWith('stats_')) this.#sim.refreshStats();
      if (evaluatePredicate(this.#db, checkpoint.predicate)) {
        this.passedIds.add(checkpoint.id);
        const detail: CheckpointDetail = { id: checkpoint.id, label: checkpoint.label, passed: true, contractVersion: LAB_CONTRACT_VERSION };
        dispatchLabEvent(this.#el, 'sem-shell:checkpoint', detail);
        this.#announce?.(`checkpoint passed: ${checkpoint.label}`, 'status');
      }
    }
    if (!this.#complete && this.passedIds.size === this.#spec.checkpoints.length) {
      this.#complete = true;
      const detail: LabCompleteDetail = {
        labId: this.#spec.id,
        score: this.score(),
        passed: true,
        attempts: this.attempts,
        hintsUsed: this.hintsUsed,
        contractVersion: LAB_CONTRACT_VERSION,
      };
      dispatchLabEvent(this.#el, 'sem-shell:lab-complete', detail);
      this.#announce?.(
        `lab complete: ${this.#spec.id} — score ${detail.score} (${this.attempts} attempts, ${this.hintsUsed} hints used)`,
        'status',
      );
    }
    void status;
  }

  /** checkpoints / (checkpoints + hintsUsed) — 1 until a hint is used. */
  score(): number {
    const n = this.#spec.checkpoints.length;
    return n / (n + this.hintsUsed);
  }

  /** Emit the next hint (event + comment line). Returns null when exhausted. */
  hint(): string | null {
    const hint = this.#spec.hints[this.hintsUsed] ?? null;
    if (hint === null) return null;
    this.hintsUsed++;
    const detail: HintDetail = { labId: this.#spec.id, hint, contractVersion: LAB_CONTRACT_VERSION };
    dispatchLabEvent(this.#el, 'sem-shell:hint', detail);
    this.#announce?.(hint, 'comment');
    return hint;
  }

  /** Clear progress (a fresh run of the same lab). */
  reset(): void {
    this.attempts = 0;
    this.hintsUsed = 0;
    this.passedIds.clear();
    this.#complete = false;
  }

  get complete(): boolean {
    return this.#complete;
  }

  get spec(): LabSpec {
    return this.#spec;
  }
}

/** Evaluate one predicate against the layered db. */
export function evaluatePredicate(db: LayeredDb, predicate: LabPredicate): boolean {
  const table = db.getTable(predicate.layer ?? 'memory', predicate.table);
  if (table === null) return false;
  const where = predicate.where;
  let matching: number;
  if (typeof where === 'string') {
    const parsed = parseStatement(`SELECT * FROM t WHERE ${where}`);
    const clause = typeof parsed === 'object' && parsed.type === 'select' ? parsed.where : null;
    if (clause === null) {
      // Fail CLOSED (Robot Reviews SEMTEX-071): a malformed checkpoint WHERE
      // must never fall through to match-all — the checkpoint never passes
      // and the author gets a console warning.
      console.warn(`[sqlsim] checkpoint WHERE failed to parse; failing closed: ${where}`);
      return false;
    }
    matching = table.rows.filter((row) => rowMatches(clause, row, {})).length;
  } else if (where !== undefined) {
    matching = table.rows.filter((row) =>
      Object.entries(where).every(([column, value]) => row[column] === value),
    ).length;
  } else {
    matching = table.rows.length;
  }
  if (predicate.expect === 'exists') return matching > 0;
  if (predicate.expect === 'absent') return matching === 0;
  return matching === (predicate.count ?? 0);
}

/** Re-exported so sem-shell can import both from one module. */
export type { ShellCommandDetail };
