# SQL simulations (sqlsim) — SEMTEX-071

`src/terminal/plugins/sqlsim/` turns `<sem-shell>` into a ProxySQL course
terminal: an in-memory simulation of ProxySQL's three-layer configuration
model, the `mysql` and `psql` client front ends, and a lab runner that
grades typed SQL against checkpoints. No network, no real database —
every layer is data in the page.

## The plugins

Named (non-URL) tokens in the `plugins` attribute mount the bundles;
`sqlsim` is the all-of-them shorthand:

```html
<sem-shell plugins="sqlsim" lab="add-backend"></sem-shell>
<!-- or pick bundles: plugins="proxysql-admin mysql psql bash" -->
```

| token | manifest | commands |
|---|---|---|
| `proxysql-admin` | `proxysql-admin` | `proxysql-admin -e "SQL"` — the admin interface (mysql `-P 6032 -u admin` under the hood) |
| `mysql` | `mysql-sim` | `mysql [-u user] [-p[password]] [-h host] [-P port] [-N\|-B] -e "SQL"` |
| `psql` | `psql-sim` | `psql -c "SQL"` — PostgreSQL 16.4 environment (`SELECT version()`, `\dt`, reads from `users`) |
| `bash` | `sqlsim-bash` | `proxysql --version`, `systemctl status\|restart proxysql`, `curl` (offline stub) |

`ls`/`cat`/`echo`/`pwd` and friends come from the bundled `posix-sh`
plugin, which mounts alongside — sqlsim does not duplicate them.

### The three layers

`ProxySqlSim` (engine/proxysql.ts) seeds three layers from one consistent
state at boot — `main` (memory), the `runtime_*` mirrors, and `disk` —
and reproduces the recorded evidence exactly:

- A write to `mysql_servers` is invisible to `runtime_mysql_servers`
  until `LOAD MYSQL SERVERS TO RUNTIME`
  (`before_insert=0 after_insert=0 after_load=1`).
- Only `SAVE ... TO DISK` survives `systemctl restart proxysql`
  (the sim's `restart()` rebuilds memory + runtime from disk and resets
  the stats counters; `dbfile_bytes` stays 229376).
- `LOAD MYSQL SERVERS FROM DISK` restores memory from disk.
  `LOAD ... TO DISK` is a syntax error (ERROR 1064), as in real ProxySQL.

Port routing in `mysql`: `6032` is the admin plane (admin creds only);
`6033` is the user plane — admin credentials there are rejected with the
recorded string
`ERROR 1045 (28000): ProxySQL Error: Access denied for user 'admin'@'127.0.0.1' (using password: YES)`;
any other port is a direct backend (`SELECT 1`, reads from a two-row
`users` table). `-N`/`-B` switch to batch output — `-N -e 'SELECT 1'`
prints exactly `1`.

### Query-rule routing on 6033 (SEMTEX-075)

Every statement on the user plane is matched against the RUNTIME
`mysql_query_rules` chain — active=1 rules in rule_id order,
`match_digest` (against the statement's ProxySQL-style digest, literals
collapsed to `?`) and `match_pattern` (against the raw text) regexes,
`apply=1` stops the chain, `apply=0` lets a later match override. No
match falls back to the user's `default_hostgroup`. Routing is
observable: `stats_mysql_query_rules.hits` per rule, a `Queries` column
on `stats_mysql_connection_pool` per hostgroup, and the resolved
hostgroup lands in `stats_mysql_query_digest`. Rules that exist only in
the memory layer never route until `LOAD MYSQL QUERY RULES TO RUNTIME` —
the three-layer lesson made observable. Only `active=1` rules are loaded
into the runtime layer (LOAD and restart alike, per the ProxySQL docs);
the memory layer keeps every row, inactive included.

`mysql_query_rules` carries the documented ProxySQL 2.x columns
(`rule_id, active, username, schemaname, flagIN, client_addr, proxy_addr,
proxy_port, digest, match_digest, match_pattern, negate_match_pattern,
re_modifiers, destination_hostgroup, cache_ttl, cache_empty_result,
cache_timeout, reconnect, timeout, retries, delay, next_query_flagIN,
mirror_flagOUT, mirror_hostgroup, error_msg, OK_msg, sticky_conn,
multiplex, gtid_from_hostgroup, log, apply, comment, replace_pattern`).
INSERTs fill the columns the official CREATE TABLE defaults
(`active=1, flagIN=0, negate_match_pattern=0, re_modifiers='CASELESS',
destination_hostgroup=-1, reconnect=0, retries=1, apply=1`; everything
else starts NULL) and autoincrement `rule_id` when omitted. `flagOUT` is
deliberately absent — it belongs to `mysql_query_rules_fast_routing`,
not this table.

### Stats modelling limits

`stats_mysql_global` advances its `Questions`, `Com_select/insert/update/
delete` and `Query_Cache_*` rows from routed 6033 traffic only — nothing
is fabricated at seed time (the seeded `Questions: 1337` is historical
background; the Com_* and Query_Cache_* counters start at 0). A winning
rule with `cache_ttl > 0` puts its digest in the simulated result cache:
every matching statement is a `Query_Cache_count_GET`, the repeat of an
already-cached digest a `count_GET_OK` (and `Query_Cache_entries` is the
number of distinct cached digests). Not modelled, on purpose:

- **No cache TTL expiry** — entries never age out, so
  `Query_Cache_count_PURGED` stays 0.
- **No `FLUSH QUERY CACHE`** — `count_FLUSH` stays 0.
- **Prepared statements are not simulated** —
  `stats_mysql_prepared_statements_info` exists with the real eight
  columns but is always empty.
- **`flagOUT`** is a `mysql_query_rules_fast_routing` column, not a
  `mysql_query_rules` one, so it is not modelled here.
- Only `match_digest`/`match_pattern` routing is modelled — `digest`,
  `next_query_flagIN`, mirror columns, `error_msg`/`OK_msg` and friends
  are stored and displayed but do not affect routing.

### ProxySQL cluster objects (proxysql_servers + checksums)

The `PROXYSQL SERVERS` LOAD/SAVE group models ProxySQL's cluster peer
table and the per-module config checksums the cluster syncs on:

- **Group + tables** — `LOAD|SAVE PROXYSQL SERVERS TO/FROM RUNTIME/DISK`
  (aliases RUN/MEM as usual) moves `proxysql_servers` between layers
  like any whole-table group. One seeded peer row
  (`cluster1.noizu.com:6032`, weight 0) plus the nine `admin-cluster_*`
  variables (`cluster_username/password`, `cluster_check_interval_ms`,
  `cluster_check_status_frequency`, the four
  `*_diffs_before_sync` knobs, `cluster_sync_restart`) land in every
  layer at boot, so `restart()` keeps them.
- **Checksums** — six modules (`mysql_servers`, `users`, `query_rules`,
  `proxysql_servers`, `mysql_variables`, `admin_variables`) each carry a
  deterministic FNV-1a checksum over that module's memory-layer rows,
  mirrored as `runtime_checksums_values` (`name, version, epoch,
  checksum`). All modules recompute at construction and on
  `restart()`; a `LOAD ... TO RUNTIME` recomputes only the moved group's
  module. `version` increments on every recompute (it is a recompute
  counter, not a change counter), `epoch` is the recompute wall-clock
  second.
- **Peer stats** — after any admin read,
  `stats_proxysql_servers_checksums` (`hostname, port, name, version,
  epoch, checksum`) and `stats_proxysql_servers_metrics` (`hostname,
  port, name, diff_check`) hold one row per live peer x module — the
  peer list follows the current memory-layer `proxysql_servers` rows.

Not modelled, on purpose: the peer pull itself (this sim never fetches
config from `cluster1.noizu.com` — peers are display rows); checksums
are recomputed locally only, never compared against a remote; and
`diff_check` is always 0 because no remote diff exists to count.

## The lab runner

The `lab` attribute names a bundled lab (`lab="add-backend"`) or carries
inline JSON (a full `LabSpec`). When set, the shell wraps its session
core's `execLine` as an instance property (the prototype method is
untouched — wrapping it is the SUPPORTED seam labs build on), dispatches
a command event for every line, and evaluates the lab's checkpoints
against the simulator after each one. A line whose exec REJECTS still
dispatches its command event with status 1 before the rejection
propagates, so a crashed line can never skip grading.

### Lab spec format

```jsonc
{
  "id": "add-backend",
  "title": "Add a backend server",
  "goal": "add a new backend server and make it live",
  "checkpoints": [
    {
      "id": "cp-memory",
      "label": "db3.noizu.com inserted into mysql_servers (main)",
      "predicate": {
        "table": "mysql_servers",
        "layer": "memory",             // memory | runtime | disk (default memory)
        "where": { "hostname": "db3.noizu.com" },  // object match, or a SQL WHERE string
        "expect": "exists"             // exists | absent | count (with "count": N)
      }
    }
    // ... cp-runtime (layer "runtime"), cp-disk (layer "disk")
  ],
  "hints": ["INSERT ...", "LOAD MYSQL SERVERS TO RUNTIME;", "SAVE MYSQL SERVERS TO DISK;"]
}
```

Checkpoints pass in spec order as the layers light up; the transcript
announces each pass (`checkpoint passed: <label>`, a `status` line in the
`role=log` live region — keyboard/screen-reader accessible with no extra
live region) and finally `lab complete: <id> — score <s> (<n> attempts,
<h> hints used)`. Score at completion = passed checkpoints / (total checkpoints + hints
used).

## The event contract (contractVersion 1)

All events are `CustomEvent`s dispatched on the `<sem-shell>` element with
`bubbles: true` and `composed: true`, so a course grader listening outside
the shadow DOM receives them (the THERRO-138 grading path → progress/xAPI).
Every detail carries `contractVersion: 1`; a bump means the payload shape
changed.

| event | detail |
|---|---|
| `sem-shell:command` | `{ command: string, status: number, contractVersion: 1 }` — every executed line; inline password values are REDACTED (`-p<pw>`, `-p <pw>`, `--password=<pw>`, `--password <pw>`, `PGPASSWORD=`, `MYSQL_PWD=` → `***`; quoted values redact whole; the port flag `-P` is untouched) |
| `sem-shell:checkpoint` | `{ id: string, label: string, passed: boolean, contractVersion: 1 }` — newly-passed checkpoints |
| `sem-shell:lab-complete` | `{ labId: string, score: number, passed: boolean, attempts: number, hintsUsed: number, contractVersion: 1 }` — once, when all checkpoints pass |
| `sem-shell:hint` | `{ labId: string, hint: string, contractVersion: 1 }` — per requested hint |

```js
el.addEventListener('sem-shell:lab-complete', (event) => {
  const { labId, score, attempts, hintsUsed, contractVersion } = event.detail;
  // report to the course backend
});
```

## Layout

- `engine/tables.ts` — `LayeredDb`: the three-layer model (LOAD/SAVE are
  whole-table deep copies).
- `engine/sql.ts` — tokenizer + statement parser, mysql-style errors
  (ERROR 1064/1146/1054) with a support hint.
- `engine/format.ts` — the clients' output formats (mysql interactive
  table, batch, psql table).
- `engine/routing.ts` — the pure rule-chain matcher (`matchRules`,
  `digestSql`); `ProxySqlSim.routeQuery` owns the counters.
- `engine/proxysql.ts` — `ProxySqlSim` + the shared statement executor.
- `engine/backends.ts` — the flat MySQL/PostgreSQL read environments.
- `engine/clients.ts` — `runMysql`/`runPsql` flag parsing + port routing.
- `engine/events.ts` — the event contract types + `dispatchLabEvent`.
- `engine/lab.ts` — `LabRunner` (attempts, hints, checkpoints, score).
- `plugin.ts` — the four manifests, the per-core simulator registry, and
  `BUNDLED_LABS`.

Demo page: `web/demo/sql-sim.html`. Tests: `test/unit/sqlsim-*.test.ts`.
