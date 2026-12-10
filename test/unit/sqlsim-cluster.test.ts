// Unit spec — sqlsim ProxySQL cluster objects (SEMTEX gap 10):
//   the PROXYSQL SERVERS group, the checksum modules + runtime_checksums_values
//   mirror, the seeded peer row + admin-cluster_* variables, and the two
//   per-peer stats tables.
//
// Feature: cluster surfaces
//   Scenario: SHOW TABLES surfaces the five cluster objects
//   Scenario: runtime_checksums_values holds the six module rows with real checksums
//   Scenario: the seeded peer row and the nine admin-cluster_* variables are present
// Feature: cluster LOAD semantics
//   Scenario: LOAD PROXYSQL SERVERS TO RUNTIME mirrors the peer into runtime
//   Scenario: LOAD PROXYSQL SERVERS TO MEMORY errors like the other groups do
//   Scenario: a config write + LOAD bumps the affected module's checksum version
// Feature: cluster peer stats
//   Scenario: stats_proxysql_servers_checksums is one row per peer-per-module; metrics diff_check is 0

import { describe, it, expect } from 'vitest';
import { ProxySqlSim } from '../../src/terminal/plugins/sqlsim/engine/proxysql.js';

/** The `name` column of one module-keyed table (runtime_checksums_values, stats_proxysql_servers_*). */
function names(sim: ProxySqlSim, table: string): string[] {
  return sim.runSql(`SELECT name FROM ${table}`).rows.map((row) => String(row.name));
}

describe('cluster surfaces', () => {
  it('SHOW TABLES includes the five cluster objects', () => {
    const sim = new ProxySqlSim();
    const tables = sim.runSql('SHOW TABLES').rows.map((row) => Object.values(row)[0]);
    expect(tables).toContain('proxysql_servers');
    expect(tables).toContain('runtime_proxysql_servers');
    expect(tables).toContain('runtime_checksums_values');
    expect(tables).toContain('stats_proxysql_servers_checksums');
    expect(tables).toContain('stats_proxysql_servers_metrics');
  });

  it('runtime_checksums_values returns 6 module rows with non-empty checksums', () => {
    const sim = new ProxySqlSim();
    const result = sim.runSql('SELECT * FROM runtime_checksums_values');
    expect(result.columns).toEqual(['name', 'version', 'epoch', 'checksum']);
    expect(names(sim, 'runtime_checksums_values').sort()).toEqual([
      'admin_variables',
      'mysql_servers',
      'mysql_variables',
      'proxysql_servers',
      'query_rules',
      'users',
    ]);
    for (const row of result.rows) {
      expect(String(row.checksum)).toMatch(/^[0-9a-f]{8}$/); // FNV-1a digest, never empty
      expect(Number(row.version)).toBe(1); // first compute at construction
      expect(Number(row.epoch)).toBeGreaterThan(0);
    }
  });

  it('the seeded peer row and the admin-cluster_* variables are present', () => {
    const sim = new ProxySqlSim();
    const peer = sim.runSql('SELECT hostname, port, weight FROM proxysql_servers').rows[0]!;
    expect(peer.hostname).toBe('cluster1.noizu.com');
    expect(Number(peer.port)).toBe(6032);
    expect(Number(peer.weight)).toBe(0);
    const variables = sim.runSql('SELECT variable_name FROM global_variables').rows.map((r) => String(r.variable_name));
    const cluster = variables.filter((n) => n.startsWith('admin-cluster_'));
    expect(cluster).toHaveLength(9);
    expect(cluster).toContain('admin-cluster_username');
    expect(cluster).toContain('admin-cluster_password');
    expect(cluster).toContain('admin-cluster_check_interval_ms');
    expect(cluster).toContain('admin-cluster_check_status_frequency');
    expect(cluster).toContain('admin-cluster_mysql_query_rules_diffs_before_sync');
    expect(cluster).toContain('admin-cluster_mysql_servers_diffs_before_sync');
    expect(cluster).toContain('admin-cluster_users_diffs_before_sync');
    expect(cluster).toContain('admin-cluster_proxysql_servers_diffs_before_sync');
    expect(cluster).toContain('admin-cluster_sync_restart');
    const value = sim.runSql(
      "SELECT variable_value FROM global_variables WHERE variable_name = 'admin-cluster_username'",
    ).rows[0]!;
    expect(value.variable_value).toBe('clusteradmin');
  });
});

describe('cluster LOAD semantics', () => {
  it('LOAD PROXYSQL SERVERS TO RUNTIME succeeds and runtime_proxysql_servers mirrors the peer', () => {
    const sim = new ProxySqlSim();
    const result = sim.runSql('LOAD PROXYSQL SERVERS TO RUNTIME');
    expect(result.ok).toBe(true);
    const rows = sim.runSql('SELECT hostname, port FROM runtime_proxysql_servers').rows;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.hostname).toBe('cluster1.noizu.com');
    expect(Number(rows[0]!.port)).toBe(6032);
  });

  it('LOAD PROXYSQL SERVERS TO MEMORY errors exactly like the other groups do', () => {
    const sim = new ProxySqlSim();
    const cluster = sim.runSql('LOAD PROXYSQL SERVERS TO MEMORY');
    const servers = sim.runSql('LOAD MYSQL SERVERS TO MEMORY');
    expect(cluster.ok).toBe(false);
    // same generic parser error shape (the message embeds the offending SQL)
    expect(cluster.error).toContain('ERROR 1064');
    expect(cluster.error).toBe(`ERROR 1064 (42000): You have an error in your SQL syntax near "LOAD PROXYSQL SERVERS TO MEMORY"`);
    expect(cluster.hint).toBe(servers.hint);
  });

  it('an INSERT + LOAD MYSQL SERVERS TO RUNTIME changes the mysql_servers checksum and bumps its version', () => {
    const sim = new ProxySqlSim();
    const before = sim.runSql("SELECT version, checksum FROM runtime_checksums_values WHERE name = 'mysql_servers'").rows[0]!;
    sim.runSql("INSERT INTO mysql_servers (hostgroup_id, hostname, port, status) VALUES (0, 'db3.noizu.com', 3306, 'ONLINE')");
    sim.runSql('LOAD MYSQL SERVERS TO RUNTIME');
    const after = sim.runSql("SELECT version, checksum FROM runtime_checksums_values WHERE name = 'mysql_servers'").rows[0]!;
    expect(after.checksum).not.toBe(before.checksum); // checksum derives from real rows
    expect(Number(after.version)).toBe(Number(before.version) + 1); // recompute-per-load
    // only the affected module recomputed — the others stay at version 1
    const users = sim.runSql("SELECT version FROM runtime_checksums_values WHERE name = 'users'").rows[0]!;
    expect(Number(users.version)).toBe(1);
  });
});

describe('cluster peer stats', () => {
  it('stats_proxysql_servers_checksums has one row per peer-per-module; metrics diff_check is 0', () => {
    const sim = new ProxySqlSim();
    const checksums = sim.runSql('SELECT * FROM stats_proxysql_servers_checksums'); // admin read refreshes stats
    expect(checksums.columns).toEqual(['hostname', 'port', 'name', 'version', 'epoch', 'checksum']);
    expect(checksums.rows).toHaveLength(6); // 1 seeded peer x 6 modules
    expect(
      checksums.rows.every((row) => row.hostname === 'cluster1.noizu.com' && Number(row.port) === 6032),
    ).toBe(true);
    expect(names(sim, 'stats_proxysql_servers_checksums').sort()).toEqual([
      'admin_variables',
      'mysql_servers',
      'mysql_variables',
      'proxysql_servers',
      'query_rules',
      'users',
    ]);
    const metrics = sim.runSql('SELECT * FROM stats_proxysql_servers_metrics');
    expect(metrics.columns).toEqual(['hostname', 'port', 'name', 'diff_check']);
    expect(metrics.rows).toHaveLength(6);
    expect(metrics.rows.every((row) => Number(row.diff_check) === 0)).toBe(true);
  });

  it('peer rows follow live state — deleting the peer empties the peer stats tables', () => {
    const sim = new ProxySqlSim();
    sim.runSql('DELETE FROM proxysql_servers');
    const checksums = sim.runSql('SELECT * FROM stats_proxysql_servers_checksums');
    expect(checksums.rows).toHaveLength(0); // derived from real state, never fabricated
    expect(sim.runSql('SELECT * FROM stats_proxysql_servers_metrics').rows).toHaveLength(0);
  });
});
