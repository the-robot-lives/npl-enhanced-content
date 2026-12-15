/**
 * sqlsim — the ProxySQL simulator (SEMTEX-071).
 *
 * Owns: the simulated ProxySQL admin plane (`ProxySqlSim`) and the shared
 * statement executor (`executeSql`) used by the clients too.
 * Works with: engine/tables.ts (LayeredDb), engine/sql.ts (parser, errors),
 * engine/format.ts (printing lives in clients.ts), engine/clients.ts and
 * plugin.ts (consumers).
 * Invariants: memory/runtime/disk start consistent (boot = disk -> memory ->
 * runtime from one seed); LOAD/SAVE move tables between layers by deep copy —
 * table groups whole, the variable groups swap only their name-prefix rows of
 * `global_variables` (VARIABLE families) — only SAVE ... TO DISK survives
 * `restart()`; stats tables are regenerated on demand from live counters,
 * never authoritative state.
 * 6033 routing lives in ProxySqlSim.routeQuery + engine/routing.ts
 * (SEMTEX-075).
 * Refreshed: SEMTEX-075.
 */

import {
  LayeredDb,
  cloneTable,
  type LayerName,
  type SimRow,
  type SimTable,
  type SimValue,
  type TableRef,
  type TableResolver,
} from './tables.js';
import {
  evalExpr,
  parseStatement,
  rowMatches,
  sqlError,
  errorResult,
  okResult,
  rowsResult,
  type Expr,
  type SqlResult,
  type SqlStatement,
} from './sql.js';
import { digestSql, matchRules } from './routing.js';

export interface SqlSimOptions {
  adminUser?: string;
  adminPassword?: string;
  userUser?: string;
  userPassword?: string;
  /** The ProxySQL build `SELECT @@version` reports (evidence: 2.7.4-29-gbc3e363). */
  version?: string;
  /** What the evidence calls dbfile_bytes — reported as-is. */
  dbfileBytes?: number;
}

/** The LOAD/SAVE groups, in parser order. The variable groups carry their family. */
export type AdminGroup =
  | 'SERVERS'
  | 'USERS'
  | 'QUERY RULES'
  | 'PROXYSQL SERVERS'
  | 'MYSQL VARIABLES'
  | 'ADMIN VARIABLES';

/** kind -> the `main` table it moves (whole-table groups). */
const GROUP_TABLE: Partial<Record<AdminGroup, string>> = {
  SERVERS: 'mysql_servers',
  USERS: 'mysql_users',
  'QUERY RULES': 'mysql_query_rules',
  'PROXYSQL SERVERS': 'proxysql_servers',
};

/** The variable groups: group -> the `global_variables` name prefix it owns. */
const VARIABLE_PREFIX: Partial<Record<AdminGroup, string>> = {
  'MYSQL VARIABLES': 'mysql-',
  'ADMIN VARIABLES': 'admin-',
};

/** The schemas `SHOW TABLES FROM …` knows on the ProxySQL admin plane. */
const PROXYSQL_SCHEMAS = ['main', 'memory', 'runtime', 'disk', 'stats', 'monitor', 'stats_history', 'myhgm'] as const;

const CONFIG_TABLES = ['mysql_servers', 'mysql_users', 'mysql_query_rules', 'proxysql_servers', 'global_variables'] as const;

const SERVER_COLUMNS = ['server_id', 'hostgroup_id', 'hostname', 'port', 'status', 'weight', 'comment'];
const USER_COLUMNS = ['username', 'backend', 'frontend', 'default_hostgroup', 'transaction_persistent'];
/** The documented `proxysql_servers` (cluster peers) columns, in table order. */
const PROXYSQL_SERVER_COLUMNS = ['hostname', 'port', 'weight', 'comment'];

/**
 * The documented `mysql_query_rules` columns (ProxySQL 2.x table reference),
 * in table order. `flagOUT` deliberately absent — it lives on
 * `mysql_query_rules_fast_routing`, not this table.
 */
const RULE_COLUMNS = [
  'rule_id',
  'active',
  'username',
  'schemaname',
  'flagIN',
  'client_addr',
  'proxy_addr',
  'proxy_port',
  'digest',
  'match_digest',
  'match_pattern',
  'negate_match_pattern',
  're_modifiers',
  'destination_hostgroup',
  'cache_ttl',
  'cache_empty_result',
  'cache_timeout',
  'reconnect',
  'timeout',
  'retries',
  'delay',
  'next_query_flagIN',
  'mirror_flagOUT',
  'mirror_hostgroup',
  'error_msg',
  'OK_msg',
  'sticky_conn',
  'multiplex',
  'gtid_from_hostgroup',
  'log',
  'apply',
  'comment',
  'replace_pattern',
] as const;

/** The columns the official CREATE TABLE gives a DEFAULT clause (everything else starts NULL). */
const RULE_DEFAULTS: Record<string, SimValue> = {
  active: 1,
  flagIN: 0,
  negate_match_pattern: 0,
  re_modifiers: 'CASELESS',
  destination_hostgroup: -1,
  reconnect: 0,
  retries: 1,
  apply: 1,
};

/** One rule row with every documented column present (defaults where the table has them). */
function ruleRow(row: SimRow): SimRow {
  const out: SimRow = {};
  for (const column of RULE_COLUMNS) out[column] = RULE_DEFAULTS[column] ?? null;
  return { ...out, ...row };
}

/**
 * The checksum modules ProxySQL tracks (module names use ProxySQL's spelling:
 * `users`, `query_rules`). Each maps to the memory-layer table (plus a
 * `variable_name` prefix for the two variable groups) whose rows the
 * checksum is computed over.
 */
const CHECKSUM_MODULES: Record<string, { table: string; prefix?: string }> = {
  mysql_servers: { table: 'mysql_servers' },
  users: { table: 'mysql_users' },
  query_rules: { table: 'mysql_query_rules' },
  proxysql_servers: { table: 'proxysql_servers' },
  mysql_variables: { table: 'global_variables', prefix: 'mysql-' },
  admin_variables: { table: 'global_variables', prefix: 'admin-' },
};

/** AdminGroup -> the checksum module its runtime move recomputes. */
const GROUP_MODULE: Record<AdminGroup, string> = {
  SERVERS: 'mysql_servers',
  USERS: 'users',
  'QUERY RULES': 'query_rules',
  'PROXYSQL SERVERS': 'proxysql_servers',
  'MYSQL VARIABLES': 'mysql_variables',
  'ADMIN VARIABLES': 'admin_variables',
};

/**
 * Deterministic 32-bit FNV-1a, surfaced as the 8-hex-digit digest the
 * ProxySQL-style checksum columns carry.
 */
function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
    hash >>>= 0;
  }
  return hash.toString(16).padStart(8, '0');
}

const SEED_SERVERS: SimRow[] = [
  { server_id: 1, hostgroup_id: 0, hostname: 'db1.noizu.com', port: 3306, status: 'ONLINE', weight: 1, comment: '' },
  { server_id: 2, hostgroup_id: 0, hostname: 'db2.noizu.com', port: 3306, status: 'OFFLINE', weight: 1, comment: 'decommissioned' },
];

const SEED_USERS: SimRow[] = [
  { username: 'admin', backend: 1, frontend: 1, default_hostgroup: 0, transaction_persistent: 0 },
  { username: 'user0', backend: 1, frontend: 1, default_hostgroup: 0, transaction_persistent: 1 },
];

const SEED_PROXYSQL_SERVERS: SimRow[] = [
  { hostname: 'cluster1.noizu.com', port: 6032, weight: 0, comment: '' },
];

const SEED_RULES: SimRow[] = [
  ruleRow({ rule_id: 1, match_pattern: '^SELECT.*FOR\\s+UPDATE', destination_hostgroup: 1 }),
  ruleRow({ rule_id: 2, match_pattern: '^SELECT', destination_hostgroup: 0 }),
];

/** ~30 real ProxySQL variable names with plausible defaults. */
const SEED_VARIABLES: Array<[string, string]> = [
  ['admin-version', ''], // filled from options.version at seed time
  ['admin-admin_credentials', 'admin:adminpw'],
  ['admin-admin_interface', '127.0.0.1:6032'],
  ['admin-checksum_utf8', 'false'],
  ['admin-cluster_username', 'clusteradmin'],
  ['admin-cluster_password', 'clusterpw'], // placeholder — no real credential
  ['admin-cluster_check_interval_ms', '1000'],
  ['admin-cluster_check_status_frequency', '10'],
  ['admin-cluster_mysql_query_rules_diffs_before_sync', '1'],
  ['admin-cluster_mysql_servers_diffs_before_sync', '1'],
  ['admin-cluster_users_diffs_before_sync', '1'],
  ['admin-cluster_proxysql_servers_diffs_before_sync', '1'],
  ['admin-cluster_sync_restart', 'false'],
  ['admin-default_schema', 'information_schema'],
  ['admin-hash_passwords', 'true'],
  ['admin-interface', '0.0.0.0:6032'],
  ['admin-read_only', 'false'],
  ['admin-restapi_enabled', 'false'],
  ['admin-stats_connections', 'true'],
  ['admin-stats_memory_metrics', 'true'],
  ['admin-stats_mysql_connections', 'true'],
  ['admin-stats_mysql_global', 'true'],
  ['admin-stats_mysql_query_digest', 'true'],
  ['admin-stats_system_cpu', 'true'],
  ['admin-telnet_admin_ifaces', '(null)'],
  ['admin-telnet_stats_ifaces', '(null)'],
  ['admin-vacuum_stats', 'true'],
  ['admin-web_enabled', 'false'],
  ['mysql-autocommit_false_not_reusable', 'false'],
  ['mysql-autocommit_true_is_reusable', 'false'],
  ['mysql-commands_stats', 'true'],
  ['mysql-connect_retries_delayed', '0'],
  ['mysql-connect_timeout_server', '1000'],
  ['mysql-connect_timeout_server_max', '10000'],
  ['mysql-default_query_delay', '0'],
  ['mysql-default_query_timeout', '10000'],
  ['mysql-default_sql_delay_mode', '0'],
  ['mysql-free_connections_pct', '10'],
  ['mysql-max_allowed_pkt', '67108864'],
  ['mysql-max_connections', '2048'],
  ['mysql-monitor_connect_interval', '60000'],
  ['mysql-monitor_ping_interval', '10000'],
  ['mysql-monitor_read_only_interval', '1500'],
  ['mysql-poll_timeout', '2000'],
  ['mysql-queue_length', '700'],
  ['mysql-query_digests', 'true'],
  ['mysql-query_processor_iterations', '0'],
  ['mysql-shun_on_failures', '5'],
  ['mysql-shun_recovery_time_sec', '10'],
  ['mysql-threads', '4'],
  ['mysql-threshold_query_length', '524288'],
  ['mysql-wait_timeout', '28800000'],
];

/** Live counters behind the stats tables — reset on restart. */
interface StatsCounters {
  connectionsTotal: number;
  questions: number;
  digests: Array<{ hostgroup: number; digest_text: string; count_star: number; sum_time: number }>;
  /** rule_id -> hit count, for stats_mysql_query_rules. */
  ruleHits: Map<number, number>;
  /** hostgroup -> query count, surfaced as stats_mysql_connection_pool.Queries. */
  poolQueries: Record<number, number>;
  /** Per-command counters, surfaced as stats_mysql_global.Com_* rows. */
  com: Record<string, number>;
  /** Query_Cache_* counters in stats_mysql_global, driven by cached-rule traffic. */
  cacheGets: number;
  cacheGetsOk: number;
  cacheSets: number;
  cacheSetsOk: number;
  cacheFlushes: number;
  cachePurged: number;
  /** Distinct cached digests, as Query_Cache_entries. */
  cacheEntries: Set<string>;
}

export class ProxySqlSim implements TableResolver {
  readonly db = new LayeredDb();
  readonly version: string;
  readonly dbfileBytes: number;
  readonly adminUser: string;
  readonly adminPassword: string;
  readonly userUser: string;
  readonly userPassword: string;
  /** True after the first restart() — the save_disk_persist probe reads it. */
  restarted = false;
  #stats: StatsCounters = {
    connectionsTotal: 41,
    questions: 1337,
    digests: [],
    ruleHits: new Map(),
    poolQueries: {},
    com: {},
    cacheGets: 0,
    cacheGetsOk: 0,
    cacheSets: 0,
    cacheSetsOk: 0,
    cacheFlushes: 0,
    cachePurged: 0,
    cacheEntries: new Set(),
  };
  /** Per-module config checksums — the runtime `checksums_values` mirror. */
  #checksums = new Map<string, { version: number; epoch: number; checksum: string }>();

  constructor(options: SqlSimOptions = {}) {
    this.version = options.version ?? '2.7.4-29-gbc3e363';
    this.dbfileBytes = options.dbfileBytes ?? 229376;
    this.adminUser = options.adminUser ?? 'admin';
    this.adminPassword = options.adminPassword ?? 'admin';
    this.userUser = options.userUser ?? 'user0';
    this.userPassword = options.userPassword ?? 'userpw';
    this.#seed();
    this.#recomputeAllChecksums();
  }

  /* ---------- seeding ---------- */

  /** Boot: build memory + runtime + disk from one consistent seed. */
  #seed(): void {
    const servers: SimTable = { name: 'mysql_servers', columns: [...SERVER_COLUMNS], rows: SEED_SERVERS.map((r) => ({ ...r })) };
    const users: SimTable = { name: 'mysql_users', columns: [...USER_COLUMNS], rows: SEED_USERS.map((r) => ({ ...r })) };
    const rules: SimTable = { name: 'mysql_query_rules', columns: [...RULE_COLUMNS], rows: SEED_RULES.map((r) => ({ ...r })) };
    const clusterPeers: SimTable = {
      name: 'proxysql_servers',
      columns: [...PROXYSQL_SERVER_COLUMNS],
      rows: SEED_PROXYSQL_SERVERS.map((r) => ({ ...r })),
    };
    const variables: SimTable = {
      name: 'global_variables',
      columns: ['variable_name', 'variable_value'],
      rows: SEED_VARIABLES.map(([name, value]) => ({
        variable_name: name,
        variable_value: name === 'admin-version' ? this.version : value,
      })),
    };
    const config = [servers, users, rules, clusterPeers, variables];
    for (const table of config) {
      this.db.putTable('memory', cloneTable(table));
      this.db.putTable('runtime', cloneTable(table));
      this.db.putTable('disk', cloneTable(table));
    }
    this.#resetStats();
  }

  /* ---------- stats (memory layer, regenerated on demand) ---------- */

  #resetStats(): void {
    this.#stats = {
      connectionsTotal: 41,
      questions: 1337,
      digests: [
        { hostgroup: 0, digest_text: 'SELECT ?', count_star: 12, sum_time: 1432 },
        { hostgroup: 0, digest_text: 'SELECT * FROM users WHERE id = ?', count_star: 5, sum_time: 870 },
        { hostgroup: 1, digest_text: 'INSERT INTO t VALUES (?)', count_star: 3, sum_time: 512 },
      ],
      ruleHits: new Map(),
      poolQueries: {},
      com: {},
      cacheGets: 0,
      cacheGetsOk: 0,
      cacheSets: 0,
      cacheSetsOk: 0,
      cacheFlushes: 0,
      cachePurged: 0,
      cacheEntries: new Set(),
    };
  }

  /** Rebuild the stats tables from the live counters before any read. */
  #refreshStats(): void {
    const connPool: SimTable = {
      name: 'stats_mysql_connection_pool',
      columns: ['hostgroup', 'srv_host', 'srv_port', 'status', 'ConnUsed', 'ConnFree', 'Queries'],
      rows: [
        { hostgroup: 0, srv_host: 'db1.noizu.com', srv_port: 3306, status: 'ONLINE', ConnUsed: 2, ConnFree: 8, Queries: this.#stats.poolQueries[0] ?? 0 },
        { hostgroup: 0, srv_host: 'db2.noizu.com', srv_port: 3306, status: 'OFFLINE', ConnUsed: 0, ConnFree: 0, Queries: 0 },
        { hostgroup: 1, srv_host: 'read1.noizu.com', srv_port: 3306, status: 'ONLINE', ConnUsed: 0, ConnFree: 4, Queries: this.#stats.poolQueries[1] ?? 0 },
      ],
    };
    const digest: SimTable = {
      name: 'stats_mysql_query_digest',
      columns: ['hostgroup', 'digest_text', 'count_star', 'sum_time'],
      rows: this.#stats.digests.map((d) => ({ ...d })),
    };
    const ruleStats: SimTable = {
      name: 'stats_mysql_query_rules',
      columns: ['rule_id', 'hits'],
      rows: [...this.#stats.ruleHits.entries()].map(([rule_id, hits]) => ({ rule_id, hits })),
    };
    const global: SimTable = {
      name: 'stats_mysql_global',
      columns: ['Variable_name', 'Value'],
      rows: [
        { Variable_name: 'Questions', Value: this.#stats.questions },
        { Variable_name: 'ConnTotal', Value: this.#stats.connectionsTotal },
        { Variable_name: 'ConnUsed', Value: 2 },
        { Variable_name: 'ConnFree', Value: 8 },
        { Variable_name: 'Com_select', Value: this.#stats.com.select ?? 0 },
        { Variable_name: 'Com_insert', Value: this.#stats.com.insert ?? 0 },
        { Variable_name: 'Com_update', Value: this.#stats.com.update ?? 0 },
        { Variable_name: 'Com_delete', Value: this.#stats.com.delete ?? 0 },
        { Variable_name: 'Query_Cache_count_GET', Value: this.#stats.cacheGets },
        { Variable_name: 'Query_Cache_count_GET_OK', Value: this.#stats.cacheGetsOk },
        { Variable_name: 'Query_Cache_count_SET', Value: this.#stats.cacheSets },
        { Variable_name: 'Query_Cache_count_SET_OK', Value: this.#stats.cacheSetsOk },
        { Variable_name: 'Query_Cache_entries', Value: this.#stats.cacheEntries.size },
        { Variable_name: 'Query_Cache_count_PURGED', Value: this.#stats.cachePurged },
      ],
    };
    // Real ProxySQL shape, zero rows — the sim issues no prepared statements
    // and no counters exist behind it, so nothing is fabricated here.
    const prepared: SimTable = {
      name: 'stats_mysql_prepared_statements_info',
      columns: [
        'global_counter',
        'global_latency_us',
        'this_thread_counter',
        'this_thread_latency_us',
        'username',
        'schemaname',
        'digest',
        'digest_text',
      ],
      rows: [],
    };
    // Cluster peer stats: one row per seeded peer x checksum module. The peer
    // list comes from the live memory-layer proxysql_servers rows (empty when
    // the operator deleted them) — never fabricated.
    const peers = this.db.getTable('memory', 'proxysql_servers')?.rows ?? [];
    const peerChecksums: SimTable = {
      name: 'stats_proxysql_servers_checksums',
      columns: ['hostname', 'port', 'name', 'version', 'epoch', 'checksum'],
      rows: peers.flatMap((peer) =>
        [...this.#checksums.entries()].map(([name, s]) => ({
          hostname: peer.hostname,
          port: peer.port,
          name,
          version: s.version,
          epoch: s.epoch,
          checksum: s.checksum,
        })),
      ),
    };
    const peerMetrics: SimTable = {
      name: 'stats_proxysql_servers_metrics',
      columns: ['hostname', 'port', 'name', 'diff_check'],
      rows: peers.flatMap((peer) =>
        Object.keys(CHECKSUM_MODULES).map((name) => ({
          hostname: peer.hostname,
          port: peer.port,
          name,
          diff_check: 0 as const,
        })),
      ),
    };
    for (const table of [connPool, digest, ruleStats, global, prepared, peerChecksums, peerMetrics]) {
      this.db.putTable('memory', cloneTable(table));
    }
  }

  /** Public refresh for consumers that read stats tables without an admin read (LabRunner). */
  refreshStats(): void {
    this.#refreshStats();
  }

  /** The memory-layer rows one checksum module is computed over. */
  #moduleRows(module: string): SimRow[] {
    const spec = CHECKSUM_MODULES[module]!;
    const rows = this.db.getTable('memory', spec.table)?.rows ?? [];
    if (spec.prefix === undefined) return rows;
    return rows.filter((row) => String(row.variable_name ?? '').startsWith(spec.prefix!));
  }

  /** Recompute one module's checksum (version always increments), then mirror into runtime. */
  #recomputeChecksum(module: string): void {
    const previous = this.#checksums.get(module);
    this.#checksums.set(module, {
      version: (previous?.version ?? 0) + 1,
      epoch: Math.floor(Date.now() / 1000),
      checksum: fnv1a(JSON.stringify(this.#moduleRows(module))),
    });
    this.#rebuildChecksumsTable();
  }

  /** Recompute every module (construction, restart). */
  #recomputeAllChecksums(): void {
    for (const module of Object.keys(CHECKSUM_MODULES)) this.#recomputeChecksum(module);
  }

  /** Rebuild the runtime-layer checksums_values mirror from #checksums. */
  #rebuildChecksumsTable(): void {
    this.db.putTable('runtime', {
      name: 'checksums_values',
      columns: ['name', 'version', 'epoch', 'checksum'],
      rows: [...this.#checksums.entries()].map(([name, s]) => ({
        name,
        version: s.version,
        epoch: s.epoch,
        checksum: s.checksum,
      })),
    });
  }

  /* ---------- TableResolver ---------- */

  resolveTable(ref: TableRef): SimTable | null {
    this.#refreshStats();
    return this.db.resolveTable(ref);
  }

  /**
   * `main` shows the memory tables AND the runtime mirrors (runtime_
   * spelling) — bare SHOW TABLES and SHOW TABLES FROM main both get that
   * union. `stats` lists the regenerated `stats_` tables; `monitor`,
   * `stats_history` and `myhgm` are known ProxySQL schemas the sim
   * acknowledges but does not model (empty lists). Unknown schemas never
   * reach here — executeSql rejects them with ERROR 1049 first.
   */
  listTables(schema?: string | null): string[] {
    const key = schema === null || schema === undefined ? null : schema.toLowerCase();
    if (key === 'memory' || key === 'runtime' || key === 'disk') return this.db.listTables(key);
    this.#refreshStats();
    const memory = this.db.listTables('memory');
    const runtime = this.db.listTables('runtime');
    const union = [...new Set([...memory, ...runtime])].sort();
    if (key === null || key === 'main') return union;
    if (key === 'stats') return memory.filter((name) => name.startsWith('stats_')).sort();
    if (key === 'monitor' || key === 'stats_history' || key === 'myhgm') return [];
    return union;
  }

  /* ---------- LOAD / SAVE / restart ---------- */

  /**
   * Move one config group between layers. The variable groups swap only
   * their name-prefix rows of `global_variables`; QUERY RULES into runtime
   * loads only active=1 rules (runtime holds only loaded rules); the other
   * table groups copy whole tables.
   */
  #moveGroup(kind: AdminGroup, from: LayerName, to: LayerName): void {
    const prefix = VARIABLE_PREFIX[kind];
    if (prefix !== undefined) {
      this.db.mergeTableRows(from, 'global_variables', to, (row) => String(row.variable_name ?? '').startsWith(prefix));
      return;
    }
    const table = GROUP_TABLE[kind]!;
    if (kind === 'QUERY RULES' && to === 'runtime') {
      const source = this.db.getTable(from, table);
      if (source) {
        this.db.putTable('runtime', {
          name: table,
          columns: [...source.columns],
          rows: source.rows.filter((row) => row.active === 1).map((row) => ({ ...row })),
        });
      }
      return;
    }
    this.db.copyTable(from, table, to);
  }

  /** Copy one config group memory -> runtime (LOAD ... TO RUNTIME). */
  loadToRuntime(kind: AdminGroup): string[] {
    this.#moveGroup(kind, 'memory', 'runtime');
    this.#recomputeChecksum(GROUP_MODULE[kind]);
    return ['Query OK, 0 rows affected (0.00 sec)'];
  }

  /** Copy one config group memory -> disk (SAVE ... TO DISK). */
  saveToDisk(kind: AdminGroup): string[] {
    this.#moveGroup(kind, 'memory', 'disk');
    return ['Query OK, 0 rows affected (0.00 sec)'];
  }

  /** Copy one config group disk -> memory (LOAD ... FROM DISK). */
  loadFromDisk(kind: AdminGroup): string[] {
    this.#moveGroup(kind, 'disk', 'memory');
    return ['Query OK, 0 rows affected (0.00 sec)'];
  }

  /** Copy one config group runtime -> memory (SAVE ... FROM RUNTIME; RUN/MEM aliases). */
  saveFromRuntime(kind: AdminGroup): string[] {
    this.#moveGroup(kind, 'runtime', 'memory');
    return ['Query OK, 0 rows affected (0.00 sec)'];
  }

  /**
   * ProxySQL restart: memory + runtime rebuild from disk — only SAVE ...
   * TO DISK survives — runtime rules rebuild active-only, and stats counters
   * reset (fresh process). dbfileBytes is the file's size on disk and does not change.
   */
  restart(): void {
    const diskTables = CONFIG_TABLES.map((name) => this.db.getTable('disk', name)).filter((t): t is SimTable => t !== null);
    for (const name of CONFIG_TABLES) {
      this.db.layers.memory.delete(name);
      this.db.layers.runtime.delete(name);
    }
    for (const table of diskTables) {
      this.db.putTable('memory', cloneTable(table));
      this.db.putTable('runtime', cloneTable(table));
    }
    const rules = this.db.getTable('memory', 'mysql_query_rules');
    if (rules) {
      this.db.putTable('runtime', {
        name: 'mysql_query_rules',
        columns: [...rules.columns],
        rows: rules.rows.filter((row) => row.active === 1).map((row) => ({ ...row })),
      });
    }
    this.#resetStats();
    this.#recomputeAllChecksums();
    this.restarted = true;
  }

  /**
   * Route one 6033 user-plane statement: match it against the RUNTIME
   * mysql_query_rules chain (active=1, rule_id order; match_digest /
   * match_pattern regexes; apply stops the chain) and fall back to the
   * user's runtime default_hostgroup. Updates stats_mysql_query_rules.hits,
   * the per-hostgroup stats_mysql_connection_pool.Queries counters and the
   * stats_mysql_query_digest hostgroup attribution, and the stats_mysql_global
   * Questions / Com_* / Query_Cache_* counters, so a LabRunner checkpoint can
   * prove routing happened. Memory-only rules never route —
   * the three-layer lesson made observable.
   */
  routeQuery(sql: string, user: string): { hostgroup: number; ruleId: number | null } {
    const rules = this.db.getTable('runtime', 'mysql_query_rules');
    const users = this.db.getTable('runtime', 'mysql_users');
    const userRow = users?.rows.find((r) => r.username === user);
    const defaultHg = typeof userRow?.default_hostgroup === 'number' ? userRow.default_hostgroup : 0;
    const decision = matchRules(sql, rules?.rows ?? [], defaultHg);
    if (decision.ruleId !== null) {
      this.#stats.ruleHits.set(decision.ruleId, (this.#stats.ruleHits.get(decision.ruleId) ?? 0) + 1);
    }
    this.#stats.poolQueries[decision.hostgroup] = (this.#stats.poolQueries[decision.hostgroup] ?? 0) + 1;
    const text = digestSql(sql);
    const existing = this.#stats.digests.find((d) => d.hostgroup === decision.hostgroup && d.digest_text === text);
    if (existing) existing.count_star += 1;
    else this.#stats.digests.push({ hostgroup: decision.hostgroup, digest_text: text, count_star: 1, sum_time: 0 });
    this.#stats.questions += 1;
    const keyword = sql.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
    if (['select', 'insert', 'update', 'delete'].includes(keyword)) {
      this.#stats.com[keyword] = (this.#stats.com[keyword] ?? 0) + 1;
    }
    if (decision.cacheTtl !== null) {
      this.#stats.cacheGets += 1;
      const key = `${decision.hostgroup}:${text}`;
      if (this.#stats.cacheEntries.has(key)) {
        this.#stats.cacheGetsOk += 1;
      } else {
        this.#stats.cacheSets += 1;
        this.#stats.cacheSetsOk += 1;
        this.#stats.cacheEntries.add(key);
      }
    }
    // Keep the declared shape: cacheTtl drives the counters above, it is not part of the public decision.
    return { hostgroup: decision.hostgroup, ruleId: decision.ruleId };
  }

  /** Run one statement against the simulated admin plane. */
  runSql(sql: string): SqlResult {
    return executeSql(sql, this, {
      version: this.version,
      database: 'main',
      user: this.adminUser,
      port: 6032,
      loadToRuntime: (kind) => this.loadToRuntime(kind),
      saveToDisk: (kind) => this.saveToDisk(kind),
      loadFromDisk: (kind) => this.loadFromDisk(kind),
      saveFromRuntime: (kind) => this.saveFromRuntime(kind),
      rowDefaults: (table, row) => this.#ruleRowDefaults(table, row),
    });
  }

  /** INSERT defaults for mysql_query_rules: table DEFAULTs where the INSERT omitted a column, rule_id autoincremented past the current max. */
  #ruleRowDefaults(table: SimTable, row: SimRow): void {
    if (table.name !== 'mysql_query_rules') return;
    for (const column of RULE_COLUMNS) {
      if (column in row) continue;
      row[column] = RULE_DEFAULTS[column] ?? null;
    }
    if (row.rule_id === undefined || row.rule_id === null) {
      const maxId = table.rows.reduce((acc, r) => Math.max(acc, typeof r.rule_id === 'number' ? r.rule_id : 0), 0);
      row.rule_id = maxId + 1;
    }
  }
}

/* ================================================================== *
 * the shared executor
 * ================================================================== */

/** Hooks the admin statements need; flat backends pass nulls and error instead. */
export interface ExecutorHooks {
  version: string;
  database: string;
  user: string;
  loadToRuntime: ((kind: AdminGroup) => string[]) | null;
  saveToDisk: ((kind: AdminGroup) => string[]) | null;
  loadFromDisk: ((kind: AdminGroup) => string[]) | null;
  /** Runtime -> memory (SAVE ... FROM RUNTIME and its RUN/MEM aliases). */
  saveFromRuntime: ((kind: AdminGroup) => string[]) | null;
  /** Fill a newly inserted row's table DEFAULTs (ProxySqlSim: mysql_query_rules). */
  rowDefaults?: ((table: SimTable, row: SimRow) => void) | null;
  /** The client-facing port `SELECT @@port` reports (admin sims pass 6032). */
  port?: number;
}

/**
 * Execute one statement against any TableResolver — the layered ProxySQL
 * db, or a flat backend (SELECT 1 / version() / table reads). Admin
 * statements only exist where hooks are wired; elsewhere they are a
 * syntax error with the support hint.
 */
export function executeSql(sql: string, resolver: TableResolver, hooks: ExecutorHooks): SqlResult {
  const parsed = parseStatement(sql);
  if (typeof parsed === 'string') return sqlError.parse(sql);
  const variables: Record<string, SimValue> = {
    version: hooks.version,
    database: hooks.database,
    user: hooks.user,
    port: hooks.port ?? 6033,
    hostname: '127.0.0.1',
  };
  switch (parsed.type) {
    case 'select':
      return executeSelect(parsed, resolver, variables);
    case 'insert':
      return executeInsert(parsed, resolver, hooks);
    case 'update':
      return executeUpdate(parsed, resolver, variables);
    case 'delete':
      return executeDelete(parsed, resolver, variables);
    case 'showTables': {
      const schema = parsed.schema ?? null;
      const key = schema === null ? null : schema.toLowerCase();
      // Unknown schemas are ERROR 1049 on the ProxySQL admin plane; the
      // flat MySQL/Postgres backends (database != 'main') keep their own rules.
      if (hooks.database === 'main' && key !== null && !PROXYSQL_SCHEMAS.includes(key as (typeof PROXYSQL_SCHEMAS)[number])) {
        return errorResult(`ERROR 1049 (42000): Unknown database '${schema}'`, sqlHint());
      }
      const layer = key === 'runtime' ? 'runtime' : key === 'disk' ? 'disk' : key === 'main' ? null : key;
      const names = resolver.listTables(layer);
      const column = `Tables_in_${schema ?? hooks.database}`;
      return rowsResult([column], names.map((name) => ({ [column]: name })));
    }
    case 'showDatabases': {
      const names =
        hooks.database === 'main'
          ? ['main', 'disk', 'stats', 'myhgm']
          : hooks.database === 'postgres'
            ? ['postgres', 'template0', 'template1']
            : ['information_schema', 'mysql', 'performance_schema', 'sys', hooks.database];
      return rowsResult(['Database'], names.map((name) => ({ Database: name })));
    }
    case 'admin': {
      if (parsed.verb === 'load' && parsed.target === 'runtime' && hooks.loadToRuntime) {
        void hooks.loadToRuntime(parsed.group as AdminGroup);
        return okResult();
      }
      if (parsed.verb === 'load' && parsed.target === 'disk' && hooks.loadFromDisk) {
        void hooks.loadFromDisk(parsed.group as AdminGroup);
        return okResult();
      }
      if (parsed.verb === 'save' && parsed.target === 'disk' && hooks.saveToDisk) {
        void hooks.saveToDisk(parsed.group as AdminGroup);
        return okResult();
      }
      if (parsed.verb === 'save' && parsed.target === 'runtime' && hooks.saveFromRuntime) {
        void hooks.saveFromRuntime(parsed.group as AdminGroup);
        return okResult();
      }
      return sqlError.parse(sql);
    }
  }
}

/* ---------- statement runners (module-private) ---------- */

function executeSelect(
  stmt: Extract<SqlStatement, { type: 'select' }>,
  resolver: TableResolver,
  variables: Record<string, SimValue>,
): SqlResult {
  // No FROM: `SELECT 1`, `SELECT @@version`, `SELECT VERSION()` ...
  if (stmt.from === null) {
    const columns: string[] = [];
    const row: SimRow = {};
    let hasCount = false;
    for (const item of stmt.items) {
      if (item.kind === 'countStar') {
        hasCount = true;
        continue;
      }
      const name = itemName(item);
      columns.push(name);
      row[name] = evalExpr(item, { row: null, variables });
    }
    if (hasCount) return rowsResult([...columns, 'COUNT(*)'], [{ ...row, 'COUNT(*)': 0 }]);
    return rowsResult(columns, [row]);
  }
  const table = resolver.resolveTable(stmt.from);
  if (table === null) return sqlError.unknownTable(stmt.from);
  let matching = table.rows.filter((row) => rowMatches(stmt.where, row, variables));
  const aggregates = stmt.items.filter((item) => item.kind === 'countStar' || (item.kind === 'func' && AGGREGATES.has(item.name)));
  if (aggregates.length > 0) {
    // ONLY_FULL_GROUP_BY analogue (Robot Reviews #115): only a bare COLUMN
    // alongside an aggregate is an error — constants, sysvars and scalar
    // funcs ride along like MySQL allows (SELECT COUNT(*), 1).
    if (stmt.items.some((item) => item.kind === 'column')) {
      return errorResult(
        'ERROR 1140 (42000): In aggregated query without GROUP BY, every selected column must be an aggregate',
        sqlHint(),
      );
    }
    const columns = stmt.items.map((item) => itemName(item));
    const row: SimRow = {};
    stmt.items.forEach((item, i) => {
      row[columns[i]!] = aggregates.includes(item) ? evalAggregate(item, matching) : evalExpr(item, { row: null, variables });
    });
    return rowsResult(columns, [row]);
  }
  if (stmt.limit !== null) matching = matching.slice(0, stmt.limit);
  const columns: string[] = [];
  for (const item of stmt.items) {
    if (item.kind === 'star') {
      for (const column of table.columns) if (!columns.includes(column)) columns.push(column);
    } else if (item.kind === 'column') {
      const known = table.columns.some((c) => c.toLowerCase() === item.name.toLowerCase());
      if (!known) return sqlError.unknownColumn(item.name, table.name);
      columns.push(itemName(item));
    } else {
      columns.push(itemName(item));
    }
  }
  const rows: SimRow[] = [];
  for (const row of matching) {
    const out: SimRow = {};
    for (const item of stmt.items) {
      if (item.kind === 'star') {
        for (const column of table.columns) out[column] = row[column] ?? null;
      } else {
        const name = itemName(item);
        out[name] = evalExpr(item, { row, variables });
      }
    }
    rows.push(out);
  }
  return rowsResult(columns, rows);
}

/** The aggregate funcs the executor computes over the matching-row set. */
const AGGREGATES = new Set(['COUNT', 'SUM', 'MIN', 'MAX']);

/** The aggregate row: COUNT(*)/COUNT(col)/SUM/MIN/MAX over `rows`. */
function evalAggregate(item: Expr, rows: SimRow[]): SimValue {
  if (item.kind === 'countStar') return rows.length;
  if (item.kind !== 'func') return null;
  const name = item.name;
  const arg = item.args[0] ?? null;
  if (arg === null || arg.kind === 'star') return name === 'COUNT' ? rows.length : null;
  const values = rows
    .map((row) => evalExpr(arg, { row, variables: {} }))
    .filter((value) => value !== null && value !== undefined);
  switch (name) {
    case 'COUNT':
      return values.length;
    case 'SUM': {
      // MySQL: SUM with no non-null input is NULL, not 0 (Robot Reviews #115).
      if (values.length === 0) return null;
      const nums = values.map((value) => (typeof value === 'number' ? value : Number(value)));
      return nums.every((n) => Number.isFinite(n)) ? nums.reduce((a, b) => a + b, 0) : null;
    }
    case 'MIN':
    case 'MAX': {
      if (values.length === 0) return null;
      const numeric = values.every((value) => typeof value === 'number');
      const sorted = numeric
        ? (values as number[]).slice().sort((a, b) => a - b)
        : values.map(String).sort();
      const picked = name === 'MIN' ? sorted[0] : sorted[sorted.length - 1];
      return numeric ? (picked as number) : String(picked);
    }
    default:
      return null;
  }
}

/** mysql spells an unaliased aggregate header exactly as written. */
function aggregateCallName(item: Expr): string {
  if (item.kind !== 'func') return '?expr?';
  if (item.args.length !== 1) return item.name;
  const arg = item.args[0]!;
  if (arg.kind === 'star') return `${item.name}(*)`;
  if (arg.kind === 'column') return `${item.name}(${arg.name})`;
  return item.name;
}

function itemName(item: Expr): string {
  const alias = (item as { alias?: string | null }).alias;
  if (alias) return alias;
  if (item.kind === 'column') return item.name;
  if (item.kind === 'variable') return '@@' + item.name;
  if (item.kind === 'func') {
    if (AGGREGATES.has(item.name)) return aggregateCallName(item);
    return item.name;
  }
  if (item.kind === 'countStar') return 'COUNT(*)';
  if (item.kind === 'literal') return item.value === null ? 'NULL' : String(item.value);
  return '?column?';
}

function executeInsert(stmt: Extract<SqlStatement, { type: 'insert' }>, resolver: TableResolver, hooks: ExecutorHooks): SqlResult {
  const table = resolver.resolveTable(stmt.ref);
  if (table === null) return sqlError.unknownTable(stmt.ref);
  const columns = stmt.columns ?? table.columns;
  for (const column of columns) {
    if (!table.columns.some((c) => c.toLowerCase() === column.toLowerCase())) {
      return sqlError.unknownColumn(column, table.name);
    }
  }
  let rowNumber = table.rows.length + 1;
  for (const tuple of stmt.values) {
    if (tuple.length !== columns.length) {
      return errorResult(
        `ERROR 1136 (21S01): Column count doesn't match value count at row ${rowNumber}`,
        sqlHint(),
      );
    }
    const row: SimRow = {};
    columns.forEach((column, i) => {
      const key = table.columns.find((c) => c.toLowerCase() === column.toLowerCase())!;
      row[key] = tuple[i];
    });
    if (hooks.rowDefaults) hooks.rowDefaults(table, row);
    for (const column of table.columns) if (row[column] === undefined) row[column] = null;
    table.rows.push(row);
    rowNumber++;
  }
  return okResult(stmt.values.length);
}

function executeUpdate(
  stmt: Extract<SqlStatement, { type: 'update' }>,
  resolver: TableResolver,
  variables: Record<string, SimValue>,
): SqlResult {
  const table = resolver.resolveTable(stmt.ref);
  if (table === null) return sqlError.unknownTable(stmt.ref);
  // Validate every SET column before mutating any row (atomic UPDATE).
  const keys = stmt.sets.map((set) => table.columns.find((c) => c.toLowerCase() === set.column.toLowerCase()));
  for (let i = 0; i < stmt.sets.length; i++) {
    if (keys[i] === undefined) return sqlError.unknownColumn(stmt.sets[i]!.column, table.name);
  }
  let affected = 0;
  for (const row of table.rows) {
    if (!rowMatches(stmt.where, row, variables)) continue;
    stmt.sets.forEach((set, i) => {
      row[keys[i]!] = evalExpr(set.value, { row, variables });
    });
    affected++;
  }
  return okResult(affected);
}

function executeDelete(
  stmt: Extract<SqlStatement, { type: 'delete' }>,
  resolver: TableResolver,
  variables: Record<string, SimValue>,
): SqlResult {
  const table = resolver.resolveTable(stmt.ref);
  if (table === null) return sqlError.unknownTable(stmt.ref);
  const keep = table.rows.filter((row) => !rowMatches(stmt.where, row, variables));
  const affected = table.rows.length - keep.length;
  table.rows.length = 0;
  table.rows.push(...keep);
  return okResult(affected);
}

function sqlHint(): string {
  return (
    'hint: this simulator supports SELECT/INSERT/UPDATE/DELETE, SHOW TABLES [FROM schema], ' +
    'SELECT @@version, and LOAD/SAVE [MYSQL|ADMIN] {SERVERS|USERS|QUERY RULES|PROXYSQL SERVERS|VARIABLES} TO/FROM RUNTIME/DISK (aliases RUN, MEM)'
  );
}
