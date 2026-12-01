// Unit spec — the sqlsim statement surface (src/terminal/plugins/sqlsim/
// engine/sql.ts + proxysql.ts): parser shapes and the mysql-style errors.
//
// Feature: reads
//   Scenario: SELECT with WHERE / LIKE filters rows
//   Scenario: SELECT @@version reports the simulated build
//   Scenario: SHOW TABLES lists main tables AND the runtime_ mirrors
// Feature: writes
//   Scenario: INSERT/UPDATE/DELETE report mysql-style affected counts
// Feature: errors
//   Scenario: syntax errors are ERROR 1064; unknown tables ERROR 1146;
//             unknown columns ERROR 1054
// Feature: the admin grammar
//   Scenario: LOAD ... TO DISK is rejected (FROM DISK is the only load-from)
//   Scenario: LOAD ... FROM DISK runs; SAVE ... TO DISK runs

import { describe, it, expect } from 'vitest';
import { ProxySqlSim } from '../../src/terminal/plugins/sqlsim/engine/proxysql.js';

describe('reads', () => {
  it('filters with WHERE and LIKE', () => {
    const sim = new ProxySqlSim();
    const like = sim.runSql("SELECT hostname, status FROM mysql_servers WHERE hostname LIKE 'db%'");
    expect(like.ok).toBe(true);
    expect(like.rows).toHaveLength(2);
    const online = sim.runSql("SELECT server_id FROM mysql_servers WHERE status = 'ONLINE'");
    expect(online.rows.map((row) => row.server_id)).toEqual([1]);
  });

  it('SELECT @@version reports the simulated build', () => {
    const sim = new ProxySqlSim({ version: '2.7.4-29-gbc3e363' });
    const result = sim.runSql('SELECT @@version');
    expect(result.ok).toBe(true);
    expect(result.columns).toEqual(['@@version']);
    expect(result.rows[0]['@@version']).toBe('2.7.4-29-gbc3e363');
  });

  it('SHOW TABLES lists main tables and the runtime_ mirrors', () => {
    const sim = new ProxySqlSim();
    const result = sim.runSql('SHOW TABLES');
    expect(result.ok).toBe(true);
    const names = result.rows.map((row) => String(Object.values(row)[0]));
    expect(names).toContain('mysql_servers');
    expect(names).toContain('runtime_mysql_servers');
    expect(names).toContain('stats_mysql_connection_pool');
  });
});

describe('writes', () => {
  it('INSERT/UPDATE/DELETE report mysql-style affected counts', () => {
    const sim = new ProxySqlSim();
    const insert = sim.runSql(
      "INSERT INTO mysql_servers (server_id, hostgroup_id, hostname, port, status, weight, comment) VALUES (3, 0, 'db3.noizu.com', 3306, 'ONLINE', 1, 'added')",
    );
    expect(insert.ok).toBe(true);
    expect(insert.affected).toBe(1);
    const update = sim.runSql("UPDATE mysql_servers SET status = 'SHUNNED' WHERE hostname = 'db2.noizu.com'");
    expect(update.affected).toBe(1);
    const del = sim.runSql("DELETE FROM mysql_servers WHERE hostname = 'db3.noizu.com'");
    expect(del.affected).toBe(1);
  });
});

describe('errors', () => {
  it('a broken statement is ERROR 1064 with the hint', () => {
    const sim = new ProxySqlSim();
    const result = sim.runSql('SELEC * FROM mysql_servers');
    expect(result.ok).toBe(false);
    expect(result.error?.startsWith('ERROR 1064')).toBe(true);
    expect(result.hint).not.toBeNull();
  });

  it('an unknown table is ERROR 1146', () => {
    const sim = new ProxySqlSim();
    const result = sim.runSql('SELECT * FROM nope');
    expect(result.error?.startsWith('ERROR 1146')).toBe(true);
    expect(result.error).toContain("'nope'");
  });

  it('an unknown column is ERROR 1054', () => {
    const sim = new ProxySqlSim();
    const result = sim.runSql('SELECT wat FROM mysql_servers');
    expect(result.error?.startsWith('ERROR 1054')).toBe(true);
  });
});

describe('the admin grammar', () => {
  it('rejects LOAD ... TO DISK (the connector is TO RUNTIME / FROM DISK)', () => {
    const sim = new ProxySqlSim();
    const result = sim.runSql('LOAD MYSQL SERVERS TO DISK');
    expect(result.ok).toBe(false);
    expect(result.error?.startsWith('ERROR 1064')).toBe(true);
  });

  it('runs LOAD ... FROM DISK and SAVE ... TO DISK', () => {
    const sim = new ProxySqlSim();
    const fromDisk = sim.runSql('LOAD MYSQL SERVERS FROM DISK');
    expect(fromDisk.ok).toBe(true);
    const toDisk = sim.runSql('SAVE MYSQL SERVERS TO DISK');
    expect(toDisk.ok).toBe(true);
    const toRuntime = sim.runSql('LOAD MYSQL SERVERS TO RUNTIME');
    expect(toRuntime.ok).toBe(true);
  });
});
