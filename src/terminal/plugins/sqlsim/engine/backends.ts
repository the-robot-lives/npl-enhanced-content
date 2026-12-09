/**
 * sqlsim — the flat backends behind the proxy (SEMTEX-071).
 *
 * Owns: the MySQL `app` database the ProxySQL user plane proxies to, and
 * the PostgreSQL 16.4 environment psql talks to.
 * Works with: engine/tables.ts (TableResolver), engine/proxysql.ts
 * (executeSql), engine/clients.ts (runMysql/runPsql consume these).
 * Invariants: `SELECT 1` and `SELECT version()` are answered without a
 * table lookup (evidence shapes); everything else resolves against the
 * one `users` table.
 * Refreshed: SEMTEX-071.
 */

import type { SimRow, SimTable, SimValue, TableRef, TableResolver } from './tables.js';
import { cloneTable } from './tables.js';
import { executeSql, type ExecutorHooks } from './proxysql.js';
import type { SqlResult } from './sql.js';

/** The MySQL build `SELECT version()` answers with on the backends. */
export const MYSQL_VERSION = '8.0.36';

/** The exact `SELECT version()` string the psql environment answers with. */
export const PSQL_VERSION_STRING =
  'PostgreSQL 16.4 (Debian 16.4-1.pgdg120+1) on x86_64-pc-linux-gnu, compiled by gcc (Debian 12.2.0-14) 12.2.0, 64-bit';

/** The pristine seed for the app database: one `users` table, two rows. */
const USERS_TABLE_SEED: SimTable = {
  name: 'users',
  columns: ['id', 'name', 'email'],
  rows: [
    { id: 1, name: 'Ada Lovelace', email: 'ada@example.com' },
    { id: 2, name: 'Alan Turing', email: 'alan@example.com' },
  ] satisfies SimRow[],
};

/** The live `users` table — per-session mutable state (Robot Reviews: a fresh
 * copy per resolve meant UPDATE/DELETE results evaporated between commands). */
let usersTable: SimTable = cloneTable(USERS_TABLE_SEED);

/** Reset backend session state to the seed — tests and lab `reset()` call this. */
export function resetBackends(): void {
  usersTable = cloneTable(USERS_TABLE_SEED);
}

/** The flat MySQL backend — a one-table TableResolver. */
export const mysqlBackend: TableResolver = {
  resolveTable(ref: TableRef): SimTable | null {
    if (ref.schema !== null && ref.schema !== 'app') return null;
    return ref.name.toLowerCase() === 'users' ? usersTable : null;
  },
  listTables(): string[] {
    return ['users'];
  },
};

const MYSQL_HOOKS: ExecutorHooks = {
  version: MYSQL_VERSION,
  database: 'app',
  user: 'user0',
  loadToRuntime: null,
  saveToDisk: null,
  loadFromDisk: null,
  saveFromRuntime: null,
};

/** Run one statement against the MySQL backend (the 6033/3306 planes). */
export function runBackendSql(sql: string, port = 6033): SqlResult {
  return executeSql(sql, mysqlBackend, { ...MYSQL_HOOKS, port });
}

/** The `\dt` relations list psql prints (public | name | type | owner). */
export const psqlRelations: SimTable = {
  name: 'relations',
  columns: ['schema', 'name', 'type', 'owner'],
  rows: [{ schema: 'public', name: 'users', type: 'table', owner: 'postgres' }],
};

const PSQL_VALUE: SimValue = PSQL_VERSION_STRING;

/** Run one psql statement: version(), \dt (handled by the client), users reads. */
export function runPsqlSql(sql: string): SqlResult {
  const trimmed = sql.trim();
  if (trimmed.replace(/;$/, '') === '\\dt') {
    return { ok: true, kind: 'rows', columns: psqlRelations.columns, rows: psqlRelations.rows, affected: 0, error: null, hint: null };
  }
  if (/^select\s+version\s*\(\s*\)\s*;?$/i.test(trimmed)) {
    return { ok: true, kind: 'rows', columns: ['version'], rows: [{ version: PSQL_VALUE }], affected: 0, error: null, hint: null };
  }
  return executeSql(trimmed, mysqlBackend, {
    ...MYSQL_HOOKS,
    database: 'postgres',
    port: 5432,
  });
}
