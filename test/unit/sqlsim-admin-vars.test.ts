// Unit spec — the sqlsim ADMIN variable families and schema-aware SHOW
// TABLES (src/terminal/plugins/sqlsim/engine/proxysql.ts + sql.ts +
// tables.ts).
//
// Feature: the ADMIN/MYSQL variable families
//   Scenario: each family's LOAD swaps only its own prefix rows
//   Scenario: SAVE ... FROM RUNTIME (and RUN/MEM aliases) pulls only its family
//   Scenario: SAVE ... TO DISK persists its family through restart
//   Scenario: unknown groups and families are rejected
// Feature: the seed
//   Scenario: mysql-query_digests is seeded true in every layer
//   Scenario: the aliases LOAD ... TO RUN / SAVE ... FROM MEM work end to end
// Feature: SHOW TABLES knows the ProxySQL schemas
//   Scenario: FROM stats lists only the stats tables
//   Scenario: FROM main matches bare SHOW TABLES
//   Scenario: monitor/stats_history/myhgm are known but unmodelled
//   Scenario: unknown schemas are ERROR 1049

import { describe, it, expect } from 'vitest';
import { ProxySqlSim } from '../../src/terminal/plugins/sqlsim/engine/proxysql.js';

/** One variable's value as seen through `table` (a layer view of global_variables). */
function varValue(sim: ProxySqlSim, table: string, name: string): string | null {
  const result = sim.runSql(`SELECT variable_value FROM ${table} WHERE variable_name = '${name}'`);
  expect(result.ok).toBe(true);
  return result.rows.length > 0 ? String(result.rows[0]!.variable_value) : null;
}

/** Set one variable's value as seen through `table`. */
function setVar(sim: ProxySqlSim, table: string, name: string, value: string): void {
  const result = sim.runSql(`UPDATE ${table} SET variable_value = '${value}' WHERE variable_name = '${name}'`);
  expect(result.ok).toBe(true);
}

/** Row names a SHOW TABLES [FROM schema] result lists. */
function showTables(sim: ProxySqlSim, sql: string): string[] {
  const result = sim.runSql(sql);
  expect(result.ok, `${sql} -> ${result.error ?? 'ok'}`).toBe(true);
  return result.rows.map((row) => String(Object.values(row)[0]));
}

describe('the ADMIN/MYSQL variable families', () => {
  it('each family LOAD swaps only its own prefix rows', () => {
    const sim = new ProxySqlSim();
    setVar(sim, 'global_variables', 'mysql-threads', '99');
    setVar(sim, 'global_variables', 'admin-hash_passwords', 'false');
    expect(sim.runSql('LOAD MYSQL VARIABLES TO RUNTIME').ok).toBe(true);
    expect(varValue(sim, 'runtime_global_variables', 'mysql-threads')).toBe('99');
    expect(varValue(sim, 'runtime_global_variables', 'admin-hash_passwords')).toBe('true');
    expect(sim.runSql('LOAD ADMIN VARIABLES TO RUNTIME').ok).toBe(true);
    expect(varValue(sim, 'runtime_global_variables', 'admin-hash_passwords')).toBe('false');
    expect(varValue(sim, 'runtime_global_variables', 'mysql-threads')).toBe('99');
  });
  it('SAVE ADMIN VARIABLES FROM RUN pulls only admin rows back to memory', () => {
    const sim = new ProxySqlSim();
    setVar(sim, 'runtime_global_variables', 'admin-read_only', 'true');
    expect(sim.runSql('SAVE ADMIN VARIABLES FROM RUN').ok).toBe(true);
    expect(varValue(sim, 'global_variables', 'admin-read_only')).toBe('true');
    expect(varValue(sim, 'global_variables', 'mysql-threads')).toBe('4');
  });

  it('SAVE MYSQL VARIABLES FROM MEM pulls mysql rows back to memory', () => {
    const sim = new ProxySqlSim();
    setVar(sim, 'runtime_global_variables', 'mysql-max_connections', '4096');
    expect(sim.runSql('SAVE MYSQL VARIABLES FROM MEM').ok).toBe(true);
    expect(varValue(sim, 'global_variables', 'mysql-max_connections')).toBe('4096');
    expect(varValue(sim, 'global_variables', 'admin-read_only')).toBe('false');
  });

  it('SAVE MYSQL VARIABLES TO DISK persists through restart', () => {
    const sim = new ProxySqlSim();
    setVar(sim, 'global_variables', 'mysql-wait_timeout', '123');
    expect(sim.runSql('SAVE MYSQL VARIABLES TO DISK').ok).toBe(true);
    sim.restart();
    expect(varValue(sim, 'global_variables', 'mysql-wait_timeout')).toBe('123');
    expect(varValue(sim, 'runtime_global_variables', 'mysql-wait_timeout')).toBe('123');
    expect(varValue(sim, 'global_variables', 'admin-read_only')).toBe('false');
  });

  it('unknown families and groups are rejected', () => {
    const sim = new ProxySqlSim();
    expect(sim.runSql('LOAD PGSQL VARIABLES TO RUNTIME').ok).toBe(false);
    expect(sim.runSql('LOAD ADMIN SERVERS TO RUNTIME').ok).toBe(false);
    expect(sim.runSql('LOAD FOO TO RUNTIME').ok).toBe(false);
  });
});

describe('the seed', () => {
  it('mysql-query_digests is seeded true in every layer', () => {
    const sim = new ProxySqlSim();
    expect(varValue(sim, 'global_variables', 'mysql-query_digests')).toBe('true');
    expect(varValue(sim, 'runtime_global_variables', 'mysql-query_digests')).toBe('true');
    expect(varValue(sim, 'disk.global_variables', 'mysql-query_digests')).toBe('true');
  });

  it('the aliases LOAD ... TO RUN and SAVE ... FROM MEM work end to end', () => {
    const sim = new ProxySqlSim();
    setVar(sim, 'global_variables', 'mysql-threads', '99');
    expect(sim.runSql('LOAD MYSQL VARIABLES TO RUN').ok).toBe(true);
    expect(varValue(sim, 'runtime_global_variables', 'mysql-threads')).toBe('99');
    setVar(sim, 'runtime_global_variables', 'mysql-threads', '7');
    expect(sim.runSql('SAVE MYSQL VARIABLES FROM MEM').ok).toBe(true);
    expect(varValue(sim, 'global_variables', 'mysql-threads')).toBe('7');
  });
});

describe('SHOW TABLES knows the ProxySQL schemas', () => {
  it('FROM stats lists only the stats tables', () => {
    const sim = new ProxySqlSim();
    expect(showTables(sim, 'SHOW TABLES FROM stats')).toEqual([
      'stats_mysql_connection_pool',
      'stats_mysql_global',
      'stats_mysql_prepared_statements_info',
      'stats_mysql_query_digest',
      'stats_mysql_query_rules',
      'stats_proxysql_servers_checksums',
      'stats_proxysql_servers_metrics',
    ]);
  });

  it('FROM main matches bare SHOW TABLES', () => {
    const sim = new ProxySqlSim();
    expect(showTables(sim, 'SHOW TABLES FROM main')).toEqual(showTables(sim, 'SHOW TABLES'));
  });

  it('bare SHOW TABLES still shows the memory/runtime union', () => {
    const sim = new ProxySqlSim();
    const names = showTables(sim, 'SHOW TABLES');
    expect(names).toContain('mysql_servers');
    expect(names).toContain('runtime_mysql_servers');
    expect(names).toContain('stats_mysql_connection_pool');
    expect(names).not.toContain('nope_table');
  });

  it('monitor/stats_history/myhgm are known but unmodelled', () => {
    const sim = new ProxySqlSim();
    expect(showTables(sim, 'SHOW TABLES FROM monitor')).toEqual([]);
    expect(showTables(sim, 'SHOW TABLES FROM stats_history')).toEqual([]);
  });

  it('unknown schemas are ERROR 1049', () => {
    const sim = new ProxySqlSim();
    const result = sim.runSql('SHOW TABLES FROM nope');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('ERROR 1049');
  });

  it('FROM disk lists the disk layer tables', () => {
    const sim = new ProxySqlSim();
    const names = showTables(sim, 'SHOW TABLES FROM disk');
    expect(names).toContain('global_variables');
  });
});
