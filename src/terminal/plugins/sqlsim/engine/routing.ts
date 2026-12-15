/**
 * sqlsim — query-rule routing for the 6033 user plane (SEMTEX-075).
 *
 * Owns: the pure rule-chain matcher (digest + pattern regexes over RUNTIME
 * mysql_query_rules rows) and the SQL digest normalizer.
 * Works with: engine/proxysql.ts (ProxySqlSim.routeQuery owns the counters
 * and reads the runtime layer), engine/clients.ts (runMysql calls
 * routeQuery before touching the backend).
 * Invariants: only RUNTIME rows participate — a rule that exists only in
 * the memory layer never routes (the three-layer lesson); rules are
 * evaluated in rule_id order; a matching rule with apply=1 wins and stops
 * the chain, apply=0 lets the chain continue (a later match overrides);
 * no match falls back to the user's default_hostgroup.
 */

/** A parsed rule row from the runtime `mysql_query_rules` table. */
export interface RouteRule {
  rule_id: number;
  active: number;
  match_digest: string | null;
  match_pattern: string | null;
  destination_hostgroup: number | null;
  /** The winning rule's result-cache TTL in ms (cache_ttl), null when unset/0. */
  cache_ttl: number | null;
  apply: number;
}

/** Where one statement routes: the winning rule (or null for default). */
export interface RoutingDecision {
  hostgroup: number;
  ruleId: number | null;
  /** cache_ttl of the rule that set the hostgroup (null when default/no TTL). */
  cacheTtl: number | null;
}

/**
 * The ProxySQL-style digest of a statement: string and numeric literals
 * collapsed to `?`, whitespace squeezed — `SELECT * FROM orders WHERE id = 7`
 * digests to `SELECT ? FROM orders WHERE id = ?`.
 */
export function digestSql(sql: string): string {
  return sql
    .replace(/'(?:[^'\\]|\\.)*'/g, '?')
    .replace(/"(?:[^"\\]|\\.)*"/g, '?')
    .replace(/\b\d+(?:\.\d+)?\b/g, '?')
    .replace(/\s+/g, ' ')
    .trim();
}

function compile(pattern: unknown): RegExp | null {
  if (typeof pattern !== 'string' || pattern === '') return null;
  try {
    return new RegExp(pattern);
  } catch {
    return null; // an invalid regex can never match — as in real ProxySQL
  }
}

function toRule(row: Record<string, unknown>): RouteRule {
  return {
    rule_id: typeof row.rule_id === 'number' ? row.rule_id : Number(row.rule_id ?? 0),
    active: typeof row.active === 'number' ? row.active : Number(row.active ?? 0),
    match_digest: typeof row.match_digest === 'string' ? row.match_digest : null,
    match_pattern: typeof row.match_pattern === 'string' ? row.match_pattern : null,
    destination_hostgroup:
      typeof row.destination_hostgroup === 'number'
        ? row.destination_hostgroup
        : row.destination_hostgroup == null
          ? null
          : Number(row.destination_hostgroup),
    cache_ttl: typeof row.cache_ttl === 'number' && row.cache_ttl > 0 ? row.cache_ttl : null,
    apply: typeof row.apply === 'number' ? row.apply : Number(row.apply ?? 0),
  };
}

/**
 * Match `sql` (raw text and digest) against the runtime rule chain, in
 * rule_id order. Only active=1 rules participate. The first matching rule
 * with apply=1 wins outright; an apply=0 match lets evaluation continue
 * and a later match's destination_hostgroup takes over. No match at all
 * falls back to `defaultHostgroup`.
 */
export function matchRules(
  sql: string,
  rules: Array<Record<string, unknown>>,
  defaultHostgroup: number,
): RoutingDecision {
  const digest = digestSql(sql);
  let hostgroup = defaultHostgroup;
  let ruleId: number | null = null;
  let cacheTtl: number | null = null;
  const ordered = rules.map(toRule).sort((a, b) => a.rule_id - b.rule_id);
  for (const rule of ordered) {
    if (rule.active !== 1) continue;
    const digestRe = compile(rule.match_digest);
    const patternRe = compile(rule.match_pattern);
    const matched =
      (digestRe !== null && digestRe.test(digest)) || (patternRe !== null && patternRe.test(sql));
    if (!matched) continue;
    if (rule.destination_hostgroup !== null) {
      hostgroup = rule.destination_hostgroup;
      ruleId = rule.rule_id;
      cacheTtl = rule.cache_ttl;
    }
    if (rule.apply === 1) break;
  }
  return { hostgroup, ruleId, cacheTtl };
}
