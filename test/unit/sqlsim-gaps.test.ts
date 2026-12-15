// @vitest-environment happy-dom
// Unit spec — sqlsim gaps 6/7/8:
//   6: a checkpoint on a stats_* table grades FRESH counters (the LabRunner
//      refreshes stats before evaluation — no admin read required first)
//   7: LOAD MYSQL QUERY RULES TO RUNTIME loads only active=1 rules into the
//      runtime layer (restart() keeps the same invariant)
//   8: the documented mysql_query_rules columns (insert/select/LOAD), the
//      stats_mysql_prepared_statements_info shape, and the Query_Cache_* +
//      Com_* rows in stats_mysql_global driven by routed traffic.
//
// Feature: gap 6 — fresh stats at checkpoint time
//   Scenario: a checkpoint on stats_mysql_query_rules fails before, passes after routing
// Feature: gap 7 — runtime holds only active rules
//   Scenario: LOAD TO RUNTIME drops inactive rules from runtime, keeps memory whole
//   Scenario: restart() rebuilds runtime active-only, memory whole
// Feature: gap 8 — rule columns + stats shape + counters
//   Scenario: INSERT fills documented defaults; SELECT * and runtime show them
//   Scenario: stats_mysql_prepared_statements_info exists, correct shape, no fabricated rows
//   Scenario: Query_Cache_* counters follow cached-rule traffic
//   Scenario: Com_* counters and Questions follow routed traffic
//   Scenario: matchRules surfaces the winning rule's cache_ttl

import { describe, it, expect } from 'vitest';
import { ProxySqlSim } from '../../src/terminal/plugins/sqlsim/engine/proxysql.js';
import { LabRunner, type LabSpec } from '../../src/terminal/plugins/sqlsim/engine/lab.js';
import { matchRules } from '../../src/terminal/plugins/sqlsim/engine/routing.js';

const host = (): HTMLElement => document.createElement('div');

const RULE_100 =
  "INSERT INTO mysql_query_rules (rule_id, active, match_pattern, destination_hostgroup, apply) VALUES (100, 1, '^SELECT .* FROM orders', 1, 1)";
const RULE_100_CACHED =
  "INSERT INTO mysql_query_rules (rule_id, active, match_pattern, destination_hostgroup, cache_ttl, apply) VALUES (100, 1, '^SELECT .* FROM orders', 1, 60000, 1)";

/** One Variable_name value from the regenerated stats_mysql_global table. */
function globalValue(sim: ProxySqlSim, name: string): unknown {
  const result = sim.runSql('SELECT * FROM stats_mysql_global');
  return result.rows.find((row) => row.Variable_name === name)?.Value;
}

/** The rule_id list of one layer's mysql_query_rules table. */
function ruleIds(sim: ProxySqlSim, table: string): number[] {
  const result = sim.runSql(`SELECT rule_id FROM ${table}`);
  return result.rows.map((row) => Number(row.rule_id));
}

describe('gap 6 — checkpoints grade fresh stats', () => {
  it('a stats-table checkpoint fails before, passes after routing — with no admin read first', () => {
    const sim = new ProxySqlSim();
    sim.runSql(RULE_100);
    sim.runSql('LOAD MYSQL QUERY RULES TO RUNTIME');
    const lab = new LabRunner(host(), sim, {
      id: 'stats-fresh',
      title: 't',
      goal: 'g',
      hints: [],
      checkpoints: [
        { id: 'cp-hits', label: 'rule 100 recorded a hit', predicate: { table: 'stats_mysql_query_rules', where: 'hits >= 1', expect: 'exists' } },
      ],
    } satisfies LabSpec);
    lab.onCommand('no traffic yet', 0);
    expect(lab.passedIds.has('cp-hits')).toBe(false);
    sim.routeQuery('SELECT * FROM orders WHERE id = 7', 'user0');
    lab.onCommand('first traffic', 0);
    expect(lab.passedIds.has('cp-hits')).toBe(true);
  });

  it('a stats_mysql_global checkpoint reflects the live Questions counter', () => {
    const sim = new ProxySqlSim();
    const lab = new LabRunner(host(), sim, {
      id: 'questions-fresh',
      title: 't',
      goal: 'g',
      hints: [],
      checkpoints: [
        { id: 'cp-q', label: 'Questions advanced', predicate: { table: 'stats_mysql_global', where: "Variable_name = 'Questions' AND Value > 1337", expect: 'exists' } },
      ],
    } satisfies LabSpec);
    lab.onCommand('nothing yet', 0);
    expect(lab.passedIds.has('cp-q')).toBe(false);
    sim.routeQuery('SELECT 1', 'user0');
    lab.onCommand('traffic', 0);
    expect(lab.passedIds.has('cp-q')).toBe(true);
  });
});

describe('gap 7 — runtime holds only active rules', () => {
  it('LOAD ... TO RUNTIME drops inactive rules from runtime, keeps memory whole', () => {
    const sim = new ProxySqlSim();
    sim.runSql(RULE_100);
    sim.runSql(
      "INSERT INTO mysql_query_rules (rule_id, active, match_pattern, destination_hostgroup, apply) VALUES (101, 0, '^SELECT .* FROM archived', 1, 1)",
    );
    sim.runSql('LOAD MYSQL QUERY RULES TO RUNTIME');
    expect(ruleIds(sim, 'mysql_query_rules')).toEqual([1, 2, 100, 101]); // memory whole
    const runtime = ruleIds(sim, 'runtime_mysql_query_rules');
    expect(runtime).toContain(100);
    expect(runtime).not.toContain(101); // inactive rule not loaded
    // seed rule 2 (^SELECT, active) still intercepts any SELECT — the
    // active-only LOAD is proven by the runtime-table assertions above
    const decision = sim.routeQuery('SELECT * FROM archived', 'user0');
    expect(decision.ruleId).toBe(2);
  });

  it('restart() rebuilds runtime active-only, memory whole', () => {
    const sim = new ProxySqlSim();
    sim.runSql(RULE_100);
    sim.runSql(
      "INSERT INTO mysql_query_rules (rule_id, active, match_pattern, destination_hostgroup, apply) VALUES (101, 0, '^SELECT .* FROM archived', 1, 1)",
    );
    sim.runSql('SAVE MYSQL QUERY RULES TO DISK');
    sim.restart();
    expect(ruleIds(sim, 'mysql_query_rules')).toContain(101); // disk is authoritative for memory
    expect(ruleIds(sim, 'runtime_mysql_query_rules')).not.toContain(101);
  });
});

describe('gap 8 — rule columns, stats shape, counters', () => {
  it('INSERT fills the documented defaults; SELECT * and the runtime mirror show them', () => {
    const sim = new ProxySqlSim();
    const result = sim.runSql(
      "INSERT INTO mysql_query_rules (match_pattern, destination_hostgroup) VALUES ('^SELECT .* FROM t2', 1)",
    );
    expect(result.ok).toBe(true);
    const row = sim.runSql('SELECT * FROM mysql_query_rules WHERE rule_id = 3').rows[0]!;
    expect(row.rule_id).toBe(3); // autoincrement past the seeded max
    expect(row.active).toBe(1);
    expect(row.flagIN).toBe(0);
    expect(row.re_modifiers).toBe('CASELESS');
    expect(row.cache_ttl).toBeNull();
    expect(row.username).toBeNull();
    expect(row.multiplex).toBeNull();
    expect(row.replace_pattern).toBeNull();
    sim.runSql('LOAD MYSQL QUERY RULES TO RUNTIME');
    const runtimeRow = sim.runSql('SELECT cache_ttl, username FROM runtime_mysql_query_rules WHERE rule_id = 3').rows[0]!;
    expect(runtimeRow.cache_ttl).toBeNull();
    expect(runtimeRow.username).toBeNull();
  });

  it('stats_mysql_prepared_statements_info exists with the real shape and no fabricated rows', () => {
    const sim = new ProxySqlSim();
    const names = sim.runSql('SHOW TABLES FROM stats').rows.map((row) => row.Tables_in_stats);
    expect(names).toContain('stats_mysql_prepared_statements_info');
    const table = sim.runSql('SELECT * FROM stats_mysql_prepared_statements_info');
    expect(table.columns).toEqual([
      'global_counter',
      'global_latency_us',
      'this_thread_counter',
      'this_thread_latency_us',
      'username',
      'schemaname',
      'digest',
      'digest_text',
    ]);
    expect(table.rows).toEqual([]);
  });

  it('Query_Cache_* counters follow cached-rule traffic', () => {
    const sim = new ProxySqlSim();
    sim.runSql(RULE_100_CACHED);
    sim.runSql('DELETE FROM mysql_query_rules WHERE rule_id = 2'); // seed ^SELECT would intercept
    sim.runSql('LOAD MYSQL QUERY RULES TO RUNTIME');
    sim.routeQuery('SELECT * FROM orders WHERE id = 7', 'user0'); // GET, miss -> SET
    sim.routeQuery('SELECT * FROM orders WHERE id = 8', 'user0'); // GET, same digest -> GET_OK
    sim.routeQuery('UPDATE orders SET a = 1', 'user0'); // no cached rule -> no counters
    expect(globalValue(sim, 'Query_Cache_count_GET')).toBe(2);
    expect(globalValue(sim, 'Query_Cache_count_GET_OK')).toBe(1);
    expect(globalValue(sim, 'Query_Cache_count_SET')).toBe(1);
    expect(globalValue(sim, 'Query_Cache_count_SET_OK')).toBe(1);
    expect(globalValue(sim, 'Query_Cache_entries')).toBe(1);
    expect(globalValue(sim, 'Query_Cache_count_PURGED')).toBe(0); // no TTL expiry modelled
  });

  it('Com_* counters and Questions follow routed traffic', () => {
    const sim = new ProxySqlSim();
    sim.routeQuery('SELECT 1', 'user0');
    sim.routeQuery('INSERT INTO t VALUES (1)', 'user0');
    sim.routeQuery('UPDATE t SET a = 1', 'user0');
    sim.routeQuery('DELETE FROM t WHERE id = 1', 'user0');
    expect(globalValue(sim, 'Com_select')).toBe(1);
    expect(globalValue(sim, 'Com_insert')).toBe(1);
    expect(globalValue(sim, 'Com_update')).toBe(1);
    expect(globalValue(sim, 'Com_delete')).toBe(1);
    expect(globalValue(sim, 'Questions')).toBe(1341); // 1337 seed + 4 routed
  });

  it('matchRules surfaces the winning rule cache_ttl in the decision', () => {
    const cached = matchRules(
      'SELECT * FROM orders',
      [{ rule_id: 1, active: 1, match_pattern: '^SELECT', destination_hostgroup: 2, cache_ttl: 60000, apply: 1 }],
      0,
    );
    expect(cached).toEqual({ hostgroup: 2, ruleId: 1, cacheTtl: 60000 });
    const uncached = matchRules(
      'SELECT * FROM orders',
      [{ rule_id: 1, active: 1, match_pattern: '^SELECT', destination_hostgroup: 2, apply: 1 }],
      0,
    );
    expect(uncached).toEqual({ hostgroup: 2, ruleId: 1, cacheTtl: null });
  });
});
