// Unit spec — the sqlsim engine: the three-layer ProxySQL model
// (src/terminal/plugins/sqlsim/engine/) — pure Node, no DOM.
//
// Feature: the layered model reproduces the recorded evidence
//   Scenario: boot seeds memory + runtime + disk from ONE consistent seed
//   Scenario: a MEMORY insert is invisible to runtime_mysql_servers until
//             LOAD MYSQL SERVERS TO RUNTIME (before_insert=0 after_insert=0
//             after_load=1 — the memory_not_runtime evidence)
//   Scenario: SAVE ... TO DISK survives restart() (save_disk_persist)
//   Scenario: LOAD ... FROM DISK restores memory from disk
//   Scenario: restart() resets the stats counters and keeps dbfileBytes

import { describe, it, expect } from 'vitest';
import { ProxySqlSim } from '../../src/terminal/plugins/sqlsim/engine/proxysql.js';

const hostnames = (sim: ProxySqlSim, layer: 'memory' | 'runtime' | 'disk'): string[] =>
  (sim.db.getTable(layer, 'mysql_servers')?.rows ?? []).map((row) => String(row.hostname));

describe('boot seeding', () => {
  it('seeds all three layers from one consistent server set', () => {
    const sim = new ProxySqlSim();
    expect(hostnames(sim, 'memory')).toEqual(['db1.noizu.com', 'db2.noizu.com']);
    expect(hostnames(sim, 'runtime')).toEqual(['db1.noizu.com', 'db2.noizu.com']);
    expect(hostnames(sim, 'disk')).toEqual(['db1.noizu.com', 'db2.noizu.com']);
    const db2 = sim.db.getTable('memory', 'mysql_servers')!.rows[1];
    expect(db2.status).toBe('OFFLINE');
    expect(db2.comment).toBe('decommissioned');
  });
});

describe('memory_not_runtime', () => {
  it('a memory insert is invisible to the runtime mirror until LOAD', () => {
    const sim = new ProxySqlSim();
    const countDb3 = (layer: 'memory' | 'runtime'): number =>
      sim.db.getTable(layer, 'mysql_servers')!.rows.filter((row) => row.hostname === 'db3.noizu.com').length;

    const beforeInsert = countDb3('runtime');
    sim.runSql(
      "INSERT INTO mysql_servers (server_id, hostgroup_id, hostname, port, status, weight, comment) VALUES (3, 0, 'db3.noizu.com', 3306, 'ONLINE', 1, 'added by lab')",
    );
    const afterInsert = countDb3('runtime');
    expect(countDb3('memory')).toBe(1); // the write landed in main
    sim.runSql('LOAD MYSQL SERVERS TO RUNTIME');
    const afterLoad = countDb3('runtime');
    expect(`before_insert=${beforeInsert} after_insert=${afterInsert} after_load=${afterLoad}`).toBe(
      'before_insert=0 after_insert=0 after_load=1',
    );
  });
});

describe('save_disk_persist', () => {
  it('only SAVE ... TO DISK survives restart()', () => {
    const sim = new ProxySqlSim();
    sim.runSql(
      "INSERT INTO mysql_servers (server_id, hostgroup_id, hostname, port, status, weight, comment) VALUES (3, 0, 'db3.noizu.com', 3306, 'ONLINE', 1, 'added by lab')",
    );
    sim.runSql('LOAD MYSQL SERVERS TO RUNTIME');
    sim.restart();
    // no SAVE: the unsaved row is gone from BOTH rebuilt layers
    expect(hostnames(sim, 'memory')).toEqual(['db1.noizu.com', 'db2.noizu.com']);
    expect(hostnames(sim, 'runtime')).toEqual(['db1.noizu.com', 'db2.noizu.com']);
    expect(sim.restarted).toBe(true);

    sim.runSql(
      "INSERT INTO mysql_servers (server_id, hostgroup_id, hostname, port, status, weight, comment) VALUES (3, 0, 'db3.noizu.com', 3306, 'ONLINE', 1, 'added by lab')",
    );
    sim.runSql('LOAD MYSQL SERVERS TO RUNTIME');
    sim.runSql('SAVE MYSQL SERVERS TO DISK');
    sim.restart();
    expect(hostnames(sim, 'memory')).toContain('db3.noizu.com');
    expect(hostnames(sim, 'runtime')).toContain('db3.noizu.com');
    expect(hostnames(sim, 'disk')).toContain('db3.noizu.com');
  });

  it('keeps dbfileBytes across restarts (the evidence probe reads it)', () => {
    const sim = new ProxySqlSim({ dbfileBytes: 229376 });
    expect(sim.dbfileBytes).toBe(229376);
    sim.restart();
    expect(sim.dbfileBytes).toBe(229376);
  });
});

describe('LOAD ... FROM DISK', () => {
  it('restores memory from the disk layer', () => {
    const sim = new ProxySqlSim();
    sim.runSql('DELETE FROM mysql_servers WHERE hostname = \'db1.noizu.com\'');
    expect(hostnames(sim, 'memory')).toEqual(['db2.noizu.com']);
    expect(hostnames(sim, 'disk')).toEqual(['db1.noizu.com', 'db2.noizu.com']); // untouched
    sim.runSql('LOAD MYSQL SERVERS FROM DISK');
    expect(hostnames(sim, 'memory')).toEqual(['db1.noizu.com', 'db2.noizu.com']);
  });
});
