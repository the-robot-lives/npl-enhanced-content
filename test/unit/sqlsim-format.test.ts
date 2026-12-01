// Unit spec — the sqlsim client output formats (src/terminal/plugins/
// sqlsim/engine/clients.ts + format.ts), pinned to the recorded evidence.
//
// Feature: the mysql client
//   Scenario: SELECT 1 prints the interactive +---+ table with the
//             "1 row in set (0.00 sec)" tail
//   Scenario: -N -e 'SELECT 1' prints EXACTLY ["1"] (batch, no headers)
//   Scenario: --version prints the mysql client banner
//   Scenario: missing -e prints the usage line with status 1
// Feature: port routing
//   Scenario: -P 6032 admin creds reach the admin plane
//   Scenario: -P 6033 admin creds are rejected with the EXACT evidence string
//   Scenario: valid user creds on 6033 reach the backend
// Feature: the psql client
//   Scenario: SELECT * FROM users prints the " col | col " table
//   Scenario: SELECT version() prints the full PostgreSQL version string

import { describe, it, expect } from 'vitest';
import { ProxySqlSim } from '../../src/terminal/plugins/sqlsim/engine/proxysql.js';
import { runMysql, runPsql } from '../../src/terminal/plugins/sqlsim/engine/clients.js';
import { PSQL_VERSION_STRING } from '../../src/terminal/plugins/sqlsim/engine/backends.js';

describe('the mysql client', () => {
  it('SELECT 1 prints the interactive table with the evidence tail', () => {
    const sim = new ProxySqlSim();
    const result = runMysql(['-e', 'SELECT 1'], sim);
    expect(result.status).toBe(0);
    expect(result.lines).toEqual(['+---+', '| 1 |', '+---+', '| 1 |', '+---+', '1 row in set (0.00 sec)']);
  });

  it('-N -e SELECT 1 prints exactly ["1"]', () => {
    const sim = new ProxySqlSim();
    const result = runMysql(['-N', '-e', 'SELECT 1'], sim);
    expect(result.lines).toEqual(['1']);
    expect(result.status).toBe(0);
  });

  it('--version prints the mysql client banner', () => {
    const sim = new ProxySqlSim();
    const result = runMysql(['--version'], sim);
    expect(result.lines[0]).toContain('mysql Ver 8.0.36');
    expect(result.status).toBe(0);
  });

  it('missing -e prints the usage line with status 1', () => {
    const sim = new ProxySqlSim();
    const result = runMysql([], sim);
    expect(result.lines[0]).toContain('Usage: mysql');
    expect(result.status).toBe(1);
  });
});

describe('port routing', () => {
  it('-P 6032 with admin creds reaches the admin plane', () => {
    const sim = new ProxySqlSim();
    const result = runMysql(['-u', 'admin', '-p', 'admin', '-P', '6032', '-e', 'SELECT @@version'], sim);
    expect(result.status).toBe(0);
    expect(result.lines.join('\n')).toContain('2.7.4-29-gbc3e363');
  });

  it('-P 6033 admin creds are rejected with the EXACT evidence string', () => {
    const sim = new ProxySqlSim();
    const result = runMysql(['-u', 'admin', '-p', 'admin', '-h', '127.0.0.1', '-P', '6033', '-e', 'SELECT 1'], sim);
    expect(result.status).toBe(1);
    expect(result.lines[0]).toBe(
      "ERROR 1045 (28000): ProxySQL Error: Access denied for user 'admin'@'127.0.0.1' (using password: YES)",
    );
  });

  it('valid user creds on 6033 reach the backend', () => {
    const sim = new ProxySqlSim();
    const result = runMysql(['-u', 'user0', '-p', 'userpw', '-P', '6033', '-e', 'SELECT * FROM users'], sim);
    expect(result.status).toBe(0);
    expect(result.lines.join('\n')).toContain('Ada Lovelace');
  });
});

describe('the psql client', () => {
  it('SELECT * FROM users prints the psql table shape', () => {
    const sim = new ProxySqlSim();
    const result = runPsql(['-c', 'SELECT * FROM users'], sim);
    expect(result.status).toBe(0);
    // shape: " col | col " header, the ---+--- rule, the rows, "(N rows)"
    expect(result.lines).toHaveLength(5);
    expect(result.lines[0]).toMatch(/^ id \| name +\| email +$/);
    expect(result.lines[1]).toMatch(/^-+[+]-+[+]-+$/);
    expect(result.lines[1]).toContain('----+');
    expect(result.lines[2]).toContain('Ada Lovelace');
    expect(result.lines[3]).toContain('Alan Turing');
    expect(result.lines[4]).toBe('(2 rows)');
  });

  it('SELECT version() prints the full PostgreSQL version string', () => {
    const sim = new ProxySqlSim();
    const result = runPsql(['-c', 'SELECT version()'], sim);
    expect(result.lines.some((line) => line.includes(PSQL_VERSION_STRING))).toBe(true);
    expect(result.lines[result.lines.length - 1]).toBe('(1 row)');
  });
});
