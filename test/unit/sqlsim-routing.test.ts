// Unit spec — sqlsim query-rule routing on the 6033 user plane (SEMTEX-075).

import { describe, it, expect } from 'vitest';
import { ProxySqlSim } from '../../src/terminal/plugins/sqlsim/engine/proxysql.js';
import { runMysql } from '../../src/terminal/plugins/sqlsim/engine/clients.js';
import { digestSql, matchRules } from '../../src/terminal/plugins/sqlsim/engine/routing.js';

const readStats = (sim: ProxySqlSim, name: string) =>
  sim.resolveTable({ schema: null, name })!;

const rule = (id: number, pattern: string, hg: number, active = 1, apply = 1, digest: string | null = null) =>
  ({ rule_id: id, active, match_digest: digest, match_pattern: pattern, destination_hostgroup: hg, apply });

describe('digestSql', () => {
  it('collapses literals and whitespace', () => {
    expect(digestSql("SELECT * FROM orders WHERE id = 7 AND name = 'ada'")).toBe(
      'SELECT * FROM orders WHERE id = ? AND name = ?',
    );
  });
  it('leaves identifiers intact', () => {
    expect(digestSql('SELECT id2 FROM orders2')).toBe('SELECT id2 FROM orders2');
  });
});

describe('matchRules (pure chain)', () => {
  it('lowest active apply=1 match wins', () => {
    const rules = [rule(2, '^SELECT', 0), rule(1, '^SELECT .* FROM orders', 1)];
    expect(matchRules('SELECT * FROM orders', rules, 0)).toEqual({ hostgroup: 1, ruleId: 1, cacheTtl: null });
  });
  it('active=0 rules are skipped', () => {
    const rules = [rule(1, '^SELECT .* FROM orders', 1, 0)];
    expect(matchRules('SELECT * FROM orders', rules, 0)).toEqual({ hostgroup: 0, ruleId: null, cacheTtl: null });
  });
  it('apply=0 continues the chain; a later match overrides', () => {
    const rules = [rule(1, '^SELECT .* FROM orders', 1, 1, 0), rule(2, '^SELECT .* FROM orders WHERE', 2)];
    expect(matchRules('SELECT * FROM orders WHERE id = 3', rules, 0)).toEqual({ hostgroup: 2, ruleId: 2, cacheTtl: null });
  });
  it('no match falls back to the default hostgroup', () => {
    const rules = [rule(1, '^INSERT', 1)];
    expect(matchRules('SELECT 1', rules, 7)).toEqual({ hostgroup: 7, ruleId: null, cacheTtl: null });
  });
});

describe('ProxySqlSim.routeQuery / 6033 counters', () => {
  it('routes via the runtime chain and falls back to default_hostgroup', () => {
    const sim = new ProxySqlSim();
    sim.runSql("INSERT INTO mysql_query_rules (rule_id, active, match_digest, match_pattern, destination_hostgroup, apply) VALUES (100, 1, NULL, '^SELECT .* FROM orders', 1, 1)");
    sim.runSql('DELETE FROM mysql_query_rules WHERE rule_id = 2');
    sim.runSql('LOAD MYSQL QUERY RULES TO RUNTIME');
    expect(sim.routeQuery('SELECT * FROM orders', 'user0')).toEqual({ hostgroup: 1, ruleId: 100 });
    expect(sim.routeQuery('SELECT 1', 'user0')).toEqual({ hostgroup: 0, ruleId: null });
  });

  it('a MEMORY-only rule never routes until LOAD ... TO RUNTIME', () => {
    const sim = new ProxySqlSim();
    sim.runSql("INSERT INTO mysql_query_rules (rule_id, active, match_digest, match_pattern, destination_hostgroup, apply) VALUES (100, 1, NULL, '^SELECT .* FROM orders', 1, 1)");
    sim.runSql('DELETE FROM mysql_query_rules WHERE rule_id = 2');
    expect(sim.routeQuery('SELECT * FROM orders', 'user0')).toEqual({ hostgroup: 0, ruleId: 2 }); // runtime still holds seed rule 2
    sim.runSql('LOAD MYSQL QUERY RULES TO RUNTIME');
    expect(sim.routeQuery('SELECT * FROM orders', 'user0')).toEqual({ hostgroup: 1, ruleId: 100 });
  });

  it('match_digest matches the normalized digest', () => {
    const sim = new ProxySqlSim();
    sim.runSql("INSERT INTO mysql_query_rules (rule_id, active, match_digest, match_pattern, destination_hostgroup, apply) VALUES (100, 1, '^SELECT . FROM orders', NULL, 1, 1)");
    sim.runSql('DELETE FROM mysql_query_rules WHERE rule_id = 2');
    sim.runSql('LOAD MYSQL QUERY RULES TO RUNTIME');
    expect(sim.routeQuery("SELECT * FROM orders WHERE id = 5", 'user0').hostgroup).toBe(1);
  });

  it('runMysql 6033 increments rule hits, pool Queries and digest hostgroup', () => {
    const sim = new ProxySqlSim();
    sim.runSql("INSERT INTO mysql_query_rules (rule_id, active, match_digest, match_pattern, destination_hostgroup, apply) VALUES (100, 1, NULL, '^SELECT .* FROM orders', 1, 1)");
    sim.runSql('DELETE FROM mysql_query_rules WHERE rule_id = 2');
    sim.runSql('LOAD MYSQL QUERY RULES TO RUNTIME');
    runMysql(['-u', 'user0', '-puserpw', '-P', '6033', '-e', 'SELECT * FROM orders'], sim);
    runMysql(['-u', 'user0', '-puserpw', '-P', '6033', '-e', 'SELECT * FROM orders'], sim);
    const hits = readStats(sim, 'stats_mysql_query_rules').rows.find((r) => r.rule_id === 100);
    expect(hits?.hits).toBe(2);
    const pool = readStats(sim, 'stats_mysql_connection_pool').rows.find((r) => r.hostgroup === 1);
    expect(pool?.Queries).toBe(2);
    const digest = readStats(sim, 'stats_mysql_query_digest').rows.find((r) => r.digest_text === 'SELECT * FROM orders');
    expect(digest?.hostgroup).toBe(1);
  });

  it('restart() resets the routing counters', () => {
    const sim = new ProxySqlSim();
    sim.routeQuery('SELECT 1', 'user0');
    sim.restart();
    const hits = readStats(sim, 'stats_mysql_query_rules');
    expect(hits.rows.length).toBe(0);
    const pool = readStats(sim, 'stats_mysql_connection_pool').rows.find((r) => r.hostgroup === 1);
    expect(pool?.Queries).toBe(0);
  });
});
