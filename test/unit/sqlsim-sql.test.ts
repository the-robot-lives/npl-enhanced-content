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

describe('aggregate SELECTs (Robot Reviews SEMTEX-071)', () => {
  it('COUNT(*) counts the matching rows', () => {
    const sim = new ProxySqlSim();
    const all = sim.runSql('SELECT COUNT(*) FROM mysql_servers');
    expect(all.ok).toBe(true);
    expect(all.columns).toEqual(['COUNT(*)']);
    expect(all.rows[0]?.['COUNT(*)']).toBe(2);
  });

  it('COUNT(*) honors WHERE; LIMIT does not clip the aggregate set', () => {
    const sim = new ProxySqlSim();
    const where = sim.runSql("SELECT COUNT(*) FROM mysql_servers WHERE status = 'ONLINE'");
    expect(where.rows[0]?.['COUNT(*)']).toBe(1);
    const limited = sim.runSql('SELECT COUNT(*) FROM mysql_servers LIMIT 1');
    expect(limited.rows[0]?.['COUNT(*)']).toBe(2);
  });

  it('COUNT(col) skips NULLs', () => {
    const sim = new ProxySqlSim();
    sim.runSql('UPDATE mysql_servers SET comment = NULL WHERE server_id = 2');
    const count = sim.runSql('SELECT COUNT(comment) FROM mysql_servers');
    expect(count.ok).toBe(true);
    expect(count.rows[0]?.['COUNT(comment)']).toBe(1);
  });

  it('SUM/MIN/MAX compute over the matching-row set', () => {
    const sim = new ProxySqlSim();
    expect(sim.runSql('SELECT SUM(weight) FROM mysql_servers').rows[0]?.['SUM(weight)']).toBe(2);
    expect(sim.runSql('SELECT MIN(server_id) FROM mysql_servers').rows[0]?.['MIN(server_id)']).toBe(1);
    expect(sim.runSql('SELECT MAX(server_id) FROM mysql_servers').rows[0]?.['MAX(server_id)']).toBe(2);
  });

  it('an alias wins for the column header', () => {
    const sim = new ProxySqlSim();
    const aliased = sim.runSql('SELECT COUNT(*) AS backends FROM mysql_servers');
    expect(aliased.columns).toEqual(['backends']);
    expect(aliased.rows[0]?.['backends']).toBe(2);
  });

  it('qualified columns aggregate (mysql_servers.weight)', () => {
    const sim = new ProxySqlSim();
    const q = sim.runSql('SELECT SUM(mysql_servers.weight) FROM mysql_servers');
    expect(q.ok).toBe(true);
    expect(q.rows[0]?.['SUM(weight)']).toBe(2);
  });

  it('a mixed aggregate + bare column is ERROR 1140', () => {
    const sim = new ProxySqlSim();
    const mixed = sim.runSql('SELECT hostname, COUNT(*) FROM mysql_servers');
    expect(mixed.ok).toBe(false);
    expect(mixed.error?.startsWith('ERROR 1140')).toBe(true);
  });

  it('an aggregate rides along with constants (MySQL allows SELECT COUNT(*), 1)', () => {
    const sim = new ProxySqlSim();
    const q = sim.runSql('SELECT COUNT(*), 1 FROM mysql_servers');
    expect(q.ok).toBe(true);
    expect(q.rows[0]?.['COUNT(*)']).toBe(2);
    expect(Object.values(q.rows[0] ?? [])).toContain(1);
  });

  it('SUM over an all-NULL set is NULL, not 0 (MySQL semantics)', () => {
    const sim = new ProxySqlSim();
    sim.runSql('UPDATE mysql_servers SET weight = NULL');
    const q = sim.runSql('SELECT SUM(weight) FROM mysql_servers');
    expect(q.ok).toBe(true);
    expect(q.rows[0]?.['SUM(weight)']).toBeNull();
  });

  it('SELECT @@port reports the admin plane (6032)', () => {
    const sim = new ProxySqlSim();
    const port = sim.runSql('SELECT @@port');
    expect(port.ok).toBe(true);
    expect(port.rows[0]?.['@@port']).toBe(6032);
  });

  it('SHOW DATABASES reflects the admin connection database', () => {
    const sim = new ProxySqlSim();
    const dbs = sim.runSql('SHOW DATABASES');
    expect(dbs.ok).toBe(true);
    expect(dbs.rows.map((r) => r['Database'])).toEqual(['main', 'disk', 'stats', 'myhgm']);
  });
});
