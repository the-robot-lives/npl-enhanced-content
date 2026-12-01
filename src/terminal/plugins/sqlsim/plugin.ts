/**
 * sqlsim — the plugin registration (SEMTEX-071).
 *
 * Owns: the per-core simulator registry (WeakMap, create-on-miss), the
 * four manifests (`proxysql-admin`, `mysql`, `psql`, `sqlsim-bash`), and
 * the bundled labs. NOTE: `ls`/`cat`/`echo`/`pwd` come from posix-sh,
 * mounted alongside — they are NOT duplicated here.
 * Works with: terminal-core.ts (CommandSpec/PluginManifest),
 * engine/* (the simulator, clients, lab specs), src/shell/sem-shell.ts
 * (mounts via sqlSimPlugins, runs labs via BUNDLED_LABS).
 * Invariants: one ProxySqlSim per TerminalCore — every command in the
 * four manifests shares it; the sim is pure in-memory (no network, no
 * ticket/chat writes).
 * Refreshed: SEMTEX-071.
 */

import type { CommandContext, CommandSpec, PluginManifest, TerminalCore } from '../../terminal-core.js';
import { ProxySqlSim, type SqlSimOptions } from './engine/proxysql.js';
import { runMysql, runPsql } from './engine/clients.js';
import type { LabSpec } from './engine/lab.js';

export function createSqlSim(options?: SqlSimOptions): ProxySqlSim {
  return new ProxySqlSim(options);
}

/** One simulator per session core — shared by all four manifests. */
export const simRegistry = new WeakMap<TerminalCore, ProxySqlSim>();

/** Create-on-miss accessor for a core's simulator. */
export function sqlSimOf(core: TerminalCore): ProxySqlSim {
  let sim = simRegistry.get(core);
  if (sim === undefined) {
    sim = createSqlSim();
    simRegistry.set(core, sim);
  }
  return sim;
}

const emitClientOutput = (ctx: CommandContext, output: { lines: string[]; status: number }): void => {
  for (const line of output.lines) ctx.out(line);
  ctx.exit(output.status);
};

/** The four sqlsim manifests — all closing over ONE per-core simulator. */
export function sqlSimPlugins(core: TerminalCore): PluginManifest[] {
  const sim = sqlSimOf(core);

  const proxysqlAdmin: PluginManifest = {
    name: 'proxysql-admin',
    version: '0.1.0',
    description: 'the ProxySQL admin console (port 6032): proxysql-admin -e "SQL" runs admin-plane SQL',
    files: [],
    commands: [
      {
        name: 'proxysql-admin',
        usage: 'proxysql-admin [-N] -e "SQL" — the admin interface (mysql -P 6032 -u admin -p ... under the hood)',
        run: (ctx) => {
          emitClientOutput(ctx, runMysql(['-P', '6032', '-u', sim.adminUser, '-p', sim.adminPassword, ...ctx.args], sim));
        },
      },
    ],
  };

  const mysqlPlugin: PluginManifest = {
    name: 'mysql-sim',
    version: '0.1.0',
    description: 'the mysql client simulation: -u/-p/-h/-P port routing (6032 admin, 6033 user, 3306 direct), -N/-B batch, -e SQL',
    files: [],
    commands: [
      {
        name: 'mysql',
        usage: 'mysql [-u user] [-p[password]] [-h host] [-P port] [-N|-B] -e "SQL" — the MySQL client simulation',
        run: (ctx) => {
          emitClientOutput(ctx, runMysql(ctx.args, sim));
        },
      },
    ],
  };

  const psqlPlugin: PluginManifest = {
    name: 'psql-sim',
    version: '0.1.0',
    description: 'the psql client simulation (PostgreSQL 16.4): psql -c "SQL" — SELECT version(), \\dt, app reads',
    files: [],
    commands: [
      {
        name: 'psql',
        usage: 'psql -c "SQL" — the PostgreSQL client simulation (SELECT version(), \\dt, SELECT * FROM users)',
        run: (ctx) => {
          emitClientOutput(ctx, runPsql(ctx.args, sim));
        },
      },
    ],
  };

  const bashPlugin: PluginManifest = {
    name: 'sqlsim-bash',
    version: '0.1.0',
    description: 'service-control commands the ProxySQL labs use: proxysql, systemctl, curl (offline sim)',
    files: [],
    commands: [
      {
        name: 'proxysql',
        usage: 'proxysql --version — the ProxySQL binary version line',
        run: (ctx) => {
          if (ctx.args.includes('--version') || ctx.args.includes('-V')) {
            ctx.out(`ProxySQL version ${sim.version}`);
            ctx.exit(0);
          } else {
            ctx.err('Usage: proxysql --version (the sim supports only --version)');
            ctx.exit(1);
          }
        },
      },
      {
        name: 'systemctl',
        usage: 'systemctl status proxysql — the (simulated) service status',
        run: (ctx) => {
          if (ctx.args[0] === 'status' && ctx.args[1] === 'proxysql') {
            ctx.out('proxysql.service - High Performance Advanced Proxy for MySQL');
            ctx.out('     Loaded: loaded (/lib/systemd/system/proxysql.service; enabled; vendor preset: enabled)');
            ctx.out('     Active: active (running) since Mon 2026-01-05 09:00:00 UTC; 3 days ago');
            ctx.out('   Main PID: 4211 (proxysql)');
            ctx.out('     x tasks: 5 (limit: 4915)');
            ctx.out('        CPU: 12.4s');
            ctx.exit(0);
          } else if (ctx.args[0] === 'restart' && ctx.args[1] === 'proxysql') {
            sim.restart();
            ctx.out('proxysql restarted — main + runtime rebuilt from disk, stats reset');
            ctx.exit(0);
          } else {
            ctx.err('Usage: systemctl status|restart proxysql');
            ctx.exit(1);
          }
        },
      },
      {
        name: 'curl',
        usage: 'curl <url> — offline in the sim: every host fails to resolve',
        run: (ctx) => {
          // Skip flags AND their values (curl -u user:secret host), then
          // strip the scheme/path — the error names the HOST like the real
          // curl does (Robot Reviews SEMTEX-071 + #115).
          const url =
            ctx.args.find((a, i) => {
              if (a.startsWith('-')) return false;
              const prev = ctx.args[i - 1] ?? '';
              return !(prev.startsWith('-') && !prev.startsWith('--') && prev.length <= 3);
            }) ?? '';
          const host = url.replace(/^https?:\/\//i, '').split('/')[0] || '(no url given)';
          ctx.err(`curl: (6) Could not resolve host: ${host}`);
          ctx.exit(6);
        },
      },
    ],
  };

  return [proxysqlAdmin, mysqlPlugin, psqlPlugin, bashPlugin];
}

/** The bundled course labs (SEMTEX-071 ships one: add-backend). */
export const BUNDLED_LABS: Record<string, LabSpec> = {
  'add-backend': {
    id: 'add-backend',
    title: 'Add a backend server',
    goal: 'add a new backend server and make it live',
    checkpoints: [
      {
        id: 'cp-memory',
        label: 'db3.noizu.com inserted into mysql_servers (main)',
        predicate: { table: 'mysql_servers', layer: 'memory', where: { hostname: 'db3.noizu.com' }, expect: 'exists' },
      },
      {
        id: 'cp-runtime',
        label: 'db3.noizu.com visible in runtime_mysql_servers (LOAD MYSQL SERVERS TO RUNTIME)',
        predicate: { table: 'mysql_servers', layer: 'runtime', where: { hostname: 'db3.noizu.com' }, expect: 'exists' },
      },
      {
        id: 'cp-disk',
        label: 'db3.noizu.com persisted to disk (SAVE MYSQL SERVERS TO DISK)',
        predicate: { table: 'mysql_servers', layer: 'disk', where: { hostname: 'db3.noizu.com' }, expect: 'exists' },
      },
    ],
    hints: [
      'INSERT INTO mysql_servers (server_id, hostgroup_id, hostname, port, status, weight, comment) VALUES (3, 0, \'db3.noizu.com\', 3306, \'ONLINE\', 1, \'added by lab\');',
      'LOAD MYSQL SERVERS TO RUNTIME;',
      'SAVE MYSQL SERVERS TO DISK;',
    ],
  },
};
