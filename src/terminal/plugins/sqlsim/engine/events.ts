/**
 * sqlsim — the grading event contract (SEMTEX-071, contractVersion 1).
 *
 * Owns: the four lab event names, their payload types, and the one
 * dispatch helper. Events are CustomEvents that bubble and cross the
 * shadow boundary (bubbles + composed) so a page-level course grader can
 * hear them from a light-DOM listener (THERRO-138 lab grading ->
 * progress/xAPI).
 * Works with: engine/lab.ts (emits), src/shell/sem-shell.ts (wraps
 * execLine), docs/SQL-SIM.md (the published contract).
 * Invariants: every payload carries contractVersion: 1; event names are
 * `sem-shell:<noun>`; consumers may rely on the shapes until the version
 * bumps.
 * Refreshed: SEMTEX-071.
 */

export const LAB_CONTRACT_VERSION = 1 as const;

export type LabEventType =
  | 'sem-shell:command'
  | 'sem-shell:checkpoint'
  | 'sem-shell:lab-complete'
  | 'sem-shell:hint';

export interface ShellCommandDetail {
  command: string;
  status: number;
  contractVersion: typeof LAB_CONTRACT_VERSION;
}

export interface CheckpointDetail {
  id: string;
  label: string;
  passed: boolean;
  contractVersion: typeof LAB_CONTRACT_VERSION;
}

export interface LabCompleteDetail {
  labId: string;
  score: number;
  passed: boolean;
  attempts: number;
  hintsUsed: number;
  contractVersion: typeof LAB_CONTRACT_VERSION;
}

export interface HintDetail {
  labId: string;
  hint: string;
  contractVersion: typeof LAB_CONTRACT_VERSION;
}

/** Dispatch one lab event on `el` — bubbles + composed (leaves shadow DOM). */
export function dispatchLabEvent(
  el: HTMLElement,
  type: LabEventType,
  detail: ShellCommandDetail | CheckpointDetail | LabCompleteDetail | HintDetail,
): void {
  el.dispatchEvent(new CustomEvent(type, { detail, bubbles: true, composed: true }));
}
