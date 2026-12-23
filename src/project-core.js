/**
 * project-core — SemText v0.8 variant projection (spec/conventions §8 v0.8).
 *
 * `project(D, ctx)` renders a document DOWN to a context: the consuming
 * client's platform facts. One source document carries every variant;
 * projection emits the copy for one ctx. It is a pipeline transform, not
 * runtime state: it deletes subtrees, it runs BEFORE audience visibility
 * and before render/extract, and a document with no projection vocabulary
 * projects to itself (empty ctx = identity).
 *
 * Plain ESM JavaScript, no imports, no `document` global at module scope —
 * bin/semtext-validate.mjs runs this file through plain `node` WITHOUT a
 * build step (same constraint as src/validate/*), while the bundle surface
 * re-exports it typed from src/project.ts. ONE parser, two entries: the
 * range grammar below is the only implementation; nothing re-parses it.
 *
 * Purity: projectDoc never touches its input — it walks a deep clone and
 * returns it. The central invariant (spec §8): for every ctx,
 * `E(P(D,ctx)) === E(R(P(D,ctx)))` — a projected copy is itself an
 * ordinary document. Errors keep their block AS AUTHORED (projection is
 * never allowed to silently delete content because an authoring bug made
 * a guard unreadable); the error travels in `errors` instead.
 */

/* ------------------------------------------------------------------ *
 * Small DOM helpers (no library; data- alias spelling, data- wins)
 * ------------------------------------------------------------------ */

/** Read a parameter in either authoring form: `data-<name>` on a classed
 *  div, or bare `<name>` on a custom element. `data-` wins. */
function param(el, name) {
  const d = el.getAttribute('data-' + name);
  if (d !== null) return d;
  return el.getAttribute(name);
}

function tagOf(el) {
  return el.tagName.toLowerCase();
}

/** Class-alias aware identity test (conventions Appendix A). */
function hasClassAlias(el, name) {
  if (tagOf(el) === name) return true;
  const cls = el.getAttribute('class');
  if (!cls) return false;
  return (' ' + cls + ' ').indexOf(' ' + name + ' ') >= 0;
}

/** The document root a projection operates on: `sem-enhanced-document`
 *  (tag or class alias), else the given element itself. Same resolution
 *  extraction uses (src/extract/records.ts rootElement). */
export function resolveRoot(rootOrDoc) {
  const doc = rootOrDoc && rootOrDoc.nodeType === 9 ? rootOrDoc : null;
  if (!doc) return rootOrDoc;
  const scoped = doc.querySelector('sem-enhanced-document, .sem-enhanced-document');
  return scoped || doc.body || doc.documentElement;
}

/** Per-tag document-order index for every element under `root`, captured
 *  BEFORE any pruning so log/diagnostic entries keep speaking ORIGINAL
 *  document positions (validate CLI maps them back to source lines). */
function tagIndexMap(root) {
  const map = new Map();
  const counts = new Map();
  const visit = (el) => {
    const tag = tagOf(el);
    const n = counts.get(tag) || 0;
    map.set(el, { tag, index: n });
    counts.set(tag, n + 1);
    const kids = el.children;
    for (let i = 0; i < kids.length; i++) visit(kids[i]);
  };
  const kids = root.children;
  for (let i = 0; i < kids.length; i++) visit(kids[i]);
  return map;
}

/* ------------------------------------------------------------------ *
 * Dimensions — `sem-dims` on the document root
 * ------------------------------------------------------------------ */

/**
 * The `--ctx` spelling: `"os=macos,os-version=15.1"` → `{ ctx }`, or
 * `{ error }` on a malformed pair (everything before the FIRST `=` is the
 * dimension; ctx values never contain commas — comma is the pair separator).
 */
export function parseCtxSpec(text) {
  const ctx = {};
  if (text === null || text === undefined || String(text).trim() === '') return { ctx };
  for (const piece of String(text).split(',')) {
    if (piece.trim() === '') continue;
    const eq = piece.indexOf('=');
    if (eq < 0) return { error: 'ctx entries are dim=value, got "' + piece.trim() + '"' };
    const dim = piece.slice(0, eq).trim();
    if (dim === '') return { error: 'ctx entry is missing its dimension name, got "' + piece.trim() + '"' };
    ctx[dim] = piece.slice(eq + 1).trim();
  }
  return { ctx };
}

const DIM_TYPES = ['enum', 'semver', 'loose'];

/**
 * Parse the `sem-dims` JSON declaration. Returns
 * `{ dims: {name: {type, values?}}, error?: {kind, message} }`.
 * A declaration that is absent yields empty dims and NO error (v0.7
 * documents are their own projection); one that is present but unreadable
 * is an authoring error.
 */
export function parseDimsDeclaration(raw) {
  if (raw === null || raw === undefined || raw === '') return { dims: {} };
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return { dims: {}, error: { kind: 'dims-declaration', message: 'sem-dims is not valid JSON — ' + e.message } };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { dims: {}, error: { kind: 'dims-declaration', message: 'sem-dims must be a JSON object of {name: {type, values?}}' } };
  }
  const dims = {};
  const errors = [];
  for (const name of Object.keys(parsed)) {
    const spec = parsed[name];
    if (typeof spec !== 'object' || spec === null || DIM_TYPES.indexOf(spec.type) < 0) {
      errors.push({ kind: 'dims-declaration', message: 'dimension "' + name + '" needs type enum|semver|loose, got ' + JSON.stringify(spec && spec.type) });
      continue;
    }
    const dim = { type: spec.type };
    if (spec.values !== undefined) {
      if (!Array.isArray(spec.values) || spec.values.some((v) => typeof v !== 'string')) {
        errors.push({ kind: 'dims-declaration', message: 'dimension "' + name + '" values must be an array of strings' });
        continue;
      }
      dim.values = spec.values.slice();
    }
    dims[name] = dim;
  }
  return { dims, error: errors[0] };
}

/** Read the declaration off a root element (or document). */
export function readDims(rootOrDoc) {
  const root = resolveRoot(rootOrDoc);
  if (!root) return { dims: {} };
  const raw = root.getAttribute('sem-dims');
  if (raw === null) {
    // class-alias authoring carries it as data-sem-dims (data- wins is
    // irrelevant here — the bare spelling only exists on the tag form)
    return parseDimsDeclaration(root.getAttribute('data-sem-dims'));
  }
  return parseDimsDeclaration(raw);
}

/* ------------------------------------------------------------------ *
 * Range-expression grammar (spec §8 "Version-range grammar")
 *
 *   expr  := andGroup ("," andGroup)*        -- comma = OR
 *   andGr := term (" " term)*                -- space = AND (binds tighter)
 *   term  := (==|!=|>=|<=|>|<)? operand
 *
 *   enum   : literal equality (== / != / bare); ordering ops are malformed
 *   semver : npm-style major.minor.patch; partials desugar npm-wise
 *            (bare 1.9 = >=1.9.0 <1.10.0; >1.2 = >=1.3.0; <=1.2 = <1.3.0);
 *            wildcards `*` / `x` / `X` per component, lone `*` = any
 *   loose  : numeric prefix — bare "15" ≡ ">=15 <16", so 15.1 matches
 * ------------------------------------------------------------------ */

const OPS = ['>=', '<=', '==', '!=', '>', '<'];

/**
 * Parse one range expression for a dimension type. Returns
 * `{ groups: [[term, ...], ...] }` (OR of AND groups) or `{ error }`.
 * Pure syntax: it never sees the ctx.
 */
export function parseRangeExpr(expr, type) {
  if (typeof expr !== 'string' || expr.trim() === '') {
    return { error: 'empty range expression' };
  }
  // Tokens split on whitespace AND on commas (`windows,linux` authors the
  // same OR as `windows, linux`), then a lone operator token folds into its
  // operand so `">= 1.5"` and `">=1.5"` parse the same.
  const tokens = [];
  for (const piece of expr.trim().split(/[\s]+/)) {
    const parts = piece.split(',');
    for (let i = 0; i < parts.length; i++) {
      if (i > 0) tokens.push(',');
      if (parts[i] !== '') tokens.push(parts[i]);
    }
  }
  const folded = [];
  for (let i = 0; i < tokens.length; i++) {
    if (OPS.indexOf(tokens[i]) >= 0 && i + 1 < tokens.length && tokens[i + 1] !== ',') {
      folded.push(tokens[i] + tokens[i + 1]);
      i++;
    } else {
      folded.push(tokens[i]);
    }
  }
  const groups = [[]];
  for (const token of folded) {
    if (token === ',') { groups.push([]); continue; }
    const term = parseTerm(token, type);
    if (term.error) return { error: term.error + ' (in "' + token + '")' };
    groups[groups.length - 1].push(term);
  }
  if (groups.some((group) => group.length === 0)) {
    return { error: 'empty OR group in range expression (stray comma)' };
  }
  return { groups };
}

function parseTerm(token, type) {
  let op = null;
  let operand = token;
  for (const candidate of OPS) {
    if (token.slice(0, candidate.length) === candidate) { op = candidate; operand = token.slice(candidate.length); break; }
  }
  if (op === null && token.slice(0, 1) === '=') {
    // single `=` is a typo, never a comparator
    return { error: 'unknown comparator "=" (use "==" for equality)' };
  }
  if (type === 'enum') return parseEnumTerm(op, operand);
  if (type === 'loose') return parseLooseTerm(op, operand);
  return parseSemverTerm(op, operand);
}

/* -- enum ------------------------------------------------------------ */

function parseEnumTerm(op, operand) {
  if (op === '>' || op === '<' || op === '>=' || op === '<=') {
    return { error: 'ordering comparator "' + op + '" is not part of the enum grammar (literal equality only)' };
  }
  if (operand === '*') {
    return { error: 'wildcard "*" is not part of the enum grammar (name the value literally)' };
  }
  if (operand === '') return { error: 'missing enum value' };
  return { op: op === '==' ? null : op, kind: 'enum', text: operand };
}

/* -- semver ---------------------------------------------------------- */

/**
 * `1.9.*` / `1.9.x` / `1.9` → { major: 1, minor: 9, patch: 0, width: 2 }
 * (width = significant components; a lone `*` is width 0 = any).
 * Comparators ignore width and pad zeros (npm behaviour).
 */
function parseSemverOperand(operand) {
  if (operand === '*' || operand === 'x' || operand === 'X') {
    return { major: 0, minor: 0, patch: 0, width: 0 };
  }
  const parts = operand.split('.');
  if (parts.length > 3) return null;
  const comps = [];
  let width = 0;
  for (let i = 0; i < 3; i++) {
    const p = parts[i];
    if (p === undefined) { comps.push(0); continue; }
    if (p === '*' || p === 'x' || p === 'X') {
      // a wildcard ends the significant prefix — `1.*.2` is malformed
      if (parts.length > i + 1) return null;
      comps.push(0);
      continue;
    }
    if (!/^\d+$/.test(p)) return null;
    comps.push(parseInt(p, 10));
    width = i + 1;
  }
  return { major: comps[0], minor: comps[1], patch: comps[2], width: width };
}

function parseSemverTerm(op, operand) {
  const parsed = parseSemverOperand(operand);
  if (!parsed) return { error: 'malformed semver operand "' + operand + '" (major[.minor[.patch]], wildcards * / x)' };
  return { op: op === '==' ? null : op, kind: 'semver', comps: parsed };
}

function versionTriple(value) {
  const parts = String(value).trim().split('.');
  if (parts.length > 3) return null;
  const comps = [];
  for (let i = 0; i < 3; i++) {
    const p = parts[i];
    if (p === undefined) { comps.push(0); continue; }
    if (!/^\d+$/.test(p)) return null;
    comps.push(parseInt(p, 10));
  }
  return comps;
}

function cmpTriple(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

/* -- loose ----------------------------------------------------------- */

function parseLooseTerm(op, operand) {
  // The loose grammar knows ONE wildcard form: a bare `*` (any value), and
  // trailing `.*` components that fall away (`15.*` ≡ `15`). `x` is NOT a
  // loose wildcard — a dotted number is the whole alphabet here.
  if (operand === '*') {
    if (op === '>' || op === '<' || op === '>=' || op === '<=') {
      return { error: 'wildcard "*" takes no ordering comparator in the loose grammar' };
    }
    return { op: op === '==' ? null : op, kind: 'loose', any: true };
  }
  const parts = operand.split('.');
  while (parts.length > 1 && parts[parts.length - 1] === '*') parts.pop();
  if (parts.length === 0 || parts.length > 4 || parts.indexOf('*') >= 0) {
    return { error: 'malformed loose operand "' + operand + '" (dotted number)' };
  }
  const comps = [];
  for (const p of parts) {
    if (!/^\d+$/.test(p)) return { error: 'malformed loose operand "' + operand + '" (dotted number)' };
    comps.push(parseInt(p, 10));
  }
  return { op: op === '==' ? null : op, kind: 'loose', comps: comps };
}

/** `"15"` ≡ `">=15 <16"`: the prefix match is [N, next(N)) on the LAST
 *  declared component. */
function looseInterval(comps) {
  const lo = comps.slice();
  while (lo.length < 4) lo.push(0);
  const hi = comps.slice();
  hi[hi.length - 1] = hi[hi.length - 1] + 1;
  while (hi.length < 4) hi.push(0);
  return [lo, hi];
}

function looseValue(value) {
  const parts = String(value).trim().split('.');
  const comps = [];
  for (let i = 0; i < 4; i++) {
    const p = parts[i];
    if (p === undefined) { comps.push(0); continue; }
    if (!/^\d+$/.test(p)) return null;
    comps.push(parseInt(p, 10));
  }
  return comps;
}

function cmp4(a, b) {
  for (let i = 0; i < 4; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

/* -- matching --------------------------------------------------------- */

/**
 * Match a PARSED expression against one ctx value. `value === undefined`
 * (dimension absent from ctx) is the CALLER's unmatched, per spec — here a
 * missing value simply never matches.
 */
export function rangeMatches(parsed, type, value) {
  if (parsed.error) return false;
  return parsed.groups.some((group) => group.every((term) => termMatches(term, type, value)));
}

function termMatches(term, type, value) {
  if (term.kind === 'enum') {
    if (typeof value !== 'string') return false;
    const eq = value === term.text;
    return term.op === '!=' ? !eq : eq;
  }
  if (term.kind === 'semver') {
    if (term.comps.width === 0 && term.op !== null && term.op !== '!=' && term.op !== '==') {
      // a lone wildcard under an ordering comparator desugars against 0.0.0
      return ordered(term.op, versionTriple(value), [0, 0, 0]);
    }
    return semverTerm(term, value);
  }
  return looseTerm(term, value);
}

function ordered(op, vt, ref) {
  if (vt === null) return false;
  const c = cmpTriple(vt, ref);
  switch (op) {
    case '>=': return c >= 0;
    case '<=': return c <= 0;
    case '>': return c > 0;
    case '<': return c < 0;
    default: return false;
  }
}

function semverTerm(term, value) {
  const vt = versionTriple(value);
  if (vt === null) return false;
  const ref = [term.comps.major, term.comps.minor, term.comps.patch];
  if (term.op === '!=') return !bareSemverMatches(vt, ref, term.comps.width);
  if (term.op === null || term.op === '==') return bareSemverMatches(vt, ref, term.comps.width);
  // npm partial desugar: `>1.2` means "greater than every 1.2.x" (>=1.3.0);
  // `<=1.2` means "below every 1.2.x" (<1.3.0). Full versions compare raw.
  // (Width 0 never reaches here — termMatches routes ordering ops.)
  let effective = term.op;
  let bound = ref;
  if (term.comps.width < 3 && (term.op === '>' || term.op === '<=')) {
    bound = bumpAt(ref, term.comps.width - 1);
    effective = term.op === '>' ? '>=' : '<';
  }
  const c = cmpTriple(vt, bound);
  switch (effective) {
    case '>=': return c >= 0;
    case '<': return c < 0;
    case '>': return c > 0;
    case '<=': return c <= 0;
    default: return false;
  }
}

function bumpAt(ref, at) {
  const out = [ref[0], ref[1], ref[2]];
  out[at] = out[at] + 1;
  for (let i = at + 1; i < 3; i++) out[i] = 0;
  return out;
}

/** Bare / `==` / `!=` semantics: width 3 = exact equality; a partial is its
 *  npm range [comps, bump(comps at width)). */
function bareSemverMatches(vt, ref, width) {
  if (width === 0) return true;
  if (width === 3) return cmpTriple(vt, ref) === 0;
  const hi = bumpAt(ref, width - 1);
  return cmpTriple(vt, ref) >= 0 && cmpTriple(vt, hi) < 0;
}

function looseTerm(term, value) {
  const vt = looseValue(value);
  if (vt === null) return false;
  if (term.any) return term.op !== '!=' ? true : false;
  const [lo, hi] = looseInterval(term.comps);
  const cLo = cmp4(vt, lo);
  const cHi = cmp4(vt, hi);
  switch (term.op) {
    case null: return cLo >= 0 && cHi < 0; // numeric prefix: "15" ≡ >=15 <16
    case '==': return cmp4(vt, pad4(term.comps)) === 0;
    case '!=': return !(cLo >= 0 && cHi < 0); // the negated prefix match
    case '>=': return cLo >= 0;
    case '<': return cLo < 0;
    case '>': return cLo > 0;
    case '<=': return cLo <= 0;
    default: return false;
  }
}

function pad4(comps) {
  const out = comps.slice();
  while (out.length < 4) out.push(0);
  return out;
}

/* ------------------------------------------------------------------ *
 * Guard evaluation
 * ------------------------------------------------------------------ */

/**
 * Evaluate one guard expression against ctx. Returns `true` / `false`, or
 * `{ error: {kind, message} }` for undeclared dimension / malformed range.
 * A declared dimension ABSENT from ctx makes the guard unmatched (false) —
 * not an error (spec §8).
 */
export function evaluateGuard(expr, dim, dims, ctx) {
  const spec = dims[dim];
  if (!spec) {
    return { error: { kind: 'undeclared-dimension', dim, expr, message: 'guard names undeclared dimension "' + dim + '" (declare it in sem-dims)' } };
  }
  const parsed = parseRangeExpr(expr, spec.type);
  if (parsed.error) {
    return { error: { kind: 'malformed-range', dim, expr, message: 'malformed ' + spec.type + ' range "' + expr + '" — ' + parsed.error } };
  }
  if (!(dim in ctx)) return false;
  return rangeMatches(parsed, spec.type, ctx[dim]);
}

/* ------------------------------------------------------------------ *
 * project(D, ctx)
 * ------------------------------------------------------------------ */

const VARIANT = 'sem-variant';
const ALTERNATIVES = 'sem-alternatives';

/** Class-alias aware vocabulary identity (conventions Appendix A). */
export function isVariantElement(el) {
  return hasClassAlias(el, VARIANT);
}
export function isAlternativesElement(el) {
  return hasClassAlias(el, ALTERNATIVES);
}

/** The `sem-variant` children of an alternatives block, in author order. */
export function variantChildrenOf(alternatives) {
  return Array.from(alternatives.children).filter(isVariantElement);
}

/** Read the attribute guard form off an element, or null. */
export function readAttributeGuard(el) {
  const dim = param(el, 'sem-for');
  const expr = param(el, 'sem-is');
  if (dim === null && expr === null) return null;
  if (dim === null || expr === null || dim.trim() === '' || expr.trim() === '') {
    return { dim: dim || '', expr: expr || '', error: 'sem-for/sem-is guard is incomplete — both attributes are required' };
  }
  return { dim: dim.trim(), expr: expr.trim() };
}

/**
 * First-match-wins over `sem-variant` children (author order = priority);
 * the bare default fires only when nothing matches. Shared by the
 * projector and the sem-projection switcher — the ONE chooser.
 *
 * @returns `{ index, expr }` for the surviving child (expr null = default),
 *   `null` when nothing matches and no default exists, or `{ error }` for
 *   a multiple-default violation / guard error.
 */
export function selectBranch(children, dim, dims, ctx) {
  let defaults = 0;
  for (const child of children) if (param(child, 'is') === null) defaults++;
  if (defaults > 1) {
    return { error: { kind: 'alternatives-default', dim, message: 'sem-alternatives for="' + dim + '" allows at most one bare default sem-variant, found ' + defaults } };
  }
  let bare = -1;
  for (let i = 0; i < children.length; i++) {
    const expr = param(children[i], 'is');
    if (expr === null) { if (bare < 0) bare = i; continue; }
    const outcome = evaluateGuard(expr.trim(), dim, dims, ctx);
    if (outcome && outcome.error) return { error: outcome.error };
    if (outcome === true) return { index: i, expr: expr.trim() };
  }
  if (bare >= 0) return { index: bare, expr: null };
  return null;
}

/**
 * Project a document (or root element) to a context.
 *
 * @param {Document|Element} rootOrDoc the authored document
 * @param {Record<string, string>} ctx map dimension → value
 * @param {{provenance?: boolean}} [options] provenance inserts a root-level
 *   HTML comment summarising the projection log
 * @returns {{ doc: Element, log: Array, errors: Array, warnings: Array }}
 *   `doc` is a pruned CLONE — the input is never touched. Empty ctx is the
 *   identity projection (the document is its v0.7 self). Errors keep their
 *   block as authored and are reported in `errors`.
 */
export function projectDoc(rootOrDoc, ctx = {}, options = {}) {
  const srcRoot = resolveRoot(rootOrDoc);
  const doc = /** @type {Element} */ (srcRoot.cloneNode(true));
  const log = [];
  const errors = [];
  const warnings = [];

  const empty = !ctx || Object.keys(ctx).length === 0;
  const dimsResult = readDims(doc);
  if (dimsResult.error) errors.push(dimsResult.error);
  const dims = dimsResult.dims;

  if (!empty) {
    for (const key of Object.keys(ctx)) {
      if (!(key in dims)) {
        errors.push({ kind: 'undeclared-ctx-key', dim: key, message: 'ctx key "' + key + '" is not a declared dimension' });
      }
    }
    const indices = tagIndexMap(doc);
    processElement(doc, { dims, ctx, log, errors, warnings, indices });
  }

  if (options.provenance) {
    const chosen = log.filter((e) => e.outcome === 'match' || e.outcome === 'default').length;
    const dropped = log.filter((e) => e.outcome === 'dropped').length;
    const ctxText = Object.keys(ctx).map((k) => k + '=' + ctx[k]).join(',');
    const comment = doc.ownerDocument
      ? doc.ownerDocument.createComment(provenanceText(ctxText, chosen, dropped, warnings.length, errors.length))
      : null;
    if (comment) doc.insertBefore(comment, doc.firstChild);
  }

  return { doc, log, errors, warnings };
}

function provenanceText(ctxText, chosen, dropped, warnings, errors) {
  return 'semtext:projection ctx="' + ctxText + '" chosen=' + chosen + ' dropped=' + dropped +
    ' warnings=' + warnings + ' errors=' + errors;
}

/**
 * One projection step over `el`'s subtree. Handles, per element in
 * document order: the attribute guard form, sem-alternatives containers,
 * standalone sem-variant blocks — then recurses into whatever survived.
 * (The root element itself never carries a guard.)
 */
function processElement(el, state) {
  const kids = Array.from(el.children);
  for (const child of kids) {
    // 1. attribute guard form on any element (sem-for / sem-is)
    const guard = attributeGuard(child);
    if (guard) {
      if (guard.error) {
        state.errors.push(withPos({ kind: 'malformed-guard', message: guard.error, dim: guard.dim }, child, state));
        state.log.push({ block: 'attribute', dim: guard.dim, expr: guard.expr, outcome: 'error', message: guard.error, pos: posOf(child, state) });
        continue; // keep as authored
      }
      const outcome = evaluateGuard(guard.expr, guard.dim, state.dims, state.ctx);
      if (outcome && outcome.error) {
        state.errors.push(withPos(outcome.error, child, state));
        state.log.push({ block: 'attribute', dim: guard.dim, expr: guard.expr, outcome: 'error', message: outcome.error.message, pos: posOf(child, state) });
        continue; // keep as authored
      }
      if (outcome === true) {
        state.log.push({ block: 'attribute', dim: guard.dim, expr: guard.expr, outcome: 'match', pos: posOf(child, state) });
        processElement(child, state);
      } else {
        const pos = posOf(child, state);
        const message = 'attribute guard ' + guard.dim + '=' + guard.expr + ' matched nothing in ctx — element dropped';
        child.parentNode.removeChild(child);
        state.warnings.push({ message, dim: guard.dim, expr: guard.expr, pos });
        state.log.push({ block: 'attribute', dim: guard.dim, expr: guard.expr, outcome: 'dropped', message, pos });
      }
      continue;
    }

    // 2. sem-alternatives container
    if (isAlternativesElement(child)) {
      processAlternatives(child, state);
      continue;
    }

    // 3. standalone sem-variant (requires `for`)
    if (isVariantElement(child)) {
      processStandaloneVariant(child, state);
      continue;
    }

    // 4. ordinary content — descend
    processElement(child, state);
  }
}

/** Read the attribute guard form off an element, or null (aliased for the
 *  projector's internal use; see exported `readAttributeGuard`). */
const attributeGuard = readAttributeGuard;

function variantChildren(alternatives) {
  return variantChildrenOf(alternatives);
}

function processAlternatives(block, state) {
  const pos = posOf(block, state);
  const dim = param(block, 'for');
  if (dim === null || dim.trim() === '') {
    state.errors.push(withPos({ kind: 'alternatives-for', message: 'sem-alternatives is missing its required `for` attribute' }, block, state));
    state.log.push({ block: 'alternatives', dim: null, outcome: 'error', message: 'missing for', pos });
    return;
  }
  const dimName = dim.trim();
  const children = variantChildren(block);
  if (children.length < 2) {
    state.errors.push(withPos({ kind: 'alternatives-children', dim: dimName, message: 'sem-alternatives for="' + dimName + '" needs >= 2 sem-variant children, found ' + children.length }, block, state));
    state.log.push({ block: 'alternatives', dim: dimName, outcome: 'error', message: 'needs >= 2 children', pos });
    return;
  }
  const pick = selectBranch(children, dimName, state.dims, state.ctx);
  if (pick && pick.error) {
    state.errors.push(withPos(pick.error, block, state));
    state.log.push({ block: 'alternatives', dim: dimName, outcome: 'error', message: pick.error.message, pos });
    return; // keep the block as authored
  }

  if (pick) {
    const chosen = children[pick.index];
    const kept = unwrap(chosen);
    state.log.push({ block: 'alternatives', dim: dimName, expr: pick.expr, outcome: pick.expr === null ? 'default' : 'match', index: pick.index, pos });
    for (const node of kept) processElement(node, state);
  } else {
    const message = 'sem-alternatives for="' + dimName + '" matched nothing and declares no default — block dropped';
    block.parentNode.removeChild(block);
    state.warnings.push({ message, dim: dimName, pos });
    state.log.push({ block: 'alternatives', dim: dimName, outcome: 'dropped', message, pos });
  }
}

function processStandaloneVariant(el, state) {
  const pos = posOf(el, state);
  const dim = param(el, 'for');
  const expr = param(el, 'is');
  if (dim === null || dim.trim() === '' || expr === null || expr.trim() === '') {
    state.errors.push(withPos({ kind: 'variant-guard', message: 'standalone sem-variant requires both `for` and `is` (a bare default is only valid inside sem-alternatives)' }, el, state));
    state.log.push({ block: 'variant', dim: dim ? dim.trim() : null, expr, outcome: 'error', message: 'standalone variant needs for + is', pos });
    return;
  }
  const dimName = dim.trim();
  const outcome = evaluateGuard(expr.trim(), dimName, state.dims, state.ctx);
  if (outcome && outcome.error) {
    state.errors.push(withPos(outcome.error, el, state));
    state.log.push({ block: 'variant', dim: dimName, expr, outcome: 'error', message: outcome.error.message, pos });
    return; // keep as authored
  }
  if (outcome === true) {
    const kept = unwrap(el);
    state.log.push({ block: 'variant', dim: dimName, expr: expr.trim(), outcome: 'match', pos });
    for (const node of kept) processElement(node, state);
  } else {
    const message = 'sem-variant ' + dimName + '=' + expr.trim() + ' matched nothing in ctx — subtree dropped';
    el.parentNode.removeChild(el);
    state.warnings.push({ message, dim: dimName, expr: expr.trim(), pos });
    state.log.push({ block: 'variant', dim: dimName, expr: expr.trim(), outcome: 'dropped', message, pos });
  }
}

/** Replace `wrapper` with its own children; returns the element nodes kept. */
function unwrap(wrapper) {
  const parent = wrapper.parentNode;
  const kids = Array.from(wrapper.childNodes);
  for (const node of kids) parent.insertBefore(node, wrapper);
  parent.removeChild(wrapper);
  return kids.filter((n) => n.nodeType === 1);
}

function posOf(el, state) {
  const found = state.indices.get(el);
  return found ? { elTag: found.tag, elIndex: found.index } : { elTag: tagOf(el), elIndex: -1 };
}

function withPos(error, el, state) {
  return Object.assign(error, posOf(el, state));
}

/* ------------------------------------------------------------------ *
 * Static authoring diagnostics (ctx-free)
 * ------------------------------------------------------------------ */

/**
 * The v0.8 authoring checks, evaluated WITHOUT a ctx: undeclared
 * dimension, malformed range, sem-alternatives with < 2 children or more
 * than one bare default — plus the structural guard forms (standalone
 * variant without for+is, incomplete sem-for/sem-is, unreadable sem-dims).
 * These run in BOTH validator modes: they are pure document facts, so a
 * v0.7 document (no projection vocabulary) is untouched.
 *
 * @returns {Array<{severity: string, rule: string, message: string, elTag: string, elIndex: number}>}
 */
export function projectionDiagnostics(rootOrDoc) {
  const root = resolveRoot(rootOrDoc);
  const out = [];
  if (!root) return out;
  const indices = tagIndexMap(root);
  const dimsResult = readDims(root);
  const dims = dimsResult.dims;
  if (dimsResult.error) {
    out.push({ severity: 'error', rule: 'dims-declaration', message: dimsResult.error.message, elTag: tagOf(root), elIndex: 0 });
  }
  // sem-dims outside the root is a stray declaration — warn, never read.
  for (const el of root.querySelectorAll('[sem-dims], [data-sem-dims]')) {
    if (el !== root) {
      out.push({ severity: 'warning', rule: 'stray-dims', message: 'sem-dims is a document-root declaration; this occurrence is ignored', elTag: tagOf(el), elIndex: indices.get(el) ? indices.get(el).index : 0 });
    }
  }

  const visit = (el) => {
    const guard = attributeGuard(el);
    if (guard && guard.error) {
      out.push({ severity: 'error', rule: 'projection-guard', message: guard.error, elTag: tagOf(el), elIndex: indexAt(indices, el) });
    } else if (guard) {
      checkExpr(guard.expr, guard.dim, dims, indices, el, out);
    }
    if (isAlternativesElement(el)) {
      const dim = param(el, 'for');
      if (dim === null || dim.trim() === '') {
        out.push({ severity: 'error', rule: 'projection-structure', message: 'sem-alternatives is missing its required `for` attribute', elTag: tagOf(el), elIndex: indexAt(indices, el) });
      } else {
        const children = variantChildrenOf(el);
        if (children.length < 2) {
          out.push({ severity: 'error', rule: 'projection-structure', message: 'sem-alternatives for="' + dim.trim() + '" needs >= 2 sem-variant children, found ' + children.length, elTag: tagOf(el), elIndex: indexAt(indices, el) });
        }
        let defaults = 0;
        for (const child of children) if (param(child, 'is') === null) defaults++;
        if (defaults > 1) {
          out.push({ severity: 'error', rule: 'projection-structure', message: 'sem-alternatives for="' + dim.trim() + '" allows at most one bare default sem-variant, found ' + defaults, elTag: tagOf(el), elIndex: indexAt(indices, el) });
        }
        for (const child of children) {
          const expr = param(child, 'is');
          if (expr !== null) checkExpr(expr.trim(), dim.trim(), dims, indices, child, out);
        }
      }
    } else if (isVariantElement(el)) {
      const dim = param(el, 'for');
      const expr = param(el, 'is');
      if (dim === null || dim.trim() === '' || expr === null || expr.trim() === '') {
        out.push({ severity: 'error', rule: 'projection-guard', message: 'standalone sem-variant requires both `for` and `is` (a bare default is only valid inside sem-alternatives)', elTag: tagOf(el), elIndex: indexAt(indices, el) });
      } else {
        checkExpr(expr.trim(), dim.trim(), dims, indices, el, out);
      }
    }
    const kids = el.children;
    for (let i = 0; i < kids.length; i++) visit(kids[i]);
  };
  const kids = root.children;
  for (let i = 0; i < kids.length; i++) visit(kids[i]);
  return out;
}

function checkExpr(expr, dim, dims, indices, el, out) {
  const spec = dims[dim];
  if (!spec) {
    out.push({ severity: 'error', rule: 'undeclared-dimension', message: 'guard names undeclared dimension "' + dim + '" (declare it in sem-dims)', elTag: tagOf(el), elIndex: indexAt(indices, el) });
    return;
  }
  const parsed = parseRangeExpr(expr, spec.type);
  if (parsed.error) {
    out.push({ severity: 'error', rule: 'malformed-range', message: 'malformed ' + spec.type + ' range "' + expr + '" — ' + parsed.error, elTag: tagOf(el), elIndex: indexAt(indices, el) });
  }
}

function indexAt(indices, el) {
  const found = indices.get(el);
  return found ? found.index : 0;
}

/* ------------------------------------------------------------------ *
 * The display lane — sem-projection's client-side re-projection
 * ------------------------------------------------------------------ */

/**
 * Toggle the projection blocks under `root` for `ctx` WITHOUT touching
 * document structure — every variant stays in the DOM; non-matching ones
 * are `display: none` (the transform lane, projectDoc, is the copy
 * generator). Empty ctx is the identity view: everything shown.
 *
 * Shares the ONE evaluation path with the projector (evaluateGuard,
 * selectBranch); authoring-broken blocks stay VISIBLE here (the validator
 * owns those errors) and travel in `errors`.
 *
 * @param {Element} root the document root whose blocks are toggled
 * @param {Record<string, string>} ctx map dimension → value
 * @param {Record<string, {type: string, values?: string[]}>} dims declared dims
 * @returns {{ log: Array, errors: Array }} per-block outcomes, mirroring
 *   the projection log's shape (match / default / dropped / error)
 */
export function projectDisplay(root, ctx, dims) {
  const log = [];
  const errors = [];
  const empty = !ctx || Object.keys(ctx).length === 0;
  const show = (el, on) => {
    /** @type {HTMLElement} */ (el).style.display = on ? '' : 'none';
  };

  const walk = (el) => {
    for (const child of Array.from(el.children)) {
      const guard = readAttributeGuard(child);
      if (guard && !guard.error) {
        const outcome = empty ? true : evaluateGuard(guard.expr, guard.dim, dims, ctx);
        if (outcome && outcome.error) {
          errors.push(outcome.error);
          show(child, true);
          walk(child);
          continue;
        }
        show(child, outcome === true);
        if (outcome === true) {
          log.push({ block: 'attribute', dim: guard.dim, expr: guard.expr, outcome: 'match' });
        } else {
          log.push({ block: 'attribute', dim: guard.dim, expr: guard.expr, outcome: 'dropped' });
        }
        walk(child);
        continue;
      }
      if (isAlternativesElement(child)) {
        const dim = param(child, 'for');
        const kids = variantChildrenOf(child);
        if (!dim || dim.trim() === '' || kids.length < 2) {
          walk(child); // authoring error — leave the block as authored
          continue;
        }
        const dimName = dim.trim();
        const pick = empty ? { identity: true } : selectBranch(kids, dimName, dims, ctx);
        if (pick && pick.error) {
          errors.push(pick.error);
          walk(child);
          continue;
        }
        if (empty || !pick) {
          for (const kid of kids) show(kid, true);
          show(child, !empty ? false : true);
          log.push(empty
            ? { block: 'alternatives', dim: dimName, outcome: 'match', index: -1, message: 'identity view — every variant shown' }
            : { block: 'alternatives', dim: dimName, outcome: 'dropped', message: 'matched nothing and declares no default' });
          continue;
        }
        for (let i = 0; i < kids.length; i++) show(kids[i], i === pick.index);
        show(child, true);
        log.push({ block: 'alternatives', dim: dimName, expr: pick.expr, outcome: pick.expr === null ? 'default' : 'match', index: pick.index });
        walk(kids[pick.index]);
        continue;
      }
      if (isVariantElement(child)) {
        const dim = param(child, 'for');
        const expr = param(child, 'is');
        if (!dim || dim.trim() === '' || !expr || expr.trim() === '') {
          walk(child); // authoring error — leave visible for the validator
          continue;
        }
        const outcome = empty ? true : evaluateGuard(expr.trim(), dim.trim(), dims, ctx);
        if (outcome && outcome.error) {
          errors.push(outcome.error);
          show(child, true);
          walk(child);
          continue;
        }
        show(child, outcome === true);
        log.push({ block: 'variant', dim: dim.trim(), expr: expr.trim(), outcome: outcome === true ? 'match' : 'dropped' });
        walk(child);
        continue;
      }
      walk(child);
    }
  };
  walk(root);
  return { log, errors };
}
