/**
 * SemText — v0.8 variant projection, the typed bundle surface.
 *
 * `project(D, ctx)` renders a document DOWN to a context (spec/conventions
 * §8 v0.8): one source document carries every variant; the copy for one ctx
 * goes to the consumer (mallm and friends project before handing content to
 * a model). The implementation lives in src/project-core.js — plain ESM the
 * validator CLI imports WITHOUT a build step; this module re-exports it for
 * the bundle with the DOM-facing types and adds the extraction composition.
 *
 * Pipeline order (spec §8): project → audience visibility → render/extract.
 * Projection never consults `sem-audiences` (display-only, never
 * suppressing) and extraction of a projected copy is ordinary extraction —
 * the invariant ∀ctx `E(P(D,ctx)) = E(R(P(D,ctx)))`.
 */

import { extractRecords, type SemRecord } from './extract/records.js';
import {
  projectDoc as projectDocCore,
  parseRangeExpr as parseRangeExprCore,
  rangeMatches as rangeMatchesCore,
  evaluateGuard as evaluateGuardCore,
  projectionDiagnostics as projectionDiagnosticsCore,
  parseDimsDeclaration as parseDimsDeclarationCore,
  readDims as readDimsCore,
  resolveRoot as resolveRootCore,
  parseCtxSpec as parseCtxSpecCore,
} from './project-core.js';

/** One declared dimension (`sem-dims` entry on the document root). */
export interface DimSpec {
  type: 'enum' | 'semver' | 'loose';
  /** enum-only: the declared value set. */
  values?: string[];
}

/** ctx — map dimension → value. Empty ctx = identity projection. */
export type ProjectionCtx = Record<string, string>;

/** Per-block provenance: which branch survived, and why. */
export interface ProjectionLogEntry {
  block: 'alternatives' | 'variant' | 'attribute';
  dim: string | null;
  /** The matched expression, or null when the bare default fired. */
  expr: string | null;
  outcome: 'match' | 'default' | 'dropped' | 'error';
  /** Chosen child index (alternatives blocks). */
  index?: number;
  message?: string;
  /** Original-document position, for tools mapping back to source lines. */
  pos?: { elTag: string; elIndex: number };
}

export interface ProjectionError {
  kind:
    | 'dims-declaration'
    | 'undeclared-dimension'
    | 'undeclared-ctx-key'
    | 'malformed-range'
    | 'malformed-guard'
    | 'alternatives-for'
    | 'alternatives-children'
    | 'alternatives-default'
    | 'variant-guard';
  message: string;
  dim?: string;
  expr?: string;
  pos?: { elTag: string; elIndex: number };
}

export interface ProjectionWarning {
  message: string;
  dim?: string;
  expr?: string;
  pos?: { elTag: string; elIndex: number };
}

export interface ProjectionResult {
  /** The projected copy — a pruned CLONE; the input is never touched. */
  doc: Element;
  log: ProjectionLogEntry[];
  errors: ProjectionError[];
  warnings: ProjectionWarning[];
}

/** One comparator term of the parsed range grammar (opaque beyond this). */
export interface RangeTerm {
  op: '==' | '!=' | '>=' | '<=' | '>' | '<' | null;
  kind: 'enum' | 'semver' | 'loose';
  [field: string]: unknown;
}

export interface ParsedRange {
  /** OR of AND groups — `a b, c` is (a AND b) OR c. */
  groups?: RangeTerm[][];
  error?: string;
}

export interface ProjectionDiagnostic {
  severity: 'error' | 'warning';
  rule: string;
  message: string;
  elTag: string;
  elIndex: number;
}

/** `project(D, ctx)` — the spec §8 resolution. Pure on its input. */
export const projectDoc = projectDocCore as (
  rootOrDoc: Document | Element,
  ctx?: ProjectionCtx,
  options?: { provenance?: boolean },
) => ProjectionResult;

/** The range-expression grammar, a separate export: parse `is` expressions
 *  WITHOUT a document (tooling, preflight UIs). One parser — nothing in the
 *  repo re-implements it. */
export const parseRangeExpr = parseRangeExprCore as (
  expr: string,
  type: DimSpec['type'],
) => ParsedRange;

/** Match a parsed expression against one ctx value. */
export const rangeMatches = rangeMatchesCore as (
  parsed: ParsedRange,
  type: DimSpec['type'],
  value: string | undefined,
) => boolean;

/** Evaluate one guard end-to-end: undeclared dimension and malformed range
 *  come back as `{ error }`; a dimension absent from ctx is unmatched. */
export const evaluateGuard = evaluateGuardCore as (
  expr: string,
  dim: string,
  dims: Record<string, DimSpec>,
  ctx: ProjectionCtx,
) => boolean | { error: ProjectionError };

/** The ctx-free authoring checks (validator + editors): undeclared
 *  dimension, malformed range, alternatives structure, guard forms. */
export const projectionDiagnostics = projectionDiagnosticsCore as (
  rootOrDoc: Document | Element,
) => ProjectionDiagnostic[];

/** Parse the `sem-dims` JSON declaration off the root. */
export const parseDimsDeclaration = parseDimsDeclarationCore as (
  raw: string | null,
) => { dims: Record<string, DimSpec>; error?: ProjectionError };

/** Read the declaration off a root element (or document). */
export const readDims = readDimsCore as (
  rootOrDoc: Document | Element,
) => { dims: Record<string, DimSpec>; error?: ProjectionError };

/** Root resolution shared with extraction: `sem-enhanced-document` (tag or
 *  class alias), else body / the element itself. */
export const resolveRoot = resolveRootCore as (
  rootOrDoc: Document | Element,
) => Element;

/** `--ctx` spelling: `"os=macos,os-version=15.1"` → the ctx map. */
export const parseCtxSpec = parseCtxSpecCore as (
  text: string | null | undefined,
) => { ctx: ProjectionCtx; error?: string };

/**
 * Extract the machine records from a projected copy, in one call — the
 * spec's pipeline order made literal: projection FIRST, extraction over
 * what survived. `extractRecords` on the projected clone; pure on `root`.
 */
export function projectAndExtract(root: Document | Element, ctx: ProjectionCtx): SemRecord[] {
  return extractRecords(projectDoc(root, ctx).doc);
}
