/**
 * sqlsim — the mysql and psql client simulations (SEMTEX-071).
 *
 * Owns: flag parsing and port routing for `runMysql`, and `-c` handling
 * for `runPsql`; both print through engine/format.ts in the real clients'
 * voice.
 * Works with: engine/proxysql.ts (ProxySqlSim, executeSql),
 * engine/backends.ts (runBackendSql, runPsqlSql, PSQL_VERSION_STRING).
 * Invariants: port 6032 is the admin plane (admin creds only); port 6033
 * is the user plane — admin creds are rejected with the EXACT evidence
 * string; port 3306 is the direct backend. `-N`/`-B` switch mysql to
 * batch output (tab-separated; `-N` drops headers). 6033 statements are
 * routed through the runtime rule chain via ProxySqlSim.routeQuery
 * (SEMTEX-075) before hitting the backend.
 * Refreshed: SEMTEX-075.
 */

import { formatMysqlBatch, formatMysqlTable, formatPsqlTable } from './format.js';
import { executeSql, type AdminGroup, type ProxySqlSim } from './proxysql.js';
import { MYSQL_VERSION, runBackendSql, runPsqlSql } from './backends.js';
import type { SqlResult } from './sql.js';

export interface ClientOutput {
  lines: string[];
  status: number;
}

const MYSQL_USAGE =
  'Usage: mysql [OPTIONS] -e "SQL"   (-u user -p[password] -h host -P port; -N/-B batch mode)';

/** Parse mysql-style flags; values may be attached (-padminpw) or adjacent (-p adminpw). */
function parseFlags(args: string[]): Record<string, string | boolean> {
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (!arg.startsWith('-')) continue;
    if (arg === '-N' || arg === '-B' || arg === '--batch' || arg === '--skip-column-names') {
      if (arg === '-N' || arg === '--skip-column-names') flags['N'] = true;
      if (arg === '-B' || arg === '--batch') flags['B'] = true;
      continue;
    }
    if (arg === '--version') {
      flags['version'] = true;
      continue;
    }
    const letter = arg[1];
    if (letter === '-') continue;
    const attached = arg.slice(2);
    if (attached !== '') {
      flags[letter] = attached;
    } else {
      const next = args[i + 1];
      if (next !== undefined && !next.startsWith('-')) {
        flags[letter] = next;
        i++;
      } else {
        flags[letter] = '';
      }
    }
  }
  return flags;
}

/** `SELECT @@version` etc. with the right database context for the plane. */
function planeResult(result: SqlResult, out: string[], batch = false, noHeaders = false): ClientOutput {
  if (result.error !== null) {
    out.push(result.error);
    if (result.hint !== null) out.push(result.hint);
    return { lines: out, status: 1 };
  }
  if (result.kind === 'rows') {
    if (batch) {
      out.push(...formatMysqlBatch(result.columns, result.rows, noHeaders));
    } else {
      out.push(...formatMysqlTable(result.columns, result.rows));
    }
  } else {
    out.push(`Query OK, ${result.affected} row${result.affected === 1 ? '' : 's'} affected (0.00 sec)`);
  }
  return { lines: out, status: 0 };
}

/** The mysql client over the simulated planes. */
export function runMysql(args: string[], sim: ProxySqlSim): ClientOutput {
  const flags = parseFlags(args);
  const out: string[] = [];
  if (flags['version'] === true) {
    out.push(`mysql Ver ${MYSQL_VERSION} Distrib, for Linux (x86_64), using EditLine wrapper`);
    return { lines: out, status: 0 };
  }
  const sql = typeof flags['e'] === 'string' ? flags['e'] : null;
  if (sql === null || sql === '') {
    out.push(MYSQL_USAGE);
    return { lines: out, status: 1 };
  }
  const user = typeof flags['u'] === 'string' && flags['u'] !== '' ? flags['u'] : sim.userUser;
  const password = typeof flags['p'] === 'string' ? flags['p'] : sim.userPassword;
  const port = typeof flags['P'] === 'string' ? Number(flags['P']) : 6033;
  const batch = flags['B'] === true || flags['N'] === true;
  const noHeaders = flags['N'] === true;
  const denied = (plane: string): ClientOutput => {
    out.push(`ERROR 1045 (28000): ${plane}Access denied for user '${user}'@'127.0.0.1' (using password: YES)`);
    return { lines: out, status: 1 };
  };
  if (port === 6032) {
    if (user !== sim.adminUser || password !== sim.adminPassword) return denied('');
    return planeResult(executeSql(sql, sim, {
      version: sim.version,
      database: 'main',
      user,
      port: 6032,
      loadToRuntime: (kind: AdminGroup) => sim.loadToRuntime(kind),
      saveToDisk: (kind: AdminGroup) => sim.saveToDisk(kind),
      loadFromDisk: (kind: AdminGroup) => sim.loadFromDisk(kind),
      saveFromRuntime: (kind: AdminGroup) => sim.saveFromRuntime(kind),
    }), out, batch, noHeaders) as ClientOutput;
  }
  if (port === 6033) {
    if (user === sim.adminUser || user !== sim.userUser || password !== sim.userPassword) {
      return denied('ProxySQL Error: ');
    }
    sim.routeQuery(sql, user); // SEMTEX-075: run the runtime rule chain + counters
    return planeResult(runBackendSql(sql, port), out, batch, noHeaders) as ClientOutput;
  }
  // Direct backend (3306 or any other port): no proxy in the path.
  return planeResult(runBackendSql(sql, port), out, batch, noHeaders) as ClientOutput;
}

/** The psql client: `-c "SQL"` (or bare `\dt`). */
export function runPsql(args: string[], sim: ProxySqlSim): ClientOutput {
  void sim; // the psql environment is canned; sim keeps the signature parallel
  const out: string[] = [];
  const flags = parseFlags(args);
  const sql =
    typeof flags['c'] === 'string' ? flags['c'] : (args.find((a) => a.startsWith('\\')) ?? null);
  if (sql === null || sql === '') {
    out.push('Usage: psql [OPTIONS] -c "SQL"   (SELECT version(), \\dt, SELECT ... FROM users)');
    return { lines: out, status: 1 };
  }
  const result = runPsqlSql(sql);
  if (result.error !== null) {
    out.push(result.error);
    if (result.hint !== null) out.push(result.hint);
    return { lines: out, status: 1 };
  }
  if (result.kind === 'rows') {
    out.push(...formatPsqlTable(result.columns, result.rows));
  }
  // kind 'ok' (INSERT/UPDATE): psql prints its own tag; nothing extra here.
  return { lines: out, status: 0 };
}
